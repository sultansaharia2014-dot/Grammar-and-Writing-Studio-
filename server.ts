import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' &&
        process.env.GEMINI_API_KEY.trim() !== '',
    );
    res.json({ ok: true, aiConfigured: hasKey, model: MODEL_NAME });
  });

  app.post('/api/ai/grammar', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'AI_UNAVAILABLE',
        message: 'Gemini API key is not configured on the server. Using instant local engine.',
      });
    }

    const { module, input, direction, bilingual } = req.body ?? {};
    if (typeof input !== 'string' || input.trim().length === 0) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Input text is required.' });
    }

    try {
      const prompt = `You are an expert English and Bengali grammar teacher.
Task module: ${String(module || 'narration')}
Direction/Mode: ${String(direction || 'auto')}
Input: ${input.trim()}

Return accurate grammatical transformation and concise rule breakdown.
${bilingual ? 'Include clear Bengali (বাংলা) explanations alongside English explanations.' : 'Provide clear English explanations (plus optional short Bengali notes if helpful).'}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              converted: { type: Type.STRING, description: 'The transformed sentence or result.' },
              detectedLabel: { type: Type.STRING, description: 'Detected grammar type or tense label.' },
              detectedLabelBn: { type: Type.STRING, description: 'Bengali label for detected type.' },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    labelBn: { type: Type.STRING },
                    before: { type: Type.STRING },
                    after: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    explanationBn: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['converted', 'detectedLabel'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      return res.json({ ok: true, data: parsed });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to process grammar with Gemini.';
      return res.status(502).json({ error: 'GEMINI_ERROR', message });
    }
  });

  app.post('/api/ai/morpheme', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'AI_UNAVAILABLE',
        message: 'Gemini API key is not configured on the server. Using instant local engine.',
      });
    }

    const { word, bilingual } = req.body ?? {};
    if (typeof word !== 'string' || word.trim().length === 0) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Word is required.' });
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Analyze the English word "${word.trim()}" for prefixes and suffixes.
Provide ONLY real, standard dictionary-valid prefixes and suffixes that attach to its root word.
${bilingual ? 'Include short Bengali (বাংলা) meanings for each prefix, suffix, and root.' : ''}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              root: { type: Type.STRING },
              rootPos: { type: Type.STRING },
              rootMeaningEn: { type: Type.STRING },
              rootMeaningBn: { type: Type.STRING },
              prefixes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    affix: { type: Type.STRING },
                    resultWord: { type: Type.STRING },
                    pos: { type: Type.STRING },
                    meaningEn: { type: Type.STRING },
                    meaningBn: { type: Type.STRING },
                  },
                },
              },
              suffixes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    affix: { type: Type.STRING },
                    resultWord: { type: Type.STRING },
                    pos: { type: Type.STRING },
                    meaningEn: { type: Type.STRING },
                    meaningBn: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['root', 'prefixes', 'suffixes'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      return res.json({ ok: true, data: parsed });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to look up affixes with Gemini.';
      return res.status(502).json({ error: 'GEMINI_ERROR', message });
    }
  });

  app.post('/api/ai/write', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'AI_UNAVAILABLE',
        message: 'Gemini API key is not configured on the server.',
      });
    }

    const { kind, topic, tone, length, customCount, speakers, bilingual } = req.body ?? {};
    if (typeof topic !== 'string' || topic.trim().length === 0) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Topic is required.' });
    }

    const parsedCustom =
      typeof customCount === 'number' && Number.isFinite(customCount) && customCount > 0
        ? Math.round(customCount)
        : null;

    const lengthGuide =
      length === 'Custom' && parsedCustom
        ? kind === 'dialogue'
          ? `EXACTLY ${parsedCustom} lines of dialogue`
          : `EXACTLY ${parsedCustom} words`
        : length === 'Short'
          ? kind === 'dialogue'
            ? '6 lines of dialogue'
            : 'around 110-140 words'
          : length === 'Detailed'
            ? kind === 'dialogue'
              ? '14 lines of dialogue'
              : 'around 260-340 words'
            : kind === 'dialogue'
              ? '10 lines of dialogue'
              : 'around 170-220 words';

    const isFormalDialogue =
      kind === 'dialogue' &&
      /\b(bank|banker|manager|principal|headmaster|headmistress|teacher|professor|dean|doctor|physician|patient|officer|police|director|ceo|hr|interviewer|interview|passport|visa|embassy|librarian|customer|client|applicant|candidate|receptionist|cashier|clerk|lawyer|judge|landlord|boss|supervisor|employer|account|loan|complaint|appointment|admission|formal|official|sir|madam)\b/i.test(
        `${topic} ${speakers || ''}`,
      );

    const formatGuide =
      kind === 'dialogue'
        ? `Write a well-structured dialogue between ${String(speakers || 'Rakib & Abdullah')}. Format every turn strictly as "Speaker: line" on its own line (no blank lines, no stage directions, no intro/outro text). ${
            isFormalDialogue
              ? 'CRITICAL FORMAL REGISTER REQUIREMENT: This is a formal/official scenario. Strictly follow formal dialogue structure: begin with a courteous formal salutation and permission (e.g., "Good morning, Sir/Madam. May I come in?"), maintain respectful honorifics ("Sir", "Ma\'am", "Doctor") and polite official phrasing throughout, avoid all slang or casual friend banter ("Hey", "What is on your mind?", "I am doing great!"), discuss the purpose/procedures professionally, and end with a polite formal closing.'
              : 'Match the requested tone naturally and keep turns realistic.'
          } ${
            parsedCustom && length === 'Custom'
              ? `You MUST output exactly ${parsedCustom} lines.`
              : ''
          }`
        : kind === 'composition'
          ? `Write a clean, flowing multi-paragraph essay/composition separated by blank lines. CRITICAL: Do NOT include any section headings, point names, or labels such as "Introduction", "Significance", "Core Significance", "Merits", "Demerits", or "Conclusion". Write plain continuous prose paragraphs only. ${
              parsedCustom && length === 'Custom'
                ? `Match the exact target length of ${parsedCustom} words as closely as possible.`
                : ''
            }`
          : kind === 'story'
            ? `Write a vivid, cohesive chronological story in plain flowing paragraphs separated by blank lines (suitable as a classic moral story or completing story). Do NOT include section headings, bullet points, or a "Moral:" label heading—instead, weave the closing moral lesson naturally into the final sentence of the last paragraph. ${
                parsedCustom && length === 'Custom'
                  ? `Match the exact target length of ${parsedCustom} words as closely as possible.`
                  : ''
              }`
            : `Write a cohesive, high-scoring single paragraph without bullet points or headings. ${
                parsedCustom && length === 'Custom'
                  ? `Match the exact target length of ${parsedCustom} words as closely as possible.`
                  : ''
              }`;

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Topic: ${topic.trim()}
Kind: ${String(kind || 'paragraph')}
Tone: ${String(tone || 'Exam Standard')}
Target Length: ${lengthGuide}
${formatGuide}
CRITICAL SUBJECT QUALITY REQUIREMENT: Ground every sentence in concrete, real-world details, causes, examples, and human relevance specific to "${topic.trim()}". Use natural grammar that fits the subject (e.g., if the topic is "Our Life", write thoughtfully about human existence, choices, time, relationships, and growth—NEVER write repetitive boilerplate templates or tautologies like "Our life is an essential aspect of our life" or "is an essential part of a purposeful life").
STRICT VOICE / SPEAK ALOUD RULES:
1. Keep sentences clear, concise, and natural for fast, smooth Text-to-Speech playback.
2. Use clean punctuation (periods and commas) and avoid emojis, markdown clutter, special symbols, or awkward abbreviations so speech starts immediately and matches the intended tone smoothly.
3. Keep pacing brisk and focused without unnecessary filler.
${bilingual ? 'Also provide a short Bengali summary/key vocabulary note.' : ''}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              body: { type: Type.STRING },
              keyPhrases: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              bengaliNote: { type: Type.STRING },
            },
            required: ['title', 'body'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      return res.json({ ok: true, data: parsed });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate writing with Gemini.';
      return res.status(502).json({ error: 'GEMINI_ERROR', message });
    }
  });

  app.post('/api/ai/creative-pack', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'AI_UNAVAILABLE',
        message: 'Gemini API key is not configured on the server.',
      });
    }

    const { topic } = req.body ?? {};
    if (typeof topic !== 'string' || !topic.trim()) {
      return res.status(400).json({ error: 'Topic is required.' });
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `You are an all-in-one creative director and writer. Draw inspiration from the best concepts, styles, and storytelling patterns while crafting fresh, original content for the topic "${topic.trim()}".
Generate fast, crisp, and consistent results without unnecessary filler across all 4 parts:
1. Composition:
   - sceneAndFraming: Fast, clear visual setup.
   - lightingAndMood: Tone, lighting, and atmosphere.
   - keyFocus: Main visual action or subject.
2. Dialogue:
   - charactersAndContext: Who is speaking and why.
   - lines: Natural, punchy spoken lines written cleanly for voice playback.
3. Story:
   - hookAndSetting: Quick opening and place.
   - twistOrConflict: Core turning point or tension.
   - ending: Sharp, memorable conclusion.
4. Paragraph:
   - A cohesive, engaging, well-structured paragraph summarizing or expanding the idea in a consistent style.

STRICT VOICE / SPEAK ALOUD RULES (APPLY TO EVERY FIELD):
1. Keep sentences clear, concise, and natural for fast, smooth Text-to-Speech ("Speak Aloud") playback.
2. Use clean punctuation (periods and commas) and avoid emojis, markdown clutter, special symbols, or awkward abbreviations (write out words instead of e.g., i.e., etc., vs.) so speech starts immediately and matches the intended tone smoothly.
3. Keep pacing brisk and focused so generation is fast and ready to read aloud right away.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sceneAndFraming: { type: Type.STRING },
              lightingAndMood: { type: Type.STRING },
              keyFocus: { type: Type.STRING },
              charactersAndContext: { type: Type.STRING },
              dialogueLines: { type: Type.STRING },
              hookAndSetting: { type: Type.STRING },
              twistOrConflict: { type: Type.STRING },
              ending: { type: Type.STRING },
              paragraph: { type: Type.STRING },
            },
            required: [
              'sceneAndFraming',
              'lightingAndMood',
              'keyFocus',
              'charactersAndContext',
              'dialogueLines',
              'hookAndSetting',
              'twistOrConflict',
              'ending',
              'paragraph',
            ],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      return res.json({
        ok: true,
        data: {
          composition: {
            sceneAndFraming: String(parsed.sceneAndFraming || '').trim(),
            lightingAndMood: String(parsed.lightingAndMood || '').trim(),
            keyFocus: String(parsed.keyFocus || '').trim(),
          },
          dialogue: {
            charactersAndContext: String(parsed.charactersAndContext || '').trim(),
            lines: String(parsed.dialogueLines || '').trim(),
          },
          story: {
            hookAndSetting: String(parsed.hookAndSetting || '').trim(),
            twistOrConflict: String(parsed.twistOrConflict || '').trim(),
            ending: String(parsed.ending || '').trim(),
          },
          paragraph: String(parsed.paragraph || '').trim(),
        },
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate creative pack with Gemini.';
      return res.status(502).json({ error: 'GEMINI_ERROR', message });
    }
  });

  app.post('/api/ai/exam', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'AI_UNAVAILABLE',
        message: 'Gemini API key is not configured on the server.',
      });
    }

    const { title, topics, difficulty, count, format, bilingual } = req.body ?? {};
    const validTopics = Array.isArray(topics) && topics.length > 0
      ? topics.filter((t): t is string =>
          ['narration', 'voice', 'morpheme', 'pos', 'verbs'].includes(String(t)),
        )
      : ['narration', 'voice', 'morpheme', 'pos', 'verbs'];

    const examFormat = format === 'mcq' || format === 'written' ? format : 'mixed';
    const requestedCount = Math.max(
      3,
      Math.min(50, typeof count === 'number' && Number.isFinite(count) ? Math.round(count) : 10),
    );

    const formatInstruction =
      examFormat === 'mcq'
        ? 'CRITICAL FORMAT REQUIREMENT: Generate EVERY SINGLE question as an MCQ (type: "mcq") with EXACTLY 4 distinct, realistic options in "options", where "answer" exactly equals one of those 4 options.'
        : examFormat === 'written'
          ? 'CRITICAL FORMAT REQUIREMENT: Generate EVERY SINGLE question as a written answer question (type: "text") with NO options array.'
          : 'Mix written questions ("text" for narration/voice/morpheme/verbs) with 4-option MCQs ("mcq" for pos and optional extra items).';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Create a high-quality English Grammar Section Mock Exam paper.
