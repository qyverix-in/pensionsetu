import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Mic, MicOff, X } from 'lucide-react';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { setAppLanguage } from '@/i18n';
import { announce } from '@/lib/announce';
import {
  bestMatch,
  collectTargets,
  matchCommand,
  matchYesNo,
  optionList,
  parseNumber,
  scoreLabel,
  type Target,
} from '@/lib/voiceCommands';
import { isVoiceInputSupported, listen, speak, stopSpeaking, type ListenError } from '@/services/speechService';
import { cn } from '@/lib/utils';
import type { AppLang } from '@/types';

type Pending = { kind: 'confirm'; target: Target } | { kind: 'choose'; targets: Target[] } | null;

const INTRO_KEY = 'ps_voice_nav_intro';

/**
 * The microphone: say a button's name and it is pressed, say "what can I say" to hear the
 * choices as a numbered list, then say a number. Anything that submits, pays, deletes or
 * signs out asks "yes or no" first. Replies are spoken, so it works without reading.
 */
export function VoiceNavigator() {
  const { t, i18n } = useTranslation();
  const { settings } = useAccessibility();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;

  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [open, setOpen] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const pending = useRef<Pending>(null);
  const pendingAt = useRef(0);
  const lastAction = useRef(0);
  // The current command handler, for callbacks that listen again after speaking.
  const handleRef = useRef<(alts: string[]) => void>(() => undefined);
  const supported = isVoiceInputSupported();

  const say = useCallback(
    (text: string, then?: () => void, inLang: AppLang = lang) => {
      setReply(text);
      announce(text);
      void speak(text, inLang, { rate: settings.speechRate, voiceURI: settings.voices?.[inLang], owner: 'voice-nav', onEnd: then });
    },
    [lang, settings.speechRate, settings.voices],
  );

  const setPending = (p: Pending) => {
    pending.current = p;
    pendingAt.current = Date.now();
  };

  // ------------------------------------------------------------ listening

  const startListening = useCallback(
    (handle: (alts: string[]) => void) => {
      stopSpeaking();
      stopRef.current?.();
      setHeard('');
      setOpen(true);
      const stop = listen(lang, {
        onInterim: (text) => setHeard(text),
        onFinal: (alts) => {
          setHeard(alts[0]);
          handle(alts);
        },
        onError: (error: ListenError) => {
          if (error === 'aborted') return;
          const key = error === 'not-allowed' ? 'micBlocked' : error === 'network' ? 'network' : error === 'no-speech' ? 'noSpeech' : 'didNotHear';
          say(t(`voiceNav.${key}`));
        },
        onDone: () => {
          setListening(false);
          stopRef.current = null;
        },
      });
      if (!stop) {
        say(t('voiceNav.micBlocked'));
        return;
      }
      stopRef.current = stop;
      setListening(true);
    },
    [lang, say, t],
  );

  // ------------------------------------------------------------ doing

  const readOptions = useCallback(
    (list?: Target[]) => {
      const targets = list ?? optionList(collectTargets());
      if (!targets.length) {
        say(t('voiceNav.nothingHere'));
        return;
      }
      setPending({ kind: 'choose', targets });
      const items = targets.map((target, i) => t('voiceNav.optionItem', { n: i + 1, label: target.label })).join('. ');
      say(`${t(list ? 'voiceNav.didYouMean' : 'voiceNav.optionsIntro')} ${items}. ${t('voiceNav.optionsOutro')}`, () => startListening(handleRef.current));
    },
    [say, t, startListening],
  );

  const act = useCallback(
    (target: Target) => {
      if (target.confirm) {
        setPending({ kind: 'confirm', target });
        say(t('voiceNav.confirm', { label: target.label }), () => startListening(handleRef.current));
        return;
      }
      setPending(null);
      target.el.scrollIntoView({ block: 'center', behavior: settings.reducedMotion ? 'auto' : 'smooth' });
      if (target.kind === 'field') {
        target.el.focus();
        say(t('voiceNav.field', { label: target.label }));
        return;
      }
      lastAction.current = Date.now();
      say(t('voiceNav.opening', { label: target.label }));
      target.el.click();
    },
    [say, settings.reducedMotion, startListening, t],
  );

  const handle = useCallback(
    (alts: string[]) => {
      const fresh = Date.now() - pendingAt.current < 60_000 ? pending.current : null;

      if (fresh?.kind === 'confirm') {
        const answer = alts.map(matchYesNo).find(Boolean);
        if (answer === 'yes') {
          setPending(null);
          lastAction.current = Date.now();
          say(t('voiceNav.opening', { label: fresh.target.label }));
          fresh.target.el.click();
          return;
        }
        if (answer === 'no') {
          setPending(null);
          say(t('voiceNav.cancelled'));
          return;
        }
      }

      if (fresh?.kind === 'choose') {
        const n = alts.map(parseNumber).find((x) => x !== null);
        if (n && n >= 1 && n <= fresh.targets.length) {
          act(fresh.targets[n - 1]);
          return;
        }
      }

      const targets = collectTargets();
      const command = alts.map(matchCommand).find(Boolean);
      // A button named exactly what was said wins over a general command ("Back" in a form),
      // except a language name: switching by voice should answer in the new language.
      const exact = command?.startsWith('lang:') ? undefined : targets.find((target) => alts.some((a) => scoreLabel(a, target.label) === 1));
      if (exact) return act(exact);

      switch (command) {
        case 'options':
          return readOptions();
        case 'stop':
          setPending(null);
          stopSpeaking();
          setReply('');
          return;
        case 'read': {
          const button = document.querySelector<HTMLButtonElement>('main [data-read-aloud]');
          if (button) {
            button.click();
            return;
          }
          const title = document.querySelector('main h1')?.textContent?.trim();
          return say(title ? t('voiceNav.youAreOn', { title }) : t('voiceNav.nothingHere'), () => readOptions());
        }
        case 'back':
          lastAction.current = Date.now();
          say(t('voiceNav.goingBack'));
          return navigate(-1);
        case 'home':
          lastAction.current = Date.now();
          return navigate('/');
        case 'down':
        case 'up':
          window.scrollBy({ top: (command === 'down' ? 0.75 : -0.75) * window.innerHeight, behavior: settings.reducedMotion ? 'auto' : 'smooth' });
          return say(t(command === 'down' ? 'voiceNav.movedDown' : 'voiceNav.movedUp'));
        case 'lang:en':
        case 'lang:te':
        case 'lang:hi': {
          const next = command.slice(5) as AppLang;
          setAppLanguage(next);
          return say(i18n.t('voiceNav.languageChanged', { lng: next }), undefined, next);
        }
        default:
          break;
      }

      const { best, close } = bestMatch(alts, targets);
      if (best) return act(best.target);
      if (close.length) return readOptions(close.map((m) => m.target));
      say(t('voiceNav.noMatch', { said: alts[0] }), () => readOptions());
    },
    [act, i18n, navigate, readOptions, say, settings.reducedMotion, t],
  );

  handleRef.current = handle;

  // A new page reached by voice: say where we are (voice guidance, if on, reads the rest).
  useEffect(() => {
    if (Date.now() - lastAction.current > 4000) return;
    const id = window.setTimeout(() => {
      if (settings.voiceGuidance) return;
      const title = document.querySelector('main h1')?.textContent?.trim();
      if (title) say(t('voiceNav.youAreOn', { title }));
    }, 900);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => () => stopRef.current?.(), []);

  if (!supported || settings.voiceCommands === false) return null;

  const press = () => {
    if (listening) {
      stopRef.current?.();
      return;
    }
    let introduced = true;
    try {
      introduced = localStorage.getItem(INTRO_KEY) === '1';
      if (!introduced) localStorage.setItem(INTRO_KEY, '1');
    } catch {
      // private mode: just listen
    }
    if (!introduced) {
      setOpen(true);
      say(t('voiceNav.intro'), () => startListening(handleRef.current));
      return;
    }
    startListening(handleRef.current);
  };

  return (
    <div className="relative" data-no-voice>
      {open && (heard || reply || listening) && (
        <div
          className="absolute bottom-full right-0 mb-3 w-[min(19rem,calc(100vw-2rem))] rounded-[6px] bg-ink p-3 text-sm text-paper shadow-elevated dark:bg-paper dark:text-ink"
          role="status"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-paper/60 dark:text-ink/60">
              {listening ? t('voiceNav.listening') : t('voiceNav.title')}
            </p>
            <button
              type="button"
              onClick={() => {
                stopRef.current?.();
                stopSpeaking();
                setOpen(false);
                setReply('');
                setHeard('');
              }}
              className="-m-1 rounded p-1 text-paper/70 hover:text-paper dark:text-ink/70"
              aria-label={t('app.close')}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {heard && <p className="mt-1.5 text-base font-medium">“{heard}”</p>}
          {reply && !listening && <p className="mt-1.5 leading-relaxed text-paper/85 dark:text-ink/80">{reply}</p>}
          {listening && !heard && <p className="mt-1.5 leading-relaxed text-paper/85 dark:text-ink/80">{t('voiceNav.hint')}</p>}
        </div>
      )}
      <button
        type="button"
        onClick={press}
        aria-pressed={listening}
        aria-label={listening ? t('voiceNav.stopListening') : t('voiceNav.button')}
        title={listening ? t('voiceNav.stopListening') : t('voiceNav.button')}
        className={cn(
          'relative inline-flex h-14 w-14 items-center justify-center rounded-full text-white shadow-elevated transition-colors',
          'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ink focus-visible:ring-offset-2',
          listening ? 'bg-verm-ink' : 'bg-verm hover:bg-verm-ink',
        )}
      >
        {listening && <span className="absolute inset-0 rounded-full bg-verm/50 motion-safe:animate-ping" aria-hidden="true" />}
        {listening ? <MicOff className="relative h-6 w-6" aria-hidden="true" /> : <Mic className="relative h-6 w-6" aria-hidden="true" />}
      </button>
    </div>
  );
}
