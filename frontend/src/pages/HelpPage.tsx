import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  MessageCircleQuestion,
  ChevronDown,
  FileText,
  Smartphone,
  Landmark,
  Upload,
  UserCheck,
  Users,
  ShieldAlert,
  UserRoundSearch,
  Type,
} from 'lucide-react';
import { InstallAppCard } from '@/components/InstallAppCard';
import { PublicLayout } from '@/components/PublicLayout';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { Button } from '@/components/ui/primitives';
import { useVoiceGuidance } from '@/hooks/useVoiceGuidance';
import { cn } from '@/lib/utils';

const ALTERNATIVES = [
  { key: 'digilocker', icon: Smartphone },
  { key: 'ckyc', icon: FileText },
  { key: 'bank', icon: Landmark },
  { key: 'upload', icon: Upload },
  { key: 'pop', icon: UserCheck },
  { key: 'family', icon: Users },
] as const;

const FAQS = ['safe', 'cost', 'time', 'mistake', 'lost', 'language', 'approve', 'returns'] as const;

export function openAssistant(question?: string) {
  window.dispatchEvent(new CustomEvent('ps:open-assistant', { detail: { question } }));
}

export function HelpPage() {
  const { t } = useTranslation();
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  useVoiceGuidance(`${t('help.title')}. ${t('help.subtitle')}`);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-7">
        <header className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-teal-deep dark:text-white">{t('help.title')}</h1>
          <p className="text-lg text-ink/80 dark:text-mint/85">{t('help.subtitle')}</p>
        </header>

        <InstallAppCard />

        <section className="rounded-2xl bg-teal-deep p-5 text-white dark:bg-[#1B1A18]">
          <div className="flex items-start gap-3">
            <MessageCircleQuestion className="h-8 w-8 shrink-0 text-mint" aria-hidden="true" />
            <div className="space-y-3">
              <div>
                <h2 className="text-xl font-extrabold">{t('help.askTitle')}</h2>
                <p className="text-mint/90">{t('help.askBody')}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="accent" size="lg" onClick={() => openAssistant()}>
                  {t('help.askCta')}
                </Button>
                {(['q1', 'q2', 'q3'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => openAssistant(t(`help.quick.${q}`))}
                    className="min-h-[44px] rounded-full border border-mint/40 px-3.5 py-2 text-left text-sm font-semibold text-mint hover:bg-white/10"
                  >
                    {t(`help.quick.${q}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="alt-title" className="space-y-3">
          <div>
            <h2 id="alt-title" className="text-2xl font-extrabold text-teal-deep dark:text-white">{t('help.altTitle')}</h2>
            <p className="text-muted-foreground">{t('help.altBody')}</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {ALTERNATIVES.map(({ key, icon: Icon }) => (
              <li key={key} className="flex gap-3 rounded-2xl border border-border bg-card p-4">
                <Icon className="mt-0.5 h-6 w-6 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
                <div>
                  <p className="font-extrabold text-teal-deep dark:text-white">{t(`help.alt.${key}.title`)}</p>
                  <p className="text-sm text-ink/80 dark:text-mint/85">{t(`help.alt.${key}.body`)}</p>
                </div>
              </li>
            ))}
          </ul>
          <ReadAloudBar text={`${t('help.altTitle')}. ${ALTERNATIVES.map(({ key }) => `${t(`help.alt.${key}.title`)}: ${t(`help.alt.${key}.body`)}`).join(' ')}`} />
        </section>

        <section aria-labelledby="faq-title" className="space-y-3">
          <h2 id="faq-title" className="text-2xl font-extrabold text-teal-deep dark:text-white">{t('help.faqTitle')}</h2>
          <ul className="space-y-2">
            {FAQS.map((key) => {
              const isOpen = openFaq === key;
              return (
                <li key={key} className="rounded-2xl border border-border bg-card">
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : key)}
                      className="flex w-full items-center justify-between gap-3 p-4 text-left text-base font-bold text-teal-deep dark:text-white min-h-[56px]"
                    >
                      {t(`help.faq.${key}.q`)}
                      <ChevronDown className={cn('h-5 w-5 shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
                    </button>
                  </h3>
                  {isOpen && <p className="px-4 pb-4 text-base leading-relaxed text-ink/85 dark:text-mint/85">{t(`help.faq.${key}.a`)}</p>}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-4">
            <UserRoundSearch className="h-6 w-6 text-teal-primary dark:text-mint" aria-hidden="true" />
            <p className="mt-2 font-extrabold text-teal-deep dark:text-white">{t('help.personTitle')}</p>
            <p className="text-sm text-ink/80 dark:text-mint/85">{t('help.personBody')}</p>
            <Link to="/continue" className="mt-2 inline-block text-sm font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
              {t('help.personCta')} →
            </Link>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <Type className="h-6 w-6 text-teal-primary dark:text-mint" aria-hidden="true" />
            <p className="mt-2 font-extrabold text-teal-deep dark:text-white">{t('help.a11yTitle')}</p>
            <p className="text-sm text-ink/80 dark:text-mint/85">{t('help.a11yBody')}</p>
          </div>
        </section>

        <div role="note" className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100">
          <ShieldAlert className="h-6 w-6 shrink-0 text-rose-600" aria-hidden="true" />
          <p>
            <strong>{t('help.fraudTitle')}</strong> {t('help.fraudBody')}
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}
