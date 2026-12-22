import type { AppLang } from '@/types';

/**
 * Read-aloud on the device's own voices (Web Speech API), made to sound as natural as the
 * device allows:
 *  - waits for the voice list (Chrome loads it late) instead of wrongly saying "no voice";
 *  - ranks voices: natural / neural / online voices (Edge, Google, Siri) before robotic ones,
 *    Indian English before other English, and never an online-only voice while offline;
 *  - speaks sentence by sentence, so Chrome does not cut off long text after ~15 seconds and
 *    the pauses fall where a person would pause;
 *  - rewrites what a voice says badly: NPS, KYC, ₹ amounts, dd/mm/yyyy dates, symbols.
 * Only screen text is spoken, never what the citizen typed (it could be overheard).
 */

const LOCALE: Record<AppLang, string> = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' };

export interface SpeakOutcome {
  supported: boolean;
  voiceFound: boolean;
  fallbackText: string;
}

export interface SpeechState {
  status: 'idle' | 'speaking' | 'paused';
  owner: string | null;
  part: number;
  parts: number;
}

export interface RankedVoice {
  voice: SpeechSynthesisVoice;
  natural: boolean;
  online: boolean;
  score: number;
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

// ---------------------------------------------------------------- state shared by every control

let state: SpeechState = { status: 'idle', owner: null, part: 0, parts: 0 };
const listeners = new Set<(s: SpeechState) => void>();
let runId = 0;
// Chrome can garbage-collect an utterance mid-sentence and never fire onend; keep references.
let live: SpeechSynthesisUtterance[] = [];
let endCallback: (() => void) | undefined;

function setState(next: Partial<SpeechState>) {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn(state));
}

export function getSpeechState(): SpeechState {
  return state;
}

export function subscribeSpeech(fn: (s: SpeechState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------------------------------------------------------------- voices

let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null;

export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSupported()) return Promise.resolve([]);
  const now = window.speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  if (!voicesPromise) {
    voicesPromise = new Promise((resolve) => {
      const done = () => resolve(window.speechSynthesis.getVoices());
      window.speechSynthesis.addEventListener('voiceschanged', done, { once: true });
      // Some browsers never fire voiceschanged; some have no voices at all.
      window.setTimeout(done, 2000);
    }).then((v) => {
      voicesPromise = null;
      return v as SpeechSynthesisVoice[];
    });
  }
  return voicesPromise;
}

const NATURAL = /natural|neural|online|premium|enhanced|wavenet|studio|siri|google/i;
const ROBOTIC = /espeak|compact|festival|mbrola|robot/i;

/** Every voice that can read this language, best first. */
export function rankVoices(voices: SpeechSynthesisVoice[], lang: AppLang): RankedVoice[] {
  const locale = LOCALE[lang].toLowerCase();
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return voices
    .map((voice) => {
      const vl = voice.lang.replace('_', '-').toLowerCase();
      if (!vl.startsWith(lang)) return null;
      const online = voice.localService === false;
      const natural = NATURAL.test(voice.name);
      let score = 0;
      if (vl === locale) score += 40;
      else if (lang === 'en' && vl === 'en-gb') score += 12;
      else if (lang === 'en' && vl === 'en-us') score += 8;
      if (natural) score += 30;
      if (/natural|neural/i.test(voice.name)) score += 10;
      if (ROBOTIC.test(voice.name)) score -= 60;
      if (online) score += offline ? -100 : 4;
      if (voice.default) score += 2;
      return { voice, natural, online, score };
    })
    .filter((v): v is RankedVoice => v !== null && v.score > -50)
    .sort((a, b) => b.score - a.score);
}

export function pickVoice(voices: SpeechSynthesisVoice[], lang: AppLang, preferredURI?: string): SpeechSynthesisVoice | null {
  const ranked = rankVoices(voices, lang);
  if (preferredURI) {
    const chosen = ranked.find((r) => r.voice.voiceURI === preferredURI);
    if (chosen) return chosen.voice;
  }
  return ranked[0]?.voice ?? null;
}

// ---------------------------------------------------------------- what the voice should say

const MONTHS: Record<AppLang, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  te: ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};

