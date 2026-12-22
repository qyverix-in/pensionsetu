import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Volume2, Square, Pause, Play, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { useSpeech } from '@/hooks/useSpeech';
import { canPause, devicePlatform } from '@/services/speechService';
import { cn } from '@/lib/utils';

/** "How to get a voice for this language" for the device in hand. */
export function VoiceInstallHelp({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as 'en' | 'te' | 'hi';
  const name = t(`voice.langName.${lang}`);
  return <p className={className}>{t(`voice.howto.${devicePlatform()}`, { lang: name })}</p>;
}

export function ReadAloudBar({ text, className }: { text: string; className?: string }) {
  const { t, i18n } = useTranslation();
  const { settings, update } = useAccessibility();
  const speech = useSpeech();
  const [noVoice, setNoVoice] = useState(false);

  // A new screen or language: stop reading the old text.
  useEffect(() => {
    setNoVoice(false);
    return () => {
      if (speech.active) speech.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, i18n.language]);

  const start = async () => {
    setNoVoice(false);
    const outcome = await speech.say(text);
    if (!outcome.supported || !outcome.voiceFound) setNoVoice(true);
  };

  const langName = t(`voice.langName.${speech.lang}`);

  return (
    <div className={className} data-no-voice>
      <div className="flex flex-wrap items-center gap-2 rounded-[6px] border border-ink/10 bg-paper-2/60 px-3 py-2.5 dark:border-paper/10 dark:bg-white/5">
        {!speech.active ? (
          <Button type="button" size="sm" variant="outline" onClick={start} data-read-aloud>
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            {t('wizard.readAloud')}
          </Button>
        ) : (
          <>
            {canPause() && (
              speech.paused ? (
                <Button type="button" size="sm" variant="primary" onClick={speech.resume}>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {t('voice.resume')}
                </Button>
              ) : (
                <Button type="button" size="sm" variant="primary" onClick={speech.pause}>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  {t('voice.pause')}
                </Button>
              )
            )}
            <Button type="button" size="sm" variant={canPause() ? 'outline' : 'primary'} onClick={speech.stop}>
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              {t('wizard.stopAudio')}
            </Button>
            {speech.parts > 1 && (
              <span className="font-mono text-xs text-mute dark:text-paper/60" aria-live="off">
                {t('voice.part', { n: speech.part, total: speech.parts })}
              </span>
            )}
          </>
        )}

        <label className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-ink dark:text-paper/85">
          <span>{t('wizard.speechSpeed')}</span>
          <select
            value={settings.speechRate}
            onChange={(e) => update({ speechRate: Number(e.target.value) })}
            className="h-9 rounded-[5px] border border-input bg-paper-sheet px-2 text-xs font-medium text-ink dark:bg-[#1B1A18] dark:text-paper"
          >
            <option value={0.8}>0.8×</option>
            <option value={0.95}>1×</option>
            <option value={1.15}>1.15×</option>
            <option value={1.3}>1.3×</option>
          </select>
        </label>
      </div>

      {noVoice && (
        <div role="status" className={cn('mt-2 flex items-start gap-2 rounded-[6px] border border-doc-note-ink/25 bg-doc-note/60 p-3 text-sm text-[#5C430A] dark:bg-doc-note/10 dark:text-doc-note')}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1.5">
            <p className="font-medium">{t('voice.none', { lang: langName })}</p>
            <VoiceInstallHelp className="text-xs opacity-90" />
            <p className="border-l-2 border-doc-note-ink/30 pl-2 text-[0.95rem] leading-relaxed">{text}</p>
            <Link to="/settings#voice" className="inline-block text-xs font-medium underline underline-offset-4">
              {t('voice.title')}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
