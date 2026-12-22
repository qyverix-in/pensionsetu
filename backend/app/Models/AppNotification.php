<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class AppNotification extends Model
{
    protected $table = 'notifications';

    protected $fillable = [
        'uuid', 'user_id', 'application_id', 'type',
        'title_en', 'title_te', 'title_hi',
        'body_en', 'body_te', 'body_hi', 'action_url', 'read_at',
    ];

    protected function casts(): array
    {
        return ['read_at' => 'datetime'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $n) {
            if (!$n->uuid) {
                $n->uuid = (string) Str::uuid();
            }
        });
    }

    public function user(): BelongsTo { return $this->belongsTo(User::class); }
}
