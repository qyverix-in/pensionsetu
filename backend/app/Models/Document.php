<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Str;

class Document extends Model
{
    protected $fillable = [
        'uuid', 'application_id', 'doc_type', 'storage_disk', 'storage_path',
        'original_filename', 'mime_type', 'file_size', 'sha256_hash', 'width', 'height',
        'quality_score', 'quality_flags', 'is_blurry', 'is_glared', 'is_low_brightness',
        'is_incomplete', 'status', 'version', 'replaced_by_id',
    ];

    protected $hidden = ['storage_path', 'storage_disk'];

    protected function casts(): array
    {
        return [
            'quality_flags' => 'array',
            'is_blurry' => 'boolean',
            'is_glared' => 'boolean',
            'is_low_brightness' => 'boolean',
            'is_incomplete' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $doc) {
            if (!$doc->uuid) {
                $doc->uuid = (string) Str::uuid();
            }
        });
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
    public function extraction(): HasOne { return $this->hasOne(DocumentExtraction::class)->latestOfMany(); }
}
