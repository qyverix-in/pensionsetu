<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

class Application extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'uuid', 'reference_number', 'user_id', 'status', 'kyc_route', 'journey_type', 'language',
        'current_step', 'completed_steps', 'readiness_score', 'readiness_breakdown',
        'is_demo', 'demo_scenario', 'assisted_mode', 'pran', 'idempotency_key',
        'version', 'esign_completed', 'esign_at', 'last_saved_at', 'submitted_at', 'completed_at',
        'pran_generated_at', 'profile_completed_at', 'reminder_consent', 'last_reminder_at', 'draft_reminders_sent',
    ];

    protected function casts(): array
    {
        return [
            'completed_steps' => 'array',
            'readiness_breakdown' => 'array',
            'is_demo' => 'boolean',
            'assisted_mode' => 'boolean',
            'esign_completed' => 'boolean',
            'esign_at' => 'datetime',
            'last_saved_at' => 'datetime',
            'submitted_at' => 'datetime',
            'completed_at' => 'datetime',
            'pran_generated_at' => 'datetime',
            'profile_completed_at' => 'datetime',
            'reminder_consent' => 'boolean',
            'last_reminder_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $app) {
            if (!$app->uuid) {
                $app->uuid = (string) Str::uuid();
            }
            if (!$app->reference_number) {
                $app->reference_number = 'PS-' . date('Y') . '-' . strtoupper(Str::random(6));
            }
        });
    }

    public function user(): BelongsTo { return $this->belongsTo(User::class); }
    public function profile(): HasOne { return $this->hasOne(ApplicantProfile::class); }
    public function addresses(): HasMany { return $this->hasMany(Address::class); }
    public function identityVerifications(): HasMany { return $this->hasMany(IdentityVerification::class)->latest(); }
    public function documents(): HasMany { return $this->hasMany(Document::class)->latest(); }
    public function validationResults(): HasMany { return $this->hasMany(ValidationResult::class); }
    public function bankDetail(): HasOne { return $this->hasOne(BankDetail::class); }
    public function nominees(): HasMany { return $this->hasMany(Nominee::class); }
    public function pensionPreference(): HasOne { return $this->hasOne(PensionPreference::class); }
    public function contributions(): HasMany { return $this->hasMany(Contribution::class); }
    public function paymentTransactions(): HasMany { return $this->hasMany(PaymentTransaction::class)->latest(); }
    public function consents(): HasMany { return $this->hasMany(Consent::class)->latest(); }
    public function statusHistory(): HasMany { return $this->hasMany(ApplicationStatusHistory::class)->latest('created_at'); }
    public function assignments(): HasMany { return $this->hasMany(OfficerAssignment::class)->latest(); }
    public function activeAssignment(): HasOne { return $this->hasOne(OfficerAssignment::class)->where('status', 'active')->latestOfMany(); }
    public function reviewComments(): HasMany { return $this->hasMany(ReviewComment::class)->latest(); }
    public function correctionRequests(): HasMany { return $this->hasMany(CorrectionRequest::class)->latest(); }
    public function checkpoints(): HasMany { return $this->hasMany(ApplicationCheckpoint::class)->latest('saved_at'); }

    public function requiredDocuments(): array
    {
        // Dynamic document list by KYC route — never ask for what an authorised source already
        // verified: KYC registries supply identity + address; bank KYC also vouches for the
        // bank account, so no bank proof is needed either.
        return match ($this->kyc_route) {
            'aadhaar_otp', 'digilocker', 'ckyc' => ['photo', 'signature', 'bank_proof'],
            'bank_kyc' => ['photo', 'signature'],
            default => ['identity_proof', 'address_proof', 'photo', 'signature', 'bank_proof'],
        };
    }
}
