import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CheckCircle2, Landmark, Loader2, ShieldCheck, UserRound, Wallet, Zap, CalendarClock, Eye, EyeOff } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { SimulatedBadge } from '@/components/SimulatedBadge';
import { Button, Card, Input, Label, SelectInput, FieldError, Skeleton } from '@/components/ui/primitives';
import { usePublicConfig } from '@/hooks/usePublicConfig';
import { useVoiceGuidance } from '@/hooks/useVoiceGuidance';
import { api, ApiError, createIdempotencyKey } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import type { ApplicationData, AppLang } from '@/types';

type Stage = 'kyc' | 'details' | 'bank' | 'pay';
const STAGES: Array<{ key: Stage; icon: typeof Zap }> = [
  { key: 'kyc', icon: ShieldCheck },
  { key: 'details', icon: UserRound },
  { key: 'bank', icon: Landmark },
  { key: 'pay', icon: Wallet },
];

function firstError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const errors = (err.data as { errors?: Record<string, string[]> } | undefined)?.errors;
    const first = errors ? Object.values(errors)[0]?.[0] : null;
    return first || err.message || fallback;
  }
  return fallback;
}

/**
 * Tatkal NPS: PRAN on the KYC the bank already holds, in four short stages.
 * The remaining profile is completed afterwards (within one year), tracked on the
 * profile-completeness page.
 */
