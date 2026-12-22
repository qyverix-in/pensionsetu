import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  BookOpen,
  PlayCircle,
  RotateCcw,
  Activity,
  ClipboardCheck,
  LifeBuoy,
  ChevronRight,
  ShieldCheck,
  Languages,
  FlaskConical,
} from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { Button } from '@/components/ui/primitives';
import { useVoiceGuidance } from '@/hooks/useVoiceGuidance';

const ACTIONS = [
  { key: 'learn', to: '/learn', icon: BookOpen, tone: 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100' },
  { key: 'start', to: '/start', icon: PlayCircle, tone: 'bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint' },
  { key: 'continue', to: '/continue', icon: RotateCcw, tone: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' },
  { key: 'status', to: '/status', icon: Activity, tone: 'bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-100' },
  { key: 'profile', to: '/profile-check', icon: ClipboardCheck, tone: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100' },
  { key: 'help', to: '/help', icon: LifeBuoy, tone: 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-100' },
] as const;

/** Home: one clear primary action and six plain-language choices. Nothing else competes. */
export function LandingPage() {
  const { t } = useTranslation();
  const intro = `${t('home.title')}. ${t('home.subtitle')} ${t('home.chooseHint')}`;
  useVoiceGuidance(intro);

  return (
    <PublicLayout>
      <section className="mx-auto max-w-3xl px-4 pt-8 pb-6 sm:pt-12 text-center">
        <p className="text-sm font-bold uppercase tracking-wider text-teal-primary dark:text-mint">{t('home.eyebrow')}</p>
        <h1 className="mt-2 text-3xl sm:text-5xl font-extrabold leading-tight tracking-tight text-teal-deep dark:text-white">
          {t('home.title')}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-lg text-ink/80 dark:text-mint/85">{t('home.subtitle')}</p>

        <div className="mt-6 flex flex-col items-center gap-3">
          <Button asChild size="lg" variant="primary" className="h-14 w-full max-w-sm text-lg">
            <Link to="/start">
              {t('home.primaryCta')}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </Button>
          <Link to="/continue" className="inline-flex min-h-[48px] items-center px-2 text-base font-bold text-teal-primary underline-offset-4 hover:underline dark:text-mint">
            {t('home.secondaryCta')}
          </Link>
        </div>

        <ReadAloudBar className="mx-auto mt-5 max-w-sm text-left" text={intro} />
      </section>

      <section aria-labelledby="home-actions" className="mx-auto max-w-5xl px-4 pb-8">
        <h2 id="home-actions" className="mb-3 text-xl font-extrabold text-teal-deep dark:text-white">
          {t('home.chooseTitle')}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ACTIONS.map(({ key, to, icon: Icon, tone }) => (
            <li key={key}>
              <Link
                to={to}
                className="group flex min-h-[92px] items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-card transition-colors hover:border-teal-primary focus-visible:border-teal-primary"
              >
                <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
                  <Icon className="h-7 w-7" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-extrabold leading-snug text-teal-deep dark:text-white">
                    {t(`home.actions.${key}.title`)}
                  </span>
                  <span className="block text-sm text-muted-foreground">{t(`home.actions.${key}.desc`)}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="home-how" className="mx-auto max-w-5xl px-4 pb-8">
        <h2 id="home-how" className="mb-3 text-xl font-extrabold text-teal-deep dark:text-white">
          {t('home.howTitle')}
        </h2>
        <ol className="grid gap-3 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <li key={n} className="flex gap-3 rounded-2xl border border-border bg-ivory/70 p-4 dark:bg-[#0B2A2B]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-deep text-base font-extrabold text-white dark:bg-mint dark:text-teal-deep">
                {n}
              </span>
              <span>
                <span className="block font-bold text-teal-deep dark:text-white">{t(`home.how.${n}.title`)}</span>
                <span className="block text-sm text-muted-foreground">{t(`home.how.${n}.desc`)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label={t('home.trustLabel')} className="mx-auto max-w-5xl px-4">
        <ul className="grid gap-2 text-sm sm:grid-cols-3">
          <li className="flex items-start gap-2 text-ink/85 dark:text-mint/85">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
            {t('home.trust.privacy')}
          </li>
          <li className="flex items-start gap-2 text-ink/85 dark:text-mint/85">
            <Languages className="mt-0.5 h-5 w-5 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
            {t('home.trust.language')}
          </li>
          <li className="flex items-start gap-2 text-ink/85 dark:text-mint/85">
            <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-violet-700 dark:text-violet-300" aria-hidden="true" />
            {t('home.trust.simulated')}
          </li>
        </ul>
      </section>
    </PublicLayout>
  );
}
