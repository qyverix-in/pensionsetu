import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { RefreshCw, Download, AlertTriangle, CheckCircle2, Info, FlaskConical } from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { AppShell } from '@/components/AppShell';
import { Button, Card, CardHeader, CardTitle, CardContent, Badge, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { safeDownloadBlob } from '@/lib/utils';
import type { EvaluationRunResponse } from '@/types';

export function EvaluationPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery<EvaluationRunResponse>({
    queryKey: ['evaluation-latest'],
    queryFn: () => api.get('/public/evaluation/latest'),
  });

  const rerun = useMutation({
    mutationFn: () => api.post<EvaluationRunResponse>('/admin/evaluation/run'),
    onSuccess: (next) => {
      qc.setQueryData(['evaluation-latest'], next);
    },
  });

  const downloadJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    safeDownloadBlob(blob, `pensionsetu-evaluation-${data.run.dataset_version}.json`);
  };

  const b = data?.run.baseline_metrics;
  const p = data?.run.pensionsetu_metrics;

  const categoryLabels: Record<string, string> = {
    valid_adult_nominee: 'Valid (Adult)',
    valid_minor_with_guardian: 'Valid (Minor+Guard)',
    missing_core_field: 'Missing Core Field',
    dob_year_mismatch: 'DOB Year Mismatch',
    missing_minor_guardian: 'Missing Guardian',
    uncertain_ocr_reading: 'Low OCR Confidence',
    matching_incorrect_ocr_limitation: 'Matching Wrong OCR*',
  };

  const chartData = Object.keys(p?.by_category ?? {}).map((cat) => ({
    name: categoryLabels[cat] ?? cat,
    Baseline: b?.by_category[cat]?.flagged ?? 0,
    PensionSetu: p?.by_category[cat]?.flagged ?? 0,
    Total: p?.by_category[cat]?.total ?? 0,
  }));

  const body = (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge variant="mint">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            {data?.run.dataset_version ?? 'ps-eval-v1.0-24cases'}
          </Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight">
            {t('eval.title')}
          </h1>
          <p className="text-sm text-muted-foreground max-w-2xl">{t('eval.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user?.role === 'admin' && (
            <Button variant="primary" size="sm" onClick={() => rerun.mutate()} disabled={rerun.isPending}>
              <RefreshCw className={`h-4 w-4 ${rerun.isPending ? 'animate-spin' : ''}`} aria-hidden="true" />
              {t('eval.runAgain')}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={downloadJson} disabled={!data}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t('eval.downloadReport')}
          </Button>
        </div>
      </div>

      {/* Mandatory Synthetic Evaluation Disclaimer */}
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-950 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-100">
        <Info className="h-5 w-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
        <p className="leading-relaxed">
          {t('eval.disclaimer')}
        </p>
      </div>

      {isLoading || !b || !p ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : (
        <>
          {/* Headline Comparison KPIs */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5">
              <p className="text-xs font-bold uppercase text-muted-foreground">Total Test Cases</p>
              <p className="text-3xl font-extrabold text-teal-deep dark:text-white mt-1">{b.total_cases}</p>
              <p className="text-xs text-muted-foreground mt-1">{b.valid_cases} valid · {b.problematic_cases} problematic</p>
            </Card>
            <Card className="p-5 border-slate-300">
              <p className="text-xs font-bold uppercase text-muted-foreground">{t('eval.baseline')}</p>
              <p className="text-3xl font-extrabold text-slate-800 dark:text-slate-100 mt-1">
                {b.problems_detected}<span className="text-base text-muted-foreground">/{b.problematic_cases}</span>
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Precision {Math.round(b.precision * 100)}% · Recall {Math.round(b.recall * 100)}%
              </p>
            </Card>
            <Card className="p-5 border-teal-primary bg-teal-soft/50 dark:bg-teal-deep/60">
              <p className="text-xs font-bold uppercase text-teal-primary dark:text-mint">{t('eval.pensionsetu')}</p>
              <p className="text-3xl font-extrabold text-teal-deep dark:text-white mt-1">
                {p.problems_detected}<span className="text-base text-teal-primary dark:text-mint">/{p.problematic_cases}</span>
              </p>
              <p className="text-xs text-teal-deep/85 dark:text-mint/85 mt-1">
                Precision {Math.round(p.precision * 100)}% · Recall {Math.round(p.recall * 100)}%
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-bold uppercase text-muted-foreground">{t('eval.falsePositives')}</p>
              <p className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
                {p.fp} <span className="text-sm font-semibold text-muted-foreground">({p.tn}/{p.valid_cases} valid passed)</span>
              </p>
              <p className="text-xs text-muted-foreground mt-1">Missed (FN): {p.fn} known limitation cases</p>
            </Card>
          </div>

          {/* Chart & Confusion Matrices */}
          <div className="grid lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>{t('eval.categoryBreakdown')}</CardTitle>
              </CardHeader>
              <CardContent className="h-[310px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 26 }}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={58} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Baseline" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="PensionSetu" fill="#087F78" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>{t('eval.confusionMatrix')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {[
                  { label: t('eval.baseline'), m: b },
                  { label: t('eval.pensionsetu'), m: p },
                ].map((block) => (
                  <div key={block.label} className="space-y-1.5">
                    <p className="font-extrabold text-teal-deep dark:text-white">{block.label}</p>
                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:bg-emerald-950/40 dark:border-emerald-800">
                        <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300">TP (Detected)</p>
                        <p className="text-xl font-extrabold text-emerald-900 dark:text-emerald-100">{block.m.tp}</p>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:bg-amber-950/40 dark:border-amber-800">
                        <p className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300">FP (False Alarm)</p>
                        <p className="text-xl font-extrabold text-amber-900 dark:text-amber-100">{block.m.fp}</p>
                      </div>
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 dark:bg-rose-950/40 dark:border-rose-800">
                        <p className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-300">FN (Missed)</p>
                        <p className="text-xl font-extrabold text-rose-900 dark:text-rose-100">{block.m.fn}</p>
                      </div>
                      <div className="rounded-xl border border-teal-primary/30 bg-teal-soft p-3 dark:bg-teal-deep/60">
                        <p className="text-[10px] uppercase font-bold text-teal-primary dark:text-mint">TN (Passed Valid)</p>
                        <p className="text-xl font-extrabold text-teal-deep dark:text-white">{block.m.tn}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="rounded-2xl border border-orange-300 bg-orange-50/80 p-4 text-xs sm:text-sm text-orange-950 dark:bg-orange-950/30 dark:border-orange-800 dark:text-orange-100 flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-orange-600 mt-0.5" aria-hidden="true" />
            <p>{t('eval.limitationNote')}</p>
          </div>

          {/* 24 Individual Cases Table */}
          <Card>
            <CardHeader>
              <CardTitle>{t('eval.caseDetails')}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2.5 pr-3">Case</th>
                    <th className="py-2.5 pr-3">Title &amp; Category</th>
                    <th className="py-2.5 pr-3">Expected</th>
                    <th className="py-2.5 pr-3">Baseline</th>
                    <th className="py-2.5 pr-3">PensionSetu</th>
                    <th className="py-2.5">Triggered Rules</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.cases.map((c) => (
                    <tr key={c.case_code} className="border-b border-border/50 last:border-0 align-top">
                      <td className="py-2.5 pr-3 font-mono font-bold text-teal-deep dark:text-mint whitespace-nowrap">
                        {c.case_code}
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-ink dark:text-white">{c.title}</p>
                        <p className="text-[11px] text-muted-foreground">{categoryLabels[c.category] ?? c.category}</p>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <Badge variant={c.expected_has_issue ? 'danger' : 'success'}>
                          {c.expected_has_issue ? 'Issue' : 'Valid'}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <Badge variant={c.baseline.outcome === 'tp' || c.baseline.outcome === 'tn' ? 'mint' : 'orange'}>
                          {c.baseline.outcome.toUpperCase()}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <Badge variant={c.pensionsetu.outcome === 'tp' || c.pensionsetu.outcome === 'tn' ? 'success' : 'orange'}>
                          {c.pensionsetu.outcome.toUpperCase()}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-[11px] font-mono text-muted-foreground">
                        {c.pensionsetu.triggered_rules.length > 0 ? (
                          c.pensionsetu.triggered_rules.join(', ')
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-sans">
                            <CheckCircle2 className="h-3 w-3" /> Passed
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );

  if (user) {
    return <AppShell>{body}</AppShell>;
  }
  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">{body}</div>
    </PublicLayout>
  );
}
