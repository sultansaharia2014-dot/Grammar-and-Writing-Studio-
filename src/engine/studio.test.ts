import test from 'node:test';
import assert from 'node:assert/strict';
import { solveNarration } from './narration';
import { solveVoice } from './voice';
import { solveMorphemes } from './morpheme';
import { solvePartsOfSpeech } from './pos';
import { solveVerbChanging } from './verbs';
import {
  generateLocalWriting,
  isFormalDialogueTopic,
  parseCustomCountInput,
  resolveDialogueSpeakers,
} from './writerFallback';
import { normalizeStudioSettings } from '../context/StudioPrefsContext';
import {
  REFERENCE_VOICE_SAMPLE_URL,
  computeSpeechSynthesisParams,
  formatExamQuestionForSpeech,
  formatMockExamForSpeech,
  formatMorphemeForSpeech,
  formatPosForSpeech,
  formatVerbForSpeech,
  pickStudioMaleVoice,
  prepareTextForReading,
  sanitizeTextForSpeech,
  splitTextIntoSpeechChunks,
} from '../utils/studioSpeech';
import {
  generateLocalCreativePack,
  formatCreativePackText,
  formatCreativePackForSpeech,
} from './creativePack';

test('Narration: Direct -> Indirect with vocative addressing', () => {
  const res = solveNarration('Rakib said to Abdullah, "Hey, friend, I am Rakib."', 'auto');
  assert.equal(res.direction, 'direct-to-indirect');
  assert.match(res.converted, /^Addressing Abdullah as friend/i);
  assert.match(res.converted, /Rakib told him that he was Rakib\.$/i);
  assert.ok(res.steps.some((s) => s.id === 'vocative'));
});

test('Narration: Interrogative and Universal Truth handling', () => {
  const q = solveNarration('She said to me, "Are you coming to the library tomorrow?"', 'auto');
  assert.equal(q.detectedType.en, 'Interrogative');
  assert.match(q.converted, /asked me if/i);
  assert.match(q.converted, /the next day/i);

  const truth = solveNarration('Mother said, "The earth moves round the sun."', 'auto');
  assert.equal(truth.detectedType.en, 'Universal Truth');
  assert.match(truth.converted, /moves round the sun/i);
});

