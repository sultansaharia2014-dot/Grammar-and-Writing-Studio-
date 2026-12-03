import { useState, useEffect, useMemo, useRef, type ChangeEvent } from 'react';
import {
  ClipboardCheck,
  Sparkles,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
  FileDown,
  RotateCcw,
  Clock,
  Bookmark,
  BookmarkCheck,
  Award,
  Check,
  Camera,
  Upload,
  Trophy,
  Loader2,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  ExamDifficulty,
  ExamFormat,
  ExamQuestion,
  GrammarExamTopic,
  LanguageMode,
  MockExamGradeReport,
  MockExamPaper,
} from '../../types/studio';
import { MODULE_META, UI_COPY } from '../../i18n/labels';
import {
  ALL_GRAMMAR_TOPICS,
  GRAMMAR_TOPIC_META,
  formatQuestionForMode,
  generateLocalMockExam,
  gradeMockExam,
} from '../../engine/mockExam';
import { downloadMockExamPdf } from '../../utils/pdfExport';
import {
  formatExamQuestionForSpeech,
  formatMockExamForSpeech,
  useStudioSpeaker,
} from '../../utils/studioSpeech';
import { StylusPenLoader } from '../StylusPenLoader';
import { ReadAloudButton } from '../ReadAloudButton';

const DIFFICULTIES: ExamDifficulty[] = ['Junior', 'SSC Standard', 'HSC Advanced'];
const QUESTION_COUNTS = [5, 10, 15, 20, 30, 50];
const EXAM_FORMATS: Array<{ value: ExamFormat; en: string; bn: string }> = [
  { value: 'mixed', en: 'Mixed', bn: 'মিশ্র' },
  { value: 'mcq', en: 'MCQ Only', bn: 'শুধু MCQ' },
  { value: 'written', en: 'Written', bn: 'লিখিত' },
];
const TIMER_OPTIONS = [
  { label: 'Untimed', minutes: 0 },
  { label: '5 min', minutes: 5 },
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
];
const PART_SIZE = 15;

interface MockExamModuleProps {
  titleInput: string;
  onTitleChange: (val: string) => void;
  lang: LanguageMode;
  speechRate: number;
  onSaveHistory: (input: string, output: string, meta: string) => void;
}