export function TatkalPage() {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const { data: config } = usePublicConfig();
  const minContribution = config?.min_contribution ?? 500;

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['wizard-app', uuid],
    queryFn: () => api.get<{ application: ApplicationData }>(`/applications/${uuid}`),
    enabled: Boolean(uuid),
  });
  const app = data?.application;

  const [stage, setStage] = useState<Stage>('kyc');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cif, setCif] = useState('');
  const [consent, setConsent] = useState(false);
  const [details, setDetails] = useState({ full_name: '', dob: '', gender: '' });
  const [bank, setBank] = useState({ account_number: '', ifsc_code: '', account_holder_name: '' });
  const [ifscInfo, setIfscInfo] = useState<string | null>(null);
  const [amount, setAmount] = useState(minContribution);
  const [method, setMethod] = useState<'upi' | 'netbanking' | 'card'>('upi');
  const [declared, setDeclared] = useState(false);
  const [showPran, setShowPran] = useState(false);

  const bankKycDone = Boolean(app?.identity_verifications?.some((v) => v.provider === 'bank_kyc' && v.status === 'verified'));
  const detailsDone = Boolean(app?.profile?.full_name && app?.profile?.dob && app?.profile?.gender);
  const bankDone = app?.bank_detail?.verification_status === 'verified';

  // Open at the first unfinished stage; hydrate fields once.
  useEffect(() => {
    if (!app) return;
    setDetails({ full_name: app.profile?.full_name ?? '', dob: app.profile?.dob ?? '', gender: app.profile?.gender ?? '' });
    setBank((b) => ({ ...b, ifsc_code: app.bank_detail?.ifsc_code ?? '', account_holder_name: app.bank_detail?.account_holder_name ?? app.profile?.full_name ?? '' }));
    setStage(!bankKycDone ? 'kyc' : !detailsDone ? 'details' : !bankDone ? 'bank' : 'pay');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app?.uuid]);

  useEffect(() => setAmount((a) => Math.max(a, minContribution)), [minContribution]);

  const stageIndex = STAGES.findIndex((s) => s.key === stage);
  const headline = app?.pran ? t('tatkal.done.title') : t(`tatkal.${stage}.title`);
  useVoiceGuidance(app?.pran ? `${t('tatkal.done.title')}. ${t('tatkal.done.next')}` : `${headline}. ${t(`tatkal.${stage}.desc`)}`);

  const after = async (res: { application: ApplicationData }, next?: Stage) => {
    qc.setQueryData(['wizard-app', uuid], { application: res.application });
    qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
    if (next) setStage(next);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(firstError(err, t('common.somethingWrong')));
    } finally {
      setBusy(false);
    }
  };

  const fetchBankKyc = () =>
    run(async () => {
      const res = await api.post<{ application: ApplicationData }>(`/applications/${uuid}/verify-identity`, {
        provider: 'bank_kyc',
        consent_granted: consent,
        reference: cif.trim(),
      });
      await api.put(`/applications/${uuid}/step`, { step: 2, mark_complete: true, consent_granted: true, consent_purpose: 'onboarding_data_processing', language: lang }, createIdempotencyKey('tatkal-consent'));
      await after(res, 'details');
      void refetch();
    });

  const saveDetails = () =>
    run(async () => {
      const res = await api.put<{ application: ApplicationData }>(
        `/applications/${uuid}/step`,
        { step: 3, mark_complete: true, language: lang, profile: details },
        createIdempotencyKey('tatkal-details'),
      );
      await after(res, 'bank');
    });

  const lookupIfsc = async (code: string) => {
    setIfscInfo(null);
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) return;
    try {
      const r = await api.get<{ found: boolean; bank: { bank_name: string; branch_name: string; city: string } }>(`/public/ifsc/${code}`);
      if (r.found) setIfscInfo(`${r.bank.bank_name} · ${r.bank.branch_name}${r.bank.city ? `, ${r.bank.city}` : ''}`);
    } catch {
      setIfscInfo(t('tatkal.bank.ifscNotFound'));
    }
  };

  const verifyBank = () =>
    run(async () => {
      await api.put(`/applications/${uuid}/step`, { step: 6, mark_complete: false, language: lang, bank }, createIdempotencyKey('tatkal-bank'));
      const res = await api.post<{ application: ApplicationData; result: { status: string; message?: string } }>(`/applications/${uuid}/verify-bank`, bank);
      if (res.application.bank_detail?.verification_status !== 'verified') {
        throw new ApiError(res.result?.message || t('tatkal.bank.failed'), 422);
      }
      await after(res, 'pay');
    });

  const activate = () =>
    run(async () => {
      try {
        const res = await api.post<{ application: ApplicationData }>(`/applications/${uuid}/tatkal/activate`, {
          payment_method: method,
          amount,
          declaration_accepted: declared,
        });
        await after(res);
      } catch (err) {
        if (err instanceof ApiError && err.status === 422) {
          const blockers = (err.data as { blockers?: Array<{ message: string; step: number }> } | undefined)?.blockers;
          if (blockers?.length) {
            const target = blockers[0].step === 1 ? 'kyc' : blockers[0].step === 2 ? 'details' : blockers[0].step === 3 ? 'bank' : 'pay';
            setStage(target);
            throw new ApiError(blockers.map((b) => b.message).join(' '), 422);
          }
        }
        throw err;
      }
    });

  const deadline = useMemo(() => {
    if (!app?.pran_generated_at) return null;
    const d = new Date(app.pran_generated_at);
    d.setDate(d.getDate() + (config?.profile_completion_days ?? 365));
    return d;
  }, [app?.pran_generated_at, config?.profile_completion_days]);

  if (isLoading || !app) {
    return (
      <AppShell>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-4 h-80 w-full" />
      </AppShell>
    );
  }

  // ---- Success: PRAN generated, profile now pending ----
  if (app.pran) {
    return (
      <AppShell>
        <div className="mx-auto max-w-xl space-y-5">
          <Card className="space-y-4 p-6 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" aria-hidden="true" />
            <h1 className="text-2xl font-extrabold text-teal-deep dark:text-white">{t('tatkal.done.title')}</h1>
            <div className="rounded-xl bg-teal-soft p-4 dark:bg-teal-deep/60">
              <p className="text-sm font-bold text-muted-foreground">PRAN</p>
              <p className="text-2xl font-extrabold tracking-widest text-teal-deep dark:text-white">
                {showPran ? app.pran : `XXXX XXXX ${app.pran.slice(-4)}`}
              </p>
              <button type="button" onClick={() => setShowPran((s) => !s)} className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-teal-primary dark:text-mint">
                {showPran ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                {showPran ? t('tatkal.done.hide') : t('tatkal.done.show')}
              </button>
              <SimulatedBadge service="cra" className="mt-2 items-center" />
            </div>
          </Card>

          <Card className="space-y-2 border-amber-300 p-5">
            <p className="flex items-center gap-2 text-lg font-extrabold text-amber-900 dark:text-amber-200">
              <CalendarClock className="h-6 w-6" aria-hidden="true" />
              {t('tatkal.done.deadlineTitle', { date: deadline ? formatDate(deadline.toISOString(), i18n.language) : '' })}
            </p>
            <p className="text-base">{t('tatkal.done.deadlineBody')}</p>
            <p className="text-base font-semibold text-emerald-800 dark:text-emerald-300">{t('tatkal.done.contributions')}</p>
          </Card>

          <Button variant="primary" size="lg" className="h-14 w-full text-lg" onClick={() => navigate(`/profile-completeness/${app.uuid}`)}>
            {t('tatkal.done.next')}
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex items-center gap-2">
          <Zap className="h-5 w-5 text-accent-amber" aria-hidden="true" />
          <p className="text-sm font-bold uppercase tracking-wide text-teal-primary dark:text-mint">{t('tatkal.eyebrow')}</p>
        </div>

        {/* Where am I: four labelled stages */}
        <ol className="grid grid-cols-4 gap-1.5" aria-label={t('tatkal.progressLabel')}>
          {STAGES.map(({ key, icon: Icon }, i) => {
            const done = i < stageIndex;
            const current = i === stageIndex;
            return (
              <li key={key} aria-current={current ? 'step' : undefined}>
                <button
                  type="button"
                  disabled={i > stageIndex}
                  onClick={() => setStage(key)}
                  className={cn(
                    'flex w-full flex-col items-center gap-1 rounded-xl border px-1 py-2 text-xs font-bold min-h-[64px]',
                    current ? 'border-teal-deep bg-teal-deep text-white dark:bg-mint dark:text-teal-deep' : done ? 'border-mint bg-teal-soft text-teal-deep dark:bg-teal-deep/60 dark:text-mint' : 'border-border text-muted-foreground',
                  )}
                >
                  {done ? <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> : <Icon className="h-5 w-5" aria-hidden="true" />}
                  {t(`tatkal.${key}.short`)}
                </button>
              </li>
            );
          })}
        </ol>

        <header>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-teal-deep dark:text-white">{headline}</h1>
          <p className="mt-1 text-base text-ink/80 dark:text-mint/85">{t(`tatkal.${stage}.desc`)}</p>
        </header>
        <ReadAloudBar text={`${headline}. ${t(`tatkal.${stage}.desc`)}`} />

        <Card className="space-y-4 p-5">
          {stage === 'kyc' && (
            <>
              <SimulatedBadge service="identity" withNote />
              <div>
                <Label htmlFor="tk-cif">{t('tatkal.kyc.cifLabel')}</Label>
                <Input id="tk-cif" value={cif} autoComplete="off" onChange={(e) => setCif(e.target.value.replace(/[^A-Za-z0-9-]/g, ''))} className="h-12 text-lg" aria-describedby="tk-cif-hint" />
                <p id="tk-cif-hint" className="mt-1 text-sm text-muted-foreground">{t('tatkal.kyc.cifHint')}</p>
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-border p-3 text-base">
                <input type="checkbox" className="mt-1 h-5 w-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>{t('tatkal.kyc.consent')}</span>
              </label>
              <Button variant="primary" size="lg" className="h-14 w-full text-lg" disabled={busy || !consent || cif.length < 4} onClick={() => void fetchBankKyc()}>
                {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                {t('tatkal.kyc.cta')}
              </Button>
            </>
          )}

          {stage === 'details' && (
            <>
              <p className="rounded-xl bg-teal-soft p-3 text-sm font-semibold text-teal-deep dark:bg-teal-deep/60 dark:text-mint">{t('tatkal.details.prefilled')}</p>
              <div>
                <Label htmlFor="tk-name">{t('wizard.fields.fullName')}</Label>
                <Input id="tk-name" value={details.full_name} onChange={(e) => setDetails({ ...details, full_name: e.target.value })} className="h-12 text-lg" />
              </div>
              <div>
                <Label htmlFor="tk-dob">{t('wizard.fields.dob')}</Label>
                <Input id="tk-dob" type="date" value={details.dob} onChange={(e) => setDetails({ ...details, dob: e.target.value })} className="h-12 text-lg" />
              </div>
              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold">{t('wizard.fields.gender')}</legend>
                <div className="grid grid-cols-3 gap-2">
                  {(['Female', 'Male', 'Other'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={details.gender === g}
                      onClick={() => setDetails({ ...details, gender: g })}
                      className={cn('rounded-xl border-2 py-3 text-base font-bold min-h-[52px]', details.gender === g ? 'border-teal-primary bg-teal-soft dark:bg-teal-deep' : 'border-border')}
                    >
                      {t(`tatkal.gender.${g}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <Button variant="primary" size="lg" className="h-14 w-full text-lg" disabled={busy || !details.full_name || !details.dob || !details.gender} onClick={() => void saveDetails()}>
                {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                {t('tatkal.details.cta')}
              </Button>
            </>
          )}

          {stage === 'bank' && (
            <>
              <SimulatedBadge service="bank" withNote />
              <div>
                <Label htmlFor="tk-acc">{t('tatkal.bank.account')}</Label>
                <Input id="tk-acc" inputMode="numeric" autoComplete="off" value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value.replace(/\D/g, '') })} className="h-12 text-lg" />
              </div>
              <div>
                <Label htmlFor="tk-ifsc">IFSC</Label>
                <Input
                  id="tk-ifsc"
                  autoComplete="off"
                  maxLength={11}
                  value={bank.ifsc_code}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                    setBank({ ...bank, ifsc_code: v });
                    void lookupIfsc(v);
                  }}
                  className="h-12 text-lg tracking-wider"
                  aria-describedby="tk-ifsc-hint"
                />
                <p id="tk-ifsc-hint" className="mt-1 text-sm text-muted-foreground">{ifscInfo ?? t('tatkal.bank.ifscHint')}</p>
              </div>
              <div>
                <Label htmlFor="tk-holder">{t('tatkal.bank.holder')}</Label>
                <Input id="tk-holder" value={bank.account_holder_name} onChange={(e) => setBank({ ...bank, account_holder_name: e.target.value })} className="h-12 text-lg" />
              </div>
              <Button variant="primary" size="lg" className="h-14 w-full text-lg" disabled={busy || bank.account_number.length < 6 || bank.ifsc_code.length !== 11 || !bank.account_holder_name} onClick={() => void verifyBank()}>
                {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                {t('tatkal.bank.cta')}
              </Button>
            </>
          )}

          {stage === 'pay' && (
            <>
              <SimulatedBadge service="payment" withNote />
              <div>
                <Label htmlFor="tk-amt">{t('tatkal.pay.amount', { min: minContribution })}</Label>
                <Input id="tk-amt" type="number" inputMode="numeric" min={minContribution} step={100} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="h-12 text-lg" />
                <FieldError htmlFor="tk-amt" message={amount < minContribution ? t('tatkal.pay.min', { min: minContribution }) : null} />
              </div>
              <div>
                <Label htmlFor="tk-method">{t('tatkal.pay.method')}</Label>
                <SelectInput id="tk-method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className="h-12 text-lg">
                  <option value="upi">UPI</option>
                  <option value="netbanking">{t('tatkal.pay.netbanking')}</option>
                  <option value="card">{t('tatkal.pay.card')}</option>
                </SelectInput>
              </div>
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                {t('tatkal.pay.oneYear')}
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-border p-3 text-base">
                <input type="checkbox" className="mt-1 h-5 w-5" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
                <span>{t('tatkal.pay.declaration')}</span>
              </label>
              <Button variant="primary" size="lg" className="h-14 w-full text-lg" disabled={busy || !declared || amount < minContribution} onClick={() => void activate()} data-voice-confirm>
                {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                {t('tatkal.pay.cta', { amount })}
              </Button>
            </>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100">
              {error}
            </p>
          )}
        </Card>

        <div className="flex items-center justify-between text-sm">
          {stageIndex > 0 ? (
            <button type="button" onClick={() => setStage(STAGES[stageIndex - 1].key)} className="inline-flex min-h-[44px] items-center gap-1 font-bold text-teal-primary dark:text-mint">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('app.back')}
            </button>
          ) : (
            <span />
          )}
          <Link to="/start" className="font-semibold text-muted-foreground hover:underline">
            {t('tatkal.switch')}
          </Link>
        </div>
        <p className="text-center text-sm text-muted-foreground">{t('tatkal.whatNext')}</p>
      </div>
    </AppShell>
  );
}
