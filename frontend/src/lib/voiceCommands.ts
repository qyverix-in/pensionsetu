import type { AppLang } from '@/types';

/**
 * Voice navigation: turn what someone said into an action on the current screen. Built for
 * people who cannot read the screen: say a button's name, a number from the list that was
 * read out, or one of a few commands that work everywhere.
 *
 * Everything here is pure except `collectTargets`, which reads the DOM.
 */

export type GlobalCommand =
  | 'options'
  | 'read'
  | 'stop'
  | 'back'
  | 'home'
  | 'down'
  | 'up'
  | 'lang:en'
  | 'lang:te'
  | 'lang:hi';

/** Said the way people say it, after `normalize`. Matched as a whole utterance. */
const COMMANDS: Record<GlobalCommand, string[]> = {
  options: [
    'what can i say', 'what should i say', 'options', 'choices', 'menu', 'help me', 'list',
    'ఏమి చెప్పాలి', 'ఏం చెప్పాలి', 'ఏమి చెప్పగలను', 'ఎంపికలు', 'ఆప్షన్స్', 'ఏమున్నాయి',
    'क्या बोलूँ', 'क्या बोलूं', 'क्या बोल सकते हैं', 'विकल्प', 'ऑप्शन', 'ऑप्शंस', 'क्या है',
  ],
  read: [
    'read', 'read this', 'read the screen', 'read the page', 'read aloud',
    'చదువు', 'చదవండి', 'చదివి వినిపించు', 'చదివి వినిపించండి', 'వినిపించు',
    'पढ़ो', 'पढ़ें', 'पढ़कर सुनाओ', 'पढ़कर सुनाइए', 'सुनाओ', 'पढ़िए',
  ],
  stop: ['stop', 'quiet', 'be quiet', 'stop reading', 'ఆపు', 'ఆపండి', 'చాలు', 'रुको', 'रुकिए', 'बंद करो', 'चुप', 'बस'],
  back: ['go back', 'back', 'వెనక్కి', 'వెనక్కి వెళ్ళు', 'వెనుకకు', 'पीछे', 'वापस', 'पीछे जाओ', 'वापस जाओ'],
  home: ['home', 'home page', 'go home', 'హోమ్', 'హోం', 'మొదటి పేజీ', 'ముఖ్య పేజీ', 'होम', 'होम पेज', 'मुख्य पेज', 'पहला पेज'],
  down: ['scroll down', 'down', 'go down', 'కిందకు', 'క్రిందికి', 'కిందికి', 'नीचे', 'नीचे जाओ'],
  up: ['scroll up', 'up', 'go up', 'పైకి', 'ऊपर', 'ऊपर जाओ'],
  'lang:en': ['english', 'in english', 'ఇంగ్లీష్', 'ఇంగ్లీషు', 'అంగ్ల', 'अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश'],
  'lang:te': ['telugu', 'in telugu', 'తెలుగు', 'తెలుగులో', 'तेलुगु', 'तेलुगू'],
  'lang:hi': ['hindi', 'in hindi', 'హిందీ', 'హిందీలో', 'हिंदी', 'हिन्दी', 'हिंदी में'],
};

const YES = ['yes', 'yeah', 'yep', 'ok', 'okay', 'sure', 'confirm', 'do it', 'అవును', 'సరే', 'ఓకే', 'చేయండి', 'हाँ', 'हां', 'जी हाँ', 'जी हां', 'ठीक है', 'हाँ जी', 'करो'];
const NO = ['no', 'nope', 'cancel', 'dont', 'do not', 'కాదు', 'వద్దు', 'లేదు', 'नहीं', 'ना', 'मत', 'रद्द'];

