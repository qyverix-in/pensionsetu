import { useCallback, useId, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import {
  getSpeechState,
  pauseSpeaking,
  resumeSpeaking,
  speak,
  stopSpeaking,
  subscribeSpeech,
  type SpeakOutcome,
} from '@/services/speechService';
import type { AppLang } from '@/types';

/** Read-aloud for one control: knows whether it is the one speaking, uses the chosen voice and speed. */
export function useSpeech() {
  const owner = useId();
  const { settings } = useAccessibility();
  const { i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const state = useSyncExternalStore(subscribeSpeech, getSpeechState, getSpeechState);
  const mine = state.owner === owner && state.status !== 'idle';

  const say = useCallback(
    (text: string, onEnd?: () => void): Promise<SpeakOutcome> =>
      speak(text, lang, { rate: settings.speechRate, voiceURI: settings.voices?.[lang], owner, onEnd }),
    [lang, settings.speechRate, settings.voices, owner],
  );

  return {
    lang,
    say,
    stop: stopSpeaking,
    pause: pauseSpeaking,
    resume: resumeSpeaking,
    speaking: mine && state.status === 'speaking',
    paused: mine && state.status === 'paused',
    active: mine,
    part: mine ? state.part : 0,
    parts: mine ? state.parts : 0,
  };
}