Title: ${typeof title === 'string' && title.trim() ? title.trim() : `${String(difficulty || 'SSC Standard')} Grammar Mock Exam`}
Difficulty: ${String(difficulty || 'SSC Standard')}
Topics to cover evenly: ${validTopics.join(', ')}
Exact Question Count: ${requestedCount}
Format: ${examFormat.toUpperCase()}
${formatInstruction}

Rules per topic:
- "narration": Direct <-> Indirect speech transformation.
- "voice": Active <-> Passive transformation.
- "morpheme": Fill-in-the-blank Prefix/Suffix transformation with root in brackets e.g. "Nobody trusts a _____ (honest) person." where answer is just the single transformed word.
- "pos": Identify Part of Speech of **bolded** word in a sentence.
- "verbs": Right form of verb in brackets e.g. "She has _____ (write) three poems." where answer is only the verb phrase needed for the blank.

Ensure every question has unambiguous answers, optional acceptableAnswers variants, marks=1, and concise ${bilingual ? 'English and Bengali (বাংলা)' : 'English (plus optional short Bengali)'} explanations.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    topic: { type: Type.STRING },
                    type: { type: Type.STRING },
                    instruction: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    answer: { type: Type.STRING },
                    acceptableAnswers: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    explanationEn: { type: Type.STRING },
                    explanationBn: { type: Type.STRING },
                  },
                  required: ['topic', 'type', 'instruction', 'prompt', 'answer', 'explanationEn'],
                },
              },
            },
            required: ['title', 'questions'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      return res.json({ ok: true, data: parsed });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate mock exam with Gemini.';
      return res.status(502).json({ error: 'GEMINI_ERROR', message });
    }
  });

  app.post('/api/ai/evaluate-handwriting', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'AI_UNAVAILABLE',
        message: 'Gemini API key is not configured on the server to read handwritten images.',
      });
    }

    const { imageBase64, mimeType, questions, bilingual } = req.body ?? {};
    if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
      return res.status(400).json({
        error: 'INVALID_IMAGE',
        message: 'Please upload a valid photo of your handwritten answer sheet.',
      });
    }
    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        error: 'INVALID_QUESTIONS',
        message: 'Active exam questions are required for grading.',
      });
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const safeMimeType =
      typeof mimeType === 'string' && mimeType.startsWith('image/')
        ? mimeType
        : 'image/jpeg';

    const compactKey = questions.map((q: Record<string, unknown>, idx: number) => ({
      number: typeof q.number === 'number' ? q.number : idx + 1,
      id: String(q.id || `q-${idx + 1}`),
      topic: String(q.topic || 'grammar'),
      type: String(q.type || 'text'),
      prompt: String(q.prompt || ''),
      options: Array.isArray(q.options)
        ? q.options.map((opt, oIdx) => `${String.fromCharCode(65 + oIdx)}. ${String(opt)}`)
        : undefined,
      answer: String(q.answer || ''),
      acceptableAnswers: Array.isArray(q.acceptableAnswers)
        ? q.acceptableAnswers.map((a) => String(a))
        : [],
    }));

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMimeType,
                data: cleanBase64,
              },
            },
            {
              text: `You are an experienced English grammar examiner grading a student's handwritten paper answer sheet.
In the attached photo, the student wrote numbered answers (such as 1, 2, 3, or Q1, Q2, or (1)...) corresponding to the exam key below.

Exam Answer Key (${compactKey.length} questions):
${JSON.stringify(compactKey, null, 2)}

Instructions:
1. Carefully inspect the handwritten image and read each numbered answer written by the student.
2. Match each written number (1 to ${compactKey.length}) to the corresponding question number.
3. For MCQ items, the student may write an option letter (A, B, C, or D) OR write out the chosen word/sentence. Map letter choices (A/B/C/D) against that question's options list and mark isCorrect=true if it selects the correct answer.
4. For written items (Narration, Voice, Suffix/Prefix, Verbs), mark isCorrect=true if the student's answer matches the answer, acceptableAnswers, or is grammatically equivalent (forgive slight capitalization or trailing period differences, but catch real tense/pronoun/spelling errors).
5. If a question number is blank, missing, or unreadable on the sheet, set recognizedAnswer to "" and isCorrect to false.
6. Provide a brief overall handwritingSummary (e.g. legibility and overall observations) and short per-question feedback (${bilingual ? 'English + Bengali' : 'English'}).`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              handwritingSummary: { type: Type.STRING },
              evaluations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionNumber: { type: Type.INTEGER },
                    recognizedAnswer: { type: Type.STRING },
                    isCorrect: { type: Type.BOOLEAN },
                    feedbackEn: { type: Type.STRING },
                    feedbackBn: { type: Type.STRING },
                  },
                  required: ['questionNumber', 'recognizedAnswer', 'isCorrect', 'feedbackEn'],
                },
              },
            },
            required: ['handwritingSummary', 'evaluations'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      return res.json({ ok: true, data: parsed });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to evaluate handwritten answer sheet with Gemini.';
      return res.status(502).json({ error: 'GEMINI_VISION_ERROR', message });
    }
  });

  app.post('/api/ai/tts', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'AI_UNAVAILABLE',
        message: 'Gemini API key is not configured on the server.',
      });
    }

    const { text } = req.body ?? {};
    if (typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Text to read is required.' });
    }

    const cleanText = text.trim().slice(0, 4500);

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style:
                    'Confident, warm, polished American male audiobook and business book narrator (Alex style) with a smooth baritone-tenor register, crisp studio-microphone clarity, motivating emphasis, and steady conversational pacing',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Charon' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({
          error: 'TTS_EMPTY',
          message: 'No audio data returned by TTS model.',
        });
      }

      return res.json({
        ok: true,
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        voiceProfile: 'Alex — Studio Narrator (Charon)',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to synthesize reading voice.';
      return res.status(502).json({ error: 'GEMINI_TTS_ERROR', message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Grammar & Writing Studio server listening on http://localhost:${PORT}`);
  });
}

createApp();
