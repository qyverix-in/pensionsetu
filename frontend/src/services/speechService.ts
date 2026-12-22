import type { AppLang } from '@/types';

/**
 * Read-aloud. English and Hindi are read in the PensionSetu server voice when it is on
 * (a natural voice made on the Qyverix server, the same on every phone); Telugu, offline
 * use and any server failure fall back to the device's own voices (Web Speech API),
 * made to sound as natural as the device allows:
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
  engine: 'server' | 'device' | null;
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

let state: SpeechState = { status: 'idle', owner: null, part: 0, parts: 0, engine: null };
const IDLE: Partial<SpeechState> = { status: 'idle', owner: null, part: 0, parts: 0, engine: null };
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
      if (id === runId) setState({ status: 'speaking', part: i + 1, parts: parts.length, owner: opts.owner ?? null, engine: 'device' });
    };
    const finish = () => {
      if (id !== runId) return;
      if (i === parts.length - 1) {
        live = [];
        setState(IDLE);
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
        setState(IDLE);
        endCallback?.();
        endCallback = undefined;
      }
    };
    return u;
  });
  endCallback = opts.onEnd;
  setState({ status: 'speaking', owner: opts.owner ?? null, part: 1, parts: parts.length, engine: 'device' });
  live.forEach((u) => synth.speak(u));
  return { supported: true, voiceFound: true, fallbackText: text };
}

/**
 * Read text aloud, replacing whatever was being read. Resolves once speaking has started
 * (or it is clear that it cannot). Starts synchronously when voices are already loaded,
 * which iOS needs to count it as part of the tap.
 */
export async function speak(text: string, lang: AppLang, opts: SpeakOptions = {}): Promise<SpeakOutcome> {
  stopSpeaking();
  const pref = opts.voiceURI;
  const wantServer = !pref || pref.startsWith(SERVER_PREFIX);
  if (wantServer && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    // Must happen inside the tap, before anything is awaited, or iPhones stay silent.
    const ctx = audioContext();
    void ctx?.resume().catch(() => undefined);
    const info = await loadServerVoices();
    if (ctx && info.available && info.languages.includes(lang)) {
      const id = ++runId;
      const result = await startServer(id, text, lang, opts, pref?.slice(SERVER_PREFIX.length));
      if (result !== 'failed') return { supported: true, voiceFound: true, fallbackText: text };
      if (id !== runId) return { supported: true, voiceFound: true, fallbackText: text };
    }
  }
  return startDevice(text, lang, opts);
}

async function startDevice(text: string, lang: AppLang, opts: SpeakOptions): Promise<SpeakOutcome> {
  if (!isSpeechSupported()) return { supported: false, voiceFound: false, fallbackText: text };
  const device = { ...opts, voiceURI: opts.voiceURI?.startsWith(SERVER_PREFIX) ? undefined : opts.voiceURI };
  const ready = window.speechSynthesis.getVoices();
  if (ready.length) return start(ready, text, lang, device);
  const voices = await loadVoices();
  return start(voices, text, lang, device);
}

// ---------------------------------------------------------------- the PensionSetu server voice

export const SERVER_PREFIX = 'server:';

export interface ServerVoice {
  id: string;
  name: string;
  gender: 'female' | 'male';
}

export interface ServerVoiceInfo {
  available: boolean;
  languages: AppLang[];
  voices: Partial<Record<AppLang, ServerVoice[]>>;
}

const NO_SERVER: ServerVoiceInfo = { available: false, languages: [], voices: {} };
let serverInfo: Promise<ServerVoiceInfo> | null = null;

export function loadServerVoices(): Promise<ServerVoiceInfo> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return Promise.resolve(NO_SERVER);
  if (!serverInfo) {
    serverInfo = fetch('/api/voice', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : NO_SERVER))
      .then((d: ServerVoiceInfo) => (d && d.available ? d : NO_SERVER))
      .catch(() => NO_SERVER)
      .then((info) => {
        // Not there (switched off, or the network failed): ask again in a minute, so a page
        // left open picks the server voice up without a reload.
        if (!info.available) window.setTimeout(() => (serverInfo = null), 60_000);
        return info;
      });
  }
  return serverInfo;
}

let ctxRef: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let aborter: AbortController | null = null;

function audioContext(): AudioContext | null {
  if (ctxRef) return ctxRef;
  const w = typeof window === 'undefined' ? undefined : (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext });
  const Ctor = w?.AudioContext || w?.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctxRef = new Ctor();
  } catch {
    return null;
  }
  return ctxRef;
}

/**
 * Fetch each sentence from the server, play it, and make the next one while it plays.
 * 'failed' means nothing was heard, so the caller can use the device voice instead.
 */
