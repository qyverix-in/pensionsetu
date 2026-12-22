<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EvaluationResult extends Model
{
    protected $fillable = [
        'evaluation_run_id', 'evaluation_case_id', 'engine_name',
        'predicted_has_issue', 'triggered_rules', 'outcome', 'explanation',
    ];

    protected function casts(): array
    {
        return [
            'predicted_has_issue' => 'boolean',
            'triggered_rules' => 'array',
        ];
    }

    public function evaluationCase(): BelongsTo
    {
        return $this->belongsTo(EvaluationCase::class);
    }
}
