import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Download, MessageSquare, ArrowRight, FileCheck2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Button, Card, CardHeader, CardTitle, CardContent, Badge, Skeleton } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import { formatDateTime, safeDownloadBlob, statusColorClass, cn } from '@/lib/utils';
import type { ApplicationData } from '@/types';

export function TrackingPage() {
  const { uuid } = useParams();
  const { t, i18n } = useTranslation();

  const { data, isLoading } = useQuery<{ application: ApplicationData }>({
    queryKey: ['tracking', uuid ?? 'latest'],
    queryFn: async () => {
      if (uuid) return api.get(`/applications/${uuid}`);
      const dash = await api.get<{ active_application: ApplicationData | null }>('/citizen/dashboard');
      if (!dash.active_application) throw new Error('NO_APP');
      return api.get(`/applications/${dash.active_application.uuid}`);
    },
    retry: false,
  });

  const app = data?.application;
  const qc = useQueryClient();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const withdraw = useMutation({
    mutationFn: () => api.post<{ application: ApplicationData }>(`/applications/${app!.uuid}/withdraw`, {}),
    onSuccess: (res) => {
      setConfirmWithdraw(false);
      qc.setQueryData(['tracking', uuid ?? 'latest'], { application: res.application });
      qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
    },
  });
  const canWithdraw = app ? !['registration_completed', 'withdrawn'].includes(app.status) : false;

  const downloadAck = async () => {
    if (!app) return;
    const blob = await api.download(`/applications/${app.uuid}/acknowledgement`);
    safeDownloadBlob(blob, `${app.reference_number}-acknowledgement.pdf`);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight">
              {t('nav.tracking')}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Live status timeline, officer review comments, correction requests, and acknowledgement downloads.
            </p>
          </div>
          {app && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={downloadAck}>
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('dashboard.downloadAck')}
              </Button>
              {canWithdraw && (
                <Button variant="outline" size="sm" onClick={() => setConfirmWithdraw(true)}>
                  {t('submission.withdraw')}
                </Button>
              )}
              {app.status !== 'withdrawn' && (
                <Button asChild variant="primary" size="sm">
                  <Link to={`/onboarding/${app.uuid}`}>
                    {t('dashboard.resume')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              )}
            </div>
          )}
        </div>

        {confirmWithdraw && app && (
          <div role="alertdialog" aria-labelledby="withdraw-q" className="rounded-xl border border-rose-300 bg-rose-50 p-4 flex flex-wrap items-center justify-between gap-3 dark:bg-rose-950/30 dark:border-rose-800">
            <p id="withdraw-q" className="text-xs font-semibold text-rose-900 dark:text-rose-100">{t('submission.withdrawConfirm')}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setConfirmWithdraw(false)} disabled={withdraw.isPending}>
                {t('app.cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button size="sm" variant="danger" onClick={() => withdraw.mutate()} data-voice-confirm disabled={withdraw.isPending}>
                {withdraw.isPending ? t('app.loading') : t('submission.withdraw')}
              </Button>
            </div>
            {withdraw.error && (
              <p role="alert" className="w-full text-xs font-semibold text-rose-800">
                {withdraw.error instanceof ApiError ? withdraw.error.message : 'Unable to withdraw.'}
              </p>
            )}
          </div>
        )}

        {isLoading ? (
          <Skeleton className="h-64" />
        ) : !app ? (
          <Card className="p-8 text-center space-y-3">
            <p className="font-bold">{t('dashboard.emptyTitle')}</p>
            <Button asChild><Link to="/dashboard">{t('nav.dashboard')}</Link></Button>
          </Card>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase text-muted-foreground">{t('dashboard.refNumber')}</p>
                  <p className="text-lg font-extrabold text-teal-deep dark:text-white">{app.reference_number}</p>
                  {app.pran && (
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {t('dashboard.pran')}: {app.pran}
                    </p>
                  )}
                </div>
                <span className={cn('rounded-full border px-3.5 py-1.5 text-xs font-bold', statusColorClass(app.status))}>
                  {t(`status.${app.status}`, app.status)}
                </span>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Clock className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
                    Status Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ol className="relative border-l-2 border-mint pl-6 space-y-5">
                    {(app.status_history ?? []).map((evt, idx) => (
                      <li key={evt.id} className="relative">
                        <span
                          className={cn(
                            'absolute -left-[33px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white dark:border-[#1B1A18]',
                            idx === 0 ? 'bg-teal-primary text-white' : 'bg-mint text-teal-deep',
                          )}
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        </span>
                        <div className="rounded-xl border border-border bg-ivory/60 p-3.5 dark:bg-[#1B1A18]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-teal-deep dark:text-white">
                              {t(`status.${evt.to_status}`, evt.to_status)}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {formatDateTime(evt.created_at, i18n.language)}
                            </span>
                          </div>
                          {evt.reason && <p className="text-xs font-semibold text-teal-primary dark:text-mint mt-1">{evt.reason}</p>}
                          {evt.comment && <p className="text-xs text-muted-foreground mt-1">{evt.comment}</p>}
                          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1.5">
                            Actor: {evt.actor_role || 'system'}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileCheck2 className="h-4.5 w-4.5 text-teal-primary dark:text-mint" aria-hidden="true" />
                    Correction Requests
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(app.correction_requests ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No active officer correction requests.</p>
                  ) : (
                    app.correction_requests?.map((cr) => (
                      <div key={cr.id} className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs space-y-1 dark:bg-rose-950/30 dark:border-rose-800">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={cr.status === 'open' ? 'danger' : 'success'}>{cr.status}</Badge>
                          <span className="text-[10px] text-muted-foreground">{formatDateTime(cr.created_at, i18n.language)}</span>
                        </div>
                        <p className="font-semibold text-ink dark:text-white">{cr.message}</p>
                        {cr.step_number && (
                          <Link to={`/onboarding/${app.uuid}?step=${cr.step_number}`} className="text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm font-bold inline-block mt-1">
                            {t('wizard.openStep', { n: cr.step_number })}
                          </Link>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquare className="h-4.5 w-4.5 text-teal-primary dark:text-mint" aria-hidden="true" />
                    Officer Comments
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(app.review_comments ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No officer comments posted yet.</p>
                  ) : (
                    app.review_comments?.map((c) => (
                      <div key={c.id} className="rounded-xl border border-border p-3 text-xs space-y-1">
                        <p className="font-semibold text-teal-deep dark:text-white">{c.comment}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {c.author_name} · {formatDateTime(c.created_at, i18n.language)}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
