import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2 } from 'lucide-react';
import { Button, Label, SelectInput } from '@/components/ui/primitives';
import { VoiceInstallHelp } from '@/components/ReadAloudBar';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { useSpeech } from '@/hooks/useSpeech';
import {
  isSpeechSupported,
  loadServerVoices,
  loadVoices,
  rankVoices,
  SERVER_PREFIX,
  type RankedVoice,
  type ServerVoiceInfo,
} from '@/services/speechService';

/**
 * Choose who reads PensionSetu aloud in the current language, and hear it. "Automatic"
 * means the PensionSetu server voice where there is one (English, Hindi), otherwise the
 * best voice on this device.
 */
export function VoicePicker({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { settings, update } = useAccessibility();
  const speech = useSpeech();
  const [all, setAll] = useState<SpeechSynthesisVoice[]>([]);
  const [server, setServer] = useState<ServerVoiceInfo | null>(null);

  useEffect(() => {
    let alive = true;
    void loadServerVoices().then((info) => alive && setServer(info));
    if (!isSpeechSupported()) {
      return () => {
        alive = false;
      };
    }
    void loadVoices().then((v) => alive && setAll(v));
    const refresh = () => setAll(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener('voiceschanged', refresh);
    return () => {
      alive = false;
      window.speechSynthesis.removeEventListener('voiceschanged', refresh);
    };
  }, []);

  const ranked: RankedVoice[] = useMemo(() => rankVoices(all, speech.lang), [all, speech.lang]);
  const serverVoices = server?.available ? server.voices[speech.lang] ?? [] : [];
  const langName = t(`voice.langName.${speech.lang}`);
  const chosen = settings.voices?.[speech.lang] ?? '';

  if (!serverVoices.length && !isSpeechSupported()) return null;

  const choose = (uri: string) => {
    const voices = { ...(settings.voices ?? {}) };
    if (uri) voices[speech.lang] = uri;
    else delete voices[speech.lang];
    update({ voices });
  };

  const autoLabel = serverVoices.length
    ? `${t('voice.auto')}${compact ? '' : ` · ${t('voice.server')}`}`
    : `${t('voice.auto')}${ranked[0] && !compact ? ` · ${ranked[0].voice.name}` : ''}`;

  const hasAny = serverVoices.length > 0 || ranked.length > 0;

  return (
    <div id="voice" className="space-y-2">
      <Label htmlFor={`voice-${speech.lang}`} className={compact ? 'text-xs' : undefined}>
        {t('voice.choose', { lang: langName })}
      </Label>
      {hasAny ? (
        <div className="flex flex-wrap items-center gap-2">
          <SelectInput
            id={`voice-${speech.lang}`}
            value={chosen}
            onChange={(e) => choose(e.target.value)}
            className={compact ? 'h-10 text-sm' : 'max-w-md'}
          >
            <option value="">{autoLabel}</option>
            {serverVoices.length > 0 && (
              <optgroup label={t('voice.serverGroup')}>
                {serverVoices.map((v) => (
                  <option key={v.id} value={`${SERVER_PREFIX}${v.id}`}>
                    {v.name} · {t(`voice.${v.gender}`)}
                  </option>
                ))}
              </optgroup>
            )}
            {ranked.length > 0 && (
              <optgroup label={t('voice.deviceGroup')}>
                {ranked.map(({ voice, natural, online }) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name}
                    {natural ? ` (${t('voice.natural')})` : ''}
                    {online ? ` · ${t('voice.online')}` : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </SelectInput>
          <Button type="button" size="sm" variant="outline" onClick={() => (speech.active ? speech.stop() : void speech.say(t('voice.sample')))}>
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            {speech.active ? t('wizard.stopAudio') : t('voice.test')}
          </Button>
        </div>
      ) : (
        <div className="rounded-[6px] border border-doc-note-ink/25 bg-doc-note/50 p-3 text-sm text-[#5C430A] dark:bg-doc-note/10 dark:text-doc-note">
          <p className="font-medium">{t('voice.none', { lang: langName })}</p>
          <VoiceInstallHelp className="mt-1 text-xs" />
        </div>
      )}
      {speech.lang === 'te' && serverVoices.length > 0 && (
        <p className="text-[11px] text-mute dark:text-paper/60">{t('voice.teluguCredit')}</p>
      )}
      {server?.available && !serverVoices.length && (
        <p className="text-xs text-mute dark:text-paper/60">{t('voice.serverNotThisLanguage', { lang: langName })}</p>
      )}
      {!serverVoices.length && ranked.length > 0 && !ranked.some((r) => r.natural) && (
        <p className="text-xs text-mute dark:text-paper/60">{t('voice.betterVoice')}</p>
      )}
    </div>
  );
}
