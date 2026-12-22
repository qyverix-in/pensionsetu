<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class EvaluationRun extends Model
{
    protected $fillable = [
        'uuid', 'run_by_user_id', 'dataset_version', 'total_cases',
        'baseline_metrics', 'pensionsetu_metrics', 'notes', 'ran_at',
    ];

    protected function casts(): array
    {
        return [
            'baseline_metrics' => 'array',
            'pensionsetu_metrics' => 'array',
            'ran_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $r) {
            if (!$r->uuid) {
                $r->uuid = (string) Str::uuid();
            }
        });
    }

    public function results(): HasMany
    {
        return $this->hasMany(EvaluationResult::class);
    }
}
