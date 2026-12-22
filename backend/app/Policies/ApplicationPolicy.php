<?php

namespace App\Policies;

use App\Models\Application;
use App\Models\User;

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
        return (int) $application->user_id === (int) $user->id;
    }

    public function update(User $user, Application $application): bool
    {
        if ($user->hasRole('admin')) {
            return true;
        }
        return (int) $application->user_id === (int) $user->id;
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
}
