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

/** Each choice wears the colour of the paper it replaces (see the stack in the hero). */
const ACTIONS = [
  { key: 'learn', to: '/learn', icon: BookOpen, tone: 'bg-doc-note text-doc-note-ink' },
  { key: 'start', to: '/start', icon: PlayCircle, tone: 'bg-doc-form text-doc-form-ink' },
  { key: 'continue', to: '/continue', icon: RotateCcw, tone: 'bg-doc-passbook text-doc-passbook-ink' },
  { key: 'status', to: '/status', icon: Activity, tone: 'bg-doc-pran text-doc-pran-ink' },
  { key: 'profile', to: '/profile-check', icon: ClipboardCheck, tone: 'bg-doc-photo text-doc-photo-ink' },
  { key: 'help', to: '/help', icon: LifeBuoy, tone: 'bg-paper-2 text-ink' },
] as const;

/** One letter per box, the way the paper NPS form is filled in. */
function Boxes({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`flex gap-[3px] ${className}`}>
      {text.split('').map((ch, i) => (
        <span
          key={i}
          className={`flex h-[22px] w-[17px] items-center justify-center border border-doc-form-ink/35 bg-white/40 font-mono text-[12px] text-[#2F4F8A] ${ch === ' ' ? 'border-transparent bg-transparent' : ''}`}
        >
          {ch === ' ' ? '' : ch}
        </span>
      ))}
    </span>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="mono-label absolute -top-3 right-4 rounded-[3px] bg-ink px-2 py-1 text-[10px] text-paper">
      {children}
    </span>
  );
}

/**
 * The paper an applicant handles today: the long registration form, the bank passbook,
 * the PRAN card, the photo and signature. The red notes are the problems PensionSetu catches.
 * Decorative only; the same information is in the text around it.
 */
function PaperStack() {
  const { t } = useTranslation();
  return (
    <div aria-hidden="true" className="relative mx-auto h-[400px] w-full max-w-[560px] select-none lg:h-[440px]">
      {/* Registration form */}
      <div className="paper-sheet absolute left-0 top-6 w-[290px] -rotate-[4deg] rounded-[2px] bg-doc-form p-4 pt-5 text-doc-form-ink">
        <Tag>{t('home.papers.form')}</Tag>
        <div className="flex items-baseline justify-between">
          <span className="mono-label text-[10px]">Subscriber registration</span>
          <span className="font-mono text-[10px]">Form 1</span>
        </div>
        <div className="mt-3 border-t border-doc-form-ink/50 pt-3 space-y-2.5">
          <div>
            <span className="mono-label text-[9px]">Name</span>
            <Boxes text="KOTHA RAMAIAH" className="mt-1" />
            <p className="mt-1.5 -rotate-[1.5deg] font-mono text-[12px] text-verm-ink">{t('home.papers.formNote')}</p>
          </div>
          <div>
            <span className="mono-label text-[9px]">Date of birth</span>
            <Boxes text="15 08 1962" className="mt-1" />
          </div>
          <div>
            <span className="mono-label text-[9px]">Nominee</span>
            <Boxes text="K LAKSHMI" className="mt-1" />
          </div>
        </div>
      </div>

      {/* Bank passbook */}
      <div className="paper-sheet absolute left-[150px] top-[188px] z-[2] w-[250px] rotate-[3deg] rounded-[2px] bg-doc-passbook p-4 pt-5 text-doc-passbook-ink lg:left-[190px]">
        <Tag>{t('home.papers.passbook')}</Tag>
        <div className="border-l-2 border-[#C2321B]/50 pl-3 font-mono text-[12px] leading-[28px]">
          <div className="flex justify-between"><span>Name</span><span>K. RAMAIAH</span></div>
          <div className="flex justify-between"><span>A/c</span><span>XXXX 4521</span></div>
          <div className="flex justify-between"><span>IFSC</span><span>SBIN0001234</span></div>
        </div>
        <p className="mt-1 rotate-[1deg] font-mono text-[12px] text-verm-ink">{t('home.papers.passbookNote')}</p>
      </div>

      {/* PRAN card */}
      <div className="paper-sheet absolute right-0 top-0 w-[220px] rotate-[5deg] rounded-[6px] bg-doc-pran p-4 pt-5 text-doc-pran-ink [background-image:none]">
        <Tag>{t('home.papers.pran')}</Tag>
        <span className="mono-label text-[9px]">Permanent retirement account no.</span>
        <p className="mt-1 font-mono text-[17px] tracking-[0.08em]">1100 •••• 2291</p>
        <div className="mt-3 h-1.5 w-full rounded-[1px] bg-doc-pran-ink/15">
          <div className="h-full w-2/3 rounded-[1px] bg-doc-pran-ink/70" />
        </div>
        <p className="mt-2 font-mono text-[12px] text-verm-ink">{t('home.papers.pranNote')}</p>
      </div>

      {/* Photo and signature */}
      <div className="paper-sheet absolute bottom-0 right-6 z-[3] w-[170px] -rotate-[6deg] rounded-[2px] bg-doc-photo p-4 pt-5 text-doc-photo-ink [background-image:none] lg:right-10">
        <Tag>{t('home.papers.photo')}</Tag>
        <div className="mx-auto flex h-[84px] w-[66px] items-end justify-center overflow-hidden border border-doc-photo-ink/40 bg-white/40">
          <svg width="52" height="64" viewBox="0 0 52 64"><circle cx="26" cy="24" r="11" fill="currentColor" opacity=".45" /><path d="M4 64c2-14 11-20 22-20s20 6 22 20" fill="currentColor" opacity=".45" /></svg>
        </div>
        <svg className="mx-auto mt-2" width="110" height="22" viewBox="0 0 110 22" fill="none"><path d="M3 15c8-12 12 6 18-4s6 8 13 1 7-9 12 1 9-6 14-2 6 6 14 0 12-3 30 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        <p className="mt-1 text-center font-mono text-[12px] text-verm-ink">{t('home.papers.photoNote')}</p>
      </div>
    </div>
  );
}

