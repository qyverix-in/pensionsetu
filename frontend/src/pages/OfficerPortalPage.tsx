import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  FileImage,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Input,
  Textarea,
  SelectInput,
  Badge,
  Skeleton,
} from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import { formatDateTime, statusColorClass, severityColorClass, cn } from '@/lib/utils';
import type { ApplicationData } from '@/types';

interface OfficerCaseRow {
  uuid: string;
  reference_number: string;
  applicant_name: string;
  status: string;
  language: string;
  readiness_score: number;
  open_flags: number;
  priority: string;
  updated_at: string;
}

function AuthorizedDocPreview({ docUuid, alt }: { docUuid: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    api
      .download(`/documents/${docUuid}/content`)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => setFailed(true));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [docUuid]);

  if (failed) {
    return (
      <div className="rounded-xl border border-border bg-ivory p-4 text-xs text-muted-foreground text-center">
        Synthetic placeholder record (no stored binary image).
      </div>
    );
  }
  if (!src) return <Skeleton className="h-44 w-full" />;
  return <img src={src} alt={alt} className="w-full rounded-xl border border-border object-contain max-h-64 bg-paper-sheet" />;
}

export function OfficerPortalPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState(false);

  const { data: listData, isLoading } = useQuery<{
    summary: { assigned: number; pending_review: number; correction_open: number; approved: number };
    cases: OfficerCaseRow[];
  }>({
    queryKey: ['officer-cases', search, statusFilter],
    queryFn: () =>
      api.get(`/officer/cases?search=${encodeURIComponent(search)}&status=${encodeURIComponent(statusFilter)}`),
  });

  useEffect(() => {
    if (!selectedUuid && listData?.cases.length) {
      setSelectedUuid(listData.cases[0].uuid);
    }
  }, [listData, selectedUuid]);

  const { data: detailData } = useQuery<{ application: ApplicationData }>({
    queryKey: ['officer-case', selectedUuid],
    queryFn: () => api.get(`/officer/cases/${selectedUuid}`),
    enabled: Boolean(selectedUuid),
  });

  const actionMut = useMutation({
    mutationFn: (payload: { action: string; validation_result_id?: number; field_path?: string }) =>
      api.post(`/officer/cases/${selectedUuid}/action`, {
        action: payload.action,
        comment: comment.trim() || undefined,
        validation_result_id: payload.validation_result_id,
        field_path: payload.field_path,
      }),
    onSuccess: (_res, vars) => {
      setComment('');
      setFeedbackError(false);
      setFeedback(`Action "${vars.action.replace(/_/g, ' ')}" applied and citizen notified.`);
      qc.invalidateQueries({ queryKey: ['officer-cases'] });
      qc.invalidateQueries({ queryKey: ['officer-case', selectedUuid] });
    },
    onError: (err) => {
      setFeedbackError(true);
      if (err instanceof ApiError) {
        const data = err.data as { errors?: Record<string, string[]>; open_flags?: Array<{ rule_code: string }> } | null;
        const fieldMsg = data?.errors ? Object.values(data.errors)[0]?.[0] : undefined;
        const flags = data?.open_flags?.map((f) => f.rule_code).join(', ');
        setFeedback([fieldMsg ?? err.message, flags ? `Open flags: ${flags}` : null].filter(Boolean).join(' '));
      } else {
        setFeedback('Action failed. Please retry.');
      }
    },
  });

  const app = detailData?.application;
  const idDoc = app?.documents.find((d) => d.doc_type === 'identity_proof');

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-teal-primary dark:text-mint">
            Assigned cases only
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight">
            {t('officer.title')}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">{t('officer.subtitle')}</p>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: t('officer.assigned'), val: listData?.summary.assigned ?? 0 },
            { label: t('officer.pendingReview'), val: listData?.summary.pending_review ?? 0 },
            { label: t('officer.correctionRequested'), val: listData?.summary.correction_open ?? 0 },
            { label: t('officer.approved'), val: listData?.summary.approved ?? 0 },
          ].map((k) => (
            <Card key={k.label} className="p-4">
              <p className="text-xs font-bold text-muted-foreground uppercase">{k.label}</p>
              <p className="text-2xl font-extrabold text-teal-deep dark:text-white mt-1">{k.val}</p>
            </Card>
          ))}
        </div>

        {feedback && (
          <div
            role={feedbackError ? 'alert' : 'status'}
            className={cn(
              'rounded-xl border px-4 py-2.5 text-xs font-bold',
              feedbackError ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-mint bg-teal-soft text-teal-deep',
            )}
          >
            {feedback}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Case List */}
          <Card className="lg:col-span-4 overflow-hidden">
            <CardHeader className="space-y-2.5 pb-3 border-b border-border">
              <div className="relative">
                <Search className="h-4 w-4 absolute left-3 top-3.5 text-muted-foreground" aria-hidden="true" />
                <Input
                  placeholder="Search reference or name..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-10 text-xs"
                />
              </div>
              <SelectInput value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 text-xs">
                <option value="">All Statuses</option>
                <option value="correction_required">Correction Required</option>
                <option value="under_officer_review">Under Review</option>
                <option value="returned_for_clarification">Returned</option>
                <option value="registration_completed">{t('status.registration_completed')}</option>
              </SelectInput>
            </CardHeader>
            <div className="max-h-[560px] overflow-y-auto divide-y divide-border">
              {isLoading ? (
                <div className="p-4 space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
              ) : (listData?.cases ?? []).length === 0 ? (
                <p className="p-5 text-xs text-muted-foreground text-center">No assigned cases match your filter.</p>
              ) : (
                listData?.cases.map((c) => (
                  <button
                    key={c.uuid}
                    type="button"
                    onClick={() => { setSelectedUuid(c.uuid); setFeedback(null); }}
                    className={cn(
                      'w-full text-left p-3.5 hover:bg-teal-soft/50 transition-colors space-y-1',
                      selectedUuid === c.uuid && 'bg-teal-soft/80 dark:bg-teal-deep/70',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium tracking-[0.04em] text-teal-deep dark:text-white truncate">{c.reference_number}</span>
                      <Badge variant={c.priority === 'high' || c.priority === 'urgent' ? 'orange' : 'neutral'}>
                        {c.priority}
                      </Badge>
                    </div>
                    <p className="text-xs font-semibold truncate">{c.applicant_name}</p>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className={cn('rounded-full border px-2 py-0.5 font-bold', statusColorClass(c.status))}>
                        {t(`status.${c.status}`, c.status)}
                      </span>
                      <span className="text-muted-foreground">{c.open_flags} flags</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </Card>

          {/* Detail & Side-by-Side Comparison */}
          <div className="lg:col-span-8 space-y-5">
            {!app ? (
              <Card className="p-8 text-center text-sm text-muted-foreground">Select an assigned application to review.</Card>
            ) : (
              <>
                <Card>
                  <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <ShieldCheck className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
                        {app.reference_number} — {app.profile?.full_name}
                      </CardTitle>
                      <p className="text-xs text-muted-foreground">
                        Readiness {app.readiness_score}/100 · Masked Contact: {app.profile?.mobile_masked ?? '—'} · Bank: {app.bank_detail?.account_masked ?? '—'}
                      </p>
                    </div>
                    <span className={cn('rounded-full border px-3 py-1 text-xs font-bold', statusColorClass(app.status))}>
                      {t(`status.${app.status}`, app.status)}
                    </span>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Side-by-side comparison */}
                    <div className="grid md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase text-teal-primary dark:text-mint flex items-center gap-1.5">
                          <FileImage className="h-4 w-4" aria-hidden="true" />
                          ID document ({idDoc?.extraction?.overall_confidence ?? 0}% OCR conf.)
                        </p>
                        {idDoc ? (
                          <AuthorizedDocPreview docUuid={idDoc.uuid} alt="Authorized sample ID preview" />
                        ) : (
                          <div className="rounded-xl border border-border p-4 text-xs text-muted-foreground">No identity document uploaded.</div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase text-teal-primary dark:text-mint">
                          {t('officer.sideBySide')}
                        </p>
                        <div className="rounded-xl border border-border divide-y divide-border text-xs overflow-hidden">
                          {[
                            {
                              field: 'Full Name',
                              form: app.profile?.full_name || '—',
                              ocr: idDoc?.extraction?.extracted_fields?.full_name || '—',
                            },
                            {
                              field: 'Date of Birth',
                              form: app.profile?.dob || '—',
                              ocr: idDoc?.extraction?.extracted_fields?.dob || '—',
                            },
                            {
                              field: 'PIN Code',
                              form: app.addresses.find((a) => a.type === 'permanent')?.pin_code || '—',
                              ocr: idDoc?.extraction?.extracted_fields?.pin_code || '—',
                            },
                            {
                              field: 'Nominee / Guardian',
                              form: app.nominees[0]?.full_name
                                ? `${app.nominees[0].full_name} (${app.nominees[0].is_minor ? `Minor — Guard: ${app.nominees[0].guardian?.full_name || 'MISSING'}` : 'Adult'})`
                                : 'Missing',
                              ocr: '—',
                            },
                          ].map((row) => {
                            const conflict = row.ocr !== '—' && row.form !== '—' && row.form.toLowerCase() !== row.ocr.toLowerCase();
                            return (
                              <div key={row.field} className={cn('p-2.5 grid grid-cols-3 gap-2', conflict && 'bg-rose-50 dark:bg-rose-950/40')}>
                                <span className="font-bold text-muted-foreground">{row.field}</span>
                                <span className={cn('font-semibold', conflict && 'text-rose-800 dark:text-rose-200')}>{row.form}</span>
                                <span className="font-semibold text-teal-deep dark:text-mint">{row.ocr}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Open validation flags */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase text-muted-foreground">Validation Flags</p>
                      {(app.validation_results ?? []).filter((v) => v.severity !== 'passed').map((v) => (
                        <div key={v.id} className="rounded-xl border border-border p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', severityColorClass(v.severity))}>
                                {v.severity}
                              </span>
                              <span className="font-mono text-[10px] text-muted-foreground">{v.rule_code}</span>
                              <Badge variant={v.status === 'resolved' ? 'success' : 'neutral'}>{v.status}</Badge>
                            </div>
                            <p className="font-semibold">{v.message_en}</p>
                          </div>
                          {v.status === 'open' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={actionMut.isPending}
                              onClick={() => actionMut.mutate({ action: 'resolve_flag', validation_result_id: v.id })}
                            >
                              {t('officer.resolveFlag')}
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Review Comment & Officer Actions */}
                    <div className="space-y-3 border-t border-border pt-4">
                      <Textarea
                        aria-label="Note to the citizen"
                        placeholder="Add review comment or clear correction instruction for the citizen..."
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={actionMut.isPending}
                          onClick={() => actionMut.mutate({ action: 'approve' })}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          {t('officer.approve')}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={actionMut.isPending}
                          onClick={() => actionMut.mutate({ action: 'request_correction' })}
                        >
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          {t('officer.requestCorrection')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actionMut.isPending}
                          onClick={() => actionMut.mutate({ action: 'request_replacement' })}
                        >
                          <FileImage className="h-4 w-4" aria-hidden="true" />
                          {t('officer.requestReplacement')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actionMut.isPending}
                          onClick={() => actionMut.mutate({ action: 'return_clarification' })}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          {t('officer.returnClarification')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={actionMut.isPending || !comment.trim()}
                          onClick={() => actionMut.mutate({ action: 'add_comment' })}
                        >
                          <MessageSquare className="h-4 w-4" aria-hidden="true" />
                          {t('officer.addComment')}
                        </Button>
                      </div>
                    </div>

                    {/* Review History */}
                    {(app.review_comments ?? []).length > 0 && (
                      <div className="space-y-2 border-t border-border pt-3">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Review History</p>
                        {app.review_comments?.map((c) => (
                          <div key={c.id} className="rounded-xl bg-ivory/70 border border-border p-2.5 text-xs dark:bg-[#1B1A18]">
                            <p className="font-semibold">{c.comment}</p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              {c.author_name} ({c.visibility}) · {formatDateTime(c.created_at, i18n.language)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