test('Narration: Indirect -> Direct reversal', () => {
  const res = solveNarration(
    'He told me that he had finished his homework the previous day.',
    'indirect-to-direct',
  );
  assert.equal(res.direction, 'indirect-to-direct');
  assert.match(res.converted, /"/);
  assert.match(res.converted, /yesterday/i);
});

test('Voice: Active <-> Passive conversion and swap diagram', () => {
  const past = solveVoice('She wrote a thoughtful essay yesterday.', 'auto');
  assert.equal(past.direction, 'active-to-passive');
  assert.equal(past.converted, 'A thoughtful essay was written by her yesterday.');
  assert.equal(past.swapDiagram.activeNodes[0].text, 'She');

  const rev = solveVoice('A delicious meal was cooked by my grandmother.', 'auto');
  assert.equal(rev.direction, 'passive-to-active');
  assert.match(rev.converted, /^My grandmother cooked a delicious meal\.$/i);
});

test('Morpheme: Suffix & Prefix finder recommends right prefixes and suffixes for root and affixed words', () => {
  const happy = solveMorphemes('happy');
  assert.equal(happy.selectedAnalysis?.isRootInput, true);
  assert.ok(happy.selectedAnalysis?.recommendedPrefixes.some((p) => p.affix === 'un-' && p.resultWord === 'unhappy'));
  assert.ok(happy.selectedAnalysis?.recommendedSuffixes.some((s) => s.affix === '-ness' && s.resultWord === 'happiness'));

  const possible = solveMorphemes('possible');
  assert.ok(possible.selectedAnalysis?.recommendedPrefixes.some((p) => p.affix === 'im-' && p.resultWord === 'impossible'));

  const legal = solveMorphemes('legal');
  assert.ok(legal.selectedAnalysis?.recommendedPrefixes.some((p) => p.affix === 'il-' && p.resultWord === 'illegal'));

  const honest = solveMorphemes('honest');
  assert.ok(honest.selectedAnalysis?.recommendedPrefixes.some((p) => p.affix === 'dis-' && p.resultWord === 'dishonest'));
  assert.ok(honest.selectedAnalysis?.recommendedSuffixes.some((s) => s.affix === '-y' && s.resultWord === 'honesty'));

  const word = solveMorphemes('unhappiness');
  assert.equal(word.isSentence, false);
  assert.equal(word.selectedAnalysis?.prefix?.text, 'un-');
  assert.equal(word.selectedAnalysis?.root.text, 'happy');
  assert.equal(word.selectedAnalysis?.suffix?.text, '-ness');

  const sent = solveMorphemes('The hardworking student achieved remarkable success.');
  assert.equal(sent.isSentence, true);
  assert.ok(sent.tokens.some((t) => t.hasAffix));
});

test('Parts of Speech: Tagging and counts', () => {
  const res = solvePartsOfSpeech('Wow! The clever fox quickly jumped over the lazy dog.');
  assert.equal(res.tokens[0].pos, 'Interjection');
  assert.equal(res.tokens[1].pos, 'Determiner');
  assert.equal(res.tokens[2].pos, 'Adjective');
  assert.equal(res.tokens[4].pos, 'Adverb');
  assert.equal(res.tokens[5].pos, 'Verb');
  assert.equal(res.tokens[6].pos, 'Preposition');
  assert.equal(res.counts.Determiner, 2);
});

test('Verb Changing: 5 forms and tense matrix', () => {
  const writeRes = solveVerbChanging('write');
  assert.equal(writeRes.forms.v1, 'write');
  assert.equal(writeRes.forms.v2, 'wrote');
  assert.equal(writeRes.forms.v3, 'written');
  assert.equal(writeRes.forms.ving, 'writing');
  assert.equal(writeRes.forms.vs, 'writes');
  assert.ok(writeRes.matrix.length >= 8);

  const sentVerb = solveVerbChanging('The birds fly across the golden sky.');
  assert.equal(sentVerb.extractedVerb, 'fly');
  assert.equal(sentVerb.forms.v2, 'flew');
});

test('Writer fallback generates structured paragraph, dialogue, and composition', () => {
  const para = generateLocalWriting({
    kind: 'paragraph',
    topic: 'Importance of Reading Books',
    tone: 'Exam Standard',
    length: 'Medium',
  });
  assert.ok(para.wordCount > 30);

  const dlg = generateLocalWriting({
    kind: 'dialogue',
    topic: 'Benefits of Morning Walk',
    tone: 'Simple',
    length: 'Short',
    speakers: 'Rakib & Abdullah',
  });
  assert.match(dlg.body, /Rakib:/);
  assert.match(dlg.body, /Abdullah:/);
});

test('Writer Custom length produces exact words for paragraph/composition and exact lines for dialogue', () => {
  assert.equal(parseCustomCountInput('250s'), 250);
  assert.equal(parseCustomCountInput('150 words'), 150);
  assert.equal(parseCustomCountInput('15 lines'), 15);

  const comp250 = generateLocalWriting({
    kind: 'composition',
    topic: 'AI in Everyday Life',
    tone: 'Exam Standard',
    length: 'Custom',
    customCount: 250,
  });
  assert.equal(comp250.wordCount, 250);

  const para150 = generateLocalWriting({
    kind: 'paragraph',
    topic: 'Value of Time',
    tone: 'Academic',
    length: 'Custom',
    customCount: 150,
  });
  assert.equal(para150.wordCount, 150);

  const dlg15 = generateLocalWriting({
    kind: 'dialogue',
    topic: 'AI Life',
    tone: 'Simple',
    length: 'Custom',
    customCount: 15,
    speakers: 'Rakib & Abdullah',
  });
  assert.equal(dlg15.lineCount, 15);

  const dlg60 = generateLocalWriting({
    kind: 'dialogue',
    topic: 'AI Life',
    tone: 'Simple',
    length: 'Custom',
    customCount: 60,
    speakers: 'Rakib & Abdullah',
  });
  assert.equal(dlg60.lineCount, 60);
});

test('normalizeStudioSettings defaults realRubberAnimation and pencilWriteAnimation to true and preserves toggles', () => {
  const migrated = normalizeStudioSettings({ speechRate: 1.1 });
  assert.equal(migrated.realRubberAnimation, true);
  assert.equal(migrated.pencilWriteAnimation, true);
  assert.equal(migrated.speechRate, 1.1);

  const disabled = normalizeStudioSettings({
    realRubberAnimation: false,
    pencilWriteAnimation: false,
  });
  assert.equal(disabled.realRubberAnimation, false);
  assert.equal(disabled.pencilWriteAnimation, false);
});

test('Writer formal dialogue detection, speaker inference, and formal structure', () => {
  const topic = 'a conversation between me and a Bank Manager';
  assert.equal(isFormalDialogueTopic(topic, 'Rakib & Abdullah', 'Exam Standard'), true);
  assert.equal(isFormalDialogueTopic('Benefits of Morning Walk', 'Rakib & Abdullah', 'Simple'), false);

  assert.deepEqual(
    resolveDialogueSpeakers(topic, 'Rakib & Abdullah'),
    ['Customer', 'Bank Manager'],
  );
  assert.deepEqual(
    resolveDialogueSpeakers('meeting with a doctor about fever', 'Rakib & Abdullah'),
    ['Patient', 'Doctor'],
  );

  const formal15 = generateLocalWriting({
    kind: 'dialogue',
    topic,
    tone: 'Exam Standard',
    length: 'Custom',
    customCount: 15,
    speakers: 'Rakib & Abdullah',
  });
  assert.equal(formal15.lineCount, 15);
  assert.match(formal15.title, /Formal Dialogue Between Customer and Bank Manager/i);
  assert.match(formal15.body, /^Customer: Good morning, Sir\. May I come in\?/);
  assert.match(formal15.body, /Bank Manager:/);
  assert.doesNotMatch(formal15.body, /How are you doing|What is on your mind|I am doing great/i);

  const casual = generateLocalWriting({
    kind: 'dialogue',
    topic: 'Benefits of Morning Walk',
    tone: 'Simple',
    length: 'Short',
    speakers: 'Rakib & Abdullah',
  });
  assert.match(casual.body, /How are you doing today/i);
});

test('studioSpeech picks warm male English narrator voice and normalizes multi-line text for reading', () => {
  assert.equal(
    REFERENCE_VOICE_SAMPLE_URL,
    '/assets/aistudio/ElevenLabs_2026-12-01T02_25_32_Alex_-_Business_Book_Narrator_pvc_s50_sim75_v4_2d0983c0.mp3',
  );
  const voiceParams = computeSpeechSynthesisParams(1.0);
  assert.equal(voiceParams.pitch, 0.94);
  assert.equal(voiceParams.rate, 0.98);
  assert.equal(computeSpeechSynthesisParams(1.3).rate, 1.27);

  const chosen = pickStudioMaleVoice([
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Microsoft Zira Desktop', lang: 'en-US' },
    { name: 'Alex', lang: 'en-US' },
    { name: 'Microsoft Andrew Online (Natural) - English (United States)', lang: 'en-US' },
    { name: 'Google Deutsch', lang: 'de-DE' },
  ]);
  assert.equal(chosen?.name, 'Alex');

  const cleaned = prepareTextForReading('Introduction\n\nReading   books  helps.\nIt builds focus.');
  assert.equal(cleaned, 'Introduction. Reading books helps. It builds focus.');
});

import {
  ALL_GRAMMAR_TOPICS,
  computeExamRank,
  generateLocalMockExam,
  gradeMockExam,
  normalizeExamAnswer,
} from './mockExam';

test('Composition Maker generates plain prose without Introduction/Significance/Conclusion point headings', () => {
  for (const length of ['Short', 'Medium', 'Detailed'] as const) {
    const comp = generateLocalWriting({
      kind: 'composition',
      topic: 'Science in Everyday Life',
      tone: 'Exam Standard',
      length,
    });
    assert.doesNotMatch(
      comp.body,
      /^(Introduction|Core Significance|Practical Role in Daily Life|Future Outlook|Conclusion)$/im,
    );
    assert.ok(comp.body.includes('\n\n'));
  }
});

test('Paragraph and Composition Writer research subjects uniquely without repetitive boilerplate templates', () => {
  const ourLifePara = generateLocalWriting({
    kind: 'paragraph',
    topic: 'Our Life',
    tone: 'Exam Standard',
    length: 'Medium',
  });
  assert.doesNotMatch(ourLifePara.body, /essential aspect/i);
  assert.doesNotMatch(ourLifePara.body, /our life is an essential/i);
  assert.match(ourLifePara.body, /choices|habits|relationships|meaningful|human existence/i);

  const studentLifeComp = generateLocalWriting({
    kind: 'composition',
    topic: 'Student Life',
    tone: 'Exam Standard',
    length: 'Medium',
  });
  assert.doesNotMatch(studentLifeComp.body, /essential aspect/i);
  assert.match(studentLifeComp.body, /seedtime|habits|curiosity|character/i);
  assert.notEqual(ourLifePara.body, studentLifeComp.body);

  const customAi = generateLocalWriting({
    kind: 'paragraph',
    topic: 'Artificial Intelligence',
    tone: 'Academic',
    length: 'Medium',
  });
  assert.doesNotMatch(customAi.body, /essential aspect/i);
  assert.match(customAi.body, /digital literacy|engineering|ethics|productivity/i);
});

test('Story Writer builds classic stories and respects Custom exact word count', () => {
  const shepherd = generateLocalWriting({
    kind: 'story',
    topic: 'A Liar Shepherd Boy',
    tone: 'Exam Standard',
    length: 'Detailed',
  });
  assert.equal(shepherd.kind, 'story');
  assert.equal(shepherd.title, 'A Liar Shepherd Boy');
  assert.match(shepherd.body, /nobody believes a liar/i);

  const honesty = generateLocalWriting({
    kind: 'story',
    topic: 'Honesty is the Best Policy',
    tone: 'Exam Standard',
    length: 'Medium',
  });
  assert.match(honesty.body, /golden.*axe|woodcutter/i);

  const giant = generateLocalWriting({
    kind: 'story',
    topic: 'A Giant and His Garden',
    tone: 'Creative',
    length: 'Medium',
  });
  assert.match(giant.body, /giant|garden|stone wall/i);

  const customStory = generateLocalWriting({
    kind: 'story',
    topic: 'A Liar Shepherd Boy',
    tone: 'Exam Standard',
    length: 'Custom',
    customCount: 120,
  });
  assert.equal(customStory.wordCount, 120);
});

test('Grammar Mock Exam generator covers selected topics and grades answers accurately', () => {
  assert.equal(normalizeExamAnswer('  A letter is   written by her.  '), 'a letter is written by her');

  const paper = generateLocalMockExam({
    title: 'Grammar Practice Paper',
    topics: [...ALL_GRAMMAR_TOPICS],
    difficulty: 'SSC Standard',
    count: 10,
    durationMinutes: 15,
    shuffle: false,
  });
  assert.equal(paper.questions.length, 10);
  assert.equal(paper.totalMarks, 10);
  const coveredTopics = new Set(paper.questions.map((q) => q.topic));
  for (const topic of ALL_GRAMMAR_TOPICS) {
    assert.ok(coveredTopics.has(topic));
  }

  // Answer first 6 correctly (varying casing/punctuation) and leave last 4 blank/wrong
  const answers: Record<string, string> = {};
  paper.questions.forEach((q, idx) => {
    if (idx < 6) {
      answers[q.id] = q.answer.replace(/\.$/, '').toLowerCase();
    } else {
      answers[q.id] = 'wrong answer';
    }
  });

  const report = gradeMockExam(paper, answers);
  assert.equal(report.correctCount, 6);
  assert.equal(report.earnedMarks, 6);
  assert.equal(report.totalMarks, 10);
  assert.equal(report.percentage, 60);
  assert.equal(report.letterGrade, 'A-');
  assert.equal(report.rank.rankTitle, 'Solid Performer');
  assert.ok(report.rank.tierBadge.includes('Rank B+'));

  // Verify 10, 15, 20, 30, and 50 question counts across topics & single-topic sets
  for (const topic of ALL_GRAMMAR_TOPICS) {
    for (const count of [10, 15, 20, 30, 50]) {
      const singlePaper = generateLocalMockExam({
        topics: [topic],
        difficulty: 'SSC Standard',
        count,
        format: 'mcq',
      });
      assert.equal(singlePaper.questions.length, count, `${topic} should yield ${count} questions`);
      assert.equal(singlePaper.totalMarks, count);
      for (const q of singlePaper.questions) {
        assert.equal(q.type, 'mcq');
        assert.equal(q.options?.length, 4);
        assert.ok(q.options?.includes(q.answer));
      }
    }
  }

  // Verify MCQ letter grading (A/B/C/D) and Rank S / Rank D thresholds
  const mcqPaper30 = generateLocalMockExam({
    topics: [...ALL_GRAMMAR_TOPICS],
    difficulty: 'HSC Advanced',
    count: 30,
    format: 'mcq',
  });
  assert.equal(mcqPaper30.questions.length, 30);
  const letterAnswers: Record<string, string> = {};
  mcqPaper30.questions.forEach((q) => {
    const optIdx = (q.options || []).indexOf(q.answer);
    letterAnswers[q.id] = String.fromCharCode(65 + optIdx);
  });
  const fullScoreReport = gradeMockExam(mcqPaper30, letterAnswers);
  assert.equal(fullScoreReport.correctCount, 30);
  assert.equal(fullScoreReport.percentage, 100);
  assert.equal(fullScoreReport.rank.rankTitle, 'Grand Scholar');
  assert.ok(fullScoreReport.rank.percentile >= 95);

  assert.equal(computeExamRank(30).rankTitle, 'Foundation Practice');
});

test('studioSpeech chunking and module formatters produce clean spoken summaries', () => {
  // Markdown stripping inside prepareTextForReading
  const stripped = prepareTextForReading('Change **happy** into an antonym');
  assert.equal(stripped, 'Change happy into an antonym.');

  // Long text splitting into bounded chunks
  const longProse =
    'Discipline is essential for every student. It teaches patience and consistency over time. ' +
    'Without steady habits, even talented learners struggle to realize their full potential. ' +
    'Daily reading and reflection quietly compound into remarkable achievement across years.';
  const chunks = splitTextIntoSpeechChunks(longProse, 110);
  assert.ok(chunks.length >= 2);
  for (const ch of chunks) {
    assert.ok(ch.length <= 110, `Chunk too long: ${ch.length}`);
  }

  // Morpheme speech formatting
  const morphRes = solveMorphemes('unhappiness');
  assert.ok(morphRes.selectedAnalysis);
  const morphSpeech = formatMorphemeForSpeech(morphRes.selectedAnalysis);
  assert.match(morphSpeech, /Word: unhappiness\./);
  assert.match(morphSpeech, /Root word: happy/);

  // POS speech formatting
  const posRes = solvePartsOfSpeech('The quick fox jumps.');
  const posSpeech = formatPosForSpeech(posRes, posRes.tokens[0]);
  assert.match(posSpeech, /Sentence: The quick fox jumps\./);
  assert.match(posSpeech, /Parts of speech breakdown:/);
  assert.match(posSpeech, /Selected word: The/);

  // Verb speech formatting
  const verbRes = solveVerbChanging('write');
  const verbSpeech = formatVerbForSpeech(verbRes);
  assert.match(verbSpeech, /Main verb: write/);
  assert.match(verbSpeech, /V2 Past: wrote/);
  assert.match(verbSpeech, /V3 Past Participle: written/);

  // Mock Exam speech formatting
  const paper = generateLocalMockExam({
    title: 'Sample Quiz',
    topics: ['narration', 'voice'],
    difficulty: 'SSC Standard',
    count: 3,
    format: 'mcq',
    shuffle: false,
  });
  const qSpeech = formatExamQuestionForSpeech(paper.questions[0], 1, true);
  assert.match(qSpeech, /^Question 1\./);
  assert.match(qSpeech, /Option A:/);
  assert.match(qSpeech, /Answer:/);

  const examSpeech = formatMockExamForSpeech(
    paper,
    paper.questions.map((q, idx) => ({ q, idx })),
    false,
    null,
  );
  assert.match(examSpeech, /^Sample Quiz\./);
  assert.match(examSpeech, /Question 3\./);
});

test('sanitizeTextForSpeech strips emojis, markdown, symbols, and awkward abbreviations', () => {
  const dirty = '🚀 **Focus** on habits, e.g. daily reading, i.e. steady effort, etc. vs. cramming → Dr. Ali & Mr. Khan!';
  const clean = prepareTextForReading(dirty);
  assert.doesNotMatch(clean, /🚀|\*\*|→/);
  assert.match(clean, /Focus on habits, for example daily reading, that is steady effort, and more versus cramming/);
  assert.match(clean, /Doctor Ali & Mister Khan!/);

  const bracketed = sanitizeTextForSpeech('[COMPOSITION]\n- Scene & Framing: Bright room');
  assert.doesNotMatch(bracketed, /\[|\]/);
  assert.match(bracketed, /COMPOSITION\./);
});

test('All-in-One CreativeDirector generates exact 4-section format cleanly for any topic', () => {
  const rainPack = generateLocalCreativePack('A Rainy Evening at the Station');
  assert.equal(rainPack.source, 'local');
  const txt = rainPack.formattedText;

  const compIdx = txt.indexOf('[COMPOSITION]');
  const dlgIdx = txt.indexOf('[DIALOGUE]');
  const storyIdx = txt.indexOf('[STORY]');
  const paraIdx = txt.indexOf('[PARAGRAPH]');

  assert.ok(compIdx === 0);
  assert.ok(dlgIdx > compIdx);
  assert.ok(storyIdx > dlgIdx);
  assert.ok(paraIdx > storyIdx);

  assert.match(txt, /- Scene & Framing: .+/);
  assert.match(txt, /- Lighting & Mood: .+/);
  assert.match(txt, /- Key Focus: .+/);
  assert.match(txt, /- Characters & Context: .+/);
  assert.match(txt, /- Lines: .+/);
  assert.match(txt, /- Hook & Setting: .+/);
  assert.match(txt, /- Twist \/ Conflict: .+/);
  assert.match(txt, /- Ending: .+/);
  assert.doesNotMatch(txt, /\*\*|\p{Extended_Pictographic}|\be\.g\.|\bi\.e\.|\betc\./iu);

  const customPack = generateLocalCreativePack('Solar Microgrid in a Coastal Town');
  assert.equal(customPack.topic, 'Solar Microgrid in a Coastal Town');
  assert.match(customPack.formattedText, /\[PARAGRAPH\]\n.+coastal town/i);
  assert.equal(customPack.formattedText, formatCreativePackText(customPack));
  assert.equal(customPack.speechText, formatCreativePackForSpeech(customPack));
  assert.doesNotMatch(customPack.speechText, /\[COMPOSITION\]|\[DIALOGUE\]|\[STORY\]|\[PARAGRAPH\]/);
});



