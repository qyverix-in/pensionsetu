import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Download, FileText, FlaskConical, Users, ShieldCheck, ScrollText, Settings, BarChart3 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AddStaffCard } from '@/components/AddStaffCard';
import { Button, Card, CardHeader, CardTitle, CardContent, Badge, SelectInput, Skeleton, Input, Label } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import { formatDateTime, safeDownloadBlob, statusColorClass, cn } from '@/lib/utils';

const PIE_COLORS = ['#121110', '#E2452A', '#2F4F8A', '#3F6A45'];

export function AdminPortalPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'analytics' | 'users' | 'consents' | 'audit' | 'settings'>('analytics');
  const [notice, setNotice] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [auditAction, setAuditAction] = useState('');

  const { data: analytics, isLoading } = useQuery<{
    synthetic_notice: string;
    kpis: {
      total_applications: number;
      completed_applications: number;
      pending_applications: number;
      correction_requests: number;
      completion_rate: number;
      correction_rate: number;
      avg_processing_hours: number;
      avg_hours_to_submit?: number;
    };
    by_journey?: Array<{ journey_type: string; count: number }>;
    idle_drafts_by_step?: Array<{ step: number; count: number }>;
    pending_verifications?: Record<string, number>;
    profile_tracking?: { pending: number; due_within_90_days: number; overdue: number };
    by_status: Array<{ status: string; count: number }>;
    by_language: Array<{ language: string; count: number }>;
    abandonment_by_step: Array<{ step: number; count: number }>;
    common_errors: Array<{ rule_code: string; severity: string; count: number }>;
    officer_workload: Array<{ id: number; name: string; active_cases: number; completed_cases: number }>;
    document_quality: { total: number; blurry: number; glared: number; low_brightness: number; incomplete: number; avg_quality_score: number };
    recent_applications: Array<{ uuid: string; reference_number: string; applicant_name: string; status: string; language: string; readiness_score: number; assigned_officer: string | null }>;
  }>({
    queryKey: ['admin-analytics'],
    queryFn: () => api.get('/admin/analytics'),
  });

  type AdminUser = { id: number; name: string; email: string; mobile_masked: string | null; role: string; is_active: boolean; last_login_at: string | null };
  type PageMeta = { current_page: number; last_page: number; total: number };

  const { data: usersData } = useQuery<{ users: AdminUser[]; meta?: PageMeta }>({
    queryKey: ['admin-users', userSearch, userPage],
    queryFn: () => api.get(`/admin/users?search=${encodeURIComponent(userSearch)}&page=${userPage}&per_page=25`),
    enabled: tab === 'users',
  });

  // Assignment dropdown needs every active officer, independent of the paginated user list.
  const { data: officersData } = useQuery<{ users: AdminUser[] }>({
    queryKey: ['admin-officers'],
    queryFn: () => api.get('/admin/users?role=officer&status=active&per_page=100'),
    enabled: tab === 'analytics',
  });

  const { data: consentsData } = useQuery<{ consents: Array<{ id: number; purpose: string; consent_version: string; granted: boolean; granted_at: string | null; user?: { name: string }; application?: { reference_number: string } }> }>({
    queryKey: ['admin-consents'],
    queryFn: () => api.get('/admin/consents'),
    enabled: tab === 'consents',
  });

  const { data: auditData } = useQuery<{ logs: Array<{ id: number; action: string; actor_role: string | null; entity_type: string | null; entity_id: string | null; ip_address: string | null; created_at: string }> }>({
    queryKey: ['admin-audit', auditAction],
    queryFn: () => api.get(`/admin/audit-logs?action=${encodeURIComponent(auditAction)}`),
    enabled: tab === 'audit',
  });

  const { data: settingsData } = useQuery<{ settings: Array<{ key: string; value: Record<string, unknown>; description: string | null; is_public: boolean }> }>({
    queryKey: ['admin-settings'],
    queryFn: () => api.get('/admin/settings'),
    enabled: tab === 'settings',
  });

  const updateRole = useMutation({
    mutationFn: ({ id, role }: { id: number; role: string }) => api.patch(`/admin/users/${id}/role`, { role }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-officers'] });
      setNotice('User role updated and logged. The user must sign in again.');
    },
    onError: (err) => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setNotice(err instanceof ApiError ? err.message : 'Unable to update role.');
    },
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, is_active }: { id: number; is_active: boolean }) => api.patch(`/admin/users/${id}/status`, { is_active }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-officers'] });
      setNotice(vars.is_active ? 'User re-activated.' : 'User deactivated and all sessions revoked.');
    },
    onError: (err) => setNotice(err instanceof ApiError ? err.message : 'Unable to update user status.'),
  });

  const assignOfficer = useMutation({
    mutationFn: ({ uuid, officer_user_id }: { uuid: string; officer_user_id: number }) =>
      api.post(`/admin/applications/${uuid}/assign`, { officer_user_id, priority: 'normal' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-analytics'] });
      setNotice('Officer assigned cleanly.');
    },
    onError: (err) => setNotice(err instanceof ApiError ? err.message : 'Unable to assign officer.'),
  });

  const officers = officersData?.users ?? [];

  const downloadCsv = async () => {
    const blob = await api.download('/admin/export/csv');
    safeDownloadBlob(blob, 'pensionsetu-applications.csv');
  };
  const downloadPdf = async () => {
    const blob = await api.download('/admin/export/pdf');
    safeDownloadBlob(blob, 'pensionsetu-admin-report.pdf');
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight mt-1">
              {t('admin.title')}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">{t('admin.subtitle')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="primary">
              <Link to="/evaluation">
                <FlaskConical className="h-4 w-4" aria-hidden="true" />
                {t('admin.evaluation')}
              </Link>
            </Button>
            <Button size="sm" variant="outline" onClick={() => void downloadCsv()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('admin.exportCsv')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void downloadPdf()}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              {t('admin.exportPdf')}
            </Button>
          </div>
        </div>

        {/* Sub Navigation Tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[
            { id: 'analytics' as const, label: 'Analytics', icon: BarChart3 },
            { id: 'users' as const, label: t('admin.users'), icon: Users },
            { id: 'consents' as const, label: t('admin.consents'), icon: ShieldCheck },
            { id: 'audit' as const, label: t('admin.auditLogs'), icon: ScrollText },
            { id: 'settings' as const, label: t('admin.settings'), icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.id}
                size="sm"
                variant={tab === item.id ? 'primary' : 'outline'}
                onClick={() => setTab(item.id)}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </Button>
            );
          })}
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-mint bg-teal-soft px-4 py-2 text-xs font-bold text-teal-deep">
            {notice}
          </div>
        )}

        {tab === 'analytics' && (
          isLoading || !analytics ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" />
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: t('admin.totalApps'), val: analytics.kpis.total_applications },
                  { label: t('admin.completedApps'), val: `${analytics.kpis.completed_applications} (${analytics.kpis.completion_rate}%)` },
                  { label: t('admin.pendingApps'), val: analytics.kpis.pending_applications },
                  { label: t('admin.correctionRate'), val: `${analytics.kpis.correction_rate}%` },
                  { label: t('admin.avgProcessing'), val: `${analytics.kpis.avg_processing_hours}h` },
                ].map((k) => (
                  <Card key={k.label} className="p-4">
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">{k.label}</p>
                    <p className="text-2xl font-extrabold text-teal-deep dark:text-white mt-1">{k.val}</p>
                  </Card>
                ))}
              </div>

              {/* Journey mix, verification queue and Tatkal profile deadlines (anonymised counts) */}
              <div className="grid lg:grid-cols-3 gap-4">
                <Card className="p-4 space-y-2">
                  <p className="text-sm font-extrabold text-teal-deep dark:text-white">{t('adminX.journeys')}</p>
                  <ul className="space-y-1 text-sm">
                    {(analytics.by_journey ?? []).map((j) => (
                      <li key={j.journey_type} className="flex justify-between"><span>{t(`start.journey.${j.journey_type}`, { defaultValue: j.journey_type })}</span><strong>{j.count}</strong></li>
                    ))}
                  </ul>
                  <p className="pt-1 text-xs text-muted-foreground">{t('adminX.avgToSubmit', { hours: analytics.kpis.avg_hours_to_submit ?? 0 })}</p>
                </Card>
                <Card className="p-4 space-y-2">
                  <p className="text-sm font-extrabold text-teal-deep dark:text-white">{t('adminX.pendingVerifications')}</p>
                  <ul className="space-y-1 text-sm">
                    {Object.entries(analytics.pending_verifications ?? {}).map(([k, v]) => (
                      <li key={k} className="flex justify-between"><span>{t(`adminX.pv.${k}`, { defaultValue: k })}</span><strong>{v}</strong></li>
                    ))}
                  </ul>
                </Card>
                <Card className="p-4 space-y-2">
                  <p className="text-sm font-extrabold text-teal-deep dark:text-white">{t('adminX.profileTracking')}</p>
                  <ul className="space-y-1 text-sm">
                    <li className="flex justify-between"><span>{t('adminX.pt.pending')}</span><strong>{analytics.profile_tracking?.pending ?? 0}</strong></li>
                    <li className="flex justify-between"><span>{t('adminX.pt.dueSoon')}</span><strong className="text-amber-700 dark:text-amber-300">{analytics.profile_tracking?.due_within_90_days ?? 0}</strong></li>
                    <li className="flex justify-between"><span>{t('adminX.pt.overdue')}</span><strong className="text-rose-700 dark:text-rose-300">{analytics.profile_tracking?.overdue ?? 0}</strong></li>
                  </ul>
                  <p className="pt-1 text-sm font-extrabold text-teal-deep dark:text-white">{t('adminX.idleDrafts')}</p>
                  <p className="text-xs text-muted-foreground">
                    {(analytics.idle_drafts_by_step ?? []).length
                      ? (analytics.idle_drafts_by_step ?? []).map((d) => t('adminX.idleStep', { step: d.step, count: d.count })).join(' · ')
                      : t('adminX.none')}
                  </p>
                </Card>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-7">
                  <CardHeader><CardTitle className="text-base">Common Validation Errors</CardTitle></CardHeader>
                  <CardContent className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.common_errors} margin={{ top: 8, right: 16, left: 16, bottom: 48 }}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                        <XAxis dataKey="rule_code" tick={{ fontSize: 9 }} angle={-20} textAnchor="end" interval={0} height={66} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#2B2925" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-5">
                  <CardHeader><CardTitle className="text-base">Language Usage</CardTitle></CardHeader>
                  <CardContent className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={analytics.by_language.map((l) => ({ name: `${l.language.toUpperCase()} (${l.count})`, value: l.count }))}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={44}
                          outerRadius={76}
                          cy="46%"
                          paddingAngle={2}
                        >
                          {analytics.by_language.map((_e, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-6">
                  <CardHeader><CardTitle className="text-base">Abandonment / Drafts by Step</CardTitle></CardHeader>
                  <CardContent className="h-[240px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.abandonment_by_step}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                        <XAxis dataKey="step" tickFormatter={(v) => `S${v}`} tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#E2452A" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-6">
                  <CardHeader><CardTitle className="text-base">Document Quality &amp; Officer Workload</CardTitle></CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-border p-2.5">
                        <span className="text-muted-foreground block">Avg Quality</span>
                        <strong className="text-lg text-teal-deep dark:text-mint">{analytics.document_quality.avg_quality_score}/100</strong>
                      </div>
                      <div className="rounded-xl border border-border p-2.5">
                        <span className="text-muted-foreground block">Blurry Scans</span>
                        <strong className="text-lg text-rose-700 dark:text-rose-300">{analytics.document_quality.blurry}</strong>
                      </div>
                      <div className="rounded-xl border border-border p-2.5">
                        <span className="text-muted-foreground block">Glared Scans</span>
                        <strong className="text-lg text-amber-700 dark:text-amber-300">{analytics.document_quality.glared}</strong>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {analytics.officer_workload.map((o) => (
                        <div key={o.id} className="flex items-center justify-between rounded-xl border border-border px-3 py-2">
                          <span className="font-bold">{o.name}</span>
                          <span><strong>{o.active_cases}</strong> active · <strong>{o.completed_cases}</strong> done</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Recent Applications + Officer Assignment */}
              <Card>
                <CardHeader><CardTitle className="text-base">Recent Applications &amp; Officer Assignment</CardTitle></CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className="py-2 pr-3">Reference</th>
                        <th className="py-2 pr-3">Applicant</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Lang</th>
                        <th className="py-2 pr-3">Readiness</th>
                        <th className="py-2">Assign Officer</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.recent_applications.map((a) => (
                        <tr key={a.uuid} className="border-b border-border/50 last:border-0">
                          <td className="py-2.5 pr-3 font-mono font-bold whitespace-nowrap">{a.reference_number}</td>
                          <td className="py-2.5 pr-3">{a.applicant_name}</td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', statusColorClass(a.status))}>
                              {t(`status.${a.status}`, a.status)}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 uppercase">{a.language}</td>
                          <td className="py-2.5 pr-3 font-bold">{a.readiness_score}%</td>
                          <td className="py-2.5">
                            <SelectInput
                              className="h-8 text-[11px] min-w-[160px]"
                              defaultValue=""
                              onChange={(e) => {
                                if (e.target.value) assignOfficer.mutate({ uuid: a.uuid, officer_user_id: Number(e.target.value) });
                              }}
                            >
                              <option value="">{a.assigned_officer || 'Unassigned'}</option>
                              {officers.map((o) => (
                                <option key={o.id} value={o.id}>{o.name}</option>
                              ))}
                            </SelectInput>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          )
        )}

        {tab === 'users' && (
          <div className="space-y-4">
          <AddStaffCard onAdded={setNotice} />
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-base">{t('admin.users')}</CardTitle>
              <div className="flex items-center gap-2">
                <Label htmlFor="user-search" className="sr-only">Search users</Label>
                <Input
                  id="user-search"
                  className="h-8 text-xs w-56"
                  placeholder="Search name, e-mail or mobile"
                  value={userSearch}
                  onChange={(e) => { setUserSearch(e.target.value); setUserPage(1); }}
                />
                {usersData?.meta && <span className="text-xs text-muted-foreground">{usersData.meta.total} users</span>}
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto space-y-3">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Mobile</th>
                    <th className="py-2 pr-3">Last login</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(usersData?.users ?? []).map((u) => (
                    <tr key={u.id} className="border-b border-border/50 last:border-0">
                      <td className="py-2.5 pr-3 font-bold">{u.name}</td>
                      <td className="py-2.5 pr-3 font-mono">{u.email.endsWith('@no-email.invalid') ? '—' : u.email}</td>
                      <td className="py-2.5 pr-3 font-mono">{u.mobile_masked ?? '—'}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">{u.last_login_at ? new Date(u.last_login_at).toLocaleString() : '—'}</td>
                      <td className="py-2.5 pr-3">
                        <SelectInput
                          aria-label={`Role for ${u.name}`}
                          className="h-8 text-xs w-32"
                          value={u.role}
                          onChange={(e) => updateRole.mutate({ id: u.id, role: e.target.value })}
                        >
                          <option value="citizen">citizen</option>
                          <option value="officer">officer</option>
                          <option value="admin">admin</option>
                        </SelectInput>
                      </td>
                      <td className="py-2.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={u.is_active ? 'outline' : 'primary'}
                          disabled={updateStatus.isPending}
                          onClick={() => updateStatus.mutate({ id: u.id, is_active: !u.is_active })}
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {usersData?.meta && usersData.meta.last_page > 1 && (
                <div className="flex items-center justify-end gap-2 text-xs">
                  <Button type="button" size="sm" variant="outline" disabled={userPage <= 1} onClick={() => setUserPage((p) => p - 1)}>Previous</Button>
                  <span>Page {usersData.meta.current_page} of {usersData.meta.last_page}</span>
                  <Button type="button" size="sm" variant="outline" disabled={userPage >= usersData.meta.last_page} onClick={() => setUserPage((p) => p + 1)}>Next</Button>
                </div>
              )}
            </CardContent>
          </Card>
          </div>
        )}

        {tab === 'consents' && (
          <Card>
            <CardHeader><CardTitle className="text-base">{t('admin.consents')}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 pr-3">User</th>
                    <th className="py-2 pr-3">Application</th>
                    <th className="py-2 pr-3">Purpose</th>
                    <th className="py-2 pr-3">Version</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Granted At</th>
                  </tr>
                </thead>
                <tbody>
                  {(consentsData?.consents ?? []).map((c) => (
                    <tr key={c.id} className="border-b border-border/50 last:border-0">
                      <td className="py-2 pr-3 font-semibold">{c.user?.name || '—'}</td>
                      <td className="py-2 pr-3 font-mono">{c.application?.reference_number || '—'}</td>
                      <td className="py-2 pr-3">{c.purpose}</td>
                      <td className="py-2 pr-3">{c.consent_version}</td>
                      <td className="py-2 pr-3"><Badge variant={c.granted ? 'success' : 'danger'}>{c.granted ? 'Granted' : 'Revoked'}</Badge></td>
                      <td className="py-2 text-muted-foreground">{formatDateTime(c.granted_at, i18n.language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {tab === 'audit' && (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-base">{t('admin.auditLogs')} (PII Redacted)</CardTitle>
              <div>
                <Label htmlFor="audit-filter" className="sr-only">Filter by action</Label>
                <Input id="audit-filter" className="h-8 text-xs w-56" placeholder="Filter action, e.g. login_" value={auditAction} onChange={(e) => setAuditAction(e.target.value)} />
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Entity</th>
                    <th className="py-2 pr-3">IP</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {(auditData?.logs ?? []).map((l) => (
                    <tr key={l.id} className="border-b border-border/50 last:border-0">
                      <td className="py-2 pr-3 font-mono font-bold text-teal-deep dark:text-mint">{l.action}</td>
                      <td className="py-2 pr-3">{l.actor_role || 'system'}</td>
                      <td className="py-2 pr-3">{l.entity_type} {l.entity_id ? `· ${l.entity_id}` : ''}</td>
                      <td className="py-2 pr-3 font-mono">{l.ip_address || '—'}</td>
                      <td className="py-2 text-muted-foreground">{formatDateTime(l.created_at, i18n.language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {tab === 'settings' && (
          <Card>
            <CardHeader><CardTitle className="text-base">{t('admin.settings')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {(settingsData?.settings ?? []).map((s) => (
                <div key={s.key} className="rounded-xl border border-border p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-mono font-bold text-teal-deep dark:text-white">{s.key}</p>
                    <p className="text-muted-foreground">{s.description}</p>
                  </div>
                  <code className="rounded-lg bg-ivory border border-border px-2.5 py-1 dark:bg-[#1B1A18]">
                    {JSON.stringify(s.value)}
                  </code>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
