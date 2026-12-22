<?php

namespace App\Support;

/**
 * Single source of truth for the onboarding application state machine.
 *
 * See docs/WORKFLOW.md for the diagram. Every status transition performed by
 * controllers must be permitted here, so illegal jumps (e.g. approving a draft)
 * are rejected consistently.
 */
final class ApplicationStatus
{
    public const DRAFT = 'draft';
    public const CORRECTION_REQUIRED = 'correction_required';
    public const READY_TO_SUBMIT = 'ready_to_submit';
    public const PAYMENT_PENDING = 'payment_pending';
    public const SUBMITTED = 'submitted';
    public const UNDER_OFFICER_REVIEW = 'under_officer_review';
    public const RETURNED_FOR_CLARIFICATION = 'returned_for_clarification';
    public const COMPLETED = 'registration_completed';
    /** PRAN exists (Tatkal / earlier registration) but profile details are still outstanding. */
    public const PRAN_PROFILE_PENDING = 'pran_generated_profile_pending';
    public const WITHDRAWN = 'withdrawn';

    /** Statuses in which the applicant may still change their data. */
    public const CITIZEN_EDITABLE = [
        self::DRAFT,
        self::CORRECTION_REQUIRED,
        self::READY_TO_SUBMIT,
        self::PAYMENT_PENDING,
        self::RETURNED_FOR_CLARIFICATION,
        self::PRAN_PROFILE_PENDING,
    ];

    /** Registration journeys. */
    public const JOURNEYS = ['regular', 'tatkal', 'existing_pran'];

    /** Statuses from which payment + final submission may be attempted. */
    public const SUBMITTABLE = [
        self::READY_TO_SUBMIT,
        self::PAYMENT_PENDING,
    ];

    /** Statuses that end the lifecycle; nothing but comments may follow. */
    public const TERMINAL = [
        self::COMPLETED,
        self::WITHDRAWN,
    ];

    /** Statuses the automatic validation engine is allowed to recompute. */
    public const AUTO_MANAGED = [
        self::DRAFT,
        self::CORRECTION_REQUIRED,
        self::READY_TO_SUBMIT,
    ];

    /** Officer review actions and the statuses each may be applied from. */
    public const OFFICER_ACTION_FROM = [
        'request_correction' => [self::UNDER_OFFICER_REVIEW, self::SUBMITTED, self::RETURNED_FOR_CLARIFICATION, self::CORRECTION_REQUIRED, self::READY_TO_SUBMIT, self::PAYMENT_PENDING],
        'request_replacement' => [self::UNDER_OFFICER_REVIEW, self::SUBMITTED, self::RETURNED_FOR_CLARIFICATION, self::CORRECTION_REQUIRED, self::READY_TO_SUBMIT, self::PAYMENT_PENDING],
        'return_clarification' => [self::UNDER_OFFICER_REVIEW, self::SUBMITTED],
        'approve' => [self::UNDER_OFFICER_REVIEW, self::SUBMITTED],
    ];

    public static function isCitizenEditable(?string $status): bool
    {
        return in_array($status, self::CITIZEN_EDITABLE, true);
    }

    public static function isTerminal(?string $status): bool
    {
        return in_array($status, self::TERMINAL, true);
    }

    public static function officerActionAllowed(string $action, ?string $status): bool
    {
        if (self::isTerminal($status)) {
            return in_array($action, ['add_comment'], true);
        }
        if (!array_key_exists($action, self::OFFICER_ACTION_FROM)) {
            // add_comment / resolve_flag are non-transitional and allowed on any live case
            return true;
        }
        return in_array($status, self::OFFICER_ACTION_FROM[$action], true);
    }
}
