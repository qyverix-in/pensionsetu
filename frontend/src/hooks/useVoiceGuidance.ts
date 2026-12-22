import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { speak, stopSpeaking } from '@/services/speechService';
import type { AppLang } from '@/types';

/**
 * When the citizen turned on voice guidance, read this screen's main instruction aloud
 * once (and again whenever the text or language changes). Never pass personal data here:
 * spoken text can be overheard.
 */
export function useVoiceGuidance(text: string | null | undefined) {
  const { settings } = useAccessibility();
  const { i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const voiceURI = settings.voices?.[lang];

  useEffect(() => {
    if (!settings.voiceGuidance || !text) return;
    const id = window.setTimeout(() => void speak(text, lang, { rate: settings.speechRate, voiceURI, owner: 'guidance' }), 450);
    return () => {
      window.clearTimeout(id);
      stopSpeaking();
    };
  }, [settings.voiceGuidance, settings.speechRate, voiceURI, text, lang]);
}
