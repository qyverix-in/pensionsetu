import { useState, useEffect, useCallback, useRef } from 'react';
import { announce, focusHeading } from '@/lib/announce';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clearQueuedStep, latestQueuedStepBody, queueStepSave } from '@/lib/outbox';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Save,
  Download,
  ShieldCheck,
  Building2,
  Users,
  PiggyBank,
  FileCheck2,
  CreditCard,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { DocumentScanner } from '@/components/DocumentScanner';
import { ReadAloudBar } from '@/components/ReadAloudBar';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { SimulatedBadge } from '@/components/SimulatedBadge';
import { IssueCards, useInvalidFields } from '@/components/IssueCards';
import {
  Button,
  Card,
  Input,
  Label,
  SelectInput,
  Badge,
  ProgressBar,
  ToggleSwitch,
  Skeleton,
} from '@/components/ui/primitives';
import { api, createIdempotencyKey, ApiError } from '@/lib/api';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { useNetwork } from '@/contexts/NetworkContext';
import { setAppLanguage } from '@/i18n';
import { calculateAge, formatDateTime, safeDownloadBlob, cn } from '@/lib/utils';
import type { ApplicationData, AppLang, SubmissionBlocker } from '@/types';

const KYC_ROUTES = [
  { key: 'aadhaar_otp', desc: 'Verify with your Aadhaar number or VID — no ID or address proof upload needed.' },
  { key: 'digilocker', desc: 'Share verified documents from your DigiLocker account with your consent.' },
  { key: 'ckyc', desc: 'Use your existing 14-digit Central KYC (CKYC) number.' },
  { key: 'bank_kyc', desc: 'Use the KYC already completed with your bank; upload ID, photo and signature.' },
  { key: 'manual_upload', desc: 'Upload your ID, address and bank proof for review by a verification officer.' },
] as const;

const KYC_REFERENCE: Record<string, { label: string; placeholder: string; maxLength: number } | undefined> = {
  aadhaar_otp: { label: 'Aadhaar number or Virtual ID', placeholder: 'XXXX XXXX XXXX', maxLength: 19 },
  ckyc: { label: 'CKYC number', placeholder: '14-digit CKYC number', maxLength: 14 },
  bank_kyc: { label: 'Bank customer ID (optional)', placeholder: 'As printed on your passbook', maxLength: 40 },
};

type PublicConfig = {
  fund_managers?: Array<{ code: string; name: string }>;
  min_contribution?: number;
};

