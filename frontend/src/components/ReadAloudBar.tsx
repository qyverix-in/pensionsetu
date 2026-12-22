import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, Square, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { speakInstruction, stopSpeaking } from '@/services/speechService';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import type { AppLang } from '@/types';

export function ReadAloudBar({ text, className }: { text: string; className?: string }) {
  const { t, i18n } = useTranslation();
  const { settings, update } = useAccessibility();
  const [speaking, setSpeaking] = useState(false);
  const [fallbackShown, setFallbackShown] = useState(false);

  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;

  useEffect(() => {
    return () => stopSpeaking();
  }, [text, lang]);

  const handleToggle = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setFallbackShown(false);
    const outcome = speakInstruction(text, lang, settings.speechRate, () => setSpeaking(false));
    if (!outcome.supported || !outcome.voiceFound) {
      setFallbackShown(true);
      setSpeaking(false);
    } else {
      setSpeaking(true);
    }
  };

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-mint/70 bg-teal-soft/70 px-3.5 py-2.5 dark:border-mint/25 dark:bg-teal-deep/50">
        <Button
          type="button"
          size="sm"
          variant={speaking ? 'accent' : 'outline'}
          onClick={handleToggle}
          aria-pressed={speaking}
        >
          {speaking ? (
            <>
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              {t('wizard.stopAudio')}
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('wizard.readAloud')}
            </>
          )}
        </Button>

        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-deep dark:text-mint ml-auto">
          <span>{t('wizard.speechSpeed')}:</span>
          <select
            aria-label={t('wizard.speechSpeed')}
            value={settings.speechRate}
            onChange={(e) => update({ speechRate: Number(e.target.value) })}
            className="rounded-lg border border-border bg-paper-sheet px-2 py-1 text-xs font-semibold text-ink dark:bg-[#1B1A18] dark:text-white"
          >
            <option value={0.8}>0.8x</option>
            <option value={0.95}>1.0x</option>
            <option value={1.15}>1.15x</option>
            <option value={1.3}>1.3x</option>
          </select>
        </label>
      </div>

      {fallbackShown && (
        <div
          role="status"
          className="mt-2 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950/50 dark:text-amber-100 dark:border-amber-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('wizard.voiceUnavailable')}</p>
            <p className="mt-1 opacity-90">{text}</p>
          </div>
        </div>
      )}
    </div>
  );
}
