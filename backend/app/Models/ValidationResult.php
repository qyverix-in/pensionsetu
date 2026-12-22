<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ValidationResult extends Model
{
    protected $fillable = [
        'application_id', 'rule_code', 'category', 'field_path', 'step_number',
        'severity', 'status', 'message_en', 'message_te', 'message_hi',
        'suggestion_en', 'suggestion_te', 'suggestion_hi',
        'expected_value', 'actual_value', 'resolved_by', 'resolved_at', 'resolution_note',
    ];

    protected function casts(): array
    {
        return ['resolved_at' => 'datetime'];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
