import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Info, Loader2, MessageCircleQuestion, PencilLine, UserRoundSearch } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { ApplicationData, AppLang, ValidationResultItem } from '@/types';

/** Where each validated field lives in the wizard form. */
export const FIELD_INPUT_ID: Record<string, string> = {
  'profile.full_name': 'p-name',
  'profile.dob': 'p-dob',
  'address.permanent.pin_code': 'a-pin',
  'bank.account_holder_name': 'b-holder',
  'bank.ifsc_code': 'b-ifsc',
  'nominee.guardian.full_name': 'g-name',
  'pension.equity_pct': 'a-e',
};

const CONFIRMABLE = ['MATCH_NAME_DOC', 'MATCH_ADDRESS_DOC', 'MATCH_BANK_HOLDER'];

function pick(item: ValidationResultItem, base: 'message' | 'suggestion', lang: AppLang): string | null {
  const key = `${base}_${lang}` as const;
  return (item[key as keyof ValidationResultItem] as string | null) || (item[`${base}_en` as keyof ValidationResultItem] as string | null);
}

/** Mark the affected inputs so screen readers announce them as invalid. */
export function useInvalidFields(issues: ValidationResultItem[], step: number) {
  useEffect(() => {
    const ids = issues.map((i) => FIELD_INPUT_ID[i.field_path]).filter(Boolean);
    const marked: HTMLElement[] = [];
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.setAttribute('aria-invalid', 'true');
        el.setAttribute('aria-describedby', `issue-${id}`);
        marked.push(el);
      }
    });
    return () => marked.forEach((el) => {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    });
  }, [issues, step]);
}

/**
 * Inline, step-level explanations: what happened, why it matters, how to fix it,
 * with a direct action. Uncertain matches can be confirmed by the applicant or
 * sent to an officer; nothing here ever rejects the application.
 */
export function IssueCards({
  issues,
  uuid,
  onUpdated,
  locked,
}: {
  issues: ValidationResultItem[];
  uuid: string;
  onUpdated: (app?: ApplicationData) => void;
  locked?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Let the assistant explain the first open issue on this screen.
  useEffect(() => {
    const first = issues[0];
    window.dispatchEvent(
      new CustomEvent('ps:assistant-context-issue', {
        detail: first ? { message: pick(first, 'message', lang), suggestion: pick(first, 'suggestion', lang), severity: first.severity } : null,
      }),
    );
  }, [issues, lang]);

  if (!issues.length) return null;

  const focusField = (item: ValidationResultItem) => {
    const el = document.getElementById(FIELD_INPUT_ID[item.field_path] ?? '');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el as HTMLInputElement).focus({ preventScroll: true });
    }
  };

  const confirm = async (item: ValidationResultItem) => {
    setBusy(item.id);
    setErr(null);
    try {
      const res = await api.post<{ application: ApplicationData }>(`/applications/${uuid}/issues/${item.id}/acknowledge`, {});
      onUpdated(res.application);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t('common.somethingWrong'));
    } finally {
      setBusy(null);
    }
  };

  const askOfficer = async (item: ValidationResultItem) => {
    setBusy(item.id);
    setErr(null);
    try {
      await api.post(`/applications/${uuid}/request-human-review`, { note: `Applicant asks an officer to verify: ${item.rule_code}` });
      onUpdated();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t('common.somethingWrong'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label={t('issue.sectionLabel')} className="space-y-3">
      {issues.map((item) => {
        const warning = item.severity === 'warning';
        const review = item.severity === 'human_review_required';
        const inputId = FIELD_INPUT_ID[item.field_path];
        const suggestion = pick(item, 'suggestion', lang);
        return (
          <div
            key={item.id}
            id={inputId ? `issue-${inputId}` : undefined}
            role={warning ? 'status' : 'alert'}
            className={cn(
              'rounded-2xl border-2 p-4 space-y-2.5',
              warning
                ? 'border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-50'
                : review
                  ? 'border-violet-300 bg-violet-50 text-violet-950 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-50'
                  : 'border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-50',
            )}
          >
            <p className="flex items-start gap-2 text-base font-bold">
              {warning ? <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />}
              <span>
                <span className="sr-only">{t('issue.what')}: </span>
                {pick(item, 'message', lang)}
              </span>
            </p>
            <p className="text-sm">
              <strong>{t('issue.why')}:</strong> {t(`issue.whyText.${item.category}`, { defaultValue: t('issue.whyText.default') })}
            </p>
            {suggestion && (
              <p className="text-sm">
                <strong>{t('issue.how')}:</strong> {suggestion}
              </p>
            )}
            {review && <p className="text-sm font-semibold">{t('issue.notRejection')}</p>}
            {!locked && (
              <div className="flex flex-wrap gap-2 pt-1">
                {inputId && (
                  <Button type="button" size="sm" variant="primary" className="min-h-[44px]" onClick={() => focusField(item)}>
                    <PencilLine className="h-4 w-4" aria-hidden="true" />
                    {t('issue.fixNow')}
                  </Button>
                )}
                {warning && CONFIRMABLE.includes(item.rule_code) && (
                  <Button type="button" size="sm" variant="outline" className="min-h-[44px]" disabled={busy === item.id} onClick={() => void confirm(item)}>
                    {busy === item.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                    {t(`issue.confirm.${item.rule_code}`)}
                  </Button>
                )}
                {review && (
                  <Button type="button" size="sm" variant="outline" className="min-h-[44px]" disabled={busy === item.id} onClick={() => void askOfficer(item)}>
                    {busy === item.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UserRoundSearch className="h-4 w-4" aria-hidden="true" />}
                    {t('issue.askOfficer')}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-[44px]"
                  onClick={() => window.dispatchEvent(new CustomEvent('ps:open-assistant', { detail: { question: t('assistant.suggest.explainIssue'), intent: 'explainIssue' } }))}
                >
                  <MessageCircleQuestion className="h-4 w-4" aria-hidden="true" />
                  {t('issue.explain')}
                </Button>
              </div>
            )}
            {review && !locked && <p className="text-xs opacity-80">{t('issue.askOfficerHint')}</p>}
          </div>
        );
      })}
      {err && <p role="alert" className="text-sm font-semibold text-rose-700">{err}</p>}
    </section>
  );
}
