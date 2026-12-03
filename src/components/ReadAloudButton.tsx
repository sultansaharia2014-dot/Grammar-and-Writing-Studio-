import { Volume2, Square, Loader2 } from 'lucide-react';
import { LanguageMode } from '../types/studio';
import { UI_COPY } from '../i18n/labels';

interface ReadAloudButtonProps {
  speaking: boolean;
  loading?: boolean;
  supported?: boolean;
  onClick: () => void;
  lang: LanguageMode;
  compact?: boolean;
  label?: string;
  ariaLabel?: string;
  testId?: string;
}

export function ReadAloudButton({
  speaking,
  loading = false,
  supported = true,
  onClick,
  lang,
  compact = false,
  label,
  ariaLabel,
  testId,
}: ReadAloudButtonProps) {
  const isActive = speaking || loading;
  const idleLabel = label ?? (lang === 'bn' ? UI_COPY.readAloud.bn : UI_COPY.readAloud.en);
  const activeLabel = loading
    ? lang === 'bn'
      ? UI_COPY.loadingVoice.bn
      : UI_COPY.loadingVoice.en
    : lang === 'bn'
      ? UI_COPY.stopListening.bn
      : UI_COPY.stopListening.en;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!supported}
      aria-pressed={isActive}
      aria-label={ariaLabel ?? (isActive ? 'Stop reading aloud' : 'Read aloud')}
      title={!supported ? 'Browser SpeechSynthesis is unavailable in this browser' : undefined}
      data-testid={testId}
      className={`bubbly-btn inline-flex items-center gap-1.5 rounded-full border border-white cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        compact
          ? 'px-2.5 py-1 text-[10px] lg:text-[11px] font-bold'
          : 'px-3 lg:px-3.5 py-1.5 text-[11px] lg:text-xs font-bold'
      } ${
        isActive
          ? 'caramel-gloss text-white'
          : 'bg-white/85 hover:bg-white text-[#362419]'
      }`}
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : speaking ? (
        <Square className="h-3 w-3 shrink-0" />
      ) : (
        <Volume2 className="h-3.5 w-3.5 text-[#B86228] shrink-0" />
      )}
      <span>{isActive ? activeLabel : idleLabel}</span>
    </button>
  );
}