export function OnboardingWizardPage() {
  const { uuid } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { settings, update: updateA11y } = useAccessibility();
  const { effectiveOnline, setLastServerCheckpoint } = useNetwork();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;

  const [activeUuid, setActiveUuid] = useState<string | null>(uuid ?? null);
  const [step, setStep] = useState<number>(Math.min(10, Math.max(1, Number(searchParams.get('step') || 1))));
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);


  // Form states across steps
  const [kycRoute, setKycRoute] = useState('manual_upload');
  const [kycConsent, setKycConsent] = useState(false);
  const [kycReference, setKycReference] = useState('');
  const [kycResult, setKycResult] = useState<Record<string, unknown> | null>(null);
  const [kycBusy, setKycBusy] = useState(false);

  const [profile, setProfile] = useState({
    full_name: '',
    dob: '',
    gender: 'Female',
    nationality: 'Indian',
    place_of_birth: '',
    mobile: '',
    email: '',
    marital_status: 'Single',
    occupation: 'Salaried',
    income_range: '2L–5L',
    pan_reference: '',
    pep_declaration: false,
    tax_resident_india_only: true,
    fatca_declared: false,
    ckyc_consent: false,
  });

  const [permAddr, setPermAddr] = useState({
    line1: '',
    line2: '',
    city: '',
    district: '',
    state: 'Telangana',
    pin_code: '',
    country: 'India',
  });
  const [sameAddr, setSameAddr] = useState(true);
  const [corrAddr, setCorrAddr] = useState({
    line1: '',
    line2: '',
    city: '',
    district: '',
    state: 'Telangana',
    pin_code: '',
    country: 'India',
  });

  const [bank, setBank] = useState({
    ifsc_code: '',
    bank_name: '',
    branch_name: '',
    account_number: '',
    account_holder_name: '',
  });
  const [bankMsg, setBankMsg] = useState<string | null>(null);

  const [nominee, setNominee] = useState({
    full_name: '',
    relationship: 'Spouse',
    dob: '',
    share_percentage: 100,
  });
  const [guardian, setGuardian] = useState({
    full_name: '',
    relationship: 'Father',
    dob: '',
    address: '',
    mobile: '',
  });

  const [pension, setPension] = useState({
    tier_i_enabled: true,
    tier_ii_enabled: false,
    fund_manager_code: '',
    fund_manager_name: '',
    investment_choice: 'auto' as 'auto' | 'active',
    lifecycle_fund: 'LC50_Moderate',
    equity_pct: 50,
    corp_bond_pct: 30,
    gov_bond_pct: 20,
    alt_assets_pct: 0,
    contribution_amount: 1000,
    contribution_frequency: 'monthly',
    tax_residency_declared: false,
    illustrative_disclaimer_accepted: false,
  });

  const [esignAccepted, setEsignAccepted] = useState(false);
  const [payMethod, setPayMethod] = useState<'upi' | 'netbanking' | 'card'>('upi');
  const [payBusy, setPayBusy] = useState(false);
  const [payFeedback, setPayFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [submitBlockers, setSubmitBlockers] = useState<SubmissionBlocker[] | null>(null);
  // One idempotency key per payment attempt: reused for retries after network errors
  // (so a lost response can never cause a second debit), rotated only after a definite outcome.
  const payAttemptKeyRef = useRef<string | null>(null);
  const { data: publicConfig } = useQuery<PublicConfig>({
    queryKey: ['public-config'],
    queryFn: () => api.get<PublicConfig>('/public/config'),
    staleTime: 60 * 60 * 1000,
  });
  const fundManagers = publicConfig?.fund_managers ?? [];
  const minContribution = publicConfig?.min_contribution ?? 500;

  useEffect(() => {
    const qStep = Number(searchParams.get('step'));
    if (qStep >= 1 && qStep <= 10) setStep(qStep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Ensure an application exists for this session
  const { data: appRes, isLoading, refetch } = useQuery<{ application: ApplicationData }>({
    queryKey: ['wizard-app', activeUuid ?? 'auto'],
    queryFn: async () => {
      if (activeUuid) {
        return api.get(`/applications/${activeUuid}`);
      }
      const dash = await api.get<{ active_application: ApplicationData | null }>('/citizen/dashboard');
      if (dash.active_application && dash.active_application.status !== 'withdrawn') {
        setActiveUuid(dash.active_application.uuid);
        return api.get(`/applications/${dash.active_application.uuid}`);
      }
      // Server resumes an existing application or creates one (one application per citizen).
      const created = await api.post<{ application: ApplicationData }>('/applications', { language: lang });
      setActiveUuid(created.application.uuid);
      return created;
    },
  });

  const app = appRes?.application;
  const isLocked = app ? app.is_editable === false : false;
  const [showPran, setShowPran] = useState(false);

  // Tatkal applications get their PRAN through the short Tatkal flow, not this wizard.
  useEffect(() => {
    if (app && app.journey_type === 'tatkal' && !app.pran && app.is_editable !== false) {
      navigate(`/tatkal/${app.uuid}`, { replace: true });
    }
  }, [app, navigate]);

  // Tell the assistant which step the citizen is on (no personal data).
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('ps:assistant-context', { detail: { step } }));
    return () => {
      window.dispatchEvent(new CustomEvent('ps:assistant-context', { detail: null }));
    };
  }, [step]);

  // Server-side pre-flight: exactly what still blocks submission (step 10 only).
  const { data: submissionCheck, refetch: refetchSubmissionCheck } = useQuery<{ allowed: boolean; blockers: SubmissionBlocker[] }>({
    queryKey: ['submission-check', activeUuid, app?.version],
    queryFn: () => api.get(`/applications/${activeUuid}/submission-check`),
    enabled: Boolean(activeUuid) && step === 10 && Boolean(app) && !isLocked,
    staleTime: 0,
  });
  const blockers = submitBlockers ?? submissionCheck?.blockers ?? [];

  // Edits made offline and not yet sent are shown again (they are newer than the server copy).
  const overlaidUuidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!app || overlaidUuidRef.current === app.uuid) return;
    overlaidUuidRef.current = app.uuid;
    void latestQueuedStepBody(app.uuid).then((b) => {
      if (!b) return;
      type Body = {
        profile?: typeof profile; permanent_address?: typeof permAddr; correspondence_address?: typeof corrAddr;
        same_as_permanent?: boolean; bank?: typeof bank; nominee?: typeof nominee; guardian?: typeof guardian;
        pension?: typeof pension; kyc_route?: string; consent_granted?: boolean; esign_completed?: boolean;
      };
      const q = b as Body;
      if (q.profile) setProfile(q.profile);
      if (q.permanent_address) setPermAddr(q.permanent_address);
      if (q.correspondence_address) setCorrAddr(q.correspondence_address);
      if (typeof q.same_as_permanent === 'boolean') setSameAddr(q.same_as_permanent);
      if (q.bank) setBank(q.bank);
      if (q.nominee) setNominee(q.nominee);
      if (q.guardian) setGuardian(q.guardian);
      if (q.pension) setPension(q.pension);
      if (q.kyc_route) setKycRoute(q.kyc_route);
      if (typeof q.consent_granted === 'boolean') setKycConsent(q.consent_granted);
      if (typeof q.esign_completed === 'boolean') setEsignAccepted(q.esign_completed);
      setSaveMessage(t('offline.savedOnPhone'));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app?.uuid]);

  // Hydrate local form state once server record loads
  const hydratedUuidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!app || hydratedUuidRef.current === app.uuid) return;
    hydratedUuidRef.current = app.uuid;
    setActiveUuid(app.uuid);
    setKycRoute(app.kyc_route || 'manual_upload');
    setKycConsent(Boolean(app.consents?.some((c) => c.granted && !c.revoked_at)));
    setLastServerCheckpoint(app.last_saved_at || app.updated_at);
    if (!searchParams.get('step') && app.current_step >= 1 && app.current_step <= 10) {
      setStep(app.current_step);
    }

    if (app.profile) {
      setProfile((prev) => ({
        ...prev,
        full_name: app.profile?.full_name ?? '',
        dob: app.profile?.dob ?? '',
        gender: app.profile?.gender ?? 'Female',
        nationality: app.profile?.nationality ?? 'Indian',
        place_of_birth: app.profile?.place_of_birth ?? '',
        marital_status: app.profile?.marital_status ?? 'Single',
        occupation: app.profile?.occupation ?? 'Salaried',
        income_range: app.profile?.income_range ?? '2L–5L',
        pep_declaration: Boolean(app.profile?.pep_declaration),
        tax_resident_india_only: app.profile?.tax_resident_india_only ?? true,
        fatca_declared: app.profile?.fatca_declared ?? false,
        ckyc_consent: app.profile?.ckyc_consent ?? false,
      }));
    }
    const perm = app.addresses?.find((a) => a.type === 'permanent');
    if (perm) {
      setPermAddr({
        line1: perm.line1 ?? '',
        line2: perm.line2 ?? '',
        city: perm.city ?? '',
        district: perm.district ?? '',
        state: perm.state ?? 'Telangana',
        pin_code: perm.pin_code ?? '',
        country: perm.country ?? 'India',
      });
      setSameAddr(Boolean(perm.same_as_permanent));
    }
    const corr = app.addresses?.find((a) => a.type === 'correspondence');
    if (corr) {
      setCorrAddr({
        line1: corr.line1 ?? '',
        line2: corr.line2 ?? '',
        city: corr.city ?? '',
        district: corr.district ?? '',
        state: corr.state ?? 'Telangana',
        pin_code: corr.pin_code ?? '',
        country: corr.country ?? 'India',
      });
    }
    if (app.bank_detail) {
      setBank((prev) => ({
        ...prev,
        ifsc_code: app.bank_detail?.ifsc_code ?? '',
        bank_name: app.bank_detail?.bank_name ?? '',
        branch_name: app.bank_detail?.branch_name ?? '',
        account_holder_name: app.bank_detail?.account_holder_name ?? app.profile?.full_name ?? '',
      }));
    }
    const nom = app.nominees?.[0];
    if (nom) {
      setNominee({
        full_name: nom.full_name ?? '',
        relationship: nom.relationship ?? 'Spouse',
        dob: nom.dob ?? '',
        share_percentage: nom.share_percentage ?? 100,
      });
      if (nom.guardian) {
        setGuardian({
          full_name: nom.guardian.full_name ?? '',
          relationship: nom.guardian.relationship ?? 'Father',
          dob: nom.guardian.dob ?? '',
          address: nom.guardian.address ?? '',
          mobile: '',
        });
      }
    }
    if (app.pension_preference) {
      setPension({
        tier_i_enabled: app.pension_preference.tier_i_enabled,
        tier_ii_enabled: app.pension_preference.tier_ii_enabled,
        fund_manager_code: app.pension_preference.fund_manager_code ?? '',
        fund_manager_name: app.pension_preference.fund_manager_name ?? '',
        investment_choice: app.pension_preference.investment_choice,
        lifecycle_fund: app.pension_preference.lifecycle_fund ?? 'LC50_Moderate',
        equity_pct: app.pension_preference.equity_pct,
        corp_bond_pct: app.pension_preference.corp_bond_pct,
        gov_bond_pct: app.pension_preference.gov_bond_pct,
        alt_assets_pct: app.pension_preference.alt_assets_pct,
        contribution_amount: app.pension_preference.contribution_amount,
        contribution_frequency: app.pension_preference.contribution_frequency,
        tax_residency_declared: app.pension_preference.tax_residency_declared,
        illustrative_disclaimer_accepted: app.pension_preference.illustrative_disclaimer_accepted,
      });
    }
  }, [app, searchParams, setLastServerCheckpoint]);

  const buildPayload = useCallback(
    (targetStep: number, markComplete = false) => ({
      step: targetStep,
      language: lang,
      assisted_mode: settings.assistedMode,
      kyc_route: kycRoute,
      mark_complete: markComplete,
      client_revision: (app?.version ?? 1) + 1,
      consent_granted: kycConsent,
      consent_purpose: 'onboarding_data_processing',
      profile,
      permanent_address: permAddr,
      correspondence_address: corrAddr,
      same_as_permanent: sameAddr,
      bank,
      nominee,
      guardian,
      pension,
      esign_completed: esignAccepted,
    }),
    [app?.version, bank, corrAddr, esignAccepted, guardian, kycConsent, kycRoute, lang, nominee, pension, permAddr, profile, sameAddr, settings.assistedMode],
  );

  const saveStep = useCallback(
    async (targetStep: number, markComplete = false, silent = false) => {
      if (!activeUuid || isLocked) return false;
      const payload = buildPayload(targetStep, markComplete);
      setErrorMsg(null);

      const key = createIdempotencyKey(`step-${targetStep}`);
      // No network: keep the change (encrypted) on this phone and let the citizen carry on.
      const keepOnPhone = async () => {
        const kept = await queueStepSave(
          activeUuid,
          targetStep,
          t('offline.stepLabel', { step: targetStep, title: t(`wizard.steps.${targetStep}`, { defaultValue: '' }) }).replace(/[:·]\s*$/, ''),
          payload,
          key,
        ).catch(() => false);
        setSaveMessage(kept ? t('offline.savedOnPhone') : t('offline.needsInternet'));
        return kept;
      };

      if (!effectiveOnline) return keepOnPhone();

      if (!silent) setSaving(true);
      try {
        const res = await api.put<{ application: ApplicationData; saved_at: string }>(
          `/applications/${activeUuid}/step`,
          payload,
          key,
        );
        void clearQueuedStep(activeUuid, targetStep);
        qc.setQueryData(['wizard-app', activeUuid], { application: res.application });
        qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
        setLastServerCheckpoint(res.saved_at || res.application.last_saved_at);
        setSaveMessage(`${t('wizard.savedAt')} ${formatDateTime(res.saved_at, i18n.language)}`);
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.isNetworkError) {
          return keepOnPhone();
        } else if (err instanceof ApiError && err.status === 403) {
          // Application became locked (e.g. submitted from another device): refresh to show read-only view.
          setErrorMsg(err.message);
          void refetch();
        } else if (!silent) {
          // Background autosaves stay quiet about half-typed values; the explicit Save/Next reports them.
          setErrorMsg(err instanceof ApiError ? firstFieldError(err) : 'Unable to save step.');
        }
        return false;
      } finally {
        if (!silent) setSaving(false);
      }
    },
    [activeUuid, buildPayload, effectiveOnline, i18n.language, isLocked, qc, refetch, setLastServerCheckpoint, t],
  );


  // Real-time checks: quietly save a moment after typing stops on data-entry steps, so
  // mismatches (e.g. birth year vs ID) are explained while the citizen is still on the field.
  const autosaveSnapshotRef = useRef<string | null>(null);
  // Only autosave what the citizen actually typed or chose: never silently persist form defaults.
  const userEditedRef = useRef(false);
  useEffect(() => {
    userEditedRef.current = false;
  }, [step]);
  useEffect(() => {
    if (!app || isLocked || ![3, 4, 6, 7].includes(step)) return;
    const snapshot = JSON.stringify({ step, profile, permAddr, corrAddr, sameAddr, bank, nominee, guardian });
    if (autosaveSnapshotRef.current === null || !autosaveSnapshotRef.current.startsWith(`{"step":${step},`)) {
      autosaveSnapshotRef.current = snapshot;
      return;
    }
    if (autosaveSnapshotRef.current === snapshot || !userEditedRef.current) return;
    const timer = window.setTimeout(() => {
      autosaveSnapshotRef.current = snapshot;
      void saveStep(step, false, true);
    }, 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, profile, permAddr, corrAddr, sameAddr, bank, nominee, guardian, app?.uuid, isLocked]);

  // Screen readers: a new step is like a new page. Say which step it is and start reading there.
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef<number | null>(null);
  useEffect(() => {
    if (!app) return;
    if (shownStep.current !== null && shownStep.current !== step) {
      announce(t('voice.stepAnnounce', { n: step, total: 10, title: t(`wizard.steps.${step}`) }));
      window.scrollTo({ top: 0 });
      focusHeading(stepHeadingRef.current);
    }
    shownStep.current = step;
  }, [step, app, t]);

  const goNext = async () => {
    if (!isLocked) await saveStep(step, true);
    if (step < 10) setStep((s) => s + 1);
  };

  const goPrev = () => {
    if (step > 1) setStep((s) => s - 1);
  };

  const handleVerifyKyc = async () => {
    if (!activeUuid) return;
    if (!kycConsent) {
      setErrorMsg('Please give consent before we verify your identity.');
      return;
    }
    setKycBusy(true);
    setErrorMsg(null);
    setKycResult(null);
    try {
      const res = await api.post<{ result: Record<string, unknown>; application: ApplicationData }>(
        `/applications/${activeUuid}/verify-identity`,
        {
          provider: kycRoute,
          consent_granted: true,
          reference: kycReference || undefined,
        },
      );
      setKycResult(res.result);
      qc.setQueryData(['wizard-app', activeUuid], { application: res.application });
    } catch (err) {
      if (err instanceof ApiError && err.data && typeof err.data === 'object' && 'result' in err.data) {
        setKycResult((err.data as { result: Record<string, unknown> }).result);
      } else {
        setErrorMsg(err instanceof ApiError ? firstFieldError(err) : 'Verification failed');
      }
    } finally {
      setKycBusy(false);
    }
  };

  const applyFetchedKyc = () => {
    const s = kycResult?.fetched_summary as Record<string, string> | undefined;
    if (!s) return;
    setProfile((p) => ({
      ...p,
      full_name: s.full_name || p.full_name,
      dob: s.dob || p.dob,
      gender: s.gender || p.gender,
    }));
    if (s.line1) {
      setPermAddr((a) => ({
        ...a,
        line1: s.line1 || a.line1,
        city: s.city || a.city,
        district: s.district || a.district,
        state: s.state || a.state,
        pin_code: s.pin_code || a.pin_code,
      }));
    }
    setSaveMessage('Details copied into the form. Save & Continue to keep them.');
  };

  const handleVerifyBank = async () => {
    if (!activeUuid) return;
    setBankMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.post<{ result: { bank_name: string; branch_name: string; name_match_score: number; status: string }; application: ApplicationData }>(
        `/applications/${activeUuid}/verify-bank`,
        {
          ifsc_code: bank.ifsc_code,
          account_number: bank.account_number,
          account_holder_name: bank.account_holder_name || profile.full_name,
        },
      );
      setBank((b) => ({
        ...b,
        bank_name: res.result.bank_name,
        branch_name: res.result.branch_name,
      }));
      setBankMsg(`Verified (${res.result.bank_name}) · Name match: ${res.result.name_match_score}%`);
      qc.setQueryData(['wizard-app', activeUuid], { application: res.application });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Bank verification failed');
    }
  };

  const handleSubmitAndPay = async () => {
    if (!activeUuid) return;
    if (!esignAccepted) {
      setErrorMsg('Please accept the declaration before paying.');
      return;
    }
    setPayBusy(true);
    setPayFeedback(null);
    setErrorMsg(null);
    setSubmitBlockers(null);
    if (!payAttemptKeyRef.current) {
      payAttemptKeyRef.current = createIdempotencyKey(`submit-${activeUuid}`);
    }
    try {
      const res = await api.post<{
        result?: { gateway_reference?: string };
        application: ApplicationData;
      }>(
        `/applications/${activeUuid}/submit`,
        {
          payment_method: payMethod,
          esign_accepted: true,
        },
        payAttemptKeyRef.current,
      );
      qc.setQueryData(['wizard-app', activeUuid], { application: res.application });
      qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
      setPayFeedback({
        ok: true,
        msg: res.application.pran
          ? `Payment received. Your PRAN ending ${res.application.pran.slice(-4)} has been generated.`
          : 'Payment received. Your application has been submitted.',
      });
    } catch (err) {
      if (err instanceof ApiError && !err.isNetworkError) {
        // Definite outcome (declined / blocked / invalid): the next attempt gets a fresh key.
        payAttemptKeyRef.current = null;
        const data = err.data as { blockers?: SubmissionBlocker[]; application?: ApplicationData } | null;
        if (err.status === 422 && data?.blockers) {
          setSubmitBlockers(data.blockers);
          if (data.application) qc.setQueryData(['wizard-app', activeUuid], { application: data.application });
        }
        if (err.status === 402) void refetch();
      }
      setPayFeedback({
        ok: false,
        msg: err instanceof ApiError
          ? err.isNetworkError
            ? 'Connection lost. Retrying uses the same payment reference, so you will not be charged twice.'
            : err.message
          : 'Payment failed. Retry safely.',
      });
    } finally {
      setPayBusy(false);
      void refetchSubmissionCheck();
    }
  };

  const downloadAck = async () => {
    if (!app) return;
    const blob = await api.download(`/applications/${app.uuid}/acknowledgement`);
    safeDownloadBlob(blob, `${app.reference_number}-acknowledgement.pdf`);
  };

  const nomineeAge = calculateAge(nominee.dob);
  const isMinorNominee = nomineeAge !== null && nomineeAge < 18;
  const activeAllocTotal =
    Number(pension.equity_pct) +
    Number(pension.corp_bond_pct) +
    Number(pension.gov_bond_pct) +
    Number(pension.alt_assets_pct);

  const openIssues = (app?.validation_results ?? []).filter(
    (v) => v.status === 'open' && v.severity !== 'passed',
  );
  const stepIssues = openIssues.filter((v) => v.step_number === step);
  const otherStepIssues = openIssues.filter((v) => v.step_number !== step && ['correction_required', 'human_review_required'].includes(v.severity));
  useInvalidFields(stepIssues, step);

  if (isLoading || !app) {
    return (
      <AppShell>
        <div className="space-y-4">
          <Skeleton className="h-12 w-72" />
          <Skeleton className="h-96 w-full" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div
        className="space-y-5"
        onInputCapture={() => {
          userEditedRef.current = true;
        }}
        onChangeCapture={() => {
          userEditedRef.current = true;
        }}
      >
        {/* Top Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="neutral" className="font-mono tracking-[0.04em]">{app.reference_number}</Badge>
              {settings.assistedMode && <Badge variant="orange">{t('wizard.assistedBadge')}</Badge>}
              <span className="text-xs font-semibold text-muted-foreground">
                {t('wizard.readinessLabel')}: <strong className="text-teal-deep dark:text-mint">{app.readiness_score}/100</strong>
              </span>
            </div>
            <h1 ref={stepHeadingRef} className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight mt-1">
              {t('wizard.stepHeading', { n: step, title: t(`wizard.steps.${step}`) })}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">{t(`wizard.stepDesc.${step}`)}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void saveStep(step, false)}
              disabled={saving || isLocked}
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {t('app.save')}
            </Button>
          </div>
        </div>

        {/* Stepper Pills */}
        <div className="thin-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
            const done = app.completed_steps?.includes(n);
            const current = step === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setStep(n)}
                className={cn(
                  'shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors touch-target min-h-[38px]',
                  current
                    ? 'bg-teal-deep text-white border-teal-deep dark:bg-mint dark:text-teal-deep'
                    : done
                      ? 'bg-teal-soft text-teal-deep border-mint dark:bg-teal-deep/60 dark:text-mint'
                      : 'bg-card text-muted-foreground border-border hover:bg-teal-soft/40',
                )}
              >
                {done && !current ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-mint" /> : <span>{n}</span>}
                <span className="hidden md:inline">{t(`wizard.steps.${n}`)}</span>
              </button>
            );
          })}
        </div>

        <ProgressBar value={app.readiness_score} label="Application readiness" />

        <ReadAloudBar text={`${t(`wizard.steps.${step}`)}. ${t(`wizard.stepDesc.${step}`)}`} />

        {saveMessage && (
          <div role="status" className="rounded-xl border border-mint bg-teal-soft/80 px-3.5 py-2 text-xs font-semibold text-teal-deep dark:bg-teal-deep/60 dark:text-mint">
            {saveMessage}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {errorMsg}
          </div>
        )}

        {isLocked && app.status !== 'registration_completed' && (
          <div role="status" className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-sky-900 dark:bg-sky-950/40 dark:border-sky-800 dark:text-sky-100">
            <span>{t('submission.locked', { status: t(`status.${app.status}`, { defaultValue: app.status }) })}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => navigate(`/tracking/${app.uuid}`)}>
              {t('submission.viewTracking')}
            </Button>
          </div>
        )}

        {/* What went wrong on THIS screen, why it matters, and how to fix it */}
        {stepIssues.length > 0 && step !== 9 && step !== 10 && (
          <IssueCards
            issues={stepIssues}
            uuid={app.uuid}
            locked={isLocked}
            onUpdated={(updated) => {
              if (updated) qc.setQueryData(['wizard-app', activeUuid ?? 'auto'], { application: updated });
              void refetch();
            }}
          />
        )}
        {otherStepIssues.length > 0 && step !== 9 && step !== 10 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-100">
            <span className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
              {t('issue.otherSteps', { count: otherStepIssues.length })}
            </span>
            <Link to={`/fix-before-submit/${app.uuid}`} className="font-bold underline shrink-0">
              {t('validation.fixTitle')} →
            </Link>
          </div>
        )}

        {/* STEP CONTENT */}
        <Card className="p-5 sm:p-7">
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <Label>{t('a11y.language')}</Label>
                <LanguageSwitcher onSelect={(l) => setAppLanguage(l)} />
              </div>
              <div>
                <Label>{t('a11y.fontSize')}</Label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { scale: 1, label: t('a11y.normal') },
                    { scale: 1.15, label: t('a11y.large') },
                    { scale: 1.3, label: t('a11y.xlarge') },
                  ].map((opt) => (
                    <Button
                      key={opt.scale}
                      type="button"
                      size="sm"
                      variant={settings.fontScale === opt.scale ? 'primary' : 'outline'}
                      onClick={() => updateA11y({ fontScale: opt.scale })}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                  <span className="text-sm font-semibold">{t('a11y.highContrast')}</span>
                  <ToggleSwitch label={t('a11y.highContrast')} checked={settings.highContrast} onChange={(v) => updateA11y({ highContrast: v })} />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                  <span className="text-sm font-semibold">{t('a11y.assistedMode')}</span>
                  <ToggleSwitch label={t('a11y.assistedMode')} checked={settings.assistedMode} onChange={(v) => updateA11y({ assistedMode: v })} />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <SimulatedBadge service="identity" withNote />
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {KYC_ROUTES.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setKycRoute(r.key)}
                    className={cn(
                      'text-left rounded-2xl border p-4 transition-all space-y-1.5',
                      kycRoute === r.key
                        ? 'border-teal-deep bg-teal-soft/70 ring-2 ring-teal-primary/30 dark:bg-teal-deep/70 dark:border-mint'
                        : 'border-border bg-paper-sheet hover:border-teal-primary dark:bg-[#1B1A18]',
                    )}
                  >
                    <p className="text-sm font-extrabold text-teal-deep dark:text-white">{t(`wizard.kyc.${r.key}`)}</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">{r.desc}</p>
                  </button>
                ))}
              </div>

              <div className="rounded-2xl border border-mint bg-ivory p-4 space-y-3 dark:bg-[#1B1A18]">
                <p className="text-sm font-bold text-teal-deep dark:text-white flex items-center gap-2">
                  <ShieldCheck className="h-4.5 w-4.5 text-teal-primary dark:text-mint" aria-hidden="true" />
                  {t('wizard.kyc.consentTitle')}
                </p>
                <label className="flex items-start gap-2.5 text-xs leading-relaxed">
                  <input
                    type="checkbox"
                    checked={kycConsent}
                    onChange={(e) => setKycConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>{t('wizard.kyc.consentText')}</span>
                </label>

                <div className="flex flex-wrap items-end gap-3 pt-1">
                  {KYC_REFERENCE[kycRoute] && (
                    <div className="min-w-[240px]">
                      <Label htmlFor="kyc-ref">{KYC_REFERENCE[kycRoute]?.label}</Label>
                      <Input
                        id="kyc-ref"
                        inputMode={kycRoute === 'bank_kyc' ? 'text' : 'numeric'}
                        autoComplete="off"
                        maxLength={KYC_REFERENCE[kycRoute]?.maxLength}
                        placeholder={KYC_REFERENCE[kycRoute]?.placeholder}
                        value={kycReference}
                        onChange={(e) => setKycReference(kycRoute === 'bank_kyc' ? e.target.value : e.target.value.replace(/[^\d ]/g, ''))}
                      />
                    </div>
                  )}
                  <Button type="button" variant="secondary" onClick={() => void handleVerifyKyc()} disabled={kycBusy || !kycConsent}>
                    {kycBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {t('wizard.kyc.verifyBtn')}
                  </Button>
                </div>
              </div>

              {kycResult && (
                <div
                  className={cn(
                    'rounded-2xl border p-4 space-y-3 text-xs',
                    kycResult.success
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100'
                      : 'border-rose-300 bg-rose-50 text-rose-950 dark:bg-rose-950/30 dark:text-rose-100',
                  )}
                >
                  <p className="font-bold text-sm">
                    {kycResult.success
                      ? kycResult.status === 'documents_pending' ? 'Verification route selected' : 'Identity verified'
                      : `Verification failed: ${String(kycResult.error_code ?? '')}`}
                  </p>
                  {Boolean(kycResult.message) && <p>{String(kycResult.message)}</p>}
                  {Boolean(kycResult.fetched_summary) && (
                    <div className="space-y-2">
                      <div className="grid sm:grid-cols-3 gap-2">
                        {Object.entries(kycResult.fetched_summary as Record<string, string>).map(([k, v]) => (
                          <div key={k} className="rounded-lg bg-paper-sheet/90 px-2.5 py-1.5 border border-border dark:bg-[#121110]">
                            <span className="text-[10px] uppercase text-muted-foreground block">{k.replace(/_/g, ' ')}</span>
                            <strong className="text-teal-deep dark:text-white">{v}</strong>
                          </div>
                        ))}
                      </div>
                      <Button type="button" size="sm" variant="primary" onClick={applyFetchedKyc}>
                        {t('wizard.kyc.confirmData')}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="p-name">{t('wizard.fields.fullName')}</Label>
                <Input id="p-name" value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-dob">{t('wizard.fields.dob')}</Label>
                <Input id="p-dob" type="date" value={profile.dob} onChange={(e) => setProfile({ ...profile, dob: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-gender">{t('wizard.fields.gender')}</Label>
                <SelectInput id="p-gender" value={profile.gender} onChange={(e) => setProfile({ ...profile, gender: e.target.value })}>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </SelectInput>
              </div>
              <div>
                <Label htmlFor="p-nat">{t('wizard.fields.nationality')}</Label>
                <Input id="p-nat" value={profile.nationality} onChange={(e) => setProfile({ ...profile, nationality: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-pob">{t('wizard.fields.placeOfBirth')}</Label>
                <Input id="p-pob" value={profile.place_of_birth} onChange={(e) => setProfile({ ...profile, place_of_birth: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-marital">{t('wizard.fields.maritalStatus')}</Label>
                <SelectInput id="p-marital" value={profile.marital_status} onChange={(e) => setProfile({ ...profile, marital_status: e.target.value })}>
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                  <option value="Other">Other</option>
                </SelectInput>
              </div>
              <div>
                <Label htmlFor="p-occ">{t('wizard.fields.occupation')}</Label>
                <Input id="p-occ" value={profile.occupation} onChange={(e) => setProfile({ ...profile, occupation: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-inc">{t('wizard.fields.incomeRange')}</Label>
                <SelectInput id="p-inc" value={profile.income_range} onChange={(e) => setProfile({ ...profile, income_range: e.target.value })}>
                  <option value="<2L">Below ₹2L</option>
                  <option value="2L–5L">₹2L – ₹5L</option>
                  <option value="5L–10L">₹5L – ₹10L</option>
                  <option value="10L+">Above ₹10L</option>
                </SelectInput>
              </div>
              <div>
                <Label htmlFor="p-mobile">{t('wizard.fields.mobile')}</Label>
                <Input id="p-mobile" type="tel" inputMode="numeric" maxLength={10} placeholder={app.profile?.mobile_masked ?? '10-digit mobile number'} value={profile.mobile} onChange={(e) => setProfile({ ...profile, mobile: e.target.value.replace(/\D/g, '') })} />
              </div>
              <div>
                <Label htmlFor="p-email">{t('wizard.fields.email')}</Label>
                <Input id="p-email" type="email" placeholder={app.profile?.email_masked ?? 'name@example.com'} value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="p-pan">PAN</Label>
                <Input id="p-pan" autoComplete="off" maxLength={10} placeholder={app.profile?.pan_reference_masked ?? 'ABCPE1234F'} value={profile.pan_reference} onChange={(e) => setProfile({ ...profile, pan_reference: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
              </div>
              <div className="sm:col-span-2 grid sm:grid-cols-3 gap-3 pt-2 text-xs">
                <label className="flex items-center gap-2 rounded-xl border border-border p-3">
                  <input type="checkbox" checked={profile.tax_resident_india_only} onChange={(e) => setProfile({ ...profile, tax_resident_india_only: e.target.checked })} />
                  Tax resident of India only
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border p-3">
                  <input type="checkbox" checked={profile.fatca_declared} onChange={(e) => setProfile({ ...profile, fatca_declared: e.target.checked })} />
                  FATCA/CRS self-declaration
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border p-3">
                  <input type="checkbox" checked={profile.pep_declaration} onChange={(e) => setProfile({ ...profile, pep_declaration: e.target.checked })} />
                  Politically exposed person (PEP)
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border p-3 sm:col-span-3">
                  <input type="checkbox" checked={profile.ckyc_consent} onChange={(e) => setProfile({ ...profile, ckyc_consent: e.target.checked })} />
                  I consent to my KYC records being retrieved from and uploaded to the Central KYC Registry (CKYCR).
                </label>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Label htmlFor="a-line1">{t('wizard.fields.addressLine1')}</Label>
                  <Input id="a-line1" value={permAddr.line1} onChange={(e) => setPermAddr({ ...permAddr, line1: e.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="a-line2">{t('wizard.fields.addressLine2')}</Label>
                  <Input id="a-line2" value={permAddr.line2} onChange={(e) => setPermAddr({ ...permAddr, line2: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="a-city">{t('wizard.fields.city')}</Label>
                  <Input id="a-city" value={permAddr.city} onChange={(e) => setPermAddr({ ...permAddr, city: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="a-dist">{t('wizard.fields.district')}</Label>
                  <Input id="a-dist" value={permAddr.district} onChange={(e) => setPermAddr({ ...permAddr, district: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="a-state">{t('wizard.fields.state')}</Label>
                  <Input id="a-state" value={permAddr.state} onChange={(e) => setPermAddr({ ...permAddr, state: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="a-pin">{t('wizard.fields.pinCode')}</Label>
                  <Input id="a-pin" maxLength={6} inputMode="numeric" value={permAddr.pin_code} onChange={(e) => setPermAddr({ ...permAddr, pin_code: e.target.value.replace(/\D/g, '') })} />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm font-semibold">
                <input type="checkbox" checked={sameAddr} onChange={(e) => setSameAddr(e.target.checked)} />
                {t('wizard.fields.sameAsPermanent')}
              </label>

              {!sameAddr && (
                <div className="grid sm:grid-cols-2 gap-4 border-t border-border pt-4">
                  <div className="sm:col-span-2">
                    <Label htmlFor="c-line1">Correspondence {t('wizard.fields.addressLine1')}</Label>
                    <Input id="c-line1" value={corrAddr.line1} onChange={(e) => setCorrAddr({ ...corrAddr, line1: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="c-city">{t('wizard.fields.city')}</Label>
                    <Input id="c-city" value={corrAddr.city} onChange={(e) => setCorrAddr({ ...corrAddr, city: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="c-pin">{t('wizard.fields.pinCode')}</Label>
                    <Input id="c-pin" maxLength={6} value={corrAddr.pin_code} onChange={(e) => setCorrAddr({ ...corrAddr, pin_code: e.target.value.replace(/\D/g, '') })} />
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 5 && (
            <DocumentScanner
              applicationUuid={app.uuid}
              requiredDocTypes={app.required_documents ?? ['identity_proof', 'address_proof', 'photo', 'signature', 'bank_proof']}
              existingDocuments={app.documents}
              onUpdated={() => void refetch()}
            />
          )}

          {step === 6 && (
            <div className="space-y-4">
              <SimulatedBadge service="bank" withNote />
              <div className="rounded-xl border border-mint bg-teal-soft/50 p-3 text-xs text-teal-deep dark:bg-teal-deep/50 dark:text-mint flex flex-wrap items-center gap-2">
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>The 11-character IFSC is printed on your cheque book and passbook. The account must be in your name.</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="b-ifsc">{t('wizard.fields.ifsc')}</Label>
                  <Input id="b-ifsc" maxLength={11} autoComplete="off" placeholder="SBIN0001234" value={bank.ifsc_code} onChange={(e) => setBank({ ...bank, ifsc_code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
                </div>
                <div>
                  <Label htmlFor="b-acct">{t('wizard.fields.accountNumber')}</Label>
                  <Input id="b-acct" inputMode="numeric" autoComplete="off" maxLength={24} placeholder={app.bank_detail?.account_masked ?? ''} value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value.replace(/\D/g, '') })} />
                </div>
                <div>
                  <Label htmlFor="b-holder">{t('wizard.fields.accountHolder')}</Label>
                  <Input id="b-holder" value={bank.account_holder_name || profile.full_name} onChange={(e) => setBank({ ...bank, account_holder_name: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="b-name">{t('wizard.fields.bankName')}</Label>
                  <Input id="b-name" value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} />
                </div>
              </div>
              <Button type="button" variant="secondary" onClick={() => void handleVerifyBank()}>
                Verify Bank Account
              </Button>
              {bankMsg && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                  {bankMsg}
                </div>
              )}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="n-name">{t('wizard.fields.nomineeName')}</Label>
                  <Input id="n-name" value={nominee.full_name} onChange={(e) => setNominee({ ...nominee, full_name: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="n-rel">{t('wizard.fields.nomineeRelationship')}</Label>
                  <SelectInput id="n-rel" value={nominee.relationship} onChange={(e) => setNominee({ ...nominee, relationship: e.target.value })}>
                    <option value="Spouse">Spouse</option>
                    <option value="Daughter">Daughter</option>
                    <option value="Son">Son</option>
                    <option value="Mother">Mother</option>
                    <option value="Father">Father</option>
                    <option value="Sibling">Sibling</option>
                  </SelectInput>
                </div>
                <div>
                  <Label htmlFor="n-dob">{t('wizard.fields.nomineeDob')}</Label>
                  <Input id="n-dob" type="date" value={nominee.dob} onChange={(e) => setNominee({ ...nominee, dob: e.target.value })} />
                  {nomineeAge !== null && (
                    <p className="text-xs mt-1 font-semibold text-teal-primary dark:text-mint">
                      Calculated age: {nomineeAge} yrs {isMinorNominee ? '— Minor (Guardian required)' : '— Adult'}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="n-share">{t('wizard.fields.nomineeShare')}</Label>
                  <Input id="n-share" type="number" min={1} max={100} value={nominee.share_percentage} onChange={(e) => setNominee({ ...nominee, share_percentage: Number(e.target.value) })} />
                </div>
              </div>

              {isMinorNominee && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-4 dark:bg-amber-950/30 dark:border-amber-700">
                  <h3 className="text-sm font-extrabold text-amber-950 dark:text-amber-100 flex items-center gap-2">
                    <Users className="h-4.5 w-4.5" aria-hidden="true" />
                    Guardian Details (Mandatory for Minor Nominee)
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="g-name">{t('wizard.fields.guardianName')}</Label>
                      <Input id="g-name" value={guardian.full_name} onChange={(e) => setGuardian({ ...guardian, full_name: e.target.value })} />
                    </div>
                    <div>
                      <Label htmlFor="g-rel">{t('wizard.fields.guardianRelationship')}</Label>
                      <Input id="g-rel" value={guardian.relationship} onChange={(e) => setGuardian({ ...guardian, relationship: e.target.value })} />
                    </div>
                    <div>
                      <Label htmlFor="g-dob">{t('wizard.fields.guardianDob')}</Label>
                      <Input id="g-dob" type="date" value={guardian.dob} onChange={(e) => setGuardian({ ...guardian, dob: e.target.value })} />
                    </div>
                    <div>
                      <Label htmlFor="g-addr">{t('wizard.fields.guardianAddress')}</Label>
                      <Input id="g-addr" value={guardian.address} onChange={(e) => setGuardian({ ...guardian, address: e.target.value })} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 8 && (
            <div className="space-y-5">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100 flex items-start gap-2">
                <PiggyBank className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t('wizard.fields.illustrativeNote')}</span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="flex items-center gap-2.5 rounded-xl border border-border p-3.5 text-sm font-semibold">
                  <input type="checkbox" checked={pension.tier_i_enabled} disabled />
                  {t('wizard.fields.tierI')}
                </label>
                <label className="flex items-center gap-2.5 rounded-xl border border-border p-3.5 text-sm font-semibold">
                  <input type="checkbox" checked={pension.tier_ii_enabled} onChange={(e) => setPension({ ...pension, tier_ii_enabled: e.target.checked })} />
                  {t('wizard.fields.tierII')}
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="pf-mgr">{t('wizard.fields.fundManager')}</Label>
                  <SelectInput
                    id="pf-mgr"
                    value={pension.fund_manager_code}
                    onChange={(e) => {
                      const name = e.target.options[e.target.selectedIndex].text;
                      setPension({ ...pension, fund_manager_code: e.target.value, fund_manager_name: name });
                    }}
                  >
                    <option value="" disabled>Select a Pension Fund Manager</option>
                    {fundManagers.map((fm) => (
                      <option key={fm.code} value={fm.code}>{fm.name}</option>
                    ))}
                  </SelectInput>
                </div>
                <div>
                  <Label htmlFor="pf-choice">{t('wizard.fields.investmentChoice')}</Label>
                  <SelectInput
                    id="pf-choice"
                    value={pension.investment_choice}
                    onChange={(e) => setPension({ ...pension, investment_choice: e.target.value as 'auto' | 'active' })}
                  >
                    <option value="auto">Auto Choice (Lifecycle)</option>
                    <option value="active">Active Choice (Custom Allocation)</option>
                  </SelectInput>
                </div>
              </div>

              {pension.investment_choice === 'active' && (
                <div className="rounded-2xl border border-border p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Asset Allocation</span>
                    <Badge variant={activeAllocTotal === 100 ? 'success' : 'danger'}>
                      Total: {activeAllocTotal}% {activeAllocTotal === 100 ? '✓' : '(must equal 100%)'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <Label htmlFor="a-e">{t('wizard.fields.equity')}</Label>
                      <Input id="a-e" type="number" min={0} max={75} value={pension.equity_pct} onChange={(e) => setPension({ ...pension, equity_pct: Number(e.target.value) })} />
                    </div>
                    <div>
                      <Label htmlFor="a-c">{t('wizard.fields.corpBond')}</Label>
                      <Input id="a-c" type="number" min={0} max={100} value={pension.corp_bond_pct} onChange={(e) => setPension({ ...pension, corp_bond_pct: Number(e.target.value) })} />
                    </div>
                    <div>
                      <Label htmlFor="a-g">{t('wizard.fields.govBond')}</Label>
                      <Input id="a-g" type="number" min={0} max={100} value={pension.gov_bond_pct} onChange={(e) => setPension({ ...pension, gov_bond_pct: Number(e.target.value) })} />
                    </div>
                    <div>
                      <Label htmlFor="a-a">{t('wizard.fields.altAssets')}</Label>
                      <Input id="a-a" type="number" min={0} max={5} value={pension.alt_assets_pct} onChange={(e) => setPension({ ...pension, alt_assets_pct: Number(e.target.value) })} />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="pf-amt">{t('wizard.fields.contributionAmount')}</Label>
                  <Input id="pf-amt" type="number" min={minContribution} step={100} value={pension.contribution_amount} onChange={(e) => setPension({ ...pension, contribution_amount: Number(e.target.value) })} />
                </div>
                <div>
                  <Label htmlFor="pf-freq">{t('wizard.fields.frequency')}</Label>
                  <SelectInput id="pf-freq" value={pension.contribution_frequency} onChange={(e) => setPension({ ...pension, contribution_frequency: e.target.value })}>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                  </SelectInput>
                </div>
              </div>

              <div className="space-y-2 text-xs leading-relaxed">
                <label className="flex items-start gap-2.5 rounded-xl border border-border p-3">
                  <input type="checkbox" className="mt-0.5" checked={pension.tax_residency_declared} onChange={(e) => setPension({ ...pension, tax_residency_declared: e.target.checked })} />
                  <span>I declare that I am an Indian citizen and resident, eligible to subscribe to NPS.</span>
                </label>
                <label className="flex items-start gap-2.5 rounded-xl border border-border p-3">
                  <input type="checkbox" className="mt-0.5" checked={pension.illustrative_disclaimer_accepted} onChange={(e) => setPension({ ...pension, illustrative_disclaimer_accepted: e.target.checked })} />
                  <span>I understand that NPS returns are market-linked and not guaranteed, and that projections shown are estimates only.</span>
                </label>
              </div>
            </div>
          )}

          {step === 9 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold text-teal-deep dark:text-white flex items-center gap-2">
                  <FileCheck2 className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
                  Masked Application Preview
                </h2>
                <Button asChild size="sm" variant="outline">
                  <Link to={`/fix-before-submit/${app.uuid}`}>
                    {t('validation.fixTitle')} ({openIssues.length})
                  </Link>
                </Button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                {[
                  { title: 'Applicant', body: `${profile.full_name || '—'} · DOB: ${profile.dob || '—'} · ${profile.gender}`, edit: 3 },
                  { title: 'Address', body: `${permAddr.line1 || '—'}, ${permAddr.city || ''} ${permAddr.pin_code || ''}`, edit: 4 },
                  { title: 'Documents', body: `${app.documents.length} uploaded · KYC: ${kycRoute.replace(/_/g, ' ')}`, edit: 5 },
                  { title: 'Bank (Masked)', body: `${app.bank_detail?.account_masked || 'Pending'} · IFSC: ${bank.ifsc_code}`, edit: 6 },
                  { title: 'Nominee', body: `${nominee.full_name || '—'} (${nominee.relationship}) ${isMinorNominee ? `· Guardian: ${guardian.full_name || 'MISSING'}` : ''}`, edit: 7 },
                  { title: 'Pension', body: `${pension.fund_manager_name || 'Fund manager not selected'} · ${pension.investment_choice.toUpperCase()} · ₹${pension.contribution_amount} ${pension.contribution_frequency}`, edit: 8 },
                ].map((s) => (
                  <div key={s.title} className="rounded-xl border border-border bg-ivory/60 p-3.5 flex items-start justify-between gap-2 dark:bg-[#1B1A18]">
                    <div>
                      <p className="font-bold text-teal-deep dark:text-white">{s.title}</p>
                      <p className="text-muted-foreground mt-0.5">{s.body}</p>
                    </div>
                    <button type="button" onClick={() => setStep(s.edit)} className="text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm font-bold shrink-0 dark:text-paper">
                      {t('app.edit')}
                    </button>
                  </div>
                ))}
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-mint bg-teal-soft/60 p-4 text-xs leading-relaxed dark:bg-teal-deep/60">
                <input
                  type="checkbox"
                  checked={esignAccepted}
                  onChange={(e) => setEsignAccepted(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong>Declaration:</strong> I confirm that the information provided is true, complete and correct to the best of my knowledge, that the documents uploaded are genuine, and that I have reviewed all flagged items. I understand that false information may lead to rejection of my application.
                </span>
              </label>
            </div>
          )}

          {step === 10 && (
            <div className="space-y-5">
              {app.status === 'pran_generated_profile_pending' ? (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center space-y-3 dark:bg-amber-950/30 dark:border-amber-700">
                  <h2 className="text-xl font-extrabold text-amber-950 dark:text-amber-100">{t('profileCheck.title')}</h2>
                  <p className="text-base">{t('profileCheck.wizardHint')}</p>
                  <Button variant="primary" size="lg" onClick={() => navigate(`/profile-completeness/${app.uuid}`)}>
                    {t('profileCheck.open')}
                  </Button>
                </div>
              ) : app.status === 'registration_completed' && app.pran ? (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-6 text-center space-y-3 dark:bg-emerald-950/30 dark:border-emerald-700">
                  <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" aria-hidden="true" />
                  <h2 className="text-2xl font-extrabold text-emerald-950 dark:text-emerald-100">
                    Registration completed
                  </h2>
                  <p className="text-sm text-emerald-900 dark:text-emerald-200">
                    Reference: <strong>{app.reference_number}</strong> · PRAN:{' '}
                    <strong className="tracking-wider">{showPran ? app.pran : `XXXX XXXX ${app.pran.slice(-4)}`}</strong>{' '}
                    <button type="button" onClick={() => setShowPran((v) => !v)} className="font-bold underline">
                      {showPran ? t('tatkal.done.hide') : t('tatkal.done.show')}
                    </button>
                  </p>
                  <SimulatedBadge service="cra" className="items-center" />
                  <p className="text-xs text-muted-foreground">Keep your PRAN safe. You will need it for all future contributions and services.</p>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <Button variant="primary" onClick={() => void downloadAck()}>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('dashboard.downloadAck')}
                    </Button>
                    <Button variant="outline" onClick={() => navigate(`/tracking/${app.uuid}`)}>
                      {t('dashboard.viewTracking')}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <SimulatedBadge service="payment" withNote />
                  <div className="rounded-2xl border border-border bg-ivory/70 p-4 flex items-center justify-between dark:bg-[#1B1A18]">
                    <div>
                      <p className="text-xs uppercase font-bold text-muted-foreground">Initial contribution</p>
                      <p className="text-2xl font-extrabold text-teal-deep dark:text-white">₹{pension.contribution_amount}</p>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="pay-m">Payment method</Label>
                      <SelectInput id="pay-m" value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
                        <option value="upi">UPI</option>
                        <option value="netbanking">Net banking</option>
                        <option value="card">Debit card</option>
                      </SelectInput>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input type="checkbox" checked={esignAccepted} onChange={(e) => setEsignAccepted(e.target.checked)} />
                    I confirm the declaration in the review step
                  </label>

                  {isLocked ? null : blockers.length > 0 ? (
                    <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 space-y-2 dark:bg-rose-950/30 dark:border-rose-800">
                      <p className="text-sm font-bold text-rose-900 dark:text-rose-100 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        {t('submission.blockersTitle')}
                      </p>
                      <ul className="space-y-1.5">
                        {blockers.map((b) => (
                          <li key={`${b.code}-${b.field_path ?? ''}`} className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-100">
                            <span>{b.message}</span>
                            {b.step && b.step !== 10 && (
                              <button type="button" className="font-bold underline" onClick={() => setStep(b.step as number)}>
                                {t('submission.goToStep')} {b.step}
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : submissionCheck?.allowed ? (
                    <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 flex items-center gap-2 dark:bg-emerald-950/30 dark:text-emerald-100">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {t('submission.readyTitle')}
                    </div>
                  ) : null}

                  <Button type="button" size="lg" variant="secondary" className="w-full" onClick={() => void handleSubmitAndPay()} data-voice-confirm disabled={payBusy || isLocked || blockers.length > 0}>
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                    {payBusy ? 'Processing payment...' : `Pay ₹${pension.contribution_amount} & Submit`}
                  </Button>

                  {payFeedback && (
                    <div
                      role={payFeedback.ok ? 'status' : 'alert'}
                      className={cn(
                        'rounded-xl border p-3.5 text-xs font-semibold',
                        payFeedback.ok
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-rose-300 bg-rose-50 text-rose-900',
                      )}
                    >
                      {payFeedback.msg}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Bottom Wizard Navigation */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <Button type="button" variant="outline" onClick={goPrev} disabled={step === 1}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('wizard.prevStep')}
          </Button>
          {step < 10 ? (
            <Button type="button" variant="primary" onClick={() => void goNext()} disabled={saving}>
              {t('wizard.nextStep')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={() => void downloadAck()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('dashboard.downloadAck')}
            </Button>
          )}
        </div>
      </div>
    </AppShell>
  );
}

/** Show the first Laravel field-level validation error instead of the generic summary. */
function firstFieldError(err: ApiError): string {
  const data = err.data as { errors?: Record<string, string[]> } | null;
  const first = data?.errors ? Object.values(data.errors)[0]?.[0] : undefined;
  return first ?? err.message;
}
