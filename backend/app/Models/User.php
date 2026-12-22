<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    protected $fillable = [
        'uuid', 'name', 'email', 'mobile_hash', 'mobile_encrypted', 'mobile_masked',
        'password', 'role_id', 'preferred_language', 'accessibility_settings', 'sms_updates',
        'is_demo', 'is_active', 'email_verified_at', 'mobile_verified_at', 'last_login_at',
    ];

    protected $hidden = [
        'password', 'remember_token', 'mobile_encrypted', 'mobile_hash',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'mobile_verified_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password' => 'hashed',
            'mobile_encrypted' => 'encrypted',
            'accessibility_settings' => 'array',
            'is_demo' => 'boolean',
            'is_active' => 'boolean',
            'sms_updates' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $user) {
            if (!$user->uuid) {
                $user->uuid = (string) Str::uuid();
            }
        });
    }

    public function role(): BelongsTo
    {
        return $this->belongsTo(Role::class);
    }

    public function roleSlug(): string
    {
        return $this->role?->slug ?? 'citizen';
    }

    public function hasRole(string ...$slugs): bool
    {
        return in_array($this->roleSlug(), $slugs, true);
    }

    public function applications(): HasMany
    {
        return $this->hasMany(Application::class);
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(OfficerAssignment::class, 'officer_user_id');
    }

    public function loginHistories(): HasMany
    {
        return $this->hasMany(LoginHistory::class);
    }

    public function consents(): HasMany
    {
        return $this->hasMany(Consent::class);
    }

    public function appNotifications(): HasMany
    {
        return $this->hasMany(AppNotification::class);
    }

    public function toSafeArray(): array
    {
        return [
            'id' => $this->id,
            'uuid' => $this->uuid,
            'name' => $this->name,
            'email' => $this->email,
            'mobile_masked' => $this->mobile_masked,
            'role' => $this->roleSlug(),
            'preferred_language' => $this->preferred_language,
            'accessibility_settings' => $this->accessibility_settings ?? [],
            'sms_updates' => $this->sms_updates !== false,
            'has_mobile' => !empty($this->mobile_masked),
            'is_active' => (bool) $this->is_active,
            'last_login_at' => $this->last_login_at?->toIso8601String(),
        ];
    }
}
