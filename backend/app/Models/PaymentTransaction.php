<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class PaymentTransaction extends Model
{
    protected $fillable = [
        'uuid', 'application_id', 'contribution_id', 'idempotency_key',
        'gateway_reference', 'amount', 'status', 'payment_method', 'failure_reason', 'paid_at',
    ];

    protected function casts(): array
    {
        return ['amount' => 'float', 'paid_at' => 'datetime'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $tx) {
            if (!$tx->uuid) {
                $tx->uuid = (string) Str::uuid();
            }
        });
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
