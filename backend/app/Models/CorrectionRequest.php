<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CorrectionRequest extends Model
{
    protected $fillable = [
        'application_id', 'officer_user_id', 'field_path', 'step_number',
        'reason_code', 'message', 'status', 'resolved_at',
    ];

    protected function casts(): array
    {
        return ['resolved_at' => 'datetime'];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
    public function officer(): BelongsTo { return $this->belongsTo(User::class, 'officer_user_id'); }
}
