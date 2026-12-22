<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ApplicationCheckpoint extends Model
{
    protected $fillable = [
        'application_id', 'step_number', 'client_revision', 'idempotency_key', 'summary', 'saved_at',
    ];

    protected function casts(): array
    {
        return ['summary' => 'array', 'saved_at' => 'datetime'];
    }
}
