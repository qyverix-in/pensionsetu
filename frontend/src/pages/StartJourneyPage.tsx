import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Fingerprint,
  HelpCircle,
  Landmark,
  Loader2,
  Smartphone,
  Upload,
  Zap,
  IdCard,
  Camera,
  PenLine,
  Users,
  Info,
} from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { SimulatedBadge } from '@/components/SimulatedBadge';
import { Button, Input, Label, FieldError } from '@/components/ui/primitives';
import { useAuth } from '@/contexts/AuthContext';
import { useVoiceGuidance } from '@/hooks/useVoiceGuidance';
import { api, ApiError } from '@/lib/api';
import { continuePath } from '@/lib/journey';
import { cn } from '@/lib/utils';
import type { ApplicationData, AppLang, JourneyType } from '@/types';

type Screen = 'pran' | 'bank' | 'kyc' | 'existing' | 'plan';
type KycRoute = 'aadhaar_otp' | 'digilocker' | 'ckyc' | 'manual_upload' | 'bank_kyc';

/** Mirrors Application::requiredDocuments() on the server: never ask for what a verified source supplies. */
const DOCS: Record<KycRoute, string[]> = {
  aadhaar_otp: ['photo', 'signature', 'bank_proof'],
  digilocker: ['photo', 'signature', 'bank_proof'],
  ckyc: ['photo', 'signature', 'bank_proof'],
  bank_kyc: ['photo', 'signature'],
  manual_upload: ['identity_proof', 'address_proof', 'photo', 'signature', 'bank_proof'],
};
const DOC_ICON: Record<string, typeof IdCard> = {
  identity_proof: IdCard,
  address_proof: FileText,
  photo: Camera,
  signature: PenLine,
  bank_proof: Landmark,
};
const KYC_OPTIONS: Array<{ route: KycRoute; icon: typeof Fingerprint }> = [
  { route: 'aadhaar_otp', icon: Fingerprint },
  { route: 'digilocker', icon: Smartphone },
  { route: 'ckyc', icon: FileText },
  { route: 'manual_upload', icon: Upload },
];

function BigChoice({
  icon: Icon,
  title,
  desc,
  onClick,
  selected,
  badge,
}: {
  icon: typeof Zap;
  title: string;
  desc?: string;
  onClick: () => void;
  selected?: boolean;
  badge?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'flex w-full items-center gap-4 rounded-2xl border-2 bg-card p-4 text-left transition-colors min-h-[84px]',
        selected ? 'border-teal-primary bg-teal-soft dark:bg-teal-deep/60' : 'border-border hover:border-teal-primary',
      )}
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-extrabold text-teal-deep dark:text-white">{title}</span>
        {desc && <span className="block text-sm text-muted-foreground">{desc}</span>}
        {badge}
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

/**
 * "Start pension registration": a few one-question screens that pick the right journey
 * (regular, Tatkal on bank KYC, or completing an existing PRAN), then show exactly what
 * will be needed BEFORE anything is typed.
 */
