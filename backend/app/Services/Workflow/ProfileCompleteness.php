<?php

namespace App\Services\Workflow;

use App\Models\Application;
use Carbon\Carbon;

/**
 * Tracks what is still missing from a subscriber's NPS profile.
 *
 * Used for every journey ("Check my profile completeness"), and it is the core of the
 * Tatkal / existing-PRAN journeys, where a PRAN exists but the profile must still be
 * completed within one year of PRAN generation. If it is not, withdrawals and exit can be
 * frozen (debit freeze) until the details are completed; contributions can continue.
 *
 * Item titles and help texts are translated on the client from the returned keys.
 */
class ProfileCompleteness
{
    public const COMPLETION_WINDOW_DAYS = 365;
    public const DUE_SOON_DAYS = 90;

    /**
     * @return array<string, mixed>
     */
    public function evaluate(Application $app): array
    {
        $app->loadMissing(['profile', 'addresses', 'bankDetail', 'nominees.guardian', 'pensionPreference', 'documents', 'identityVerifications', 'validationResults']);

        $profile = $app->profile;
        $pref = $app->pensionPreference;
        $bank = $app->bankDetail;
        $nominees = $app->nominees;
        $perm = $app->addresses->firstWhere('type', 'permanent');
        $openBlocking = $app->validationResults
            ->where('status', 'open')
            ->whereIn('severity', ['correction_required', 'human_review_required']);
        $issuesAtStep = fn (int $step) => $openBlocking->where('step_number', $step)->count();
        $liveDoc = fn (string $type) => $app->documents
            ->where('doc_type', $type)
            ->whereNotIn('status', ['replaced', 'needs_rescan'])
            ->isNotEmpty();

        $kycDone = $app->identityVerifications->where('status', 'verified')->isNotEmpty() || $app->journey_type === 'existing_pran';

        $items = [
            [
                'key' => 'identity',
                'step' => 2,
                'done' => $kycDone,
            ],
            [
                'key' => 'personal',
                'step' => 3,
                'done' => !empty($profile?->full_name) && !empty($profile?->dob) && !empty($profile?->gender)
                    && !empty($profile?->marital_status) && !empty($profile?->occupation) && $issuesAtStep(3) === 0,
            ],
            [
                'key' => 'address',
                'step' => 4,
                'done' => $perm && !empty($perm->line1) && !empty($perm->city) && !empty($perm->pin_code) && $issuesAtStep(4) === 0,
            ],
            [
                'key' => 'photo_signature',
                'step' => 5,
                'done' => $liveDoc('photo') && $liveDoc('signature'),
            ],
            [
                'key' => 'bank',
                'step' => 6,
                'done' => $bank && $bank->verification_status === 'verified',
            ],
            [
                'key' => 'nominee',
                'step' => 7,
                'done' => $nominees->isNotEmpty()
                    && (int) $nominees->sum('share_percentage') === 100
                    && $nominees->every(fn ($n) => !$n->is_minor || ($n->guardian && !empty($n->guardian->full_name)))
                    && $issuesAtStep(7) === 0,
            ],
            [
                'key' => 'tax_declaration',
                'step' => 8,
                'done' => (bool) ($profile?->fatca_declared) && (bool) ($pref?->tax_residency_declared),
            ],
            [
                'key' => 'scheme_choice',
                'step' => 8,
                'done' => $pref && !empty($pref->fund_manager_code)
                    && array_key_exists($pref->fund_manager_code, config('pensionsetu.fund_managers', [])),
            ],
        ];

        $done = count(array_filter($items, fn ($i) => $i['done']));
        $percent = (int) round($done / count($items) * 100);

        $deadline = null;
        $daysRemaining = null;
        $state = 'not_applicable';
        if ($app->pran_generated_at) {
            $deadline = Carbon::parse($app->pran_generated_at)->addDays(self::COMPLETION_WINDOW_DAYS);
            $daysRemaining = (int) floor(now()->startOfDay()->diffInDays($deadline->copy()->startOfDay(), false));
            if ($app->profile_completed_at) {
                $state = 'completed';
            } elseif ($daysRemaining < 0) {
                $state = 'overdue';
            } elseif ($daysRemaining <= self::DUE_SOON_DAYS) {
                $state = 'due_soon';
            } else {
                $state = 'on_track';
            }
        } elseif ($app->profile_completed_at) {
            $state = 'completed';
        }

        // What a verification officer has asked this citizen to change, and has not yet received back.
        $officerRequests = $app->correctionRequests()
            ->where('status', 'open')
            ->orderBy('created_at')
            ->get(['id', 'step_number', 'field_path', 'message', 'created_at'])
            ->map(fn ($c) => [
                'id' => $c->id,
                'step' => $c->step_number,
                'field_path' => $c->field_path,
                'message' => $c->message,
                'created_at' => $c->created_at?->toIso8601String(),
            ])->values()->all();

        return [
            'journey_type' => $app->journey_type ?? 'regular',
            'status' => $app->status,
            'pran_masked' => $app->pran ? 'XXXX XXXX ' . substr($app->pran, -4) : null,
            'pran_generated_at' => $app->pran_generated_at?->toIso8601String(),
            'deadline' => $deadline?->toDateString(),
            'days_remaining' => $daysRemaining,
            'deadline_state' => $state,
            'debit_freeze_risk' => $state === 'overdue',
            'percent' => $percent,
            'completed_items' => $done,
            'total_items' => count($items),
            'items' => $items,
            'open_issues' => $openBlocking->count(),
            'reminder_consent' => (bool) $app->reminder_consent,
            'profile_completed_at' => $app->profile_completed_at?->toIso8601String(),
            'officer_requests' => $officerRequests,
            'can_complete' => $done === count($items) && $openBlocking->isEmpty() && empty($officerRequests)
                && !$app->profile_completed_at && $app->status === \App\Support\ApplicationStatus::PRAN_PROFILE_PENDING,
        ];
    }

    /** PRANs never appear in full in notifications or logs. */
    public static function maskPran(?string $pran): string
    {
        return $pran ? 'XXXX XXXX ' . substr($pran, -4) : '';
    }
}
