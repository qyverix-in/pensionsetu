<?php

namespace App\Policies;

use App\Models\Application;
use App\Models\User;
use App\Support\ApplicationStatus;
use Illuminate\Auth\Access\Response;

class ApplicationPolicy
{
    public function view(User $user, Application $application): bool
    {
        if ($user->hasRole('admin')) {
            return true;
        }
        if ($user->hasRole('officer')) {
            // Strict requirement: officers can access ONLY assigned cases
            return $application->assignments()
                ->where('officer_user_id', $user->id)
                ->whereIn('status', ['active', 'completed'])
                ->exists();
        }
        return $this->owns($user, $application);
    }

    /**
     * Changing applicant data. Only the owner may edit, and only while the
     * application is in an editable status — submitted / under-review /
     * completed applications are locked to preserve the audit trail.
     */
    public function update(User $user, Application $application): Response
    {
        if (!$this->owns($user, $application) && !$user->hasRole('admin')) {
            return Response::deny('You do not have permission to modify this application.');
        }
        if (!ApplicationStatus::isCitizenEditable($application->status)) {
            return Response::deny("Application is locked while in status '{$application->status}'.");
        }
        return Response::allow();
    }

    /**
     * Submitting / paying. Ownership only; status checks happen in the
     * SubmissionGate so idempotent replays of a completed submission still work.
     */
    public function submit(User $user, Application $application): bool
    {
        return $this->owns($user, $application);
    }

    /**
     * Applicant-initiated withdrawal of an application that has not completed.
     */
    public function withdraw(User $user, Application $application): Response
    {
        if (!$this->owns($user, $application)) {
            return Response::deny('You do not have permission to withdraw this application.');
        }
        if (ApplicationStatus::isTerminal($application->status)) {
            return Response::deny('Completed or withdrawn applications cannot be withdrawn.');
        }
        return Response::allow();
    }

    public function review(User $user, Application $application): bool
    {
        if ($user->hasRole('admin')) {
            return true;
        }
        if ($user->hasRole('officer')) {
            return $application->assignments()
                ->where('officer_user_id', $user->id)
                ->where('status', 'active')
                ->exists();
        }
        return false;
    }

    private function owns(User $user, Application $application): bool
    {
        return (int) $application->user_id === (int) $user->id;
    }
}
