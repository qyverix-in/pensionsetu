import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  AlertTriangle,
  CheckCircle2,
  Download,
  Clock,
  Bell,
  ArrowRight,
  ShieldCheck,
  Activity,
  Settings,
  Plus,
  Sparkles,
} from 'lucide-react';
import { continuePath } from '@/lib/journey';
import { InstallAppCard } from '@/components/InstallAppCard';
import { AppShell } from '@/components/AppShell';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  ProgressBar,
  Skeleton,
} from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { formatDateTime, safeDownloadBlob, statusColorClass, cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import type { ApplicationData, NotificationItem, AppLang } from '@/types';

interface DashboardResponse {
  applications: ApplicationData[];
  active_application: ApplicationData | null;
  notifications: NotificationItem[];
  unread_count: number;
  consents: Array<{ id: number; purpose: string; consent_version: string; granted: boolean; granted_at: string | null; revoked_at: string | null }>;
}

export function CitizenDashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;

  const { data, isLoading } = useQuery<DashboardResponse>({
    queryKey: ['citizen-dashboard'],
    queryFn: () => api.get('/citizen/dashboard'),
  });

  const createApp = useMutation({
    mutationFn: () => api.post<{ application: ApplicationData }>('/applications', { language: lang }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
      navigate(`/onboarding/${res.application.uuid}`);
    },
  });

  const markRead = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['citizen-dashboard'] }),
  });

  const revokeConsent = useMutation({
    mutationFn: (id: number) => api.patch(`/consents/${id}/toggle`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['citizen-dashboard'] }),
  });

  const app = data?.active_application ?? null;
  const openIssues = (app?.validation_results ?? []).filter(
    (v) => v.status === 'open' && v.severity !== 'passed',
  );
  const docsVerified = (app?.documents ?? []).filter((d) => d.status === 'verified' || d.status === 'scanned').length;
  const totalDocs = (app?.documents ?? []).length;

  const downloadAck = async (uuid: string, ref: string) => {
    const blob = await api.download(`/applications/${uuid}/acknowledgement`);
    safeDownloadBlob(blob, `${ref}-acknowledgement.pdf`);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight mt-0.5">
              {t('dashboard.welcome')}, {user?.name?.split(' ')[0]}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">{t('dashboard.subtitle')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {app && app.status !== 'pran_generated_profile_pending' && (
              <Button asChild variant="primary" size="lg">
                <Link to={continuePath(app)}>
                  {t('dashboard.resume')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            )}
            {!app && (
              <Button variant="primary" size="lg" onClick={() => navigate('/start')}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('dashboard.startNew')}
              </Button>
            )}
          </div>
        </div>

        <InstallAppCard />

        {isLoading ? (
          <div className="grid md:grid-cols-3 gap-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        ) : !app ? (
          <Card className="p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint">
              <FileText className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-extrabold text-teal-deep dark:text-white">{t('dashboard.emptyTitle')}</h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">{t('dashboard.emptyDesc')}</p>
            <div className="flex justify-center gap-3 pt-2">
              <Button size="lg" onClick={() => navigate('/start')}>
                <Sparkles className="h-4 w-4" />
                {t('nav.startApp')}
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {/* What should I do now? */}
            {app.status === 'pran_generated_profile_pending' && (
              <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 flex flex-wrap items-center justify-between gap-3 dark:border-amber-700 dark:bg-amber-950/40">
                <div>
                  <p className="text-lg font-extrabold text-amber-950 dark:text-amber-100">{t('profileCheck.dashTitle')}</p>
                  <p className="text-sm text-amber-900 dark:text-amber-200">{t('profileCheck.dashBody')}</p>
                </div>
                <Button asChild variant="primary" size="lg">
                  <Link to={`/profile-completeness/${app.uuid}`}>{t('profileCheck.open')}</Link>
                </Button>
              </div>
            )}

            {/* KPI Summary Row */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-5 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('dashboard.progress')}</p>
                <div className="flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold text-teal-deep dark:text-white">{app.readiness_score}%</span>
                  <span className="text-xs font-semibold text-teal-primary dark:text-mint">{t('wizard.stepOf', { n: app.current_step, total: 10 })}</span>
                </div>
                <ProgressBar value={app.readiness_score} label={t('dashboard.progress')} />
                <p className="text-[11px] text-muted-foreground leading-snug">{t('dashboard.readinessNote')}</p>
              </Card>

              <Card className="p-5 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('dashboard.currentStatus')}</p>
                <span className={cn('inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold', statusColorClass(app.status))}>
                  {t(`status.${app.status}`, app.status)}
                </span>
                <p className="text-xs text-muted-foreground pt-1">
                  {t('dashboard.refNumber')}: <strong className="font-mono font-medium tracking-[0.04em] text-ink dark:text-white">{app.reference_number}</strong>
                </p>
                {app.pran && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 font-bold">
                    {t('dashboard.pran')}: XXXX XXXX {app.pran.slice(-4)}
                  </p>
                )}
              </Card>

              <Card className="p-5 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('dashboard.outstandingIssues')}</p>
                <div className="flex items-center gap-2">
                  {openIssues.length > 0 ? (
                    <AlertTriangle className="h-6 w-6 text-rose-600" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden="true" />
                  )}
                  <span className="text-3xl font-extrabold text-teal-deep dark:text-white">{openIssues.length}</span>
                </div>
                <Link
                  to={`/fix-before-submit/${app.uuid}`}
                  className="text-xs font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper inline-flex items-center gap-1"
                >
                  {t('dashboard.fixNow')}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Card>

              <Card className="p-5 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('dashboard.lastSaved')}</p>
                <div className="flex items-center gap-2 text-teal-deep dark:text-white">
                  <Clock className="h-5 w-5 text-teal-primary dark:text-mint shrink-0" aria-hidden="true" />
                  <span className="text-sm font-bold">{formatDateTime(app.last_saved_at ?? app.updated_at, i18n.language)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('dashboard.docsSummary')}: <strong className="text-ink dark:text-white">{docsVerified}/{totalDocs || 0}</strong> checked
                </p>
              </Card>
            </div>

            {/* Action Banner if open issues */}
            {openIssues.length > 0 && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 dark:bg-rose-950/40 dark:border-rose-800">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-rose-950 dark:text-rose-100">
                      {t('validation.fixTitle')} ({openIssues.length})
                    </h2>
                    <p className="text-xs text-rose-900/90 dark:text-rose-200 mt-0.5">
                      {lang === 'te'
                        ? openIssues[0].message_te
                        : lang === 'hi'
                          ? openIssues[0].message_hi
                          : openIssues[0].message_en}
                    </p>
                  </div>
                </div>
                <Button asChild variant="danger" size="sm">
                  <Link to={`/fix-before-submit/${app.uuid}`}>{t('dashboard.fixNow')}</Link>
                </Button>
              </div>
            )}

            {/* Quick Links & Two-column details */}
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                {/* Application Actions */}
                <Card>
                  <CardHeader>
                    <CardTitle>{t('dashboard.history')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {(data?.applications ?? []).map((item) => (
                      <div
                        key={item.uuid}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-ivory/60 p-3.5 dark:bg-[#1B1A18]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-sm font-medium tracking-[0.04em] text-teal-deep dark:text-white">{item.reference_number}</span>
                            <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', statusColorClass(item.status))}>
                              {t(`status.${item.status}`, item.status)}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {item.profile?.full_name || 'Unnamed draft'} · Readiness {item.readiness_score}% · {formatDateTime(item.updated_at, i18n.language)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button asChild size="sm" variant="outline">
                            <Link to={`/tracking/${item.uuid}`}>
                              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('dashboard.viewTracking')}
                            </Link>
                          </Button>
                          <Button asChild size="sm" variant="secondary">
                            <Link to={`/onboarding/${item.uuid}`}>{t('app.edit')}</Link>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => downloadAck(item.uuid, item.reference_number)}
                            aria-label={t('dashboard.downloadAck')}
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {/* Consent Records */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
                      {t('dashboard.consents')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {(data?.consents ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">No consents recorded yet. Consents are captured transparently during onboarding.</p>
                    ) : (
                      data?.consents.map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-2.5 text-xs">
                          <div>
                            <p className="font-bold text-teal-deep dark:text-white capitalize">{c.purpose.replace(/_/g, ' ')}</p>
                            <p className="text-muted-foreground">
                              Version {c.consent_version} · {c.granted ? `Granted ${formatDateTime(c.granted_at, i18n.language)}` : `Revoked ${formatDateTime(c.revoked_at, i18n.language)}`}
                            </p>
                          </div>
                          <Button size="sm" variant={c.granted ? 'outline' : 'secondary'} onClick={() => revokeConsent.mutate(c.id)} data-voice-confirm>
                            {c.granted ? 'Revoke' : 'Re-grant'}
                          </Button>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="lg:col-span-5 space-y-6">
                {/* Notifications */}
                <Card>
                  <CardHeader className="flex-row items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      <Bell className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
                      {t('dashboard.notifications')}
                      {(data?.unread_count ?? 0) > 0 && <Badge variant="orange">{data?.unread_count}</Badge>}
                    </CardTitle>
                    {(data?.unread_count ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => markRead.mutate()}
                        className="text-xs font-semibold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper"
                      >
                        {t('dashboard.markAllRead')}
                      </button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {(data?.notifications ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t('dashboard.noNotifications')}</p>
                    ) : (
                      data?.notifications.map((n) => (
                        <div
                          key={n.uuid}
                          className={cn(
                            'rounded-xl border p-3 text-xs space-y-1',
                            n.read_at
                              ? 'border-border bg-white/60 dark:bg-[#1B1A18]'
                              : 'border-mint bg-teal-soft/70 dark:bg-teal-deep/60',
                          )}
                        >
                          <p className="font-bold text-teal-deep dark:text-white">
                            {lang === 'te' ? n.title_te : lang === 'hi' ? n.title_hi : n.title_en}
                          </p>
                          <p className="text-muted-foreground">
                            {lang === 'te' ? n.body_te : lang === 'hi' ? n.body_hi : n.body_en}
                          </p>
                          <p className="text-[10px] opacity-70">{formatDateTime(n.created_at, i18n.language)}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Accessibility & Help Card */}
                <Card className="p-5 space-y-3 bg-teal-soft/50 dark:bg-[#1B1A18]">
                  <h3 className="text-sm font-extrabold text-teal-deep dark:text-white flex items-center gap-2">
                    <Settings className="h-4 w-4 text-teal-primary dark:text-mint" aria-hidden="true" />
                    {t('dashboard.preferences')}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Switch between English, Telugu, and Hindi, enable high contrast, adjust text size, or view your login activity.
                  </p>
                  <Button asChild size="sm" variant="outline" className="w-full">
                    <Link to="/settings">{t('nav.settings')}</Link>
                  </Button>
                </Card>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
