<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DocumentExtraction extends Model
{
    protected $fillable = [
        'document_id', 'engine', 'raw_text_encrypted', 'extracted_fields',
        'field_confidences', 'overall_confidence', 'user_confirmed', 'confirmed_at', 'processing_ms',
    ];

    protected $hidden = ['raw_text_encrypted'];

    protected function casts(): array
    {
        return [
            'raw_text_encrypted' => 'encrypted',
            'extracted_fields' => 'array',
            'field_confidences' => 'array',
            'user_confirmed' => 'boolean',
            'confirmed_at' => 'datetime',
        ];
    }

    public function document(): BelongsTo { return $this->belongsTo(Document::class); }
}
