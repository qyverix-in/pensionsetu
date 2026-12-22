<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class IdentityVerification extends Model
{
    protected $fillable = [
        'application_id', 'provider', 'masked_reference', 'reference_encrypted', 'status',
        'fetched_payload_encrypted', 'fetched_summary', 'error_code', 'attempt_count',
        'verified_at', 'expires_at',
    ];

    protected $hidden = ['reference_encrypted', 'fetched_payload_encrypted'];

    protected function casts(): array
    {
        return [
            'reference_encrypted' => 'encrypted',
            'fetched_payload_encrypted' => 'encrypted',
            'fetched_summary' => 'array',
            'verified_at' => 'datetime',
            'expires_at' => 'datetime',
        ];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
