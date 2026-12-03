import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExamQuestion,
  MockExamGradeReport,
  MockExamPaper,
  MorphemeAnalysis,
  PosResult,
  PosToken,
  VerbResult,
} from '../types/studio';

export const REFERENCE_VOICE_SAMPLE_URL =
  '/assets/aistudio/ElevenLabs_2026-12-01T02_25_32_Alex_-_Business_Book_Narrator_pvc_s50_sim75_v4_2d0983c0.mp3';

export interface MinimalVoice {
  name: string;
  lang: string;
  default?: boolean;
}

const PREFERRED_MALE_VOICE_PATTERNS = [
  /\balex\b/i,
  /andrew/i,
  /guy/i,
  /matthew/i,
  /ryan/i,
  /daniel/i,
  /christopher/i,
  /eric/i,
  /david/i,
  /mark/i,
  /james/i,
  /thomas/i,
  /nathan/i,
  /aaron/i,
  /oliver/i,
  /brian/i,
  /google uk english male/i,
  /google us english/i,
  /\bmale\b/i,
];

const FEMALE_VOICE_PATTERNS = [
  /samantha|victoria|karen|moira|tessa|fiona|veena|susan|zira|hazel|aria|jenny|michelle|claire|emma|ava|allison|kate|serena|female/i,
];

/**
 * Computes SpeechSynthesis pitch and rate tuned to Alex (warm, confident,
 * articulate business-book narrator cadence) while respecting the user's slider.
 */
export function computeSpeechSynthesisParams(speechRate: number): {
  pitch: number;
  rate: number;
} {
  const safeSlider = Number.isFinite(speechRate) ? speechRate : 1.0;
  return {
    pitch: 0.94,
    rate: Math.max(0.65, Math.min(1.6, Number((safeSlider * 0.98).toFixed(2)))),
  };
}

/**
 * Selects the closest calm, articulate English narrator voice from browser SpeechSynthesis voices.
 */
export function pickStudioMaleVoice<T extends MinimalVoice>(voices: T[]): T | null {
  if (!voices.length) return null;

  const englishVoices = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
  const pool = englishVoices.length > 0 ? englishVoices : voices;

  for (const pattern of PREFERRED_MALE_VOICE_PATTERNS) {
    const hit = pool.find(
      (v) => pattern.test(v.name) && !FEMALE_VOICE_PATTERNS.some((f) => f.test(v.name)),
    );
    if (hit) return hit;
  }

  const nonFemaleEnglish = pool.find(
    (v) => !FEMALE_VOICE_PATTERNS.some((f) => f.test(v.name)),
  );
  return nonFemaleEnglish ?? pool[0];
}

export function stripSpeechMarkdown(raw: string): string {
  return raw.replace(/\*\*([^*]+)\*\*/g, '$1');
}

