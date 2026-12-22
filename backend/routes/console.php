<?php

use App\Models\Application;
use App\Models\AuditLog;
use App\Models\OtpVerification;
use App\Models\Role;
use App\Models\User;
use App\Services\Security\AuditLogger;
use App\Support\ApplicationStatus;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

Artisan::command('pensionsetu:health', function () {
    try {
        DB::connection()->getPdo();
        $this->info('PensionSetu backend healthy (DB connected).');
        return 0;
    } catch (Throwable $e) {
        $this->error('Database unreachable: ' . $e->getMessage());
        return 1;
    }
})->purpose('Check database connectivity for container health checks.');

Artisan::command('pensionsetu:create-admin {email} {--name=Administrator} {--password=} {--mobile= : 10-digit mobile; the admin can then sign in with an SMS code} {--code-only : No password: sign in only with SMS codes until one is set by e-mail reset}', function (string $email) {
    $mobile = $this->option('mobile');
    if ($mobile !== null && !preg_match('/^[6-9]\d{9}$/', $mobile)) {
        $this->error('Mobile must be a 10-digit Indian mobile number.');
        return 1;
    }
    if ($this->option('code-only')) {
        if (!$mobile) {
            $this->error('--code-only needs --mobile, otherwise nobody could sign in.');
            return 1;
        }
        // Long random password that is never shown: sign-in is by SMS code (or a password reset by e-mail).
        $password = \Illuminate\Support\Str::password(32);
    } else {
        $password = $this->option('password') ?: $this->secret('Password (min 12 chars, letters + numbers + symbols)');
    }

    $v = Validator::make(
        ['email' => $email, 'password' => $password, 'name' => $this->option('name')],
        [
            'email' => ['required', 'email', 'max:150'],
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'password' => ['required', Password::min(12)->letters()->numbers()->symbols()],
        ]
    );
    if ($v->fails()) {
        foreach ($v->errors()->all() as $err) {
            $this->error($err);
        }
        return 1;
    }

    $role = Role::where('slug', 'admin')->first();
    if (!$role) {
        $this->error('Roles are not seeded. Run: php artisan db:seed --class=Database\\Seeders\\DatabaseSeeder');
        return 1;
    }

    $mobileFields = [];
    if ($mobile) {
        $hash = \App\Services\Security\PiiMasker::hashIdentifier($mobile);
        $taken = User::withTrashed()->where('mobile_hash', $hash)->where('email', '!=', strtolower($email))->first();
        if ($taken) {
            $this->error('That mobile number already belongs to another account (' . $taken->email . '). Use that e-mail, or another number.');
            return 1;
        }
        $mobileFields = [
            'mobile_hash' => $hash,
            'mobile_encrypted' => $mobile,
            'mobile_masked' => \App\Services\Security\PiiMasker::maskMobile($mobile),
        ];
    }

    $user = User::withTrashed()->where('email', strtolower($email))->first();
    if ($user) {
        $user->restore();
        $user->forceFill(['role_id' => $role->id, 'password' => Hash::make($password), 'is_active' => true] + $mobileFields)->save();
        $user->tokens()->delete();
        $this->info("Existing user {$email} promoted to administrator.");
    } else {
        $user = User::create([
            'name' => $this->option('name'),
            'email' => strtolower($email),
            'password' => Hash::make($password),
            'role_id' => $role->id,
            'is_demo' => false,
            'is_active' => true,
            'email_verified_at' => now(),
        ] + $mobileFields);
        $this->info("Administrator {$email} created.");
    }

    AuditLogger::log('admin_bootstrapped_cli', null, 'user', $user->id, ['mobile' => (bool) $mobile, 'code_only' => (bool) $this->option('code-only')]);
    if ($mobile) {
        $this->info('Sign in at ' . rtrim((string) config('pensionsetu.frontend_url'), '/') . '/login with a sign-in code sent to ' . \App\Services\Security\PiiMasker::maskMobile($mobile) . '.');
    }
    return 0;
})->purpose('Create (or promote) a production administrator account.');

