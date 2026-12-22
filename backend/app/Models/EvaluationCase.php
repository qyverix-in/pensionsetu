<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EvaluationCase extends Model
{
    protected $fillable = [
        'case_code', 'category', 'title', 'description',
        'input_payload', 'simulated_ocr_payload',
        'expected_has_issue', 'expected_issue_type', 'is_known_limitation',
    ];

    protected function casts(): array
    {
        return [
            'input_payload' => 'array',
            'simulated_ocr_payload' => 'array',
            'expected_has_issue' => 'boolean',
            'is_known_limitation' => 'boolean',
        ];
    }
}
