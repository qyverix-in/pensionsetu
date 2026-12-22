import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  Landmark,
  Coins,
  Scale,
  Layers,
  PieChart,
  ClipboardList,
  Zap,
  Sunset,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { PensionCalculator } from '@/components/PensionCalculator';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { Button } from '@/components/ui/primitives';
import { useVoiceGuidance } from '@/hooks/useVoiceGuidance';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 'what', icon: Landmark },
  { id: 'contributions', icon: Coins },
  { id: 'epf', icon: Scale },
  { id: 'tiers', icon: Layers },
  { id: 'funds', icon: PieChart },
  { id: 'need', icon: ClipboardList },
  { id: 'tatkal', icon: Zap },
  { id: 'exit', icon: Sunset },
] as const;

const EPF_ROWS = ['who', 'contrib', 'returns', 'withdraw', 'portable'] as const;

/** Plain-language explainer: one idea per section, opened one at a time. */
export function LearnPage() {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(() => (typeof window !== 'undefined' && window.location.hash ? window.location.hash.slice(1) : 'what'));
  useVoiceGuidance(`${t('learn.title')}. ${t('learn.subtitle')}`);

  const points = (id: string) => t(`learn.s.${id}.points`, { returnObjects: true }) as unknown as string[];

  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <header className="space-y-2">
          <p className="text-sm font-bold uppercase tracking-wider text-teal-primary dark:text-mint">{t('learn.eyebrow')}</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-teal-deep dark:text-white">{t('learn.title')}</h1>
          <p className="text-lg text-ink/80 dark:text-mint/85">{t('learn.subtitle')}</p>
        </header>

        <nav aria-label={t('learn.jumpTo')} className="flex flex-wrap gap-2">
          {SECTIONS.map(({ id }) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={() => setOpen(id)}
              className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-card px-3.5 py-2 text-sm font-semibold text-teal-deep hover:border-teal-primary dark:text-mint"
            >
              {t(`learn.s.${id}.title`)}
            </a>
          ))}
          <a href="#calculator" className="inline-flex min-h-[44px] items-center rounded-full border border-teal-primary bg-teal-soft px-3.5 py-2 text-sm font-bold text-teal-deep dark:bg-teal-deep dark:text-mint">
            {t('calc.title')}
          </a>
        </nav>

        <ul className="space-y-3">
          {SECTIONS.map(({ id, icon: Icon }) => {
            const isOpen = open === id;
            const list = points(id);
            return (
              <li key={id} id={id} className="scroll-mt-24 rounded-2xl border border-border bg-card shadow-card">
                <h2>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`${id}-panel`}
                    onClick={() => setOpen(isOpen ? null : id)}
                    className="flex w-full items-center gap-3 p-4 text-left min-h-[64px]"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <span className="flex-1">
                      <span className="block text-lg font-extrabold text-teal-deep dark:text-white">{t(`learn.s.${id}.title`)}</span>
                      <span className="block text-sm text-muted-foreground">{t(`learn.s.${id}.summary`)}</span>
                    </span>
                    <ChevronDown className={cn('h-5 w-5 shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
                  </button>
                </h2>
                {isOpen && (
                  <div id={`${id}-panel`} className="space-y-4 border-t border-border px-4 pb-5 pt-4">
                    {id === 'epf' ? (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[480px] text-left text-sm">
                          <caption className="sr-only">{t('learn.s.epf.title')}</caption>
                          <thead>
                            <tr className="border-b border-border">
                              <th scope="col" className="py-2 pr-3" />
                              <th scope="col" className="py-2 pr-3 font-extrabold text-teal-deep dark:text-white">NPS</th>
                              <th scope="col" className="py-2 font-extrabold text-teal-deep dark:text-white">EPF</th>
                            </tr>
                          </thead>
                          <tbody>
                            {EPF_ROWS.map((row) => (
                              <tr key={row} className="border-b border-border/60 align-top">
                                <th scope="row" className="py-2.5 pr-3 font-bold">{t(`learn.epf.${row}.label`)}</th>
                                <td className="py-2.5 pr-3">{t(`learn.epf.${row}.nps`)}</td>
                                <td className="py-2.5">{t(`learn.epf.${row}.epf`)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                    {Array.isArray(list) && (
                      <ul className="space-y-2.5">
                        {list.map((p, i) => (
                          <li key={i} className="flex gap-2.5 text-base leading-relaxed text-ink dark:text-mint/90">
                            <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-teal-primary dark:bg-mint" aria-hidden="true" />
                            <span>{p}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <ReadAloudBar text={`${t(`learn.s.${id}.title`)}. ${t(`learn.s.${id}.summary`)} ${Array.isArray(list) ? list.join(' ') : ''}`} />
                    {id === 'need' && (
                      <Button asChild variant="primary" size="lg">
                        <Link to="/start">
                          {t('home.primaryCta')}
                          <ArrowRight className="h-5 w-5" aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <PensionCalculator />

        <section className="rounded-2xl border border-border bg-ivory/70 p-4 text-sm dark:bg-[#1B1A18]">
          <p className="font-bold text-teal-deep dark:text-white">{t('learn.officialTitle')}</p>
          <p className="mt-1 text-muted-foreground">{t('learn.officialBody')}</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {[
              ['https://www.pfrda.org.in', 'PFRDA'],
              ['https://npscra.nsdl.co.in', 'NPS CRA'],
              ['https://www.npstrust.org.in', 'NPS Trust'],
            ].map(([href, label]) => (
              <li key={href}>
                <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
                  {label}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">({t('common.opensNewTab')})</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <div className="sticky bottom-3 z-20 flex justify-center">
          <Button asChild size="lg" variant="primary" className="h-14 w-full max-w-sm text-lg shadow-elevated">
            <Link to="/start">
              {t('learn.readyCta')}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </PublicLayout>
  );
}