/** Home: one clear primary action and six plain-language choices. Nothing else competes. */
export function LandingPage() {
  const { t } = useTranslation();
  const intro = `${t('home.title')}. ${t('home.subtitle')} ${t('home.chooseHint')}`;
  useVoiceGuidance(intro);

  return (
    <PublicLayout>
      <section className="mx-auto grid max-w-7xl gap-10 px-5 pb-12 pt-8 sm:px-8 sm:pt-12 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-6 lg:pb-20">
        <div>
          <p className="mono-label flex items-center gap-2 text-mute">
            <span className="h-2 w-2 rounded-full bg-verm" aria-hidden="true" />
            <span>PensionSetu</span>
            <span aria-hidden="true">/</span>
            <span className="text-ink/70 dark:text-paper/70">{t('home.eyebrow')}</span>
          </p>
          <h1 className="display dot-end mt-5 text-[2.6rem] text-ink sm:text-[4rem] lg:text-[4.9rem] dark:text-paper">
            {t('home.title')}
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-mute dark:text-paper/75">{t('home.subtitle')}</p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button asChild size="lg" variant="primary" className="h-14 px-7 text-base">
              <Link to="/start">
                {t('home.primaryCta')}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-14 px-6 text-base">
              <Link to="/continue">{t('home.secondaryCta')}</Link>
            </Button>
          </div>

          <ReadAloudBar className="mt-6 max-w-sm" text={intro} />
        </div>

        <div className="hidden sm:block">
          <PaperStack />
        </div>
      </section>

      <section aria-labelledby="home-actions" className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
        <div className="grid gap-6 border-t border-ink/15 pt-8 lg:grid-cols-[18rem_1fr] dark:border-paper/15">
          <h2 id="home-actions" className="text-2xl font-semibold tracking-tight text-ink dark:text-paper">
            {t('home.chooseTitle')}
          </h2>
          <ul className="grid sm:grid-cols-2 sm:gap-x-10">
            {ACTIONS.map(({ key, to, icon: Icon, tone }) => (
              <li key={key} className="border-b border-ink/15 dark:border-paper/15">
                <Link
                  to={to}
                  className="group flex min-h-[84px] items-center gap-4 py-4 outline-offset-4"
                >
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] ${tone}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold leading-snug tracking-tight text-ink group-hover:underline group-hover:decoration-verm group-hover:decoration-2 group-hover:underline-offset-4 dark:text-paper">
                      {t(`home.actions.${key}.title`)}
                    </span>
                    <span className="mt-0.5 block text-sm leading-snug text-mute dark:text-paper/65">{t(`home.actions.${key}.desc`)}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-faint transition-transform duration-200 ease-out group-hover:translate-x-1 group-hover:text-ink dark:group-hover:text-paper" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="home-how" className="mx-auto max-w-7xl px-5 pb-14 sm:px-8">
        <div className="grid gap-6 border-t border-ink/15 pt-8 lg:grid-cols-[18rem_1fr] dark:border-paper/15">
          <h2 id="home-how" className="text-2xl font-semibold tracking-tight text-ink dark:text-paper">
            {t('home.howTitle')}
          </h2>
          <ol className="grid gap-8 sm:grid-cols-3 sm:gap-6">
            {[1, 2, 3].map((n) => (
              <li key={n} className="border-t-2 border-ink pt-3 dark:border-paper">
                <span className="font-mono text-xs text-mute dark:text-paper/60">0{n}</span>
                <span className="mt-2 block text-lg font-semibold tracking-tight text-ink dark:text-paper">{t(`home.how.${n}.title`)}</span>
                <span className="mt-1 block text-[0.95rem] leading-relaxed text-mute dark:text-paper/70">{t(`home.how.${n}.desc`)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-label={t('home.trustLabel')} className="mx-auto max-w-7xl px-5 sm:px-8">
        <ul className="grid gap-4 border-t border-ink/15 pt-6 text-sm text-mute sm:grid-cols-3 dark:border-paper/15 dark:text-paper/70">
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink dark:text-paper" aria-hidden="true" />
            {t('home.trust.privacy')}
          </li>
          <li className="flex items-start gap-2.5">
            <Languages className="mt-0.5 h-4 w-4 shrink-0 text-ink dark:text-paper" aria-hidden="true" />
            {t('home.trust.language')}
          </li>
          <li className="flex items-start gap-2.5">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-doc-photo-ink dark:text-doc-photo" aria-hidden="true" />
            {t('home.trust.simulated')}
          </li>
        </ul>
      </section>
    </PublicLayout>
  );
}