export function StartJourneyPage() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();

  const initialJourney = (params.get('journey') as JourneyType | null) ?? null;
  const initialKyc = (params.get('kyc') as KycRoute | null) ?? null;
  const [screen, setScreen] = useState<Screen>(initialJourney && initialJourney !== 'existing_pran' ? 'plan' : initialJourney === 'existing_pran' ? 'existing' : 'pran');
  const [history, setHistory] = useState<Screen[]>([]);
  const [journey, setJourney] = useState<JourneyType>(initialJourney ?? 'regular');
  const [kyc, setKyc] = useState<KycRoute>(initialKyc ?? (initialJourney === 'tatkal' ? 'bank_kyc' : 'aadhaar_otp'));
  const [pran, setPran] = useState('');
  const [pranDate, setPranDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const notice = (location.state as { notice?: string } | null)?.notice;

  const go = (next: Screen) => {
    setHistory((h) => [...h, screen]);
    setScreen(next);
    setError(null);
  };
  const back = () => {
    const prev = history[history.length - 1];
    if (prev) {
      setHistory((h) => h.slice(0, -1));
      setScreen(prev);
    }
  };

  const choose = (j: JourneyType, route: KycRoute) => {
    setJourney(j);
    setKyc(route);
    setParams({ journey: j, kyc: route }, { replace: true });
    go('plan');
  };

  const stepNo = { pran: 1, bank: 2, kyc: 3, existing: 2, plan: journey === 'regular' ? 4 : 3 }[screen];
  const stepTotal = journey === 'regular' && screen !== 'existing' ? 4 : 3;
  const headline = t(`start.${screen}.title`);
  useVoiceGuidance(`${headline}. ${t(`start.${screen}.desc`)}`);

  const begin = async () => {
    if (!user) {
      const next = journey === 'existing_pran' ? '/start?journey=existing_pran' : `/start?journey=${journey}&kyc=${kyc}`;
      navigate(`/register?next=${encodeURIComponent(next)}`);
      return;
    }
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const body: Record<string, unknown> = { language: lang, journey_type: journey, kyc_route: kyc };
      if (journey === 'existing_pran') {
        body.existing_pran = pran.replace(/\s+/g, '');
        body.pran_generated_on = pranDate;
      }
      let res = await api.post<{ application: ApplicationData; resumed?: boolean }>('/applications', body);
      let app = res.application;
      // A fresh draft can still switch between regular and Tatkal.
      if (res.resumed && journey !== 'existing_pran' && (app.journey_type ?? 'regular') !== journey && !app.pran && ['draft', 'correction_required', 'ready_to_submit'].includes(app.status)) {
        res = await api.patch<{ application: ApplicationData }>(`/applications/${app.uuid}/journey`, { journey_type: journey });
        app = res.application;
      }
      qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
      navigate(continuePath(app), { state: res.resumed ? { notice: 'resumed' } : undefined });
    } catch (err) {
      if (err instanceof ApiError) {
        const errs = (err.data as { errors?: Record<string, string[]> } | undefined)?.errors ?? {};
        setFieldErrors(Object.fromEntries(Object.entries(errs).map(([k, v]) => [k, v[0]])));
        setError(err.message);
      } else {
        setError(t('common.somethingWrong'));
      }
    } finally {
      setBusy(false);
    }
  };

  const docs = DOCS[journey === 'tatkal' ? 'bank_kyc' : kyc];

  return (
    <PublicLayout>
      <div className="mx-auto max-w-xl px-4 py-6 sm:py-10 space-y-5">
        {notice === 'noApplication' && (
          <div role="status" className="flex gap-2 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm font-semibold text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
            <Info className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('start.noApplication')}
          </div>
        )}

        {/* Where am I? */}
        <div className="flex items-center justify-between gap-3">
          {history.length > 0 ? (
            <button type="button" onClick={back} className="inline-flex min-h-[44px] items-center gap-1.5 text-base font-bold text-teal-primary dark:text-mint">
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              {t('app.back')}
            </button>
          ) : (
            <span />
          )}
          <span className="text-sm font-bold text-muted-foreground">{t('start.progress', { n: stepNo, total: stepTotal })}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full rounded-full bg-teal-primary transition-all" style={{ width: `${(stepNo / stepTotal) * 100}%` }} />
        </div>

        <header className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-teal-deep dark:text-white">{headline}</h1>
          <p className="text-base text-ink/80 dark:text-mint/85">{t(`start.${screen}.desc`)}</p>
        </header>

        {screen === 'pran' && (
          <div className="space-y-3">
            <BigChoice icon={CheckCircle2} title={t('start.pran.yes')} desc={t('start.pran.yesDesc')} onClick={() => { setJourney('existing_pran'); go('existing'); }} />
            <BigChoice icon={ArrowRight} title={t('start.pran.no')} desc={t('start.pran.noDesc')} onClick={() => go('bank')} />
            <details className="rounded-xl border border-border bg-ivory/70 p-3 text-sm dark:bg-[#1B1A18]">
              <summary className="cursor-pointer font-bold text-teal-deep dark:text-mint">
                <HelpCircle className="mr-1 inline h-4 w-4" aria-hidden="true" />
                {t('start.pran.unsure')}
              </summary>
              <p className="mt-2 text-ink/85 dark:text-mint/85">{t('start.pran.unsureBody')}</p>
            </details>
          </div>
        )}

        {screen === 'bank' && (
          <div className="space-y-3">
            <BigChoice
              icon={Zap}
              title={t('start.bank.yes')}
              desc={t('start.bank.yesDesc')}
              badge={<SimulatedBadge service="identity" className="mt-1.5" />}
              onClick={() => choose('tatkal', 'bank_kyc')}
            />
            <BigChoice icon={ArrowRight} title={t('start.bank.no')} desc={t('start.bank.noDesc')} onClick={() => go('kyc')} />
            <details className="rounded-xl border border-border bg-ivory/70 p-3 text-sm dark:bg-[#1B1A18]">
              <summary className="cursor-pointer font-bold text-teal-deep dark:text-mint">
                <HelpCircle className="mr-1 inline h-4 w-4" aria-hidden="true" />
                {t('start.bank.whatIs')}
              </summary>
              <p className="mt-2 text-ink/85 dark:text-mint/85">{t('start.bank.whatIsBody')}</p>
            </details>
          </div>
        )}

        {screen === 'kyc' && (
          <div className="space-y-3">
            {KYC_OPTIONS.map(({ route, icon }) => (
              <BigChoice
                key={route}
                icon={icon}
                title={t(`start.kycOpt.${route}.title`)}
                desc={t(`start.kycOpt.${route}.desc`)}
                selected={kyc === route}
                badge={route !== 'manual_upload' ? <SimulatedBadge service="identity" className="mt-1.5" /> : undefined}
                onClick={() => choose('regular', route)}
              />
            ))}
            <p className="text-sm text-muted-foreground">
              {t('start.kycAltHint')}{' '}
              <Link to="/help" className="font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
                {t('nav.help')}
              </Link>
            </p>
          </div>
        )}

        {screen === 'existing' && !user && (
          <div className="space-y-3">
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
              {t('start.existing.why')}
            </div>
            <p className="text-base">{t('start.existing.signInFirst')}</p>
            <Button type="button" variant="primary" size="lg" className="h-14 w-full text-lg" onClick={() => void begin()}>
              {t('start.createAccount')}
            </Button>
            <p className="text-center text-sm">
              {t('start.haveAccount')}{' '}
              <Link to={`/login?next=${encodeURIComponent('/start?journey=existing_pran')}`} className="font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
                {t('nav.login')}
              </Link>
            </p>
          </div>
        )}

        {screen === 'existing' && user && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void begin();
            }}
          >
            <div>
              <Label htmlFor="ex-pran">{t('start.existing.pranLabel')}</Label>
              <Input
                id="ex-pran"
                inputMode="numeric"
                autoComplete="off"
                maxLength={14}
                value={pran}
                onChange={(e) => setPran(e.target.value.replace(/[^\d\s]/g, ''))}
                aria-invalid={Boolean(fieldErrors.existing_pran)}
                aria-describedby="ex-pran-hint"
                className="h-12 text-lg tracking-widest"
              />
              <p id="ex-pran-hint" className="mt-1 text-sm text-muted-foreground">{t('start.existing.pranHint')}</p>
              <FieldError htmlFor="ex-pran" message={fieldErrors.existing_pran} />
            </div>
            <div>
              <Label htmlFor="ex-date">{t('start.existing.dateLabel')}</Label>
              <Input
                id="ex-date"
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                value={pranDate}
                onChange={(e) => setPranDate(e.target.value)}
                aria-invalid={Boolean(fieldErrors.pran_generated_on)}
                className="h-12 text-lg"
              />
              <p className="mt-1 text-sm text-muted-foreground">{t('start.existing.dateHint')}</p>
              <FieldError htmlFor="ex-date" message={fieldErrors.pran_generated_on} />
            </div>
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
              {t('start.existing.why')}
            </div>
            {error && !Object.keys(fieldErrors).length && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
            <Button type="submit" variant="primary" size="lg" className="h-14 w-full text-lg" disabled={busy || (Boolean(user) && (pran.replace(/\s/g, '').length !== 12 || !pranDate))}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
              {user ? t('start.existing.cta') : t('start.createAccount')}
            </Button>
          </form>
        )}

        {screen === 'plan' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
              <p className="text-sm font-bold uppercase tracking-wide text-teal-primary dark:text-mint">{t('start.plan.journeyLabel')}</p>
              <p className="text-xl font-extrabold text-teal-deep dark:text-white">{t(`start.journey.${journey}`)}</p>
              <p className="text-sm text-muted-foreground">{t(`start.journeyDesc.${journey}`)}</p>
              <p className="flex items-center gap-1.5 pt-1 text-sm font-semibold text-ink/80 dark:text-mint/85">
                <Clock className="h-4 w-4" aria-hidden="true" />
                {t(`start.time.${journey}`)}
              </p>
            </div>

            <section aria-labelledby="docs-title" className="space-y-2">
              <h2 id="docs-title" className="text-lg font-extrabold text-teal-deep dark:text-white">{t('start.plan.docsTitle')}</h2>
              <ul className="space-y-2">
                {docs.map((d) => {
                  const Icon = DOC_ICON[d] ?? FileText;
                  return (
                    <li key={d} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                      <Icon className="h-5 w-5 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
                      <span className="text-base font-semibold">{t(`start.doc.${d}`)}</span>
                    </li>
                  );
                })}
                <li className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                  <Users className="h-5 w-5 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
                  <span className="text-base font-semibold">{t('start.doc.nominee')}</span>
                </li>
              </ul>
              {kyc !== 'manual_upload' && <p className="text-sm text-emerald-800 dark:text-emerald-300">{t('start.plan.fewerDocs')}</p>}
            </section>

            <section aria-labelledby="next-title" className="space-y-2">
              <h2 id="next-title" className="text-lg font-extrabold text-teal-deep dark:text-white">{t('start.plan.nextTitle')}</h2>
              <ol className="space-y-1.5 text-base">
                {(t(`start.steps.${journey}`, { returnObjects: true }) as unknown as string[]).map((s, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-deep text-xs font-bold text-white dark:bg-mint dark:text-teal-deep">{i + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
            </section>

            <ReadAloudBar text={`${t(`start.journey.${journey}`)}. ${t('start.plan.docsTitle')}: ${docs.map((d) => t(`start.doc.${d}`)).join(', ')}.`} />

            {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
            <Button type="button" variant="primary" size="lg" className="h-14 w-full text-lg" onClick={() => void begin()} disabled={busy}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
              {user ? t('start.plan.cta') : t('start.createAccount')}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Button>
            {!user && (
              <p className="text-center text-sm">
                {t('start.haveAccount')}{' '}
                <Link
                  to={`/login?next=${encodeURIComponent(`/start?journey=${journey}&kyc=${kyc}`)}`}
                  className="font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper"
                >
                  {t('nav.login')}
                </Link>
              </p>
            )}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
