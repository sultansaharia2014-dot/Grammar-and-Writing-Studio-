import { CreativePackResult } from '../types/studio';

type PackFields = Omit<
  CreativePackResult,
  'topic' | 'formattedText' | 'speechText' | 'wordCount' | 'source'
>;

function cleanSpeakableClause(text: string): string {
  return text
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[`*_#>~]/g, '')
    .replace(/[→↔·•|]/g, ', ')
    .replace(/\be\.g\./gi, 'for example')
    .replace(/\bi\.e\./gi, 'that is')
    .replace(/\betc\./gi, 'and more')
    .replace(/\bvs\.?/gi, 'versus')
    .replace(/\s+/g, ' ')
    .trim();
}

function toSentenceCaseTopic(topic: string): string {
  const cleaned = cleanSpeakableClause(topic).replace(/[.!?:;]+$/, '');
  if (!cleaned) return 'A Quiet Turning Point';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function toLowerTopic(topic: string): string {
  const clean = toSentenceCaseTopic(topic);
  // Keep proper-looking acronyms/names if all-caps, else lowercase lead
  if (/^[A-Z0-9\s]{2,}$/.test(clean)) return clean;
  return clean.charAt(0).toLowerCase() + clean.slice(1);
}

const CURATED_CREATIVE_PACKS: Array<{
  pattern: RegExp;
  build: (topic: string) => PackFields;
}> = [
  {
    pattern: /\b(rain|rainy|monsoon|storm|station|train|umbrella|evening)\b/i,
    build: () => ({
      composition: {
        sceneAndFraming:
          'A wide platform frame looking down wet concrete toward a lone wooden bench, where a traveler holds an umbrella as passing train lights streak through steady rain.',
        lightingAndMood:
          'Cool twilight blue balanced by warm amber station lamps reflecting on puddles, creating a calm, reflective mood.',
        keyFocus:
          'The stillness of the waiting traveler contrasted against silver rain falling under the glowing station canopy.',
      },
      dialogue: {
        charactersAndContext:
          'Nadia and her older brother Tariq waiting under a railway shelter during a sudden downpour.',
        lines:
          'Nadia asks, Did we just miss the last train? Tariq smiles and replies, No, look down the track, the headlight is already turning the bend, and sometimes rain slows us down only so we notice the moment.',
      },
      story: {
        hookAndSetting:
          'Water drummed on the tin roof of the small town station as evening commuters hurried inside and checked their watches.',
        twistOrConflict:
          'When the power flickered out across the platform, an elderly violinist opened his case and began playing a steady melody beside a lantern.',
        ending:
          'By the time the express train arrived, nobody complained about the delay because the rain had turned strangers into quiet neighbors.',
      },
      paragraph:
        'A rainy evening slows down the rush of daily life and sharpens every sight and sound around us. Streetlamps glow across wet pavement, cool air washes away the heat of the afternoon, and small shelters become places of unexpected warmth. Whether we are watching raindrops trace lines down a window or waiting calmly for a delayed train, the rain invites patience, clear thought, and quiet gratitude.',
    }),
  },
  {
    pattern: /\b(never give up|perseverance|determination|discipline|time|success|hard work|habit|goal)\b/i,
    build: (topic) => {
      const label = toLowerTopic(topic);
      return {
        composition: {
          sceneAndFraming:
            'A clean desk frame at dawn showing an open notebook, a single brass lamp, and stacks of marked pages leading toward a sunlit window.',
          lightingAndMood:
            'Crisp early morning light cutting across soft shadow, setting a focused, determined atmosphere.',
          keyFocus:
            'A hand steadily turning to a fresh page without hesitation, showing quiet effort before the day begins.',
        },
        dialogue: {
          charactersAndContext:
            'Coach Samira speaking with her student Rafi after a difficult practice session.',
          lines:
            'Rafi says, I practiced all week and still missed the final mark. Samira answers, Then you found the exact step that needs work, so show up tomorrow and build from that line.',
        },
        story: {
          hookAndSetting:
            'In a small hillside workshop, young potter Arif watched his third clay bowl collapse on the spinning wheel before sunrise.',
          twistOrConflict:
            'Instead of sweeping the scraps away, he studied the damp crack in the base and realized he had been rushing the center before shaping the rim.',
          ending:
            'Weeks later, his balanced vessels lined the market shelf, proving that steady correction outlasts quick talent every time.',
        },
        paragraph:
          `Lasting achievement grows out of ${label}, because steady daily action carries a person far past temporary doubt. Great results rarely arrive from a single dramatic leap, rather they form through quiet hours of honest practice, patient review, and calm persistence after mistakes. When effort becomes a daily rhythm, obstacles stop looking like walls and begin acting as stepping stones toward mastery.`,
      };
    },
  },
  {
    pattern: /\b(morning|sunrise|dawn|walk|village|nature|river|garden|tree|forest|bird)\b/i,
    build: (topic) => {
      const label = toLowerTopic(topic);
      return {
        composition: {
          sceneAndFraming:
            'A low eye-level path framing dew-covered grass in the foreground, tall trees arching overhead, and mist lifting off a quiet lane ahead.',
          lightingAndMood:
            'Soft golden sunrise filtering through leaves, bringing fresh energy and peaceful clarity to the scene.',
          keyFocus:
            'First sunlight catching the mist and awakening birds along the silent morning trail.',
        },
        dialogue: {
          charactersAndContext:
            'Grandfather and his grandson Farhan walking along the river path just after sunrise.',
          lines:
            'Farhan asks, Why do you wake up before the whole village? Grandfather replies, Because the morning hands you a clear mind before the noise of the world begins.',
        },
        story: {
          hookAndSetting:
            'At five in the morning, a cool breeze drifted across the village pond while silver mist still rested above the reeds.',
          twistOrConflict:
            'A city visitor who could never sleep past worry stepped outside reluctantly, expecting another restless day.',
          ending:
            'After walking one quiet mile listening to wind and birdsong, he returned with steady breath and vowed to claim every dawn.',
        },
        paragraph:
          `Experiencing ${label} restores balance to both mind and body before the demands of the day take over. Cool, unhurried air refreshes tired thoughts, natural light lifts the spirit, and gentle movement wakes up our strength without strain. Even twenty quiet minutes spent observing the calm morning world builds clearer focus, steadier health, and a brighter outlook for the hours ahead.`,
      };
    },
  },
  {
    pattern: /\b(book|read|library|classroom|school|study|student|learn|education|digital|ai|tech|science)\b/i,
    build: (topic) => {
      const label = toLowerTopic(topic);
      return {
        composition: {
          sceneAndFraming:
            'A balanced mid-shot across a sunlit table lined with open books, handwritten notes, and a clear workspace angled toward a bright bookshelf.',
          lightingAndMood:
            'Warm daylight blended with clean study light, creating an inviting, curious, and thoughtful tone.',
          keyFocus:
            'Curiosity sparked at the moment a learner connects a written idea with a real-world question.',
        },
        dialogue: {
          charactersAndContext:
            'Librarian Maya helping a high school student select resources for a science debate.',
          lines:
            'The student asks, Where do I find an answer everyone agrees on? Maya smiles and replies, Start by reading two strong voices who disagree, because truth becomes clear when you weigh evidence yourself.',
        },
        story: {
          hookAndSetting:
            'On the top shelf of an old neighborhood library sat a worn notebook tucked behind heavy history volumes.',
          twistOrConflict:
            'When student Lina opened it for her assignment on the future of learning, she discovered handwritten questions left by three generations of past readers.',
          ending:
            'She answered the last question on a fresh page and returned the book, joining an unbroken chain of curious minds.',
        },
        paragraph:
          `Engaging deeply with ${label} trains the mind to question carefully, reason clearly, and communicate with purpose. Real learning goes far beyond memorizing lines for a test, because it connects ideas to practical life, sharpens judgment, and builds empathy for other viewpoints. When learners combine curiosity with disciplined study, knowledge turns into lasting capability.`,
      };
    },
  },
  {
    pattern: /\b(city|street|market|travel|journey|bridge|night|coffee|cafe)\b/i,
    build: () => ({
      composition: {
        sceneAndFraming:
          'A crisp street-level composition leading the eye past a warm corner storefront into glowing traffic trails along an evening avenue.',
        lightingAndMood:
          'Rich amber interior light contrasting with deep cobalt evening sky, giving the scene lively yet intimate energy.',
        keyFocus:
          'One calm moment inside a busy corner window while the rest of the city moves swiftly outside.',
      },
      dialogue: {
        charactersAndContext:
          'Two old friends, Arman and Kabir, meeting at a corner table after years in different cities.',
        lines:
          'Kabir asks, Has the street changed as much as we have? Arman laughs and says, The buildings grew taller, yet the best conversations still begin right here over warm tea.',
      },
      story: {
        hookAndSetting:
          'Lanterns flickered on along the riverside market as boats unloaded baskets of fruit and spice before dusk.',
        twistOrConflict:
          'A traveling photographer dropped his compass into the crowded lane while rushing to catch the last ferry.',
        ending:
          'A young shopkeeper returned it with a sketch map of the shortcuts, turning a missed boat into the story of the trip.',
      },
      paragraph:
        'A vibrant city street holds a hundred different stories within a single block. Footsteps hurry toward deadlines, shopkeepers greet regulars by name, and warm light from small windows softens the rush of traffic. Looking closely at everyday urban life reminds us that even the busiest places are held together by small acts of courtesy and human connection.',
    }),
  },
];

function buildDynamicCreativePack(topic: string): PackFields {
  const cleanTitle = toSentenceCaseTopic(topic);
  const lower = toLowerTopic(topic);
  const words = lower.split(/\s+/).filter((w) => w.length > 2);
  const anchor = words.slice(0, 3).join(' ') || lower;

  return {
    composition: {
      sceneAndFraming: `A focused foreground-to-horizon frame centered on ${lower}, using clean leading lines and uncluttered space so the eye lands immediately on the subject.`,
      lightingAndMood: `Balanced warm key light paired with soft natural shadow, giving ${cleanTitle} an inviting, grounded, and memorable atmosphere.`,
      keyFocus: `One unmistakable human gesture or detail that captures the true energy of ${anchor} without extra clutter.`,
    },
    dialogue: {
      charactersAndContext: `Two thoughtful observers, Maya and Tariq, sharing a real moment shaped by ${lower}.`,
      lines: `Maya says, Most people walk right past ${lower} without noticing what makes it matter. Tariq nods and replies, Once you slow down and pay attention, it changes how you see the whole day.`,
    },
    story: {
      hookAndSetting: `At the edge of a quiet neighborhood, an ordinary afternoon took a turn the moment everyone faced ${lower} up close.`,
      twistOrConflict: `Instead of sticking to the usual routine, young Zara asked one simple question that challenged what everyone assumed was impossible.`,
      ending: `That single choice sparked a practical change across the community, showing how fresh attention to ${lower} can reshape an entire story.`,
    },
    paragraph: `${cleanTitle} offers a clear lens into how daily choices, observation, and purpose shape the world around us. When we look beyond surface routine, we notice the small details, steady habits, and human connections that give real weight to the subject. Approached with clarity and care, ${lower} becomes more than a passing idea, turning into practical inspiration we can apply right away.`,
  };
}

export function formatCreativePackText(
  fields: PackFields,
): string {
  return [
    '[COMPOSITION]',
    `- Scene & Framing: ${cleanSpeakableClause(fields.composition.sceneAndFraming)}`,
    `- Lighting & Mood: ${cleanSpeakableClause(fields.composition.lightingAndMood)}`,
    `- Key Focus: ${cleanSpeakableClause(fields.composition.keyFocus)}`,
    '',
    '[DIALOGUE]',
    `- Characters & Context: ${cleanSpeakableClause(fields.dialogue.charactersAndContext)}`,
    `- Lines: ${cleanSpeakableClause(fields.dialogue.lines)}`,
    '',
    '[STORY]',
    `- Hook & Setting: ${cleanSpeakableClause(fields.story.hookAndSetting)}`,
    `- Twist / Conflict: ${cleanSpeakableClause(fields.story.twistOrConflict)}`,
    `- Ending: ${cleanSpeakableClause(fields.story.ending)}`,
    '',
    '[PARAGRAPH]',
    cleanSpeakableClause(fields.paragraph),
  ].join('\n');
}

export function formatCreativePackForSpeech(fields: PackFields): string {
  return [
    'Composition.',
    `Scene and framing. ${cleanSpeakableClause(fields.composition.sceneAndFraming)}`,
    `Lighting and mood. ${cleanSpeakableClause(fields.composition.lightingAndMood)}`,
    `Key focus. ${cleanSpeakableClause(fields.composition.keyFocus)}`,
    'Dialogue.',
    `Characters and context. ${cleanSpeakableClause(fields.dialogue.charactersAndContext)}`,
    `Lines. ${cleanSpeakableClause(fields.dialogue.lines)}`,
    'Story.',
    `Hook and setting. ${cleanSpeakableClause(fields.story.hookAndSetting)}`,
    `Twist and conflict. ${cleanSpeakableClause(fields.story.twistOrConflict)}`,
    `Ending. ${cleanSpeakableClause(fields.story.ending)}`,
    'Paragraph.',
    cleanSpeakableClause(fields.paragraph),
  ].join(' ');
}

export function buildCreativePackResult(
  topic: string,
  fields: PackFields,
  source: 'local' | 'ai',
): CreativePackResult {
  const cleanFields: PackFields = {
    composition: {
      sceneAndFraming: cleanSpeakableClause(fields.composition.sceneAndFraming),
      lightingAndMood: cleanSpeakableClause(fields.composition.lightingAndMood),
      keyFocus: cleanSpeakableClause(fields.composition.keyFocus),
    },
    dialogue: {
      charactersAndContext: cleanSpeakableClause(fields.dialogue.charactersAndContext),
      lines: cleanSpeakableClause(fields.dialogue.lines),
    },
    story: {
      hookAndSetting: cleanSpeakableClause(fields.story.hookAndSetting),
      twistOrConflict: cleanSpeakableClause(fields.story.twistOrConflict),
      ending: cleanSpeakableClause(fields.story.ending),
    },
    paragraph: cleanSpeakableClause(fields.paragraph),
  };

  const formattedText = formatCreativePackText(cleanFields);
  const speechText = formatCreativePackForSpeech(cleanFields);
  const wordCount = formattedText.trim().split(/\s+/).filter(Boolean).length;

  return {
    topic: toSentenceCaseTopic(topic),
    ...cleanFields,
    formattedText,
    speechText,
    wordCount,
    source,
  };
}

export function generateLocalCreativePack(topic: string): CreativePackResult {
  const cleanTopic = topic.trim() || 'A Rainy Evening at the Station';
  const matched = CURATED_CREATIVE_PACKS.find((entry) => entry.pattern.test(cleanTopic));
  const fields = matched ? matched.build(cleanTopic) : buildDynamicCreativePack(cleanTopic);
  return buildCreativePackResult(cleanTopic, fields, 'local');
}