async function startServer(id: number, text: string, lang: AppLang, opts: SpeakOptions, voiceId?: string): Promise<'started' | 'failed'> {
  const ctx = audioContext();
  if (!ctx) return 'failed';
  const parts = splitForSpeech(prepareForSpeech(text, lang));
  if (!parts.length) return 'failed';

  const controller = new AbortController();
  aborter = controller;
  const pending: Array<Promise<AudioBuffer> | undefined> = [];
  const get = (i: number): Promise<AudioBuffer> => {
    pending[i] ??= fetch('/api/voice/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      credentials: 'same-origin',
      signal: controller.signal,
      body: JSON.stringify({ text: parts[i], lang, voice: voiceId || undefined, speed: opts.rate ?? 0.95 }),
    })
      .then((r) => {
        if (!r.ok) throw new Error(`voice ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf));
    return pending[i]!;
  };

  let first: AudioBuffer;
  try {
    first = await get(0);
  } catch {
    return 'failed';
  }
  if (id !== runId) return 'started';

  // Played automatically (voice guidance) before the page was ever tapped: browsers keep
  // sound off, so let the device voice try instead.
  if (ctx.state !== 'running') {
    await Promise.race([ctx.resume().catch(() => undefined), new Promise((r) => window.setTimeout(r, 300))]);
    if ((ctx.state as AudioContextState) !== 'running') return 'failed';
  }

  endCallback = opts.onEnd;
  const finish = () => {
    if (id !== runId) return;
    source = null;
    aborter = null;
    setState(IDLE);
    const cb = endCallback;
    endCallback = undefined;
    cb?.();
  };

  const play = (i: number, buffer: AudioBuffer) => {
    if (id !== runId) return;
    if (i + 1 < parts.length) void get(i + 1).catch(() => undefined);
    setState({ status: 'speaking', owner: opts.owner ?? null, part: i + 1, parts: parts.length, engine: 'server' });
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    node.onended = () => {
      if (id !== runId || source !== node) return;
      if (i + 1 >= parts.length) return finish();
      get(i + 1).then(
        (next) => play(i + 1, next),
        () => {
          // The server stopped answering mid-way: finish on the device voice.
          if (id !== runId) return;
          source = null;
          const rest = parts.slice(i + 1).join(' ');
          const cb = endCallback;
          endCallback = undefined;
          void startDevice(rest, lang, { ...opts, onEnd: cb });
        },
      );
    };
    source = node;
    node.start();
  };

  play(0, first);
  return 'started';
}

export function stopSpeaking(): void {
  runId++;
  const cb = endCallback;
  endCallback = undefined;
  aborter?.abort();
  aborter = null;
  if (source) {
    source.onended = null;
    try {
      source.stop();
    } catch {
      // already stopped
    }
    source = null;
  }
  if (ctxRef?.state === 'suspended' && state.status === 'paused') void ctxRef.resume().catch(() => undefined);
  if (isSpeechSupported()) window.speechSynthesis.cancel();
  live = [];
  if (state.status !== 'idle') setState(IDLE);
  cb?.();
}

/**
 * The server voice always pauses cleanly. Device voices pause well on desktop browsers but
 * not on Android, so controls offer only Stop there.
 */
export function canPause(): boolean {
  if (state.engine === 'server') return true;
  return isSpeechSupported() && typeof navigator !== 'undefined' && !/Android/i.test(navigator.userAgent);
}

export function pauseSpeaking(): void {
  if (state.status !== 'speaking') return;
  if (state.engine === 'server') void ctxRef?.suspend();
  else if (isSpeechSupported()) window.speechSynthesis.pause();
  setState({ status: 'paused' });
}

export function resumeSpeaking(): void {
  if (state.status !== 'paused') return;
  if (state.engine === 'server') void ctxRef?.resume();
  else if (isSpeechSupported()) window.speechSynthesis.resume();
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

// ---------------------------------------------------------------- listening (voice commands)

export function isVoiceInputSupported(): boolean {
  if (typeof window === 'undefined' || !window.isSecureContext) return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export type ListenError = 'no-speech' | 'not-allowed' | 'network' | 'aborted' | 'other';

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: RecognitionAlternative;
}
interface Recognizer {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}

/**
 * Listen for one thing said in this language. `onFinal` gets up to three guesses, best
 * first; `onDone` always fires last. The browser does the recognising (in Chrome, Google's
 * servers do): use it for commands, never for personal details.
 */
export function listen(
  lang: AppLang,
  handlers: {
    onInterim?: (text: string) => void;
    onFinal: (alternatives: string[]) => void;
    onError?: (error: ListenError) => void;
    onDone?: () => void;
  },
): (() => void) | null {
  if (!isVoiceInputSupported()) return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;

  const rec = new Ctor();
  rec.lang = LOCALE[lang];
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.continuous = false;
  let finished = false;
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i];
      if (result.isFinal) {
        const alts: string[] = [];
        for (let j = 0; j < result.length; j++) if (result[j]?.transcript) alts.push(result[j].transcript.trim());
        if (alts.length && !finished) {
          finished = true;
          handlers.onFinal(alts);
        }
      } else if (result[0]?.transcript) {
        handlers.onInterim?.(result[0].transcript);
      }
    }
  };
  rec.onerror = (e) => {
    const map: Record<string, ListenError> = {
      'no-speech': 'no-speech',
      'not-allowed': 'not-allowed',
      'service-not-allowed': 'not-allowed',
      network: 'network',
      aborted: 'aborted',
    };
    handlers.onError?.(map[e.error] ?? 'other');
  };
  rec.onend = () => handlers.onDone?.();
  try {
    rec.start();
  } catch {
    return null;
  }
  return () => {
    try {
      rec.abort();
    } catch {
      // already stopped
    }
  };
}
