<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Contribution extends Model
{
    protected $fillable = ['application_id', 'tier', 'amount', 'currency', 'status'];

    protected function casts(): array
    {
        return ['amount' => 'float'];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