/** Words people add around a button name ("please tap X", "X నొక్కండి"); dropped from both sides. */
const FILLER = new Set([
  'please', 'click', 'tap', 'press', 'open', 'go', 'to', 'the', 'on', 'button', 'select', 'choose',
  'నొక్కండి', 'నొక్కు', 'క్లిక్', 'తెరవండి', 'తెరువు', 'బటన్', 'దయచేసి',
  'दबाएँ', 'दबाएं', 'दबाओ', 'दबाइए', 'क्लिक', 'खोलें', 'खोलो', 'बटन', 'कृपया', 'पर', 'को',
]);

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  ఒకటి: 1, ఒకటో: 1, రెండు: 2, రెండో: 2, మూడు: 3, మూడో: 3, నాలుగు: 4, నాలుగో: 4, ఐదు: 5, ఐదో: 5,
  ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9, పది: 10, మొదటిది: 1, రెండోది: 2, మూడోది: 3,
  एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, छे: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
  पहला: 1, पहली: 1, दूसरा: 2, दूसरी: 2, तीसरा: 3, तीसरी: 3, चौथा: 4, चौथी: 4,
};
const NUMBER_PREFIX = new Set(['number', 'no', 'option', 'నంబర్', 'నెంబర్', 'సంఖ్య', 'नंबर', 'नम्बर', 'संख्या']);

/** Lower-case, keep letters (with their combining marks) and digits, single spaces. */
export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(text: string): string[] {
  return normalize(text).split(' ').filter((w) => w && !FILLER.has(w));
}

export function matchCommand(said: string): GlobalCommand | null {
  const n = normalize(said);
  for (const [command, phrases] of Object.entries(COMMANDS) as Array<[GlobalCommand, string[]]>) {
    if (phrases.some((p) => normalize(p) === n)) return command;
  }
  return null;
}

export function matchYesNo(said: string): 'yes' | 'no' | null {
  const n = normalize(said);
  if (YES.some((w) => normalize(w) === n || n.startsWith(normalize(w) + ' '))) return 'yes';
  if (NO.some((w) => normalize(w) === n || n.startsWith(normalize(w) + ' '))) return 'no';
  return null;
}

/** "3", "three", "number 3", "మూడు", "नंबर तीन" → 3. */
export function parseNumber(said: string): number | null {
  const ws = normalize(said).split(' ').filter((w) => w && !NUMBER_PREFIX.has(w) && !FILLER.has(w));
  if (ws.length !== 1) return null;
  const w = ws[0];
  if (/^\d{1,2}$/.test(w)) return Number(w);
  // Devanagari and Telugu digits.
  const local = w.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[౦-౯]/g, (d) => String(d.charCodeAt(0) - 0xc66));
  if (/^\d{1,2}$/.test(local)) return Number(local);
  return NUMBER_WORDS[w] ?? null;
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  return prev[b.length];
}

/** Recognisers mishear endings ("registration"/"registrations", "నమోదు"/"నమోదుకు"). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const long = Math.max(a.length, b.length);
  if (long < 4) return false;
  if (a.startsWith(b) || b.startsWith(a)) return Math.min(a.length, b.length) >= 4;
  return 1 - editDistance(a, b) / long >= 0.75;
}

/** How well what was said names this label, 0..1. */
export function scoreLabel(said: string, label: string): number {
  const s = words(said);
  const l = words(label);
  if (!s.length || !l.length) return 0;
  if (s.join(' ') === l.join(' ')) return 1;
  const hitLabel = l.filter((lw) => s.some((sw) => sameWord(sw, lw))).length / l.length;
  const hitSaid = s.filter((sw) => l.some((lw) => sameWord(sw, lw))).length / s.length;
  // Saying most of the label matters more than saying nothing else.
  return hitLabel * 0.65 + hitSaid * 0.35;
}

export interface Target {
  el: HTMLElement;
  /** What is read out: the button's name, or a card's title line. */
  label: string;
  /** Everything the element says (a card's description too), also matched against. */
  text?: string;
  kind: 'action' | 'field';
  confirm: boolean;
}

export interface Match {
  target: Target;
  score: number;
}