Artisan::command('pensionsetu:prune {--dry-run}', function () {
    $dry = (bool) $this->option('dry-run');
    $report = [];

    // 1. Expired / used OTP records older than a day.
    $otps = OtpVerification::where('created_at', '<', now()->subDay());
    $report['otp_records'] = $otps->count();
    if (!$dry) {
        $otps->delete();
    }

    // 2. Abandoned drafts with no activity beyond the retention window (documents included).
    $draftDays = (int) config('pensionsetu.draft_retention_days', 180);
    $stale = Application::whereIn('status', [ApplicationStatus::DRAFT, ApplicationStatus::CORRECTION_REQUIRED, ApplicationStatus::WITHDRAWN])
        ->where('updated_at', '<', now()->subDays($draftDays))
        ->get();
    $report['stale_drafts'] = $stale->count();
    if (!$dry) {
        foreach ($stale as $app) {
            Storage::disk('local')->deleteDirectory('documents/' . $app->uuid);
            $app->forceDelete();
        }
    }

    // 3. Audit logs beyond the statutory retention window.
    $auditDays = (int) config('pensionsetu.audit_retention_days', 2555);
    $audit = AuditLog::where('created_at', '<', now()->subDays($auditDays));
    $report['audit_logs'] = $audit->count();
    if (!$dry) {
        $audit->delete();
    }

    foreach ($report as $k => $n) {
        $this->line(sprintf('%-20s %d %s', $k, $n, $dry ? '(would delete)' : 'deleted'));
    }
    if (!$dry) {
        AuditLogger::log('retention_prune_completed', null, 'system', 'prune', $report);
    }
    return 0;
})->purpose('Apply data-retention policy: OTPs, abandoned drafts, old audit logs.');

Artisan::command('pensionsetu:purge-demo-data {--force : Required to actually delete}', function () {
    // One-off cleanup for databases that were seeded by the old hackathon sandbox.
    // Sandbox accounts were flagged is_demo; the synthetic dashboard population used *.synth@ / *.demo@ addresses.
    $users = User::withTrashed()
        ->where(fn ($q) => $q->where('is_demo', true)
            ->orWhere('email', 'like', '%.synth@pensionsetu.local')
            ->orWhere('email', 'like', '%.demo@pensionsetu.local'))
        ->get();
    $apps = Application::withTrashed()
        ->where(fn ($q) => $q->where('is_demo', true)->orWhereIn('user_id', $users->pluck('id')))
        ->get();
    $ifsc = \App\Models\BankIfscDirectory::where('is_demo', true)->count();

    $this->table(['Record', 'Count'], [
        ['Sandbox users', $users->count()],
        ['Sandbox applications', $apps->count()],
        ['Fictional IFSC entries', $ifsc],
    ]);

    if (!$this->option('force')) {
        $this->warn('Dry run. Re-run with --force to delete these records permanently.');
        return 0;
    }

    DB::transaction(function () use ($users, $apps) {
        foreach ($apps as $app) {
            Storage::disk('local')->deleteDirectory('documents/' . $app->uuid);
            $app->forceDelete();
        }
        foreach ($users as $user) {
            $user->tokens()->delete();
            DB::table('sessions')->where('user_id', $user->id)->delete();
            $user->forceDelete();
        }
        \App\Models\BankIfscDirectory::where('is_demo', true)->delete();
    });

    AuditLogger::log('demo_data_purged', null, 'system', null, [
        'users' => $users->count(),
        'applications' => $apps->count(),
        'ifsc' => $ifsc,
    ]);
    $this->info('Sandbox records removed.');
    return 0;
})->purpose('Remove leftover sandbox users, applications and fictional IFSC banks.');

