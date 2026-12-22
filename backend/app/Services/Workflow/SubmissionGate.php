<?php

namespace App\Services\Workflow;

use App\Models\Application;
use App\Services\Validation\ValidationEngine;
use App\Support\ApplicationStatus;

/**
 * Server-side guard that decides whether an application may be submitted
 * (payment taken + PRAN requested). The client UI is never trusted for this.
 */
class SubmissionGate
{
    public const MIN_READINESS = 90;

    public function __construct(private readonly ValidationEngine $validator) {}

    /**
     * @return array{allowed: bool, blockers: array<int, array{code: string, message: string, step: int|null, field_path: string|null}>}
     */
    public function check(Application $app): array
    {
        // Always re-evaluate from persisted data so stale client state can never pass the gate.
        $eval = $this->validator->evaluateAndPersist($app);
        $app->refresh()->load(['consents', 'documents', 'pensionPreference', 'profile']);

        $blockers = [];

        if (($app->journey_type ?? 'regular') !== 'regular') {
            $blockers[] = $this->blocker('JOURNEY_NOT_REGULAR', $app->journey_type === 'tatkal'
                ? 'Tatkal applications get their PRAN through Tatkal activation, not regular submission.'
                : 'This application already has a PRAN. Complete the profile instead of submitting again.');
        }

        if ($app->status === ApplicationStatus::PRAN_PROFILE_PENDING
            || (!ApplicationStatus::isCitizenEditable($app->status) && !in_array($app->status, ApplicationStatus::SUBMITTABLE, true))) {
            $blockers[] = $this->blocker('STATUS_NOT_SUBMITTABLE', "Application in status '{$app->status}' cannot be submitted.");
        }

        foreach (ValidationEngine::blockingIssues($eval['results']) as $issue) {
            $blockers[] = $this->blocker(
                $issue['rule_code'],
                $issue['message_en'],
                $issue['step_number'] ?? null,
                $issue['field_path'] ?? null,
            );
        }

        $score = (int) ($eval['readiness']['score'] ?? 0);
        if ($score < self::MIN_READINESS) {
            $blockers[] = $this->blocker(
                'READINESS_BELOW_THRESHOLD',
                "Application readiness is {$score}%; at least " . self::MIN_READINESS . '% is required before submission.',
            );
        }

        if (!$app->consents->where('granted', true)->whereNull('revoked_at')->count()) {
            $blockers[] = $this->blocker('CONSENT_MISSING', 'Active data-processing consent is required before submission.', 2, 'consents');
        }

        foreach ($app->correctionRequests()->where('status', 'open')->get() as $cr) {
            $blockers[] = $this->blocker('OFFICER_CORRECTION_OPEN', 'Verification officer requested a correction: ' . $cr->message, $cr->step_number, $cr->field_path);
        }

        $pref = $app->pensionPreference;
        if (!$pref || !$pref->illustrative_disclaimer_accepted || !$pref->tax_residency_declared) {
            $blockers[] = $this->blocker('DECLARATIONS_MISSING', 'Pension preference declarations must be accepted before submission.', 8, 'pension');
        }
        if (!$pref || empty($pref->fund_manager_code) || !array_key_exists($pref->fund_manager_code, config('pensionsetu.fund_managers', []))) {
            $blockers[] = $this->blocker('FUND_MANAGER_MISSING', 'Select a Pension Fund Manager.', 8, 'pension.fund_manager_code');
        }

        $blockingDocs = $app->documents
            ->whereNotIn('status', ['replaced'])
            ->filter(fn ($d) => $d->status === 'needs_rescan');
        foreach ($blockingDocs as $doc) {
            $blockers[] = $this->blocker('DOC_NEEDS_RESCAN', "Document '{$doc->doc_type}' failed quality checks and must be re-scanned.", 5, "documents.{$doc->doc_type}");
        }

        return [
            'allowed' => empty($blockers),
            'blockers' => array_values($this->unique($blockers)),
        ];
    }

    private function blocker(string $code, string $message, ?int $step = null, ?string $fieldPath = null): array
    {
        return ['code' => $code, 'message' => $message, 'step' => $step, 'field_path' => $fieldPath];
    }

    private function unique(array $blockers): array
    {
        $seen = [];
        $out = [];
        foreach ($blockers as $b) {
            $key = $b['code'] . '|' . ($b['field_path'] ?? '');
            if (!isset($seen[$key])) {
                $seen[$key] = true;
                $out[] = $b;
            }
        }
        return $out;
    }
}