/** Terms a voice mispronounces, spelt the way a person says them in each language. */
const TERMS: Record<AppLang, Array<[RegExp, string]>> = {
  en: [
    [/\bPensionSetu\b/g, 'Pension Setu'],
    [/\bNPS\b/g, 'N P S'],
    [/\be-?KYC\b/gi, 'e K Y C'],
    [/\bKYC\b/g, 'K Y C'],
    [/\bOTP\b/g, 'O T P'],
    [/\bIFSC\b/g, 'I F S C'],
    [/\bPFRDA\b/g, 'P F R D A'],
    [/\bCRA\b/g, 'C R A'],
    [/\bDOB\b/g, 'date of birth'],
    [/\bA\/c\b/gi, 'account'],
    [/\be\.g\.\s*/gi, 'for example, '],
    [/\bi\.e\.\s*/gi, 'that is, '],
    [/&/g, ' and '],
  ],
  te: [
    [/\bPensionSetu\b/g, 'పెన్షన్ సేతు'],
    [/\bNPS\b/g, 'ఎన్ పీ ఎస్'],
    [/\bPRAN\b/g, 'ప్రాన్'],
    [/\be-?KYC\b/gi, 'ఈ కే వై సీ'],
    [/\bKYC\b/g, 'కే వై సీ'],
    [/\bOTP\b/g, 'ఓ టీ పీ'],
    [/\bIFSC\b/g, 'ఐ ఎఫ్ ఎస్ సీ'],
    [/\bPFRDA\b/g, 'పీ ఎఫ్ ఆర్ డీ ఏ'],
    [/\bPAN\b/g, 'పాన్'],
    [/\bSMS\b/g, 'ఎస్ ఎం ఎస్'],
    [/\bAadhaar\b/gi, 'ఆధార్'],
    [/&/g, ' మరియు '],
  ],
  hi: [
    [/\bPensionSetu\b/g, 'पेंशन सेतु'],
    [/\bNPS\b/g, 'एन पी एस'],
    [/\bPRAN\b/g, 'प्रान'],
    [/\be-?KYC\b/gi, 'ई के वाई सी'],
    [/\bKYC\b/g, 'के वाई सी'],
    [/\bOTP\b/g, 'ओ टी पी'],
    [/\bIFSC\b/g, 'आई एफ एस सी'],
    [/\bPFRDA\b/g, 'पी एफ आर डी ए'],
    [/\bPAN\b/g, 'पैन'],
    [/\bSMS\b/g, 'एस एम एस'],
    [/\bAadhaar\b/gi, 'आधार'],
    [/&/g, ' और '],
  ],
};

const RUPEES: Record<AppLang, string> = { en: 'rupees', te: 'రూపాయలు', hi: 'रुपये' };

export function prepareForSpeech(text: string, lang: AppLang): string {
  let s = ` ${text} `;
  // ₹1,000 / Rs. 1,000 → "1,000 rupees"
  s = s.replace(/(?:₹|\bRs\.?|\bINR)\s?([\d,]+(?:\.\d+)?)/g, (_m, n) => `${n} ${RUPEES[lang]}`);
  // 15/08/1962 or 15-08-1962 → "15 August 1962"
  s = s.replace(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g, (m, d, mo, y) => {
    const month = MONTHS[lang][Number(mo) - 1];
    return month && Number(d) >= 1 && Number(d) <= 31 ? `${Number(d)} ${month} ${y}` : m;
  });
  for (const [re, said] of TERMS[lang]) s = s.replace(re, said);
  s = s
    .replace(/\s+[·•|]\s+/g, ', ')
    .replace(/\s+[—–]\s+/g, ', ')
    .replace(/→|←|↗|✓|✔|✗|\*/g, ' ')
    .replace(/\s+\/\s+/g, ', ')
    .replace(/\s{2,}/g, ' ');
  return s.trim();
}

/** Sentence-sized parts: short enough for every engine, split where a reader would breathe. */
export function splitForSpeech(text: string, max = 180): string[] {
  const sentences = text
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const parts: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= max) {
      parts.push(sentence);
      continue;
    }
    let current = '';
    for (const piece of sentence.split(/(?<=[,;:])\s+/)) {
      if ((current + ' ' + piece).trim().length > max && current) {
        parts.push(current.trim());
        current = piece;
      } else {
        current = `${current} ${piece}`;
      }
    }
    if (current.trim()) parts.push(current.trim());
  }
  // Merge fragments that would sound clipped ("Step 3.").
  return parts.reduce<string[]>((acc, p) => {
    if (acc.length && (acc[acc.length - 1].length < 16 || p.length < 12) && (acc[acc.length - 1] + ' ' + p).length <= max) {
      acc[acc.length - 1] = `${acc[acc.length - 1]} ${p}`;
    } else {
      acc.push(p);
    }
    return acc;
  }, []);
}

// ---------------------------------------------------------------- speaking