Artisan::command('pensionsetu:import-ifsc {path}', function (string $path) {
    try {
        $result = app(\App\Services\Banking\IfscImporter::class)->import($path);
    } catch (RuntimeException $e) {
        $this->error($e->getMessage());
        return 1;
    }
    $this->info("Imported {$result['imported']} IFSC entries; skipped {$result['skipped']} invalid rows.");
    return 0;
})->purpose('Import / refresh the IFSC bank-branch directory from a CSV (IFSC, BANK, BRANCH, CITY, STATE).');

Artisan::command('pensionsetu:profile-reminders {--dry-run}', function () {
    // Consent-based reminders for PRAN holders whose profile is still incomplete
    // (Tatkal / existing PRAN). Sent at fixed milestones before the one-year deadline and
    // monthly once it has passed. Messages never contain the PRAN or other identifiers.
    $milestones = [180, 90, 60, 30, 14, 7, 1];
    $sent = 0;
    $service = app(\App\Services\Workflow\ProfileCompleteness::class);

    Application::where('status', ApplicationStatus::PRAN_PROFILE_PENDING)
        ->where('reminder_consent', true)
        ->whereNotNull('pran_generated_at')
        ->chunkById(200, function ($apps) use ($milestones, $service, &$sent) {
            foreach ($apps as $app) {
                $report = $service->evaluate($app);
                $days = $report['days_remaining'];
                if ($days === null) {
                    continue;
                }
                $due = in_array($days, $milestones, true) || ($days < 0 && abs($days) % 30 === 0);
                $recent = $app->last_reminder_at && $app->last_reminder_at->gt(now()->subDays(5));
                if (!$due || $recent) {
                    continue;
                }
                $missing = $report['total_items'] - $report['completed_items'];
                if ($this->option('dry-run')) {
                    $this->line("Would remind {$app->reference_number}: {$days} days left, {$missing} items missing");
                    continue;
                }
                $deadline = \Carbon\Carbon::parse($report['deadline'])->format('d/m/Y');
                [$en, $te, $hi] = $days >= 0
                    ? [
                        "{$missing} profile item(s) are still pending. Please complete them by {$deadline} so withdrawals and exit are not frozen. Your contributions can continue.",
                        "{$missing} ప్రొఫైల్ అంశాలు ఇంకా పెండింగ్‌లో ఉన్నాయి. ఉపసంహరణ, నిష్క్రమణ నిలిచిపోకుండా {$deadline} లోపు పూర్తి చేయండి. చందాలు కొనసాగించవచ్చు.",
                        "{$missing} प्रोफ़ाइल विवरण अभी बाकी हैं। निकासी और निकास पर रोक से बचने के लिए {$deadline} तक पूरा करें। आपका योगदान जारी रह सकता है।",
                    ]
                    : [
                        "The profile completion deadline ({$deadline}) has passed. Withdrawals and exit may be frozen until you complete {$missing} pending item(s). Contributions can continue.",
                        "ప్రొఫైల్ పూర్తి గడువు ({$deadline}) ముగిసింది. {$missing} పెండింగ్ అంశాలు పూర్తి చేసే వరకు ఉపసంహరణ, నిష్క్రమణ నిలిచిపోవచ్చు. చందాలు కొనసాగించవచ్చు.",
                        "प्रोफ़ाइल पूर्ण करने की समय-सीमा ({$deadline}) बीत चुकी है। {$missing} बाकी विवरण पूरे होने तक निकासी और निकास पर रोक लग सकती है। योगदान जारी रह सकता है।",
                    ];
                \App\Services\Notifications\NotificationService::notifyCitizen(
                    $app, 'profile_reminder',
                    'Complete your NPS profile', 'మీ NPS ప్రొఫైల్ పూర్తి చేయండి', 'अपनी NPS प्रोफ़ाइल पूरी करें',
                    $en, $te, $hi,
                    "/profile-completeness/{$app->uuid}"
                );
                $app->forceFill(['last_reminder_at' => now()])->save();
                $sent++;
            }
        });

    $this->info("Profile reminders sent: {$sent}");
    return 0;
})->purpose('Send consent-based reminders to complete NPS profiles before the one-year deadline.');

