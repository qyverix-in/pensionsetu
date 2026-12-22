<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Nominee extends Model
{
    protected $fillable = [
        'application_id', 'full_name', 'relationship', 'dob', 'age_at_entry', 'is_minor', 'share_percentage',
    ];

    protected function casts(): array
    {
        return [
            'dob' => 'date:Y-m-d',
            'is_minor' => 'boolean',
        ];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
    public function guardian(): HasOne { return $this->hasOne(GuardianDetail::class); }
}