function renderFormattedPrompt(prompt: string) {
  const parts = prompt.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <span
          key={idx}
          className="inline-block rounded-md bg-[#FFF3E0] px-1.5 py-0.5 font-extrabold text-[#B86228] underline decoration-[#F4A261] decoration-2 underline-offset-2"
        >
          {part.slice(2, -2)}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function formatTimerClock(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function compressImageForUpload(file: File): Promise<{
  base64: string;
  mimeType: string;
  previewUrl: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the selected image file.'));
      image.src = objectUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not prepare image canvas.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    return {
      base64,
      mimeType: 'image/jpeg',
      previewUrl: dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function MockExamModule({
  titleInput,
  onTitleChange,
  lang,
  speechRate,
  onSaveHistory,
}: MockExamModuleProps) {
  const meta = MODULE_META.exam;
  const paperSpeaker = useStudioSpeaker(speechRate);
  const questionSpeaker = useStudioSpeaker(speechRate);
  const [speakingQuestionId, setSpeakingQuestionId] = useState<string | null>(null);

  const [selectedTopics, setSelectedTopics] = useState<GrammarExamTopic[]>([
    ...ALL_GRAMMAR_TOPICS,
  ]);
  const [difficulty, setDifficulty] = useState<ExamDifficulty>('SSC Standard');
  const [examFormat, setExamFormat] = useState<ExamFormat>('mcq');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [customCountText, setCustomCountText] = useState<string>('10');
  const [durationMinutes, setDurationMinutes] = useState<number>(0);

  const [paper, setPaper] = useState<MockExamPaper>(() =>
    generateLocalMockExam({
      title: titleInput || 'SSC Grammar Section Model Test',
      topics: [...ALL_GRAMMAR_TOPICS],
      difficulty: 'SSC Standard',
      count: 10,
      format: 'mcq',
      durationMinutes: 0,
      shuffle: false,
    }),
  );

  const [activePartIndex, setActivePartIndex] = useState<number>(-1); // -1 means All
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [report, setReport] = useState<MockExamGradeReport | null>(null);
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [loadingAi, setLoadingAi] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [savedFlag, setSavedFlag] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<'paper' | 'key' | null>(null);

  // Handwritten Answer Sheet states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scoreCardRef = useRef<HTMLDivElement | null>(null);
  const [sheetFileName, setSheetFileName] = useState<string>('');
  const [sheetPreviewUrl, setSheetPreviewUrl] = useState<string>('');
  const [sheetBase64, setSheetBase64] = useState<string>('');
  const [sheetMimeType, setSheetMimeType] = useState<string>('image/jpeg');
  const [evaluatingSheet, setEvaluatingSheet] = useState<boolean>(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  useEffect(() => {
    if (report && scoreCardRef.current) {
      scoreCardRef.current.scrollIntoView({ behavior: 'instant', block: 'center' });
    }
  }, [report]);

  useEffect(() => {
    if (!paper.durationMinutes || paper.durationMinutes <= 0 || report) {
      setSecondsLeft(0);
      return;
    }
    setSecondsLeft(paper.durationMinutes * 60);
  }, [paper.id, paper.durationMinutes, report]);

  useEffect(() => {
    if (secondsLeft <= 0 || report || !paper.durationMinutes) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft, report, paper.durationMinutes]);

  const answeredCount = useMemo(
    () =>
      paper.questions.filter((q) => (userAnswers[q.id] || '').trim().length > 0)
        .length,
    [paper.questions, userAnswers],
  );

  const parts = useMemo(() => {
    if (paper.questions.length < 20) return [];
    const chunks: Array<{ index: number; start: number; end: number; label: string }> = [];
    for (let start = 0, partIdx = 0; start < paper.questions.length; start += PART_SIZE, partIdx++) {
      const end = Math.min(paper.questions.length, start + PART_SIZE);
      chunks.push({
        index: partIdx,
        start,
        end,
        label: `Part ${partIdx + 1} (${start + 1}–${end})`,
      });
    }
    return chunks;
  }, [paper.questions.length]);

  const visibleQuestionEntries = useMemo(() => {
    const mapped = paper.questions.map((q, idx) => ({ q, idx }));
    if (parts.length === 0 || activePartIndex < 0 || activePartIndex >= parts.length) {
      return mapped;
    }
    const activePart = parts[activePartIndex];
    return mapped.slice(activePart.start, activePart.end);
  }, [paper.questions, parts, activePartIndex]);

  function buildPaperWithConfig(overrides?: {
    topics?: GrammarExamTopic[];
    difficulty?: ExamDifficulty;
    count?: number;
    format?: ExamFormat;
    durationMinutes?: number;
    shuffle?: boolean;
  }) {
    const nextTopics = overrides?.topics ?? selectedTopics;
    const nextDifficulty = overrides?.difficulty ?? difficulty;
    const nextCount = overrides?.count ?? questionCount;
    const nextFormat = overrides?.format ?? examFormat;
    const nextDuration = overrides?.durationMinutes ?? durationMinutes;

    const nextPaper = generateLocalMockExam({
      title:
        titleInput.trim() ||
        `${nextDifficulty} ${nextFormat === 'mcq' ? 'MCQ ' : nextFormat === 'written' ? 'Written ' : ''}Grammar Mock Exam`,
      topics: nextTopics,
      difficulty: nextDifficulty,
      count: nextCount,
      format: nextFormat,
      durationMinutes: nextDuration,
      shuffle: overrides?.shuffle ?? true,
    });
    setPaper(nextPaper);
    setActivePartIndex(-1);
    setUserAnswers({});
    setReport(null);
    setShowAnswerKey(false);
    setSavedFlag(false);
    setSheetError(null);
  }

  function toggleTopic(topic: GrammarExamTopic) {
    const nextTopics = selectedTopics.includes(topic)
      ? selectedTopics.length === 1
        ? selectedTopics
        : selectedTopics.filter((t) => t !== topic)
      : [...selectedTopics, topic];

    if (nextTopics === selectedTopics) return;
    setSelectedTopics(nextTopics);
    buildPaperWithConfig({ topics: nextTopics, shuffle: false });
  }

  function handleSelectDifficulty(lvl: ExamDifficulty) {
    setDifficulty(lvl);
    buildPaperWithConfig({ difficulty: lvl, shuffle: false });
  }

  function handleSelectFormat(fmt: ExamFormat) {
    setExamFormat(fmt);
    buildPaperWithConfig({ format: fmt, shuffle: false });
  }

  function handleSelectQuestionCount(cnt: number) {
    const clamped = Math.max(3, Math.min(100, Math.round(cnt)));
    setQuestionCount(clamped);
    setCustomCountText(String(clamped));
    buildPaperWithConfig({ count: clamped, shuffle: false });
  }

  function handleCustomCountChange(raw: string) {
    setCustomCountText(raw);
    const match = raw.match(/\d+/);
    if (!match) return;
    const parsed = parseInt(match[0], 10);
    if (!Number.isFinite(parsed) || parsed < 3) return;
    const clamped = Math.min(100, parsed);
    setQuestionCount(clamped);
    buildPaperWithConfig({ count: clamped, shuffle: false });
  }

  function handleSelectTimer(minutes: number) {
    setDurationMinutes(minutes);
    setPaper((prev) => ({ ...prev, durationMinutes: minutes }));
  }

  function handleBuildLocalExam(shuffle = true) {
    buildPaperWithConfig({ shuffle });
  }

  async function handleGenerateAiExam() {
    setLoadingAi(true);
    setSavedFlag(false);
    setSheetError(null);
    const startedAt = performance.now();

    const finishWithMinimumAnimation = async () => {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const minWaitMs = prefersReducedMotion ? 0 : 1800;
      const elapsed = performance.now() - startedAt;
      if (elapsed < minWaitMs) {
        await new Promise((r) => setTimeout(r, minWaitMs - elapsed));
      }
    };

    try {
      const resp = await fetch('/api/ai/exam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title:
            titleInput.trim() ||
            `${difficulty} ${examFormat === 'mcq' ? 'MCQ ' : ''}Grammar Mock Exam`,
          topics: selectedTopics,
          difficulty,
          count: Math.min(50, questionCount),
          format: examFormat,
          bilingual: lang === 'bn',
        }),
      });
      const json = await resp.json();
      await finishWithMinimumAnimation();

      if (resp.ok && Array.isArray(json?.data?.questions) && json.data.questions.length > 0) {
        const mappedQuestions: ExamQuestion[] = json.data.questions
          .slice(0, questionCount)
          .map((item: Record<string, unknown>, idx: number) => {
            const rawTopic = String(item.topic || selectedTopics[idx % selectedTopics.length]);
            const topic: GrammarExamTopic = ALL_GRAMMAR_TOPICS.includes(
              rawTopic as GrammarExamTopic,
            )
              ? (rawTopic as GrammarExamTopic)
              : selectedTopics[idx % selectedTopics.length];
            const options = Array.isArray(item.options)
              ? item.options.map((o) => String(o)).filter(Boolean)
              : undefined;
            const qType: 'text' | 'mcq' =
              String(item.type) === 'mcq' && options && options.length >= 2 ? 'mcq' : 'text';

            const baseQ: ExamQuestion = {
              id: `ai-q-${Date.now().toString(36)}-${idx}`,
              topic,
              difficulty,
              type: qType,
              instruction: String(item.instruction || 'Answer the grammar question:'),
              prompt: String(item.prompt || ''),
              options,
              answer: String(item.answer || ''),
              acceptableAnswers: Array.isArray(item.acceptableAnswers)
                ? item.acceptableAnswers.map((a) => String(a)).filter(Boolean)
                : undefined,
              marks: 1,
              explanation: {
                en: String(item.explanationEn || 'Review standard grammar transformation rules.'),
                bn: String(
                  item.explanationBn ||
                    item.explanationEn ||
                    'সঠিক ব্যাকরণগত নিয়ম অনুযায়ী উত্তরটি যাচাই করুন।',
                ),
              },
            };

            return formatQuestionForMode(baseQ, examFormat, true);
          });

        // Guarantee exact requested questionCount even if Gemini returns fewer items
        if (mappedQuestions.length < questionCount) {
          const seenPrompts = new Set(
            mappedQuestions.map((q) => q.prompt.trim().toLowerCase()),
          );
          const supplemental = generateLocalMockExam({
            title: titleInput.trim() || `${difficulty} Grammar Section Mock Exam`,
            topics: selectedTopics,
            difficulty,
            count: questionCount + 5,
            format: examFormat,
            durationMinutes,
            shuffle: true,
          }).questions;

          for (const q of supplemental) {
            if (mappedQuestions.length >= questionCount) break;
            const key = q.prompt.trim().toLowerCase();
            if (!seenPrompts.has(key)) {
              seenPrompts.add(key);
              mappedQuestions.push(q);
            }
          }
        }

        setPaper({
          id: `exam-ai-${Date.now().toString(36)}`,
          title:
            String(json.data.title || '').trim() ||
            titleInput.trim() ||
            `${difficulty} Grammar Section Mock Exam`,
          difficulty,
          format: examFormat,
          topics: selectedTopics,
          totalMarks: mappedQuestions.reduce((sum, q) => sum + q.marks, 0),
          durationMinutes,
          questions: mappedQuestions,
          source: 'ai',
        });
        setActivePartIndex(-1);
        setUserAnswers({});
        setReport(null);
        setShowAnswerKey(false);
      } else {
        handleBuildLocalExam(true);
      }
    } catch {
      await finishWithMinimumAnimation();
      handleBuildLocalExam(true);
    } finally {
      setLoadingAi(false);
    }
  }

  function handleSubmitExam() {
    const graded = gradeMockExam(paper, userAnswers);
    setReport(graded);
    setShowAnswerKey(true);
  }

  function handleResetAttempt() {
    setUserAnswers({});
    setReport(null);
    setShowAnswerKey(false);
    setSavedFlag(false);
    setSheetError(null);
    if (paper.durationMinutes > 0) {
      setSecondsLeft(paper.durationMinutes * 60);
    }
  }

  function handleDownloadExam(includeAnswers: boolean) {
    downloadMockExamPdf(paper, includeAnswers);
    setPdfNotice(includeAnswers ? 'key' : 'paper');
    window.setTimeout(() => setPdfNotice(null), 2000);
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSheetError(null);
    try {
      const compressed = await compressImageForUpload(file);
      setSheetFileName(file.name);
      setSheetPreviewUrl(compressed.previewUrl);
      setSheetBase64(compressed.base64);
      setSheetMimeType(compressed.mimeType);
    } catch (err) {
      setSheetError(
        err instanceof Error
          ? err.message
          : 'Could not read the selected image. Please try a JPG or PNG photo.',
      );
    }
  }

  function handleClearSheet() {
    setSheetFileName('');
    setSheetPreviewUrl('');
    setSheetBase64('');
    setSheetError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleEvaluateHandwriting() {
    if (!sheetBase64) {
      setSheetError('Please select or capture a clear photo of your handwritten answers first.');
      return;
    }

    setEvaluatingSheet(true);
    setSheetError(null);

    try {
      const resp = await fetch('/api/ai/evaluate-handwriting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: sheetBase64,
          mimeType: sheetMimeType,
          bilingual: lang === 'bn',
          questions: paper.questions.map((q, idx) => ({
            number: idx + 1,
            id: q.id,
            topic: q.topic,
            type: q.type,
            instruction: q.instruction,
            prompt: q.prompt,
            options: q.options,
            answer: q.answer,
            acceptableAnswers: q.acceptableAnswers,
          })),
        }),
      });

      const json = await resp.json();
      if (!resp.ok || !json?.data) {
        setSheetError(
          json?.message ||
            'Handwriting evaluation requires a configured Gemini API key on the server.',
        );
        return;
      }

      const evaluations: Array<{
        questionNumber: number;
        recognizedAnswer?: string;
        isCorrect?: boolean;
        feedbackEn?: string;
        feedbackBn?: string;
      }> = Array.isArray(json.data.evaluations) ? json.data.evaluations : [];

      const nextAnswers: Record<string, string> = { ...userAnswers };
      const feedbackByQuestionId: Record<string, { en: string; bn: string }> = {};
      const overrideCorrectByQuestionId: Record<string, boolean> = {};

      for (const ev of evaluations) {
        const qIndex = Number(ev.questionNumber) - 1;
        if (qIndex >= 0 && qIndex < paper.questions.length) {
          const targetQ = paper.questions[qIndex];
          const recognized = String(ev.recognizedAnswer ?? '').trim();
          if (recognized) {
            nextAnswers[targetQ.id] = recognized;
          }
          if (typeof ev.isCorrect === 'boolean') {
            overrideCorrectByQuestionId[targetQ.id] = ev.isCorrect;
          }
          if (ev.feedbackEn || ev.feedbackBn) {
            feedbackByQuestionId[targetQ.id] = {
              en: String(ev.feedbackEn || ''),
              bn: String(ev.feedbackBn || ev.feedbackEn || ''),
            };
          }
        }
      }

      setUserAnswers(nextAnswers);
      const graded = gradeMockExam(paper, nextAnswers, {
        evaluationMode: 'handwritten',
        handwritingSummary: String(
          json.data.handwritingSummary || 'Handwritten answer sheet evaluated.',
        ),
        feedbackByQuestionId,
        overrideCorrectByQuestionId,
      });
      setReport(graded);
      setShowAnswerKey(true);
      setActivePartIndex(-1);
    } catch {
      setSheetError('Network error while uploading the handwritten answer sheet.');
    } finally {
      setEvaluatingSheet(false);
    }
  }

  return (
    <div className="space-y-4 lg:space-y-5 min-w-0">
      {/* Builder Configuration Panel */}
      <section className="glass-panel p-3.5 sm:p-4 lg:p-6 space-y-4 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl lg:text-2xl font-extrabold text-[#362419] tracking-tight">
              {lang === 'bn' ? meta.title.bn : meta.title.en}
            </h2>
            <p className="text-xs lg:text-sm text-[#7A6252] mt-0.5">
              {lang === 'bn' ? meta.subtitle.bn : meta.subtitle.en}
            </p>
          </div>
        </div>

        {/* Exam Title + Quick Templates */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#7A6252]">
              {lang === 'bn' ? 'Presets · নমুনা শিরোনাম:' : 'Quick Titles:'}
            </span>
            {meta.examples.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => onTitleChange(ex)}
                className={`bubbly-btn rounded-full px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                  titleInput === ex
                    ? 'bg-[#FFF3E0] text-[#B86228] border-[#F4A261]'
                    : 'bg-white/75 text-[#7A6252] hover:bg-white border-white'
                }`}
              >
                {ex}
              </button>
            ))}
          </div>

          <input
            type="text"
            aria-label="Mock exam title"
            value={titleInput}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder={lang === 'bn' ? meta.placeholder.bn : meta.placeholder.en}
            className="cream-well w-full px-3.5 py-2 text-xs sm:text-sm font-bold text-[#362419] focus:outline-none"
          />
        </div>

        {/* Grammar Sections & Parameters */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 min-w-0">
          {/* Grammar Topics Multi-Select */}
          <div className="lg:col-span-5 space-y-2 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] lg:text-[11px] font-extrabold uppercase tracking-wider text-[#7A6252]">
                Grammar Sections · বিষয় ({selectedTopics.length}/5)
              </span>
              <button
                type="button"
                onClick={() => {
                  const all = [...ALL_GRAMMAR_TOPICS];
                  setSelectedTopics(all);
                  buildPaperWithConfig({ topics: all, shuffle: false });
                }}
                className="text-[11px] font-bold text-[#B86228] hover:underline cursor-pointer"
              >
                Select All
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_GRAMMAR_TOPICS.map((topic) => {
                const active = selectedTopics.includes(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTopic(topic)}
                    className={`bubbly-btn inline-flex items-center gap-1 rounded-full px-2.5 lg:px-3 py-1 lg:py-1.5 text-[11px] lg:text-xs font-bold border cursor-pointer ${
                      active
                        ? 'caramel-gloss text-white border-transparent'
                        : 'bg-white/75 text-[#7A6252] hover:text-[#362419] border-white'
                    }`}
                  >
                    {active && <Check className="h-3 w-3 shrink-0" />}
                    <span>
                      {lang === 'bn'
                        ? GRAMMAR_TOPIC_META[topic].bn
                        : GRAMMAR_TOPIC_META[topic].en}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Format, Difficulty, Question Count, Timer */}
          <div className="lg:col-span-7 flex flex-wrap items-start gap-3.5 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <span className="block text-[10px] lg:text-[11px] font-extrabold uppercase tracking-wider text-[#7A6252]">
                Format · ধরন
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EXAM_FORMATS.map((fmt) => (
                  <button
                    key={fmt.value}
                    type="button"
                    data-testid={`exam-format-${fmt.value}`}
                    aria-pressed={examFormat === fmt.value}
                    onClick={() => handleSelectFormat(fmt.value)}
                    className={`bubbly-btn rounded-full px-2.5 py-1 text-[11px] lg:text-xs font-bold border cursor-pointer ${
                      examFormat === fmt.value
                        ? 'caramel-gloss text-white border-transparent'
                        : 'bg-white/75 text-[#7A6252] hover:text-[#362419] border-white'
                    }`}
                  >
                    {lang === 'bn' ? fmt.bn : fmt.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <span className="block text-[10px] lg:text-[11px] font-extrabold uppercase tracking-wider text-[#7A6252]">
                Level · মান
              </span>
              <div className="flex flex-wrap gap-1.5">
                {DIFFICULTIES.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={difficulty === lvl}
                    onClick={() => handleSelectDifficulty(lvl)}
                    className={`bubbly-btn rounded-full px-2.5 py-1 text-[11px] lg:text-xs font-bold border cursor-pointer ${
                      difficulty === lvl
                        ? 'caramel-gloss text-white border-transparent'
                        : 'bg-white/75 text-[#7A6252] hover:text-[#362419] border-white'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 min-w-0 w-full sm:w-auto">
              <span className="block text-[10px] lg:text-[11px] font-extrabold uppercase tracking-wider text-[#7A6252]">
                Questions / Set · প্রশ্ন সংখ্যা (5–100)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {QUESTION_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    data-testid={`exam-count-${cnt}`}
                    aria-pressed={questionCount === cnt}
                    onClick={() => handleSelectQuestionCount(cnt)}
                    className={`bubbly-btn rounded-full px-2.5 py-1 text-[11px] lg:text-xs font-bold border cursor-pointer tabular-nums ${
                      questionCount === cnt
                        ? 'caramel-gloss text-white border-transparent'
                        : 'bg-white/75 text-[#7A6252] hover:text-[#362419] border-white'
                    }`}
                  >
                    {cnt} Qs
                  </button>
                ))}

                <div className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 border border-white shadow-xs">
                  <label
                    htmlFor="exam-custom-count-input"
                    className="text-[11px] font-extrabold text-[#B86228]"
                  >
                    Custom:
                  </label>
                  <input
                    id="exam-custom-count-input"
                    data-testid="exam-custom-count-input"
                    type="text"
                    inputMode="numeric"
                    value={customCountText}
                    onChange={(e) => handleCustomCountChange(e.target.value)}
                    placeholder="30"
                    className="w-10 bg-transparent text-xs font-extrabold text-[#362419] focus:outline-none tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <span className="block text-[10px] lg:text-[11px] font-extrabold uppercase tracking-wider text-[#7A6252]">
                Timer · সময়
              </span>
              <div className="flex flex-wrap gap-1.5">
                {TIMER_OPTIONS.map((opt) => (
                  <button
                    key={opt.minutes}
                    type="button"
                    aria-pressed={durationMinutes === opt.minutes}
                    onClick={() => handleSelectTimer(opt.minutes)}
                    className={`bubbly-btn rounded-full px-2.5 py-1 text-[11px] lg:text-xs font-bold border cursor-pointer tabular-nums ${
                      durationMinutes === opt.minutes
                        ? 'caramel-gloss text-white border-transparent'
                        : 'bg-white/75 text-[#7A6252] hover:text-[#362419] border-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Create Exam Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid="create-mock-exam-btn"
            onClick={() => handleBuildLocalExam(true)}
            disabled={loadingAi}
            className="bubbly-btn inline-flex items-center justify-center gap-1.5 rounded-full bg-white/85 hover:bg-white px-4 py-2 text-xs lg:text-sm font-bold text-[#362419] border border-white cursor-pointer w-full sm:w-auto"
          >
            <ClipboardCheck className="h-4 w-4 text-[#B86228] shrink-0" />
            <span>
              {lang === 'bn' ? 'Create Mock Exam · তৈরি করুন' : 'Create Mock Exam'}
            </span>
          </button>

          <button
            type="button"
            data-testid="generate-ai-exam-btn"
            onClick={handleGenerateAiExam}
            disabled={loadingAi}
            className="bubbly-btn caramel-gloss inline-flex items-center justify-center gap-1.5 rounded-full px-4 lg:px-5 py-2 text-xs lg:text-sm font-bold text-white disabled:opacity-50 cursor-pointer w-full sm:w-auto"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              {loadingAi
                ? 'Creating Exam...'
                : lang === 'bn'
                  ? 'Generate Fresh AI Exam · নতুন প্রশ্ন'
                  : 'Generate Fresh AI Exam'}
            </span>
          </button>
        </div>
      </section>

      {/* Loading State or Exam Paper */}
      {loadingAi ? (
        <StylusPenLoader
          headline={
            lang === 'bn'
              ? 'Preparing Mock Exam · নমুনা প্রশ্নপত্র তৈরি হচ্ছে...'
              : 'Preparing Grammar Mock Exam...'
          }
          subtext={
            lang === 'bn'
              ? 'নির্বাচিত অধ্যায় ও মান অনুযায়ী নতুন প্রশ্ন ও উত্তরপত্র সাজানো হচ্ছে।'
              : 'Composing fresh grammar questions, options, and answer keys for your test.'
          }
          lang={lang}
        />
      ) : (
        <div className="space-y-4 min-w-0">
          <section className="glass-panel p-4 sm:p-5 lg:p-7 space-y-4 min-w-0">
          {/* Paper Masthead + Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#362419]/10">
            <div className="min-w-0">
              <h3
                data-testid="mock-exam-paper-title"
                className="text-lg sm:text-xl lg:text-2xl font-extrabold text-[#362419] break-words"
              >
                {paper.title}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 mt-1.5 text-[11px] lg:text-xs font-bold text-[#7A6252] tabular-nums">
                <span className="rounded-full bg-[#FFF3E0] px-2.5 py-0.5 text-[#B86228]">
                  {paper.difficulty}
                </span>
                <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[#362419] border border-white">
                  {paper.format === 'mcq'
                    ? 'MCQ Set'
                    : paper.format === 'written'
                      ? 'Written Set'
                      : 'Mixed Set'}
                </span>
                <span>{paper.questions.length} questions</span>
                <span aria-hidden="true">·</span>
                <span>Full Marks: {paper.totalMarks}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Answered: {answeredCount}/{paper.questions.length}
                </span>
                {paper.durationMinutes > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                        secondsLeft <= 60 && !report
                          ? 'bg-[#FFE5E5] text-[#C62828]'
                          : 'bg-white/80 text-[#362419]'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {report ? `${paper.durationMinutes} min` : formatTimerClock(secondsLeft)}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 max-w-full">
              <ReadAloudButton
                speaking={paperSpeaker.speaking}
                loading={paperSpeaker.loadingAudio}
                supported={paperSpeaker.supported}
                onClick={() =>
                  paperSpeaker.toggleSpeak(
                    formatMockExamForSpeech(
                      paper,
                      visibleQuestionEntries,
                      Boolean(showAnswerKey || report),
                      report,
                    ),
                  )
                }
                lang={lang}
                testId="exam-read-aloud-btn"
                ariaLabel={
                  paperSpeaker.speaking
                    ? 'Stop reading mock exam aloud'
                    : 'Read aloud mock exam questions'
                }
              />

              <button
                type="button"
                data-testid="toggle-answer-key-btn"
                onClick={() => setShowAnswerKey((prev) => !prev)}
                className="bubbly-btn inline-flex items-center gap-1.5 rounded-full bg-white/80 hover:bg-white px-3 py-1.5 text-[11px] lg:text-xs font-bold text-[#362419] border border-white cursor-pointer"
              >
                {showAnswerKey ? (
                  <EyeOff className="h-3.5 w-3.5 text-[#B86228]" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-[#B86228]" />
                )}
                <span>{showAnswerKey ? 'Hide Answer Key' : 'Show Answer Key'}</span>
              </button>

              <button
                type="button"
                data-testid="download-exam-pdf-btn"
                onClick={() => handleDownloadExam(false)}
                className="bubbly-btn inline-flex items-center gap-1.5 rounded-full bg-white/80 hover:bg-white px-3 py-1.5 text-[11px] lg:text-xs font-bold text-[#362419] border border-white cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5 text-[#B86228]" />
                <span>{pdfNotice === 'paper' ? 'Paper Saved!' : 'Exam PDF'}</span>
              </button>

              <button
                type="button"
                data-testid="download-key-pdf-btn"
                onClick={() => handleDownloadExam(true)}
                className="bubbly-btn inline-flex items-center gap-1.5 rounded-full bg-white/80 hover:bg-white px-3 py-1.5 text-[11px] lg:text-xs font-bold text-[#362419] border border-white cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5 text-[#2E6F40]" />
                <span>{pdfNotice === 'key' ? 'Key Saved!' : 'Answer Key PDF'}</span>
              </button>

              <button
                type="button"
                onClick={handleResetAttempt}
                className="bubbly-btn inline-flex items-center gap-1.5 rounded-full bg-white/80 hover:bg-white px-3 py-1.5 text-[11px] lg:text-xs font-bold text-[#7A6252] border border-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Handwritten Answer Sheet Upload & Paper Grading Panel */}
          <div
            data-testid="handwriting-upload-panel"
            className="cream-well p-3.5 sm:p-4 space-y-3 border border-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[#362419]">
                  <Camera className="h-4 w-4 text-[#B86228] shrink-0" />
                  <span>
                    {lang === 'bn'
                      ? 'Handwritten Answer Sheet Upload · খাতায় লেখা উত্তর মূল্যায়ন ও র‍্যাংক'
                      : 'Handwritten Answer Sheet Upload & Ranking'}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs font-medium text-[#7A6252]">
                  {lang === 'bn'
                    ? 'লম্বা সেটের উত্তর খাতায় শুধু নম্বর (1, 2, 3...) ও উত্তর লিখে ছবি তুলুন — AI ছবি পড়ে স্কোর ও র‍্যাংক দেবে।'
                    : 'Solving on paper? Write numbered answers (1, 2, 3... or A/B/C/D for MCQs), upload a clear photo, and get instant grading & rank.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Upload handwritten answer sheet photo"
                  data-testid="handwriting-file-input"
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  data-testid="handwriting-upload-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={evaluatingSheet}
                  className="bubbly-btn inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#362419] border border-[#E8D8C8] hover:border-[#F4A261] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-[#B86228]" />
                  <span>{sheetPreviewUrl ? 'Change Photo' : 'Upload / Camera Photo'}</span>
                </button>

                {sheetPreviewUrl && (
                  <>
                    <button
                      type="button"
                      data-testid="evaluate-handwriting-btn"
                      onClick={handleEvaluateHandwriting}
                      disabled={evaluatingSheet}
                      className="bubbly-btn caramel-gloss inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                    >
                      {evaluatingSheet ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trophy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {evaluatingSheet ? 'Grading Sheet...' : 'Evaluate Handwritten Sheet'}
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-label="Remove uploaded sheet photo"
                      onClick={handleClearSheet}
                      disabled={evaluatingSheet}
                      className="bubbly-btn inline-flex items-center justify-center rounded-full bg-white/80 p-1.5 text-[#7A6252] hover:text-[#C62828] border border-white cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {sheetPreviewUrl && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white/80 p-2.5 border border-white">
                <img
                  src={sheetPreviewUrl}
                  alt="Uploaded handwritten answer sheet preview"
                  className="h-16 w-24 rounded-lg object-cover border border-[#E8D8C8] shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-xs font-bold text-[#362419] truncate">
                    {sheetFileName || 'handwritten-answers.jpg'}
                  </div>
                  <div className="text-[11px] font-medium text-[#7A6252]">
                    {evaluatingSheet
                      ? 'Reading numbered answers from your photo and calculating score & rank...'
                      : 'Photo ready. Click "Evaluate Handwritten Sheet" to read, grade, and rank your answers.'}
                  </div>
                </div>
              </div>
            )}

            {sheetError && (
              <div
                role="alert"
                data-testid="handwriting-error-alert"
                className="flex items-start gap-2 rounded-xl bg-[#FFF5F5] px-3 py-2 text-xs font-semibold text-[#C62828] border border-[#E57373]/50"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{sheetError}</span>
              </div>
            )}
          </div>

          {/* Score & Rank Report Summary Card */}
          {report && (
            <div
              ref={scoreCardRef}
              data-testid="exam-score-report"
              className="cream-well p-4 lg:p-5 space-y-3 border border-[#F4A261]/50 scroll-mt-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl caramel-gloss text-white shadow-sm shrink-0">
                    <Award className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base sm:text-lg font-extrabold text-[#362419] tabular-nums">
                        Score: {report.earnedMarks} / {report.totalMarks} ({report.percentage}%) · Grade{' '}
                        <span className="text-[#B86228]">{report.letterGrade}</span>
                      </span>
                      <span
                        data-testid="exam-rank-badge"
                        className="inline-flex items-center gap-1 rounded-full bg-[#362419] px-2.5 py-0.5 text-[11px] font-extrabold text-[#FFE6C2]"
                      >
                        <Trophy className="h-3 w-3 text-[#F4A261]" />
                        {report.rank.tierBadge}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#7A6252] mt-0.5">
                      {report.correctCount} correct out of {report.totalCount} questions ·{' '}
                      <span className="font-extrabold text-[#B86228]">
                        {lang === 'bn' ? report.rank.rankTitleBn : report.rank.rankTitle}
                      </span>{' '}
                      ({report.rank.percentile}th percentile · {report.rank.estimatedPosition})
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onSaveHistory(
                      `${paper.title} (${paper.difficulty})`,
                      `Score: ${report.earnedMarks}/${report.totalMarks} (${report.percentage}% · ${report.rank.tierBadge})`,
                      `${paper.questions.length} Qs · ${report.evaluationMode === 'handwritten' ? 'Handwritten Sheet' : 'Grammar Mock Exam'}`,
                    );
                    setSavedFlag(true);
                  }}
                  className={`bubbly-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border border-white cursor-pointer ${
                    savedFlag
                      ? 'bg-[#E8F5E9] text-[#2E6F40]'
                      : 'bg-[#FFF3E0] hover:bg-[#FFE6C2] text-[#B86228]'
                  }`}
                >
                  {savedFlag ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {savedFlag
                      ? lang === 'bn'
                        ? UI_COPY.saved.bn
                        : UI_COPY.saved.en
                      : lang === 'bn'
                        ? UI_COPY.saveHistory.bn
                        : UI_COPY.saveHistory.en}
                  </span>
                </button>
              </div>

              {report.evaluationMode === 'handwritten' && report.handwritingSummary && (
                <div className="rounded-xl bg-white/85 px-3 py-2 text-xs font-semibold text-[#362419] border border-white">
                  <span className="font-extrabold text-[#B86228]">Handwritten Sheet Review: </span>
                  {report.handwritingSummary}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {report.topicBreakdown.map((tb) => (
                  <span
                    key={tb.topic}
                    className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#362419] border border-white tabular-nums"
                  >
                    {GRAMMAR_TOPIC_META[tb.topic].short}: {tb.correct}/{tb.total} ({tb.percentage}%)
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Part / Set Tabs for 20+ Question Papers */}
          {parts.length > 0 && (
            <div
              data-testid="exam-part-tabs"
              className="flex flex-wrap items-center gap-1.5 pt-1"
            >
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#7A6252] mr-1">
                Sets:
              </span>
              <button
                type="button"
                data-testid="exam-part-all"
                aria-pressed={activePartIndex === -1}
                onClick={() => setActivePartIndex(-1)}
                className={`bubbly-btn rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer tabular-nums ${
                  activePartIndex === -1
                    ? 'caramel-gloss text-white border-transparent'
                    : 'bg-white/80 text-[#7A6252] hover:text-[#362419] border-white'
                }`}
              >
                All ({paper.questions.length})
              </button>
              {parts.map((part) => (
                <button
                  key={part.index}
                  type="button"
                  data-testid={`exam-part-${part.index}`}
                  aria-pressed={activePartIndex === part.index}
                  onClick={() => setActivePartIndex(part.index)}
                  className={`bubbly-btn rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer tabular-nums ${
                    activePartIndex === part.index
                      ? 'caramel-gloss text-white border-transparent'
                      : 'bg-white/80 text-[#7A6252] hover:text-[#362419] border-white'
                  }`}
                >
                  {part.label}
                </button>
              ))}
            </div>
          )}
          </section>

          {/* Questions List + Footer in a crisp non-backdrop-filtered warm frosted card for 50+ Q reliability */}
          <section className="rounded-[22px] lg:rounded-[28px] bg-[#FFF9F3]/88 border-[1.5px] border-white/90 shadow-[0_20px_44px_-12px_rgba(72,38,44,0.16)] p-4 sm:p-5 lg:p-7 space-y-4 min-w-0">
          <div className="space-y-3.5">
            {visibleQuestionEntries.map(({ q, idx }) => {
              const gradedItem = report?.results.find((r) => r.questionId === q.id);
              const val = userAnswers[q.id] ?? '';

              return (
                <div
                  key={q.id}
                  data-testid={`exam-question-${idx}`}
                  className={`rounded-2xl p-3.5 sm:p-4 border transition-colors min-w-0 ${
                    gradedItem
                      ? gradedItem.isCorrect
                        ? 'bg-[#F1F8F2]/90 border-[#81C784]/60'
                        : 'bg-[#FFF5F5]/90 border-[#E57373]/60'
                      : 'bg-white/65 border-white/90'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#362419] px-2 text-[11px] font-extrabold text-white tabular-nums">
                        Q{idx + 1}
                      </span>
                      <span className="rounded-full bg-[#FFF3E0] px-2.5 py-0.5 text-[11px] font-bold text-[#B86228]">
                        {GRAMMAR_TOPIC_META[q.topic].short}
                      </span>
                      <span className="text-xs font-bold text-[#7A6252]">
                        {q.instruction}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <ReadAloudButton
                        speaking={questionSpeaker.speaking && speakingQuestionId === q.id}
                        loading={questionSpeaker.loadingAudio && speakingQuestionId === q.id}
                        supported={questionSpeaker.supported}
                        onClick={() => {
                          if (questionSpeaker.speaking && speakingQuestionId === q.id) {
                            questionSpeaker.stopSpeaking();
                            setSpeakingQuestionId(null);
                          } else {
                            setSpeakingQuestionId(q.id);
                            questionSpeaker.speak(
                              formatExamQuestionForSpeech(
                                q,
                                idx + 1,
                                Boolean(showAnswerKey || report),
                              ),
                            );
                          }
                        }}
                        lang={lang}
                        compact
                        testId={`exam-q-read-aloud-${idx}`}
                        ariaLabel={
                          questionSpeaker.speaking && speakingQuestionId === q.id
                            ? `Stop reading question ${idx + 1}`
                            : `Read aloud question ${idx + 1}`
                        }
                      />

                      {gradedItem &&
                        (gradedItem.isCorrect ? (
                          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#2E6F40]">
                            <CheckCircle2 className="h-4 w-4" />
                            Correct (+{gradedItem.earnedMarks})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#C62828]">
                            <XCircle className="h-4 w-4" />
                            Incorrect (0/{gradedItem.maxMarks})
                          </span>
                        ))}
                    </div>
                  </div>

                  <p className="text-sm sm:text-[15px] font-bold text-[#362419] mb-2.5 break-words">
                    {renderFormattedPrompt(q.prompt)}
                  </p>

                  {q.type === 'mcq' && q.options && q.options.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {q.options.map((opt, optIdx) => {
                        const selected =
                          val === opt ||
                          val.trim().toUpperCase() === String.fromCharCode(65 + optIdx);
                        return (
                          <button
                            key={opt}
                            type="button"
                            data-testid={`exam-option-${idx}-${optIdx}`}
                            disabled={Boolean(report)}
                            onClick={() =>
                              setUserAnswers((prev) => ({ ...prev, [q.id]: opt }))
                            }
                            aria-pressed={selected}
                            className={`bubbly-btn rounded-full px-3 py-1.5 text-xs font-bold border cursor-pointer disabled:cursor-default text-left break-words max-w-full ${
                              selected
                                ? 'caramel-gloss text-white border-transparent'
                                : 'bg-white/90 text-[#362419] hover:bg-white border-[#E8D8C8]'
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}. {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      type="text"
                      data-testid={`exam-answer-${idx}`}
                      disabled={Boolean(report)}
                      value={val}
                      onChange={(e) =>
                        setUserAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Type your answer here..."
                      className="cream-well w-full px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#362419] focus:outline-none disabled:opacity-85"
                    />
                  )}

                  {(showAnswerKey || report) && (
                    <div className="mt-2.5 rounded-xl bg-white/80 px-3 py-2 text-xs space-y-1 border border-[#362419]/10">
                      <div className="font-extrabold text-[#2E6F40] break-words">
                        Answer Key: <span className="text-[#362419]">{q.answer}</span>
                      </div>
                      {gradedItem?.feedback?.en && (
                        <p className="text-[#B86228] font-bold break-words">
                          Sheet Feedback:{' '}
                          {lang === 'bn' && gradedItem.feedback.bn
                            ? gradedItem.feedback.bn
                            : gradedItem.feedback.en}
                        </p>
                      )}
                      <p className="text-[#7A6252] font-medium break-words">
                        {lang === 'bn' && q.explanation.bn
                          ? `${q.explanation.en} · ${q.explanation.bn}`
                          : q.explanation.en}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Submit Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#362419]/10">
            <span className="text-xs font-semibold text-[#7A6252] tabular-nums">
              {answeredCount} of {paper.questions.length} answered
            </span>

            {!report ? (
              <button
                type="button"
                data-testid="submit-exam-btn"
                onClick={handleSubmitExam}
                className="bubbly-btn caramel-gloss inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs lg:text-sm font-bold text-white cursor-pointer w-full sm:w-auto"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {lang === 'bn' ? 'Submit & Grade Exam · নম্বর দেখুন' : 'Submit & Grade Exam'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleBuildLocalExam(true)}
                className="bubbly-btn caramel-gloss inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs lg:text-sm font-bold text-white cursor-pointer w-full sm:w-auto"
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>Take Another Mock Exam</span>
              </button>
            )}
          </div>
        </section>
        </div>
      )}
    </div>
  );
}