Artisan::command('pensionsetu:draft-reminders {--dry-run}', function () {
    // Nudges for citizens who started the form and stopped. One reminder after each
    // configured number of idle days (3, then 7); the count resets when they come back.
    // Forms idle for longer than the cut-off are left alone. The SMS copy follows the
    // citizen's "SMS updates" setting (see StatusSms); the in-app notice is always created.
    $days = config('pensionsetu.notifications.draft_reminder_days', [3, 7]);
    $maxIdle = (int) config('pensionsetu.notifications.draft_reminder_max_idle_days', 14);
    $sent = 0;

    Application::with('user')
        ->whereIn('status', [ApplicationStatus::DRAFT, ApplicationStatus::CORRECTION_REQUIRED, ApplicationStatus::RETURNED_FOR_CLARIFICATION])
        ->where('is_demo', false)
        ->where('updated_at', '>', now()->subDays($maxIdle + 1))
        ->chunkById(200, function ($apps) use ($days, $maxIdle, &$sent) {
            foreach ($apps as $app) {
                if (!$app->user || !$app->user->is_active || $app->user->roleSlug() !== 'citizen') {
                    continue;
                }
                $activity = $app->last_saved_at ?? $app->created_at;
                $count = (int) $app->draft_reminders_sent;
                // They came back after the last reminder: start counting again.
                if ($count > 0 && $app->last_reminder_at && $app->last_reminder_at->lt($activity)) {
                    $count = 0;
                }
                $idle = (int) floor($activity->diffInDays(now()));
                $next = $days[$count] ?? null;
                $spaced = !$app->last_reminder_at || $app->last_reminder_at->lt($activity) || $app->last_reminder_at->lte(now()->subDays(3));
                if ($next === null || $idle < $next || $idle > $maxIdle || !$spaced) {
                    if ($count !== (int) $app->draft_reminders_sent && !$this->option('dry-run')) {
                        Application::whereKey($app->id)->update(['draft_reminders_sent' => $count]);
                    }
                    continue;
                }
                if ($this->option('dry-run')) {
                    $this->line("Would remind {$app->reference_number}: idle {$idle} days (reminder " . ($count + 1) . ')');
                    continue;
                }
                \App\Services\Notifications\NotificationService::notifyCitizen(
                    $app, 'draft_reminder',
                    'Your NPS form is waiting', 'మీ NPS ఫారం మీ కోసం వేచి ఉంది', 'आपका NPS फ़ॉर्म आपका इंतज़ार कर रहा है',
                    'Your answers are saved. Continue where you left off; it takes only a few more minutes.',
                    'మీ సమాధానాలు సేవ్ అయ్యాయి. ఆపిన చోట నుంచి కొనసాగించండి; మరికొన్ని నిమిషాలే పడుతుంది.',
                    'आपके उत्तर सेव हैं। जहाँ छोड़ा था वहीं से जारी रखें; बस कुछ मिनट और लगेंगे।',
                    "/onboarding/{$app->uuid}"
                );
                // A direct update keeps updated_at / last_saved_at as the citizen left them.
                Application::whereKey($app->id)->update(['draft_reminders_sent' => $count + 1, 'last_reminder_at' => now()]);
                $sent++;
            }
        });

    $this->info("Unfinished-form reminders sent: {$sent}");
    return 0;
})->purpose('Remind citizens who left their NPS form unfinished (after 3 and 7 idle days).');

Schedule::command('pensionsetu:profile-reminders')->dailyAt('10:00')->withoutOverlapping()->onOneServer();
Schedule::command('pensionsetu:draft-reminders')->dailyAt('10:30')->withoutOverlapping()->onOneServer();
Schedule::command('pensionsetu:prune')->dailyAt('02:30')->withoutOverlapping()->onOneServer();
Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('auth:clear-resets')->everyFifteenMinutes();
