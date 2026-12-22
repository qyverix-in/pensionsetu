import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircleQuestion, X, Send, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, Input } from '@/components/ui/primitives';
import { askSetuAssistant } from '@/services/assistantKb';
import type { AppLang } from '@/types';

interface Msg {
  id: number;
  sender: 'bot' | 'user';
  text: string;
}

const SUGGESTIONS = [
  'DOB mismatch',
  'Minor nominee guardian',
  'Offline recovery',
  'On-device OCR',
  'Readiness score',
];

export function SetuAssistantWidget() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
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

  const send = (text?: string) => {
    const query = (text ?? input).trim();
    if (!query) return;
    const reply = askSetuAssistant(query, lang);
    setMessages((prev) => [
      ...prev,
      { id: Date.now(), sender: 'user', text: query },
      { id: Date.now() + 1, sender: 'bot', text: reply },
    ]);
    setInput('');
  };

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-40">
      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            aria-label={t('assistant.title')}
            className="mb-3 w-[calc(100vw-2rem)] sm:w-[360px] rounded-2xl border border-border bg-white shadow-elevated overflow-hidden dark:bg-[#0B2627]"
          >
            <div className="flex items-center justify-between bg-teal-deep px-4 py-3 text-white">
              <div>
                <h2 className="text-sm font-bold">{t('assistant.title')}</h2>
                <p className="text-[11px] text-mint/85 flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Local knowledge base
                </p>
              </div>
              <button
                type="button"
                aria-label={t('app.close')}
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="h-64 overflow-y-auto p-3.5 space-y-2.5 bg-ivory/60 dark:bg-[#071F20]">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.sender === 'user'
                      ? 'ml-8 rounded-2xl rounded-br-sm bg-teal-deep px-3.5 py-2 text-xs text-white'
                      : 'mr-6 rounded-2xl rounded-bl-sm bg-white border border-border px-3.5 py-2.5 text-xs text-ink leading-relaxed dark:bg-[#0D3031] dark:text-[#EEF7F5]'
                  }
                >
                  {m.text}
                </div>
              ))}
              <div ref={endRef} />
            </div>

            <div className="px-3 pt-2 pb-1 flex gap-1.5 overflow-x-auto bg-white dark:bg-[#0B2627] border-t border-border">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="shrink-0 rounded-full border border-mint bg-teal-soft px-2.5 py-1 text-[11px] font-semibold text-teal-deep hover:bg-mint/40 dark:bg-teal-deep dark:text-mint dark:border-mint/30"
                >
                  {s}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
              className="flex items-center gap-2 p-3 bg-white dark:bg-[#0B2627]"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t('assistant.placeholder')}
                aria-label={t('assistant.placeholder')}
                className="h-10 text-xs"
              />
              <Button type="submit" size="icon" variant="secondary" aria-label={t('assistant.send')} className="h-10 w-10 shrink-0">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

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
  );
}
