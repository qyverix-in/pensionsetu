import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, BellRing, CalendarClock, CheckCircle2, Circle, ExternalLink, Info, Loader2, MessageSquareWarning, Send, ShieldCheck, UserCheck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { SimulatedBadge } from '@/components/SimulatedBadge';
import { Button, Card, ProgressBar, Skeleton, ToggleSwitch } from '@/components/ui/primitives';
import { useVoiceGuidance } from '@/hooks/useVoiceGuidance';
import { api, ApiError } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import type { ProfileCompletenessReport } from '@/types';

const STATE_STYLE: Record<string, string> = {
  on_track: 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100',
  due_soon: 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100',
  overdue: 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100',
  completed: 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100',
  not_applicable: 'border-border bg-card',
};

/**
 * "Check my profile completeness": for a PRAN that exists but whose profile is not yet complete
 * (Tatkal or opened elsewhere). Shows what is missing, the one-year deadline and debit-freeze
 * consequences, and lets the citizen fix each item directly.
 */
export function ProfileCompletenessPage() {
  const { uuid } = useParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['profile-completeness', uuid],
    queryFn: () => api.get<ProfileCompletenessReport>(`/applications/${uuid}/profile-completeness`),
    enabled: Boolean(uuid),
  });
  const r = data;

  const reminders = useMutation({
    mutationFn: (consent: boolean) => api.patch<{ reminder_consent: boolean }>(`/applications/${uuid}/reminders`, { consent }),
    onSuccess: (res) =>
      qc.setQueryData<ProfileCompletenessReport>(['profile-completeness', uuid], (old) => (old ? { ...old, reminder_consent: res.reminder_consent } : old)),
    onError: (err) => setError(err instanceof ApiError ? err.message : t('common.somethingWrong')),
  });

  const complete = useMutation({
    mutationFn: () => api.post<{ report: ProfileCompletenessReport }>(`/applications/${uuid}/profile/complete`, {}),
    onSuccess: (res) => {
      qc.setQueryData(['profile-completeness', uuid], res.report);
      qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
      qc.invalidateQueries({ queryKey: ['wizard-app', uuid] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t('common.somethingWrong')),
  });

  // Citizen has made the officer's requested change: hand the case back for checking.
  const sendBack = useMutation({
    mutationFn: () => api.post(`/applications/${uuid}/request-human-review`, {}),
    onSuccess: () => {
      setError(null);
      void refetch();
      qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
      qc.invalidateQueries({ queryKey: ['wizard-app', uuid] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t('common.somethingWrong')),
  });

  const state = r?.deadline_state ?? 'not_applicable';
  const summary = r
    ? r.profile_completed_at
      ? t('profileCheck.doneTitle')
      : t('profileCheck.summary', { done: r.completed_items, total: r.total_items })
    : '';
  useVoiceGuidance(r ? `${t('profileCheck.title')}. ${summary}. ${t(`profileCheck.state.${state}`, { days: Math.abs(r.days_remaining ?? 0) })}` : '');

  if (isLoading) {
    return (
      <AppShell>
        <Skeleton className="h-10 w-72" />
        <Skeleton className="mt-4 h-40 w-full" />
        <Skeleton className="mt-4 h-64 w-full" />
      </AppShell>
    );
  }
  if (isError || !r) {
    return (
      <AppShell>
        <Card className="p-6 text-center space-y-3">
          <p className="font-semibold">{t('common.loadFailed')}</p>
          <Button variant="outline" onClick={() => void refetch()}>{t('app.retry')}</Button>
        </Card>
      </AppShell>
    );
  }

  const pending = r.completed_items < r.total_items;
  const firstOpen = (r.items ?? []).find((i) => !i.done);
  const withOfficer = r.status === 'under_officer_review';
  const officerRequests = r.officer_requests ?? [];

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="space-y-1">
          <p className="text-sm font-bold uppercase tracking-wide text-teal-primary dark:text-mint">{t(`profileCheck.journey.${r.journey_type}`)}</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-teal-deep dark:text-white">{t('profileCheck.title')}</h1>
          <p className="text-base text-ink/80 dark:text-mint/85">{summary}</p>
        </header>

        {/* PRAN + deadline */}
        {r.pran_masked && (
          <Card className={cn('space-y-3 border-2 p-5', STATE_STYLE[state])}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold opacity-80">PRAN</p>
                <p className="text-xl font-extrabold tracking-widest">{r.pran_masked}</p>
              </div>
              {r.journey_type === 'tatkal' && <SimulatedBadge service="cra" />}
            </div>
            {r.deadline && !r.profile_completed_at && (
              <p className="flex items-start gap-2 text-base font-bold">
                {state === 'overdue' ? <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> : <CalendarClock className="h-5 w-5 shrink-0" aria-hidden="true" />}
                <span>
                  {t(`profileCheck.state.${state}`, { days: Math.abs(r.days_remaining ?? 0) })}{' '}
                  <span className="font-semibold">({t('profileCheck.deadline', { date: formatDate(r.deadline, i18n.language) })})</span>
                </span>
              </p>
            )}
            {!r.profile_completed_at && (
              <details className="text-sm">
                <summary className="cursor-pointer font-bold underline-offset-2 hover:underline">{t('profileCheck.whyTitle')}</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>{t('profileCheck.why.window', { days: 365 })}</li>
                  <li>{t('profileCheck.why.freeze')}</li>
                  <li>{t('profileCheck.why.contribute')}</li>
                </ul>
              </details>
            )}
          </Card>
        )}

        {withOfficer && !r.profile_completed_at && (
          <Card role="status" className="space-y-3 border-2 border-sky-300 bg-sky-50 p-5 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
            <p className="flex items-center gap-2 text-lg font-extrabold">
              <UserCheck className="h-6 w-6 shrink-0" aria-hidden="true" />
              {t('profileCheck.officer.reviewTitle')}
            </p>
            <p className="text-base">{t('profileCheck.officer.reviewBody')}</p>
            <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
              <Link to={`/tracking/${uuid}`}>{t('profileCheck.viewTimeline')}</Link>
            </Button>
          </Card>
        )}

        {!withOfficer && officerRequests.length > 0 && !r.profile_completed_at && (
          <Card role="alert" className="space-y-3 border-2 border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="flex items-center gap-2 text-lg font-extrabold">
              <MessageSquareWarning className="h-6 w-6 shrink-0" aria-hidden="true" />
              {t('profileCheck.officer.requestsTitle')}
            </p>
            <ul className="space-y-3">
              {officerRequests.map((req) => (
                <li key={req.id} className="rounded-xl bg-white/70 p-3 dark:bg-black/20">
                  <p className="text-base font-semibold">“{req.message}”</p>
                  {req.step && (
                    <Button asChild size="sm" variant="primary" className="mt-2 min-h-[44px]">
                      <Link to={`/onboarding/${uuid}?step=${req.step}`}>{t('profileCheck.fixNow')}</Link>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-sm">{t('profileCheck.officer.sendBackHint')}</p>
            <Button variant="outline" size="lg" className="min-h-[48px] w-full" disabled={sendBack.isPending} onClick={() => sendBack.mutate()}>
              {sendBack.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
              {t('profileCheck.officer.sendBack')}
            </Button>
          </Card>
        )}

        {r.profile_completed_at ? (
          <Card className="space-y-3 p-6 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" aria-hidden="true" />
            <p className="text-xl font-extrabold text-teal-deep dark:text-white">{t('profileCheck.doneTitle')}</p>
            <p className="text-base">{t('profileCheck.doneBody', { date: formatDate(r.profile_completed_at, i18n.language) })}</p>
            <Button asChild variant="outline" size="lg">
              <Link to={`/tracking/${uuid}`}>{t('profileCheck.viewTimeline')}</Link>
            </Button>
          </Card>
        ) : (
          <>
            <Card className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-lg font-extrabold text-teal-deep dark:text-white">{t('profileCheck.itemsTitle')}</p>
                <span className="text-lg font-extrabold text-teal-primary dark:text-mint">{r.percent}%</span>
              </div>
              <ProgressBar value={r.percent} label={t('profileCheck.itemsTitle')} />
              <ul className="divide-y divide-border">
                {(r.items ?? []).map((item) => (
                  <li key={item.key} className="flex items-center gap-3 py-3">
                    {item.done ? (
                      <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Circle className="h-6 w-6 shrink-0 text-amber-600" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-bold">{t(`profileCheck.item.${item.key}`)}</p>
                      <p className="text-sm text-muted-foreground">{item.done ? t('profileCheck.itemDone') : t(`profileCheck.itemHint.${item.key}`)}</p>
                    </div>
                    {!item.done && !withOfficer && (
                      <Button asChild size="sm" variant={item.key === firstOpen?.key ? 'primary' : 'outline'} className="min-h-[44px] shrink-0">
                        <Link to={`/onboarding/${uuid}?step=${item.step}`}>
                          {t('profileCheck.fixNow')}
                          <span className="sr-only">: {t(`profileCheck.item.${item.key}`)}</span>
                        </Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {r.open_issues > 0 && !withOfficer && (
                <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                  <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>
                    {t('profileCheck.openIssues', { count: r.open_issues })}{' '}
                    <Link to={`/fix-before-submit/${uuid}`} className="font-bold underline">{t('profileCheck.reviewIssues')}</Link>
                  </span>
                </p>
              )}
            </Card>

            {/* One primary action */}
            {withOfficer ? null : r.can_complete ? (
              <Button variant="primary" size="lg" className="h-14 w-full text-lg" disabled={complete.isPending} onClick={() => complete.mutate()} data-voice-confirm>
                {complete.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-5 w-5" aria-hidden="true" />}
                {t('profileCheck.submit')}
              </Button>
            ) : firstOpen ? (
              <Button variant="primary" size="lg" className="h-14 w-full text-lg" onClick={() => navigate(`/onboarding/${uuid}?step=${firstOpen.step}`)}>
                {t('profileCheck.continueWith', { item: t(`profileCheck.item.${firstOpen.key}`) })}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Button>
            ) : null}
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {t('profileCheck.notApproval')}
            </p>

            {/* Reminders (consent-based) */}
            <Card className="flex items-start gap-3 p-4">
              <BellRing className="mt-0.5 h-6 w-6 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
              <div className="flex-1">
                <p className="text-base font-bold">{t('profileCheck.remindersTitle')}</p>
                <p className="text-sm text-muted-foreground">{t('profileCheck.remindersBody')}</p>
              </div>
              <ToggleSwitch
                id="profile-reminders"
                checked={Boolean(r.reminder_consent)}
                onChange={(v) => {
                  if (!reminders.isPending) reminders.mutate(v);
                }}
                label={t('profileCheck.remindersTitle')}
              />
            </Card>

            {r.journey_type === 'existing_pran' && pending && (
              <Card className="space-y-2 p-4 text-sm">
                <p className="text-base font-bold text-teal-deep dark:text-white">{t('profileCheck.npsCentralTitle')}</p>
                <p>{t('profileCheck.npsCentralBody')}</p>
                <a href="https://npscra.nsdl.co.in" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
                  NPS CRA
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">({t('common.opensNewTab')})</span>
                </a>
              </Card>
            )}
          </>
        )}

        {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
        <ReadAloudBar text={`${t('profileCheck.title')}. ${summary}. ${(r.items ?? []).filter((i) => !i.done).map((i) => t(`profileCheck.item.${i.key}`)).join(', ')}`} />
      </div>
    </AppShell>
  );
}