export interface SpeakOptions {
  rate?: number;
  voiceURI?: string;
  /** Which control started it, so only that control shows Pause / Stop. */
  owner?: string;
  onEnd?: () => void;
}

function start(voices: SpeechSynthesisVoice[], text: string, lang: AppLang, opts: SpeakOptions): SpeakOutcome {
  const voice = pickVoice(voices, lang, opts.voiceURI);
  // A Telugu or Hindi sentence read by an English voice is gibberish: say so instead.
  if (!voice && lang !== 'en') return { supported: true, voiceFound: false, fallbackText: text };

  const parts = splitForSpeech(prepareForSpeech(text, lang));
  if (!parts.length) return { supported: true, voiceFound: Boolean(voice), fallbackText: text };

  const id = ++runId;
  const synth = window.speechSynthesis;
  live = parts.map((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    u.lang = voice?.lang ?? LOCALE[lang];
    if (voice) u.voice = voice;
    u.rate = Math.max(0.6, Math.min(1.5, opts.rate ?? 0.95));
    u.pitch = 1;
    u.onstart = () => {
      if (id === runId) setState({ status: 'speaking', part: i + 1, parts: parts.length, owner: opts.owner ?? null });
    };
    const finish = () => {
      if (id !== runId) return;
      if (i === parts.length - 1) {
        live = [];
        setState({ status: 'idle', owner: null, part: 0, parts: 0 });
        const cb = endCallback;
        endCallback = undefined;
        cb?.();
      }
    };
    u.onend = finish;
    u.onerror = (e) => {
      // "interrupted"/"canceled" come from our own stop(); anything else ends the run.
      if (e.error !== 'interrupted' && e.error !== 'canceled') {
        runId++;
        live = [];
        setState({ status: 'idle', owner: null, part: 0, parts: 0 });
        endCallback?.();
        endCallback = undefined;
      }
    };
    return u;
  });
  endCallback = opts.onEnd;
  setState({ status: 'speaking', owner: opts.owner ?? null, part: 1, parts: parts.length });
  live.forEach((u) => synth.speak(u));
  return { supported: true, voiceFound: true, fallbackText: text };
}

/**
 * Read text aloud, replacing whatever was being read. Resolves once speaking has started
 * (or it is clear that it cannot). Starts synchronously when voices are already loaded,
 * which iOS needs to count it as part of the tap.
 */
export async function speak(text: string, lang: AppLang, opts: SpeakOptions = {}): Promise<SpeakOutcome> {
  if (!isSpeechSupported()) return { supported: false, voiceFound: false, fallbackText: text };
  stopSpeaking();
  const ready = window.speechSynthesis.getVoices();
  if (ready.length) return start(ready, text, lang, opts);
  const voices = await loadVoices();
  return start(voices, text, lang, opts);
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  runId++;
  const cb = endCallback;
  endCallback = undefined;
  window.speechSynthesis.cancel();
  live = [];
  if (state.status !== 'idle') setState({ status: 'idle', owner: null, part: 0, parts: 0 });
  cb?.();
}

/** Pause is reliable on desktop browsers; on Android it is not, so controls offer Stop there. */
export function canPause(): boolean {
  return isSpeechSupported() && !/Android/i.test(navigator.userAgent);
}

export function pauseSpeaking(): void {
  if (!isSpeechSupported() || state.status !== 'speaking') return;
  window.speechSynthesis.pause();
  setState({ status: 'paused' });
}

export function resumeSpeaking(): void {
  if (!isSpeechSupported() || state.status !== 'paused') return;
  window.speechSynthesis.resume();
  setState({ status: 'speaking' });
}

/** Older call sites: fire and forget. */
export function speakInstruction(text: string, lang: AppLang, rate = 0.95, onEnd?: () => void, voiceURI?: string): void {
  void speak(text, lang, { rate, onEnd, voiceURI });
}

/** Which device this is, to give the right "install a voice" instructions. */
export function devicePlatform(): 'android' | 'ios' | 'windows' | 'mac' | 'other' {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh/i.test(ua)) return 'mac';
  return 'other';
}

// ---------------------------------------------------------------- voice input (unchanged)

export function isVoiceInputSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

type Recognizer = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (e: { error: string }) => void;
  start: () => void;
  stop: () => void;
};

export function startVoiceInput(
  lang: AppLang,
  onResult: (transcript: string) => void,
  onError?: (err: string) => void,
): (() => void) | null {
  if (!isVoiceInputSupported()) return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;

  const rec = new Ctor();
  rec.lang = LOCALE[lang];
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
