<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\ApplicationController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\JourneyController;
use App\Http\Controllers\Api\OfficerController;
use App\Http\Controllers\Api\PublicController;
use App\Http\Controllers\Api\VoiceController;
use Illuminate\Support\Facades\Route;

// Public health, configuration & IFSC lookup
Route::prefix('public')->group(function () {
    Route::get('config', [PublicController::class, 'config']);
    Route::get('health', [PublicController::class, 'health']);
    Route::get('ifsc', [PublicController::class, 'ifscDirectory']);
    Route::get('ifsc/{code}', [PublicController::class, 'ifscLookup']);
});

// Read-aloud in the server voice (on-screen instructions only; no sign-in needed)
Route::prefix('voice')->group(function () {
    Route::get('/', [VoiceController::class, 'status']);
    Route::post('speech', [VoiceController::class, 'speech'])->middleware('throttle:150,1');
});

// Rate-limited authentication routes
Route::prefix('auth')->middleware('throttle:auth')->group(function () {
    Route::post('register', [AuthController::class, 'register']);
    Route::post('login', [AuthController::class, 'login']);
    Route::post('otp/request', [AuthController::class, 'requestOtp'])->middleware('throttle:otp');
    Route::post('otp/verify', [AuthController::class, 'verifyOtp']);
    Route::post('forgot-password', [AuthController::class, 'forgotPassword']);
    Route::post('reset-password', [AuthController::class, 'resetPassword']);
});

// Authenticated API routes
Route::middleware(['auth:sanctum', 'active', 'throttle:120,1'])->group(function () {
    // Session & profile preferences
    Route::prefix('auth')->group(function () {
        Route::get('me', [AuthController::class, 'me']);
        Route::post('logout', [AuthController::class, 'logout']);
        Route::post('logout-all', [AuthController::class, 'logoutAll']);
        Route::patch('preferences', [AuthController::class, 'updatePreferences']);
        Route::get('login-history', [AuthController::class, 'loginHistory']);
        Route::post('change-password', [AuthController::class, 'changePassword'])->middleware('throttle:password-change');
    });

    // Data-principal rights & notification centre
    Route::prefix('account')->group(function () {
        Route::get('export', [AccountController::class, 'exportData'])->middleware('throttle:account-export');
        Route::delete('/', [AccountController::class, 'deleteAccount'])->middleware('throttle:account-delete');
    });
    Route::get('notifications', [AccountController::class, 'notifications']);
    Route::post('notifications/{uuid}/read', [AccountController::class, 'markNotificationRead']);

    // Citizen dashboard, notifications & consents
    Route::get('citizen/dashboard', [ApplicationController::class, 'citizenDashboard']);
    Route::post('notifications/read-all', [ApplicationController::class, 'markNotificationsRead']);
    Route::patch('consents/{id}/toggle', [ApplicationController::class, 'toggleConsent']);

    // Applications & 10-step onboarding workflow
    Route::post('applications', [ApplicationController::class, 'store']);
    Route::get('applications/{uuid}', [ApplicationController::class, 'show']);
    Route::put('applications/{uuid}/step', [ApplicationController::class, 'saveStep']);
    Route::post('applications/{uuid}/validate', [ApplicationController::class, 'validateApp']);
    Route::post('applications/{uuid}/verify-identity', [ApplicationController::class, 'verifyIdentity']);
    Route::post('applications/{uuid}/verify-bank', [ApplicationController::class, 'verifyBank']);
    Route::post('applications/{uuid}/documents', [ApplicationController::class, 'uploadDocument'])->middleware('throttle:uploads');
    Route::post('applications/{uuid}/documents/{docUuid}/extraction', [ApplicationController::class, 'saveExtraction']);
    Route::post('applications/{uuid}/request-human-review', [ApplicationController::class, 'requestHumanReview']);
    Route::get('applications/{uuid}/submission-check', [ApplicationController::class, 'submissionCheck']);
    Route::post('applications/{uuid}/submit', [ApplicationController::class, 'submitAndPay'])->middleware('throttle:submit');
    Route::post('applications/{uuid}/withdraw', [ApplicationController::class, 'withdraw']);
    Route::get('applications/{uuid}/acknowledgement', [ApplicationController::class, 'acknowledgementPdf']);

    // Journeys: Tatkal NPS, existing PRAN, profile completeness & reminders
    Route::patch('applications/{uuid}/journey', [JourneyController::class, 'changeJourney']);
    Route::get('applications/{uuid}/tatkal', [JourneyController::class, 'tatkalStatus']);
    Route::post('applications/{uuid}/tatkal/activate', [JourneyController::class, 'tatkalActivate'])->middleware('throttle:submit');
    Route::get('applications/{uuid}/profile-completeness', [JourneyController::class, 'profileCompleteness']);
    Route::post('applications/{uuid}/profile/complete', [JourneyController::class, 'completeProfile'])->middleware('throttle:submit');
    Route::patch('applications/{uuid}/reminders', [JourneyController::class, 'updateReminders']);
    Route::post('applications/{uuid}/issues/{id}/acknowledge', [JourneyController::class, 'acknowledgeIssue'])->whereNumber('id');

    // Authorized private document streaming (outside public web root)
    Route::get('documents/{docUuid}/content', [ApplicationController::class, 'documentContent']);

    // Verification Officer portal (assigned cases only for officers; admins may inspect all)
    Route::prefix('officer')->middleware('role:officer,admin')->group(function () {
        Route::get('cases', [OfficerController::class, 'cases']);
        Route::get('cases/{uuid}', [OfficerController::class, 'show']);
        Route::post('cases/{uuid}/action', [OfficerController::class, 'reviewAction']);
    });

    // Administrator portal
    Route::prefix('admin')->middleware('role:admin')->group(function () {
        Route::get('analytics', [AdminController::class, 'analytics']);
        Route::get('users', [AdminController::class, 'users']);
        Route::post('staff', [AdminController::class, 'createStaff'])->middleware('throttle:20,1');
        Route::patch('users/{id}/role', [AdminController::class, 'updateUserRole'])->whereNumber('id');
        Route::patch('users/{id}/status', [AdminController::class, 'updateUserStatus'])->whereNumber('id');
        Route::post('applications/{uuid}/assign', [AdminController::class, 'assignOfficer']);
        Route::get('consents', [AdminController::class, 'consents']);
        Route::get('audit-logs', [AdminController::class, 'auditLogs']);
        Route::get('settings', [AdminController::class, 'settings']);
        Route::patch('settings/{key}', [AdminController::class, 'updateSetting']);
        Route::get('export/csv', [AdminController::class, 'exportCsv']);
        Route::get('export/pdf', [AdminController::class, 'exportPdfReport']);
        Route::post('evaluation/run', [AdminController::class, 'runEvaluation']);
        Route::get('evaluation/runs', [AdminController::class, 'evaluationRuns']);
        Route::get('evaluation/latest', [PublicController::class, 'evaluationLatest']);
        Route::post('ifsc/import', [AdminController::class, 'importIfsc']);
    });
});
