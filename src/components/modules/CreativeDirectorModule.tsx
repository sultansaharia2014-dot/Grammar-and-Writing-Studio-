import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Clapperboard,
  Copy,
  Sparkles,
} from 'lucide-react';
import { CreativePackResult, LanguageMode } from '../../types/studio';
import { MODULE_META, UI_COPY } from '../../i18n/labels';
import {
  buildCreativePackResult,
  generateLocalCreativePack,
} from '../../engine/creativePack';
import { useStudioSpeaker } from '../../utils/studioSpeech';
import { InputWell } from '../InputWell';
import { ReadAloudButton } from '../ReadAloudButton';
import { StylusPenLoader } from '../StylusPenLoader';

interface CreativeDirectorModuleProps {
  topic: string;
  onTopicChange: (val: string) => void;
  lang: LanguageMode;
  speechRate: number;
  onSaveHistory: (input: string, output: string, meta: string) => void;
}

export function CreativeDirectorModule({
  topic,
  onTopicChange,
  lang,
  speechRate,
  onSaveHistory,
}: CreativeDirectorModuleProps) {
  const [aiOverride, setAiOverride] = useState<CreativePackResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const { speaking, loadingAudio, supported, toggleSpeak } = useStudioSpeaker(speechRate);

  const meta = MODULE_META.creative;

  const localResult = useMemo(() => {
    if (!topic.trim()) return null;
    return generateLocalCreativePack(topic);
  }, [topic]);

  useEffect(() => {
    setAiOverride(null);
    setSavedFlag(false);
  }, [topic]);

  const result = aiOverride ?? localResult;

  async function handleGenerateWithAi() {
    if (!topic.trim()) return;
    setLoading(true);
    setSavedFlag(false);
    try {
      const resp = await fetch('/api/ai/creative-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: topic.trim() }),
      });
      const json = await resp.json();
      if (resp.ok && json?.data?.paragraph && json?.data?.composition) {
        setAiOverride(buildCreativePackResult(topic.trim(), json.data, 'ai'));
      } else {
        setAiOverride(null);
      }
    } catch {
      setAiOverride(null);
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.formattedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleSpeak() {
    if (!result) return;
    toggleSpeak(result.speechText);
  }

  function handleRubberClear() {
    setAiOverride(null);
    setSavedFlag(false);
    onTopicChange('');
  }

  return (
    <div className="space-y-4 lg:space-y-5 min-w-0">
      <div className="glass-panel p-3.5 sm:p-4 lg:p-6 space-y-3.5 lg:space-y-4 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF3E0] px-2.5 py-0.5 text-[11px] font-extrabold text-[#B86228] mb-1">
              <Clapperboard className="h-3 w-3" />
              <span>Creative Director · 4-in-1 Studio</span>
            </div>
            <h2 className="text-lg sm:text-xl lg:text-2xl font-extrabold text-[#362419] tracking-tight">
              {lang === 'bn' ? meta.title.bn : meta.title.en}
            </h2>
            <p className="text-xs lg:text-sm text-[#7A6252] mt-0.5">
              {lang === 'bn' ? meta.subtitle.bn : meta.subtitle.en}
            </p>
          </div>
        </div>

        <InputWell
          value={topic}
          onChange={(val) => {
            setSavedFlag(false);
            onTopicChange(val);
          }}
          placeholder={lang === 'bn' ? meta.placeholder.bn : meta.placeholder.en}
          examples={meta.examples}
          lang={lang}
          autoSolve={true}
          showAutoSolveToggle={false}
          onRubberClear={handleRubberClear}
          rows={2}
          label="All-in-One topic input"
        />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleGenerateWithAi}
            disabled={loading || !topic.trim()}
            data-testid="creative-generate-ai-btn"
            className="bubbly-btn caramel-gloss inline-flex items-center justify-center gap-2 rounded-full px-4 lg:px-5 py-2 lg:py-2.5 text-xs lg:text-sm font-bold text-white disabled:opacity-50 cursor-pointer w-full sm:w-auto"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              {loading
                ? 'Crafting All 4 Sections...'
                : lang === 'bn'
                  ? 'Generate 4-in-1 with AI · তৈরি করুন'
                  : 'Generate 4-in-1 with AI'}
            </span>
          </button>
        </div>
      </div>

      {loading ? (
        <StylusPenLoader
          headline={
            lang === 'bn'
              ? 'Directing Composition, Dialogue, Story & Paragraph...'
              : 'Directing Composition, Dialogue, Story & Paragraph...'
          }
          subtext={
            lang === 'bn'
              ? 'ভয়েস-রেডি ও সাবলীল ৪টি অংশ সাজানো হচ্ছে।'
              : 'Crafting crisp, voice-ready output in one unified package.'
          }
          lang={lang}
        />
      ) : result ? (
        <article
          data-testid="creative-result-card"
          className="glass-panel p-4 sm:p-5 lg:p-7 space-y-4 lg:space-y-5 min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#362419]/10">
            <div className="min-w-0">
              <h3
                data-testid="creative-result-title"
                className="text-lg sm:text-xl lg:text-2xl font-extrabold text-[#362419] break-words"
              >
                {result.topic}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 mt-1 text-[11px] lg:text-xs font-bold text-[#7A6252] tabular-nums">
                <span className="rounded-full bg-[#FFF3E0] px-2.5 py-0.5 text-[#B86228]">
                  4-in-1 Creative Pack
                </span>
                <span>{result.wordCount} words</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#2E6F40]">
                  {result.source === 'ai' ? 'Gemini AI' : 'Instant Voice-Ready'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 max-w-full">
              <ReadAloudButton
                speaking={speaking}
                loading={loadingAudio}
                supported={supported}
                onClick={handleSpeak}
                lang={lang}
                testId="creative-listen-btn"
                ariaLabel={speaking ? 'Stop reading 4-in-1 output aloud' : 'Read aloud 4-in-1 output'}
              />

              <button
                type="button"
                onClick={handleCopy}
                data-testid="creative-copy-btn"
                className="bubbly-btn inline-flex items-center gap-1.5 rounded-full bg-white/80 hover:bg-white px-3 lg:px-3.5 py-1.5 text-[11px] lg:text-xs font-bold text-[#362419] border border-white cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[#2E6F40]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#7A6252]" />
                )}
                <span>
                  {copied
                    ? lang === 'bn'
                      ? UI_COPY.copied.bn
                      : UI_COPY.copied.en
                    : lang === 'bn'
                      ? UI_COPY.copy.bn
                      : UI_COPY.copy.en}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSaveHistory(
                    result.topic,
                    result.formattedText,
                    `All-in-One · ${result.wordCount} words`,
                  );
                  setSavedFlag(true);
                }}
                data-testid="creative-save-btn"
                className={`bubbly-btn inline-flex items-center gap-1.5 rounded-full px-3 lg:px-3.5 py-1.5 text-[11px] lg:text-xs font-bold border border-white cursor-pointer ${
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
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 lg:gap-4" data-testid="creative-sections-grid">
            {/* 1. [COMPOSITION] */}
            <section
              data-testid="creative-section-composition"
              className="cream-well p-4 lg:p-5 space-y-2.5"
            >
              <div className="inline-block rounded-lg bg-[#FFF3E0] px-2.5 py-1 text-xs font-extrabold tracking-wide text-[#B86228]">
                [COMPOSITION]
              </div>
              <ul className="space-y-2 text-sm text-[#362419] leading-relaxed">
                <li>
                  <span className="font-extrabold text-[#362419]">- Scene &amp; Framing: </span>
                  <span className="font-medium text-[#5A4537]">{result.composition.sceneAndFraming}</span>
                </li>
                <li>
                  <span className="font-extrabold text-[#362419]">- Lighting &amp; Mood: </span>
                  <span className="font-medium text-[#5A4537]">{result.composition.lightingAndMood}</span>
                </li>
                <li>
                  <span className="font-extrabold text-[#362419]">- Key Focus: </span>
                  <span className="font-medium text-[#5A4537]">{result.composition.keyFocus}</span>
                </li>
              </ul>
            </section>

            {/* 2. [DIALOGUE] */}
            <section
              data-testid="creative-section-dialogue"
              className="cream-well p-4 lg:p-5 space-y-2.5"
            >
              <div className="inline-block rounded-lg bg-[#FFF3E0] px-2.5 py-1 text-xs font-extrabold tracking-wide text-[#B86228]">
                [DIALOGUE]
              </div>
              <ul className="space-y-2 text-sm text-[#362419] leading-relaxed">
                <li>
                  <span className="font-extrabold text-[#362419]">- Characters &amp; Context: </span>
                  <span className="font-medium text-[#5A4537]">{result.dialogue.charactersAndContext}</span>
                </li>
                <li>
                  <span className="font-extrabold text-[#362419]">- Lines: </span>
                  <span className="font-medium text-[#5A4537]">{result.dialogue.lines}</span>
                </li>
              </ul>
            </section>

            {/* 3. [STORY] */}
            <section
              data-testid="creative-section-story"
              className="cream-well p-4 lg:p-5 space-y-2.5"
            >
              <div className="inline-block rounded-lg bg-[#FFF3E0] px-2.5 py-1 text-xs font-extrabold tracking-wide text-[#B86228]">
                [STORY]
              </div>
              <ul className="space-y-2 text-sm text-[#362419] leading-relaxed">
                <li>
                  <span className="font-extrabold text-[#362419]">- Hook &amp; Setting: </span>
                  <span className="font-medium text-[#5A4537]">{result.story.hookAndSetting}</span>
                </li>
                <li>
                  <span className="font-extrabold text-[#362419]">- Twist / Conflict: </span>
                  <span className="font-medium text-[#5A4537]">{result.story.twistOrConflict}</span>
                </li>
                <li>
                  <span className="font-extrabold text-[#362419]">- Ending: </span>
                  <span className="font-medium text-[#5A4537]">{result.story.ending}</span>
                </li>
              </ul>
            </section>

            {/* 4. [PARAGRAPH] */}
            <section
              data-testid="creative-section-paragraph"
              className="cream-well p-4 lg:p-5 space-y-2.5"
            >
              <div className="inline-block rounded-lg bg-[#FFF3E0] px-2.5 py-1 text-xs font-extrabold tracking-wide text-[#B86228]">
                [PARAGRAPH]
              </div>
              <p className="text-sm text-[#362419] leading-[1.75] font-medium">
                {result.paragraph}
              </p>
            </section>
          </div>
        </article>
      ) : (
        <div className="glass-panel-soft p-6 lg:p-8 text-center text-xs lg:text-sm font-medium text-[#7A6252]">
          {lang === 'bn'
            ? 'যেকোনো বিষয় লিখুন এবং একসাথে Composition, Dialogue, Story ও Paragraph দেখুন।'
            : 'Enter any topic above to generate Composition, Dialogue, Story, and Paragraph together.'}
        </div>
      )}
    </div>
  );
}
