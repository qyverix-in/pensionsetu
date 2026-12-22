import { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  UserCheck,
  Info,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Button, Card, CardHeader, CardTitle, CardContent, Badge, ProgressBar, Skeleton } from '@/components/ui/primitives';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { api } from '@/lib/api';
import { severityColorClass, cn } from '@/lib/utils';
import type { ApplicationData, AppLang } from '@/types';

export function FixBeforeSubmitPage() {
  const { uuid } = useParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const [message, setMessage] = useState<string | null>(null);

  const { data: appData, isLoading } = useQuery<{ application: ApplicationData }>({
    queryKey: ['application', uuid ?? 'latest'],
    queryFn: async () => {
      if (uuid) return api.get(`/applications/${uuid}`);
      const dash = await api.get<{ active_application: ApplicationData | null }>('/citizen/dashboard');
      if (!dash.active_application) throw new Error('NO_APP');
      return api.get(`/applications/${dash.active_application.uuid}`);
    },
    retry: false,
  });

  const app = appData?.application;

  const rerun = useMutation({
    mutationFn: () => api.post(`/applications/${app!.uuid}/validate`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['application'] });
      setMessage('Validation checks re-executed cleanly.');
    },
  });

  const requestReview = useMutation({
    mutationFn: (note: string) =>
      api.post(`/applications/${app!.uuid}/request-human-review`, { note }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['application'] });
      setMessage('Application sent for Verification Officer human review. You will be notified when reviewed.');
    },
  });

  const results = app?.validation_results ?? [];
  const openItems = results.filter((r) => r.status === 'open' && r.severity !== 'passed');
  const passedItems = results.filter((r) => r.severity === 'passed');

  const localizeMsg = (r: (typeof results)[number]) =>
    lang === 'te' ? r.message_te : lang === 'hi' ? r.message_hi : r.message_en;
  const localizeHint = (r: (typeof results)[number]) =>
    lang === 'te' ? r.suggestion_te : lang === 'hi' ? r.suggestion_hi : r.suggestion_en;

  const spokenSummary =
    openItems.length > 0
      ? `${t('validation.fixTitle')}. ${openItems.map(localizeMsg).slice(0, 3).join(' ')}`
      : t('validation.emptyPassed');

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight">
              {t('validation.fixTitle')}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">{t('validation.fixSubtitle')}</p>
          </div>
          {app && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => rerun.mutate()} disabled={rerun.isPending}>
                <RefreshCw className={`h-4 w-4 ${rerun.isPending ? 'animate-spin' : ''}`} aria-hidden="true" />
                {t('validation.rerun')}
              </Button>
              <Button asChild size="sm" variant="primary">
                <Link to={`/onboarding/${app.uuid}?step=9`}>{t('wizard.goToReview')}</Link>
              </Button>
            </div>
          )}
        </div>

        <ReadAloudBar text={spokenSummary} />

        {message && (
          <div role="status" className="rounded-xl border border-mint bg-teal-soft p-3 text-sm font-semibold text-teal-deep">
            {message}
          </div>
        )}

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        ) : !app ? (
          <Card className="p-8 text-center space-y-3">
            <p className="font-bold text-teal-deep dark:text-white">{t('dashboard.emptyTitle')}</p>
            <Button asChild><Link to="/dashboard">{t('nav.dashboard')}</Link></Button>
          </Card>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-4">
              {openItems.length === 0 ? (
                <Card className="p-8 text-center space-y-3 border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30">
                  <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" aria-hidden="true" />
                  <h2 className="text-lg font-extrabold text-emerald-900 dark:text-emerald-100">
                    {t('validation.emptyPassed')}
                  </h2>
                  <Button asChild variant="secondary">
                    <Link to={`/onboarding/${app.uuid}?step=9`}>
                      {t('wizard.goToReview')}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </Card>
              ) : (
                openItems.map((item) => (
                  <Card key={item.id} className={cn('p-5 border-l-4', item.severity === 'correction_required' ? 'border-l-rose-600' : item.severity === 'human_review_required' ? 'border-l-orange-500' : 'border-l-amber-500')}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold', severityColorClass(item.severity))}>
                            {t(`validation.${item.severity}`)}
                          </span>
                          <span className="text-[11px] font-mono text-muted-foreground">{item.rule_code}</span>
                          <Badge variant="neutral">{t('wizard.stepShort', { n: item.step_number })}</Badge>
                        </div>

                        <p className="text-sm sm:text-base font-bold text-teal-deep dark:text-white leading-snug">
                          {localizeMsg(item)}
                        </p>

                        {localizeHint(item) && (
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {localizeHint(item)}
                          </p>
                        )}

                        {(item.expected_value || item.actual_value) && (
                          <div className="grid sm:grid-cols-2 gap-2 pt-1 text-xs">
                            <div className="rounded-lg bg-ivory border border-border px-3 py-2 dark:bg-[#1B1A18]">
                              <span className="text-[10px] font-bold uppercase text-muted-foreground block">Document / Expected</span>
                              <strong className="text-teal-deep dark:text-mint">{item.expected_value || '—'}</strong>
                            </div>
                            <div className="rounded-lg bg-rose-50/70 border border-rose-200 px-3 py-2 dark:bg-rose-950/30 dark:border-rose-800">
                              <span className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300 block">Entered Value</span>
                              <strong className="text-rose-950 dark:text-rose-100">{item.actual_value || 'Missing'}</strong>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => navigate(`/onboarding/${app.uuid}?step=${item.step_number}&field=${encodeURIComponent(item.field_path)}`)}
                        >
                          {t('validation.goToField')}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => requestReview.mutate(`Applicant requested review on ${item.rule_code}`)}
                          disabled={requestReview.isPending}
                        >
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('validation.requestHumanReview')}
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))
              )}

              {passedItems.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" aria-hidden="true" />
                      {t('validation.passed')} ({passedItems.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid sm:grid-cols-2 gap-2">
                    {passedItems.map((p) => (
                      <div key={p.id} className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{localizeMsg(p)}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Readiness Breakdown Panel */}
            <div className="lg:col-span-4 space-y-4">
              <Card className="p-5 space-y-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('validation.readinessBreakdown')}</p>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-4xl font-extrabold text-teal-deep dark:text-mint">{app.readiness_score}</span>
                    <span className="text-sm font-bold text-muted-foreground">/ 100</span>
                  </div>
                </div>
                <ProgressBar value={app.readiness_score} label={t('dashboard.progress')} />
                <div className="rounded-xl bg-teal-soft/70 border border-mint/70 p-3 flex items-start gap-2 text-xs text-teal-deep dark:bg-teal-deep/60 dark:text-mint">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{t('landing.previewScoreNote')}</span>
                </div>
                <ul className="space-y-2 text-xs">
                  {(app.readiness_breakdown?.items ?? []).map((row) => (
                    <li key={row.key} className="flex items-center justify-between gap-2 py-1.5 border-b border-border/60 last:border-0">
                      <span className="flex items-center gap-2 font-medium">
                        {row.complete ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
                        )}
                        {row.label}
                      </span>
                      <span className="font-bold text-teal-deep dark:text-mint shrink-0">
                        {row.earned}/{row.points}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
