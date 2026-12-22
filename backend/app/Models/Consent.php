<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Consent extends Model
{
    protected $fillable = [
        'user_id', 'application_id', 'purpose', 'consent_version',
        'granted', 'ip_address', 'details', 'granted_at', 'revoked_at',
    ];

    protected function casts(): array
    {
        return [
            'granted' => 'boolean',
            'details' => 'array',
            'granted_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo { return $this->belongsTo(User::class); }
    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
