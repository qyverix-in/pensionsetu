<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Address extends Model
{
    protected $fillable = [
        'application_id', 'type', 'line1', 'line2', 'city', 'district', 'state', 'pin_code', 'country', 'same_as_permanent',
    ];

    protected function casts(): array
    {
        return ['same_as_permanent' => 'boolean'];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
