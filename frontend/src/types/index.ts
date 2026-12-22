export type UserRole = 'citizen' | 'officer' | 'admin';
export type AppLang = 'en' | 'te' | 'hi';
export type JourneyType = 'regular' | 'tatkal' | 'existing_pran';

export interface ProfileCompletenessItem {
  key: 'identity' | 'personal' | 'address' | 'photo_signature' | 'bank' | 'nominee' | 'tax_declaration' | 'scheme_choice';
  step: number;
  done: boolean;
}

export interface ProfileCompletenessReport {
  journey_type: JourneyType;
  status: string;
  pran_masked: string | null;
  pran_generated_at: string | null;
  deadline: string | null;
  days_remaining: number | null;
  deadline_state: 'not_applicable' | 'on_track' | 'due_soon' | 'overdue' | 'completed';
  debit_freeze_risk: boolean;
  percent: number;
  completed_items: number;
  total_items: number;
  items: ProfileCompletenessItem[];
  open_issues: number;
  reminder_consent: boolean;
  profile_completed_at: string | null;
  officer_requests?: Array<{ id: number; step: number | null; field_path: string | null; message: string; created_at: string | null }>;
  can_complete: boolean;
}

export interface PublicConfig {
  fund_managers: Array<{ code: string; name: string }>;
  lifecycle_funds: Array<{ code: string; name: string }>;
  min_contribution: number;
  disclaimer: string;
  profile_completion_days: number;
  simulated_providers: string[];
  sms_sign_in?: boolean;
}

export interface AccessibilitySettings {
  fontScale: number; // 1 | 1.15 | 1.3
  highContrast: boolean;
  reducedMotion: boolean;
  assistedMode: boolean;
  speechRate: number; // 0.75..1.25
  darkMode: boolean;
  /** Read each screen's main instruction aloud automatically. */
  voiceGuidance: boolean;
  /** Chosen device voice per language (voiceURI); missing = best available. */
  voices?: Partial<Record<AppLang, string>>;
  /** Show the microphone for voice commands (on unless turned off). */
  voiceCommands?: boolean;
}

export interface User {
  id: number;
  uuid: string;
  name: string;
  email: string;
  mobile_masked: string | null;
  role: UserRole;
  preferred_language: AppLang;
  accessibility_settings: Partial<AccessibilitySettings>;
  last_login_at: string | null;
  is_active?: boolean;
  sms_updates?: boolean;
  has_mobile?: boolean;
}

export interface ValidationResultItem {
  id: number;
  rule_code: string;
  category: string;
  field_path: string;
  step_number: number;
  severity: 'passed' | 'warning' | 'correction_required' | 'human_review_required';
  status: 'open' | 'resolved' | 'waived' | 'acknowledged';
  acknowledged_at?: string | null;
  message_en: string;
  message_te: string;
  message_hi: string;
  suggestion_en: string | null;
  suggestion_te: string | null;
  suggestion_hi: string | null;
  expected_value: string | null;
  actual_value: string | null;
  resolution_note: string | null;
}

export interface DocumentExtraction {
  id: number;
  engine: string;
  extracted_fields: Record<string, string | null>;
  field_confidences: Record<string, number>;
  overall_confidence: number;
  user_confirmed: boolean;
  confirmed_at: string | null;
  processing_ms: number;
}

export interface ApplicationDocument {
  id: number;
  uuid: string;
  doc_type: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  quality_score: number;
  quality_flags: Record<string, unknown>;
  is_blurry: boolean;
  is_glared: boolean;
  is_low_brightness: boolean;
  is_incomplete: boolean;
  status: string;
  version: number;
  created_at: string;
  extraction: DocumentExtraction | null;
}

export interface SubmissionBlocker {
  code: string;
  message: string;
  step: number | null;
  field_path: string | null;
}