export function sanitizeTextForSpeech(raw: string): string {
  return stripSpeechMarkdown(raw)
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\[([A-Za-z0-9\s/_-]+)\]/g, '$1.')
    .replace(/(^|\n)\s*[-*•]\s+/g, '$1')
    .replace(/[`*_#>~]/g, '')
    .replace(/[→↔·•|]/g, ', ')
    .replace(/\be\.g\./gi, 'for example')
    .replace(/\bi\.e\./gi, 'that is')
    .replace(/\betc\./gi, 'and more')
    .replace(/\bvs\.?/gi, 'versus')
    .replace(/\bDr\./g, 'Doctor')
    .replace(/\bMr\./g, 'Mister')
    .replace(/\bMrs\./g, 'Missus')
    .replace(/\bMs\./g, 'Ms')
    .replace(/,\s*,+/g, ',')
    .replace(/\.\s*\.+/g, '.');
}

export function prepareTextForReading(raw: string): string {
  return sanitizeTextForSpeech(raw)
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((line) => (/[.!?:;]$/.test(line) ? line : `${line}.`))
    .join(' ');
}

/**
 * Splits long text into natural sentence chunks so browser SpeechSynthesis
 * never stalls or truncates lengthy compositions, stories, or mock exams.
 */
export function splitTextIntoSpeechChunks(text: string, maxLen = 180): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const sentences = normalized.split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  const pushOversized = (segment: string) => {
    const words = segment.split(/\s+/).filter(Boolean);
    let buf = '';
    for (const word of words) {
      const candidate = buf ? `${buf} ${word}` : word;
      if (candidate.length <= maxLen) {
        buf = candidate;
      } else {
        if (buf) chunks.push(buf);
        buf = word;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      const clauses = sentence.split(/(?<=[,;:])\s+/).filter(Boolean);
      for (const clause of clauses) {
        if (clause.length > maxLen) {
          if (current) {
            chunks.push(current);
            current = '';
          }
          pushOversized(clause);
        } else {
          const candidate = current ? `${current} ${clause}` : clause;
          if (candidate.length <= maxLen) {
            current = candidate;
          } else {
            if (current) chunks.push(current);
            current = clause;
          }
        }
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxLen) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

export function formatMorphemeForSpeech(analysis: MorphemeAnalysis): string {
  const parts: string[] = [
    `Word: ${analysis.cleanWord}.`,
    `Root word: ${analysis.root.text}, ${analysis.root.pos}, meaning ${analysis.root.meaning.en}.`,
  ];

  if (analysis.prefix) {
    parts.push(`Detected prefix: ${analysis.prefix.text}, meaning ${analysis.prefix.meaning.en}.`);
  }
  if (analysis.suffix) {
    parts.push(`Detected suffix: ${analysis.suffix.text}, meaning ${analysis.suffix.meaning.en}.`);
  }
  if (analysis.recommendedPrefixes.length > 0) {
    const list = analysis.recommendedPrefixes
      .slice(0, 5)
      .map((p) => `${p.affix} makes ${p.resultWord}`)
      .join(', ');
    parts.push(`Recommended prefixes: ${list}.`);
  }
  if (analysis.recommendedSuffixes.length > 0) {
    const list = analysis.recommendedSuffixes
      .slice(0, 5)
      .map((s) => `${s.affix} makes ${s.resultWord}`)
      .join(', ');
    parts.push(`Recommended suffixes: ${list}.`);
  }
  if (analysis.combinedForms.length > 0) {
    const list = analysis.combinedForms
      .slice(0, 3)
      .map((c) => c.resultWord)
      .join(', ');
    parts.push(`Combined formations: ${list}.`);
  }

  return parts.join(' ');
}

export function formatPosForSpeech(result: PosResult, activeToken?: PosToken | null): string {
  const breakdown = result.tokens.map((t) => `${t.word} is a ${t.pos}`).join(', ');
  const parts: string[] = [
    `Sentence: ${result.input}.`,
    `Parts of speech breakdown: ${breakdown}.`,
  ];
  if (activeToken) {
    parts.push(
      `Selected word: ${activeToken.word}, ${activeToken.pos}. ${activeToken.roleInSentence.en}.`,
    );
  }
  return parts.join(' ');
}

export function formatPosTokenForSpeech(token: PosToken): string {
  return `${token.word}, part of speech: ${token.pos}. Definition: ${token.definition.en}. Role in sentence: ${token.roleInSentence.en}.`;
}

export function formatVerbForSpeech(result: VerbResult): string {
  const parts: string[] = [
    `Main verb: ${result.extractedVerb}, ${result.forms.isIrregular ? 'irregular verb' : 'regular verb'}.`,
    `V1 Base: ${result.forms.v1}.`,
    `V2 Past: ${result.forms.v2}.`,
    `V3 Past Participle: ${result.forms.v3}.`,
    `V-ing Present Participle: ${result.forms.ving}.`,
    `Third person singular: ${result.forms.vs}.`,
  ];
  if (result.matrix.length > 0) {
    const examples = result.matrix
      .slice(0, 4)
      .map((row) => `${row.tense.en}: ${row.example}`)
      .join(' ');
    parts.push(`Key tense examples: ${examples}`);
  }
  return parts.join(' ');
}

export function formatVerbMatrixForSpeech(result: VerbResult): string {
  const rows = result.matrix.map((row) => `${row.tense.en}: ${row.example}`).join(' ');
  return `Tense matrix for verb ${result.extractedVerb}. ${rows}`;
}

export function formatExamQuestionForSpeech(
  q: ExamQuestion,
  number: number,
  includeAnswer: boolean,
): string {
  const cleanPrompt = stripSpeechMarkdown(q.prompt).trim();
  const parts: string[] = [`Question ${number}. ${q.instruction} ${cleanPrompt}.`];

  if (q.type === 'mcq' && q.options && q.options.length > 0) {
    const opts = q.options
      .map((opt, idx) => `Option ${String.fromCharCode(65 + idx)}: ${opt}`)
      .join('. ');
    parts.push(`${opts}.`);
  }

  if (includeAnswer) {
    parts.push(`Answer: ${q.answer}. ${q.explanation.en}`);
  }

  return parts.join(' ');
}

export function formatMockExamForSpeech(
  paper: MockExamPaper,
  visibleQuestions: Array<{ q: ExamQuestion; idx: number }>,
  includeAnswers: boolean,
  report?: MockExamGradeReport | null,
): string {
  const parts: string[] = [
    `${paper.title}. ${paper.difficulty}. ${visibleQuestions.length} questions.`,
  ];

  if (report) {
    parts.push(
      `Your score is ${report.earnedMarks} out of ${report.totalMarks}, ${report.percentage} percent, Grade ${report.letterGrade}, ${report.rank.rankTitle}.`,
    );
  }

  for (const { q, idx } of visibleQuestions) {
    parts.push(formatExamQuestionForSpeech(q, idx + 1, includeAnswers));
  }

  return parts.join(' ');
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

// Shared cache & singleton active-speech controller so only one voice speaks at a time across modules
const TTS_CACHE_VERSION = 'alex-v4:';
const ttsBlobUrlCache = new Map<string, string>();
let activeStopHandler: (() => void) | null = null;

function base64ToWavObjectUrl(base64: string, mimeType: string): string {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function cacheTtsUrl(cacheKey: string, url: string) {
  if (ttsBlobUrlCache.size >= 30) {
    const oldestKey = ttsBlobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldUrl = ttsBlobUrlCache.get(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      ttsBlobUrlCache.delete(oldestKey);
    }
  }
  ttsBlobUrlCache.set(cacheKey, url);
}

export function stopAllStudioSpeech() {
  if (activeStopHandler) {
    activeStopHandler();
    activeStopHandler = null;
  }
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function useStudioSpeaker(speechRate: number) {
  const [speaking, setSpeaking] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const sessionRef = useRef(0);
  const speechRateRef = useRef(speechRate);
  const isMountedRef = useRef(true);
  const synthSupported = isSpeechSynthesisSupported();
  const supported = typeof window !== 'undefined' || synthSupported;

  useEffect(() => {
    speechRateRef.current = speechRate;
    if (audioRef.current) {
      audioRef.current.playbackRate = speechRate;
    }
  }, [speechRate]);

  useEffect(() => {
    if (!synthSupported) return;
    const synth = window.speechSynthesis;
    const syncVoices = () => {
      try {
        voicesRef.current = synth.getVoices();
      } catch {
        voicesRef.current = [];
      }
    };
    syncVoices();
    synth.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, [synthSupported]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    activeUtteranceRef.current = null;

    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }

    if (isSpeechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }

    if (isMountedRef.current) {
      setLoadingAudio(false);
      setSpeaking(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (activeStopHandler === stop) {
        activeStopHandler = null;
      }
      stop();
    };
  }, [stop]);

  const playUrl = useCallback(
    (url: string, sessionId: number) => {
      if (!isMountedRef.current || sessionRef.current !== sessionId) return;

      const audio = new Audio(url);
      audio.playbackRate = speechRateRef.current;
      audioRef.current = audio;
      activeStopHandler = stop;

      audio.onended = () => {
        if (activeStopHandler === stop) activeStopHandler = null;
        audioRef.current = null;
        if (isMountedRef.current) setSpeaking(false);
      };

      audio.onerror = () => {
        if (activeStopHandler === stop) activeStopHandler = null;
        audioRef.current = null;
        if (isMountedRef.current) setSpeaking(false);
      };

      if (isMountedRef.current) {
        setLoadingAudio(false);
        setSpeaking(true);
      }

      audio.play().catch(() => {
        if (activeStopHandler === stop) activeStopHandler = null;
        if (isMountedRef.current) setSpeaking(false);
      });
    },
    [stop],
  );

  const speakWithSpeechSynthesis = useCallback(
    (cleanText: string, sessionId: number) => {
      if (!isMountedRef.current || sessionRef.current !== sessionId) {
        return;
      }

      if (!isSpeechSynthesisSupported()) {
        if (activeStopHandler === stop) activeStopHandler = null;
        setLoadingAudio(false);
        setSpeaking(false);
        return;
      }

      const chunks = splitTextIntoSpeechChunks(cleanText, 180);
      if (chunks.length === 0) {
        if (activeStopHandler === stop) activeStopHandler = null;
        setLoadingAudio(false);
        setSpeaking(false);
        return;
      }

      window.speechSynthesis.cancel();
      activeStopHandler = stop;
      setLoadingAudio(false);
      setSpeaking(true);

      const availableVoices =
        voicesRef.current.length > 0 ? voicesRef.current : window.speechSynthesis.getVoices();
      const selectedVoice = pickStudioMaleVoice(availableVoices);

      const speakChunk = (chunkIndex: number) => {
        if (!isMountedRef.current || sessionRef.current !== sessionId) {
          return;
        }

        if (chunkIndex >= chunks.length) {
          activeUtteranceRef.current = null;
          if (activeStopHandler === stop) activeStopHandler = null;
          if (isMountedRef.current) setSpeaking(false);
          return;
        }

        const utter = new SpeechSynthesisUtterance(chunks[chunkIndex]);
        const voiceParams = computeSpeechSynthesisParams(speechRateRef.current);
        utter.lang = 'en-US';
        utter.pitch = voiceParams.pitch;
        utter.rate = voiceParams.rate;
        if (selectedVoice) {
          utter.voice = selectedVoice;
        }

        utter.onend = () => {
          if (sessionRef.current === sessionId) {
            speakChunk(chunkIndex + 1);
          }
        };

        utter.onerror = () => {
          if (sessionRef.current === sessionId) {
            activeUtteranceRef.current = null;
            if (activeStopHandler === stop) activeStopHandler = null;
            if (isMountedRef.current) setSpeaking(false);
          }
        };

        activeUtteranceRef.current = utter;
        window.speechSynthesis.speak(utter);
      };

      speakChunk(0);
    },
    [stop],
  );

  const speak = useCallback(
    async (rawText: string) => {
      const cleanText = prepareTextForReading(rawText);
      if (!cleanText) return;

      if (activeStopHandler && activeStopHandler !== stop) {
        activeStopHandler();
      }

      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current = null;
      }
      if (isSpeechSynthesisSupported()) {
        window.speechSynthesis.cancel();
      }

      const sessionId = ++sessionRef.current;
      activeStopHandler = stop;

      const cacheKey = `${TTS_CACHE_VERSION}${cleanText}`;
      const cachedUrl = ttsBlobUrlCache.get(cacheKey);
      if (cachedUrl) {
        playUrl(cachedUrl, sessionId);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      if (isMountedRef.current) {
        setLoadingAudio(true);
        setSpeaking(false);
      }

      try {
        const resp = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: cleanText }),
          signal: controller.signal,
        });

        if (controller.signal.aborted || sessionRef.current !== sessionId) {
          return;
        }

        if (resp.ok) {
          const json = await resp.json();
          if (json?.audioBase64 && sessionRef.current === sessionId) {
            const url = base64ToWavObjectUrl(json.audioBase64, json.mimeType || 'audio/wav');
            cacheTtsUrl(cacheKey, url);
            playUrl(url, sessionId);
            return;
          }
        }

        speakWithSpeechSynthesis(cleanText, sessionId);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        speakWithSpeechSynthesis(cleanText, sessionId);
      }
    },
    [playUrl, speakWithSpeechSynthesis, stop],
  );

  const toggleSpeak = useCallback(
    (rawText: string) => {
      if (speaking || loadingAudio) {
        if (activeStopHandler === stop) activeStopHandler = null;
        stop();
        return;
      }
      void speak(rawText);
    },
    [loadingAudio, speak, speaking, stop],
  );

  const toggleSampleVoice = useCallback(() => {
    if (speaking || loadingAudio) {
      if (activeStopHandler === stop) activeStopHandler = null;
      stop();
      return;
    }

    if (activeStopHandler && activeStopHandler !== stop) {
      activeStopHandler();
    }

    const audio = new Audio(REFERENCE_VOICE_SAMPLE_URL);
    audio.playbackRate = speechRateRef.current;
    audioRef.current = audio;
    activeStopHandler = stop;

    audio.onended = () => {
      if (activeStopHandler === stop) activeStopHandler = null;
      audioRef.current = null;
      if (isMountedRef.current) setSpeaking(false);
    };

    audio.onerror = () => {
      if (activeStopHandler === stop) activeStopHandler = null;
      audioRef.current = null;
      if (isMountedRef.current) setSpeaking(false);
    };

    if (isMountedRef.current) {
      setLoadingAudio(false);
      setSpeaking(true);
    }

    audio.play().catch(() => {
      if (activeStopHandler === stop) activeStopHandler = null;
      if (isMountedRef.current) setSpeaking(false);
    });
  }, [loadingAudio, speaking, stop]);

  return {
    speaking,
    loadingAudio,
    supported,
    speak,
    toggleSpeak,
    toggleSampleVoice,
    stopSpeaking: stop,
  };
}
