import type { AppLang } from '@/types';

const LANG_MAP: Record<AppLang, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

export interface SpeakOutcome {
  supported: boolean;
  voiceFound: boolean;
  fallbackText: string;
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function speakInstruction(
  text: string,
  lang: AppLang,
  rate = 0.95,
  onEnd?: () => void,
): SpeakOutcome {
  if (!isSpeechSupported()) {
    return { supported: false, voiceFound: false, fallbackText: text };
  }

  window.speechSynthesis.cancel();
  const voices = window.speechSynthesis.getVoices();
  const targetPrefix = lang === 'te' ? 'te' : lang === 'hi' ? 'hi' : 'en';
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === LANG_MAP[lang].toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = LANG_MAP[lang];
  utterance.rate = Math.max(0.7, Math.min(1.4, rate));
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  // Only speak if matching voice exists or language is English (avoid garbled Telugu reading by English voice)
  if (matchedVoice || lang === 'en') {
    window.speechSynthesis.speak(utterance);
    return { supported: true, voiceFound: Boolean(matchedVoice || lang === 'en'), fallbackText: text };
  }

  return { supported: true, voiceFound: false, fallbackText: text };
}

export function isVoiceInputSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startVoiceInput(
  lang: AppLang,
  onResult: (transcript: string) => void,
  onError?: (err: string) => void,
): (() => void) | null {
  if (!isVoiceInputSupported()) return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: (e: { error: string }) => void;
      start: () => void;
      stop: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: (e: { error: string }) => void;
      start: () => void;
      stop: () => void;
    };
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;

  const rec = new Ctor();
  rec.lang = LANG_MAP[lang];
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    const text = e.results?.[0]?.[0]?.transcript;
    if (text) onResult(text);
  };
  rec.onerror = (e) => onError?.(e.error);
  rec.start();
  return () => rec.stop();
}