export interface ApplicationData {
  id: number;
  uuid: string;
  reference_number: string;
  status: string;
  /** False once submitted / under review / completed / withdrawn — server rejects edits. */
  is_editable?: boolean;
  kyc_route: string | null;
  journey_type?: JourneyType;
  pran_generated_at?: string | null;
  profile_completed_at?: string | null;
  reminder_consent?: boolean;
  language: AppLang;
  current_step: number;
  completed_steps: number[];
  readiness_score: number;
  readiness_breakdown: {
    earned: number;
    possible: number;
    items: Array<{ key: string; label: string; points: number; earned: number; complete: boolean }>;
  } | null;
  assisted_mode: boolean;
  submitted_at: string | null;
  last_saved_at: string | null;
  pran: string | null;
  version: number;
  updated_at: string;
  created_at: string;
  profile: {
    full_name: string | null;
    dob: string | null;
    gender: string | null;
    nationality: string | null;
    place_of_birth: string | null;
    mobile_masked: string | null;
    email_masked: string | null;
    marital_status: string | null;
    occupation: string | null;
    income_range: string | null;
    pan_reference_masked: string | null;
    pep_declaration: boolean;
    tax_resident_india_only: boolean;
    fatca_declared: boolean;
    ckyc_consent: boolean;
  } | null;
  addresses: Array<{
    type: 'permanent' | 'correspondence';
    line1: string | null;
    line2: string | null;
    city: string | null;
    district: string | null;
    state: string | null;
    pin_code: string | null;
    country: string | null;
    same_as_permanent: boolean;
  }>;
  identity_verifications: Array<{
    id: number;
    provider: string;
    masked_reference: string | null;
    status: string;
    fetched_summary: Record<string, string | null> | null;
    verified_at: string | null;
    expires_at: string | null;
    error_code: string | null;
  }>;
  documents: ApplicationDocument[];
  validation_results: ValidationResultItem[];
  bank_detail: {
    bank_name: string | null;
    account_masked: string | null;
    account_holder_name: string | null;
    ifsc_code: string | null;
    branch_name: string | null;
    verification_status: string;
    name_match_score: number | null;
    verified_at: string | null;
  } | null;
  nominees: Array<{
    id: number;
    full_name: string | null;
    relationship: string | null;
    dob: string | null;
    age_at_entry: number | null;
    is_minor: boolean;
    share_percentage: number;
    guardian: {
      full_name: string | null;
      relationship: string | null;
      dob: string | null;
      address: string | null;
      mobile_masked: string | null;
    } | null;
  }>;
  pension_preference: {
    tier_i_enabled: boolean;
    tier_ii_enabled: boolean;
    fund_manager_code: string | null;
    fund_manager_name: string | null;
    investment_choice: 'auto' | 'active';
    lifecycle_fund: string | null;
    equity_pct: number;
    corp_bond_pct: number;
    gov_bond_pct: number;
    alt_assets_pct: number;
    contribution_amount: number;
    contribution_frequency: string;
    tax_residency_declared: boolean;
    illustrative_disclaimer_accepted: boolean;
  } | null;
  payment_transactions: Array<{
    uuid: string;
    gateway_reference: string;
    amount: number;
    status: string;
    payment_method: string;
    failure_reason: string | null;
    paid_at: string | null;
    created_at: string;
  }>;
  consents: Array<{
    id: number;
    purpose: string;
    consent_version: string;
    granted: boolean;
    granted_at: string | null;
    revoked_at: string | null;
  }>;
  status_history: Array<{
    id: number;
    from_status: string | null;
    to_status: string;
    actor_role: string | null;
    reason: string | null;
    comment: string | null;
    created_at: string;
  }>;
  review_comments?: Array<{
    id: number;
    visibility: 'internal' | 'citizen';
    section: string | null;
    comment: string;
    author_name: string;
    author_role: string;
    created_at: string;
  }>;
  correction_requests?: Array<{
    id: number;
    field_path: string | null;
    step_number: number | null;
    reason_code: string | null;
    message: string;
    status: string;
    created_at: string;
    resolved_at: string | null;
  }>;
  checkpoints?: Array<{
    id: number;
    step_number: number;
    client_revision: number;
    saved_at: string;
  }>;
  required_documents?: string[];
}

export interface NotificationItem {
  id: number;
  uuid: string;
  type: string;
  title_en: string;
  title_te: string;
  title_hi: string;
  body_en: string;
  body_te: string;
  body_hi: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}

export interface EvaluationMetrics {
  total_cases: number;
  problematic_cases: number;
  valid_cases: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  problems_detected: number;
  problems_missed: number;
  precision: number;
  recall: number;
  accuracy: number;
  f1: number;
  by_category: Record<string, { total: number; flagged: number; passed: number }>;
}

export interface EvaluationRunResponse {
  run: {
    uuid: string;
    dataset_version: string;
    total_cases: number;
    baseline_metrics: EvaluationMetrics;
    pensionsetu_metrics: EvaluationMetrics;
    notes: string;
    ran_at: string;
  };
  cases: Array<{
    case_code: string;
    category: string;
    title: string;
    description: string;
    expected_has_issue: boolean;
    expected_issue_type: string | null;
    is_known_limitation: boolean;
    baseline: { predicted_has_issue: boolean; outcome: string; triggered_rules: string[]; explanation: string };
    pensionsetu: { predicted_has_issue: boolean; outcome: string; triggered_rules: string[]; explanation: string };
  }>;
}
