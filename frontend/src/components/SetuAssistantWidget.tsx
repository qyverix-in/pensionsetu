import { useState, useRef, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MessageCircleQuestion, X, Send, ShieldCheck, Volume2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, Input } from '@/components/ui/primitives';
import { askSetuAssistant, type AssistantContext } from '@/services/assistantKb';
import { useSpeech } from '@/hooks/useSpeech';
import { VoiceNavigator } from '@/components/VoiceNavigator';
import type { AppLang } from '@/types';

interface Msg {
  id: number;
  sender: 'bot' | 'user';
  text: string;
}

/** Suggested questions depend on where the citizen is. */
function suggestionKeys(path: string, ctx: AssistantContext | null): string[] {
  if (ctx?.issue) return ['explainIssue', 'whyMatters', 'askOfficer'];
  if (path.startsWith('/onboarding')) {
    const step = ctx?.step ?? 0;
    if (step === 2) return ['kycWhich', 'noOtp', 'simulated'];
    if (step === 5) return ['docTips', 'replaceDoc', 'privacy'];
    if (step === 7) return ['minorNominee', 'nomineeShare', 'whatNominee'];
    if (step === 8) return ['fundChoice', 'tiers', 'returns'];
    return ['thisStep', 'saveProgress', 'readiness'];
  }
  if (path.startsWith('/tatkal') || path.startsWith('/profile-completeness')) return ['tatkalDeadline', 'debitFreeze', 'contributeContinue'];
  if (path.startsWith('/learn')) return ['whatNps', 'npsVsEpf', 'returns'];
  if (path.startsWith('/tracking')) return ['statusMeaning', 'correction', 'readiness'];
  return ['whatNps', 'documents', 'noOtp'];
}

export function SetuAssistantWidget() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const location = useLocation();
  const speech = useSpeech();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [context, setContext] = useState<AssistantContext | null>(null);
  const [messages, setMessages] = useState<Msg[]>([
    { id: 1, sender: 'bot', text: t('assistant.greeting') },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === 1
        ? [{ id: 1, sender: 'bot', text: t('assistant.greeting') }]
        : prev,
    );
  }, [lang, t]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  // Pages describe where the citizen is (wizard step, current open issue) so answers can be specific.
  useEffect(() => {
    const onContext = (e: Event) => setContext((e as CustomEvent<AssistantContext | null>).detail ?? null);
    const onIssue = (e: Event) => {
      const issue = (e as CustomEvent<AssistantContext['issue']>).detail ?? null;
      setContext((prev) => ({ ...(prev ?? {}), issue }));
    };
    window.addEventListener('ps:assistant-context', onContext);
    window.addEventListener('ps:assistant-context-issue', onIssue);
    return () => {
      window.removeEventListener('ps:assistant-context', onContext);
      window.removeEventListener('ps:assistant-context-issue', onIssue);
    };
  }, []);

  // Context belongs to a page: forget it when the citizen navigates elsewhere.
  useEffect(() => {
    if (!location.pathname.startsWith('/onboarding')) setContext(null);
    else setContext((prev) => (prev ? { ...prev, issue: null } : prev));
  }, [location.pathname]);

  const send = (text?: string, intent?: string) => {
    const query = (text ?? input).trim();
    if (!query) return;
    const reply = askSetuAssistant(query, lang, { ...(context ?? {}), path: location.pathname, intent });
    setMessages((prev) => [
      ...prev,
      { id: Date.now(), sender: 'user', text: query },
      { id: Date.now() + 1, sender: 'bot', text: reply },
    ]);
    setInput('');
  };

  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen(true);
      const detail = (e as CustomEvent<{ question?: string; intent?: string }>).detail;
      if (detail?.question) window.setTimeout(() => sendRef.current(detail.question, detail.intent), 50);
    };
    window.addEventListener('ps:open-assistant', onOpen);
    return () => window.removeEventListener('ps:open-assistant', onOpen);
  }, []);

  const suggestions = useMemo(() => suggestionKeys(location.pathname, context), [location.pathname, context]);
  const lastBot = [...messages].reverse().find((m) => m.sender === 'bot');

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-40">
      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            aria-label={t('assistant.title')}
            className="mb-3 w-[calc(100vw-2rem)] sm:w-[360px] rounded-2xl border border-border bg-paper-sheet shadow-elevated overflow-hidden dark:bg-[#1B1A18]"
          >
            <div className="flex items-center justify-between bg-teal-deep px-4 py-3 text-white">
              <div>
                <h2 className="text-sm font-bold">{t('assistant.title')}</h2>
                <p className="text-[11px] text-mint/85 flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  {t('assistant.subtitle')}
                </p>
              </div>
              {lastBot && (
                <button
                  type="button"
                  aria-label={t('assistant.readAloud')}
                  onClick={() => (speech.active ? speech.stop() : void speech.say(lastBot.text))}
                  aria-pressed={speech.active}
                  className="ml-auto mr-1 rounded-lg p-1.5 hover:bg-white/10"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                aria-label={t('app.close')}
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div role="log" aria-live="polite" aria-relevant="additions" aria-label={t('assistant.title')} className="h-72 overflow-y-auto p-3.5 space-y-2.5 bg-ivory/60 dark:bg-[#121110]">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.sender === 'user'
                      ? 'ml-8 rounded-2xl rounded-br-sm bg-teal-deep px-3.5 py-2 text-sm text-white'
                      : 'mr-6 rounded-2xl rounded-bl-sm bg-paper-sheet border border-border px-3.5 py-2.5 text-sm text-ink leading-relaxed dark:bg-[#282623] dark:text-[#F1EEE6]'
                  }
                >
                  {m.text}
                </div>
              ))}
              <div ref={endRef} />
            </div>

            <div className="px-3 pt-2 pb-1 flex gap-1.5 overflow-x-auto bg-paper-sheet dark:bg-[#1B1A18] border-t border-border">
              {suggestions.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => send(t(`assistant.suggest.${k}`), k)}
                  className="shrink-0 rounded-full border border-mint bg-teal-soft px-3 py-1.5 text-xs font-semibold text-teal-deep hover:bg-mint/40 dark:bg-teal-deep dark:text-mint dark:border-mint/30"
                >
                  {t(`assistant.suggest.${k}`)}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
              className="flex items-center gap-2 p-3 bg-paper-sheet dark:bg-[#1B1A18]"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t('assistant.placeholder')}
                aria-label={t('assistant.placeholder')}
                className="h-11 text-sm"
              />
              <Button type="submit" size="icon" variant="secondary" aria-label={t('assistant.send')} className="h-10 w-10 shrink-0">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      <div className="flex items-center justify-end gap-2.5">
      <VoiceNavigator />
      <Button
        type="button"
        variant="primary"
        size="md"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t('assistant.title')}
        className="rounded-full shadow-elevated px-4 h-12"
      >
        <MessageCircleQuestion className="h-5 w-5" aria-hidden="true" />
        <span className="hidden sm:inline">{t('assistant.title')}</span>
      </Button>
      </div>
    </div>
  );
}