/** Best target for what was said, or the close calls when it is not clear. */
export function bestMatch(alternatives: string[], targets: Target[]): { best: Match | null; close: Match[] } {
  const scored = new Map<Target, number>();
  for (const said of alternatives) {
    for (const t of targets) {
      const s = Math.max(scoreLabel(said, t.label), t.text ? 0.9 * scoreLabel(said, t.text) : 0);
      if (s > (scored.get(t) ?? 0)) scored.set(t, s);
    }
  }
  const ranked = [...scored.entries()].map(([target, score]) => ({ target, score })).filter((m) => m.score >= 0.45).sort((a, b) => b.score - a.score);
  if (!ranked.length) return { best: null, close: [] };
  const [first, second] = ranked;
  if (first.score >= 0.6 && (!second || first.score - second.score >= 0.12 || first.score === 1)) return { best: first, close: [] };
  return { best: null, close: ranked.slice(0, 3) };
}

// ---------------------------------------------------------------- the screen

const ACTIONS = 'button, a[href], [role=button], [role=tab], [role=switch], [role=radio], [role=checkbox], [role=menuitem], summary, input[type=radio], input[type=checkbox]';
const FIELDS = 'input:not([type=hidden]):not([type=radio]):not([type=checkbox]):not([type=submit]):not([type=button]), select, textarea';

function visible(el: HTMLElement): boolean {
  if (el.closest('[aria-hidden=true], [inert], [data-no-voice], [hidden]')) return false;
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return false;
  if (el.getClientRects().length === 0) return false;
  return true;
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/[\s.?!।:,;→←]+$/u, '').trim();
}

/** [name to read out, everything it says]. Cards are read by their title line only. */
function labelOf(el: HTMLElement): [string, string] {
  const ref = el.getAttribute('aria-labelledby');
  const byRef = ref ? ref.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '';
  let label = el.getAttribute('aria-label') || byRef;
  if (!label && 'labels' in el) {
    const labels = (el as HTMLInputElement).labels;
    if (labels?.length) label = Array.from(labels).map((l) => l.textContent ?? '').join(' ');
  }
  const all = (el.innerText || el.textContent || '').trim();
  if (!label) {
    const heading = el.querySelector<HTMLElement>('[data-voice-label], h2, h3, h4');
    label = heading?.innerText || all.split(/\n+/).map((l) => l.trim()).find(Boolean) || '';
  }
  if (!label) label = el.getAttribute('title') || el.getAttribute('placeholder') || '';
  return [clean(label), clean(all)];
}

/** What can be pressed or filled on this screen: the main content first, then the menus. */
export function collectTargets(root: Document = document): Target[] {
  const main = root.querySelector('main');
  const areas: Element[] = main ? [main, root.body] : [root.body];
  const seen = new Set<HTMLElement>();
  const byLabel = new Set<string>();
  const out: Target[] = [];
  for (const area of areas) {
    const nodes = area.querySelectorAll<HTMLElement>(`${ACTIONS}, ${FIELDS}`);
    for (const el of Array.from(nodes)) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (!visible(el)) continue;
      // In-page jumps ("Skip to main content") are for keyboards, not for speaking.
      if (el.matches('a[href^="#"], .skip-link')) continue;
      const [label, text] = labelOf(el);
      if (!label || label.length > 80) continue;
      const key = normalize(label);
      if (!key || byLabel.has(key)) continue;
      byLabel.add(key);
      out.push({
        el,
        label,
        text: text && text !== label ? text : undefined,
        kind: el.matches(FIELDS) ? 'field' : 'action',
        confirm: el.hasAttribute('data-voice-confirm') || Boolean(el.closest('[data-voice-confirm]')),
      });
    }
  }
  return out;
}

/** The short list read out after "what can I say": actions in the main content first. */
export function optionList(targets: Target[], max = 7): Target[] {
  const actions = targets.filter((t) => t.kind === 'action');
  return actions.slice(0, max);
}

export const LOCALE: Record<AppLang, string> = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' };
