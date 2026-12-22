<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OfficerAssignment extends Model
{
    protected $fillable = [
        'application_id', 'officer_user_id', 'assigned_by', 'priority',
        'status', 'assigned_at', 'completed_at',
    ];

    protected function casts(): array
    {
        return ['assigned_at' => 'datetime', 'completed_at' => 'datetime'];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
    public function officer(): BelongsTo { return $this->belongsTo(User::class, 'officer_user_id'); }
}
