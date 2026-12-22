<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GuardianDetail extends Model
{
    protected $fillable = [
        'nominee_id', 'full_name', 'relationship', 'dob', 'address',
        'mobile_encrypted', 'mobile_masked', 'id_reference_masked',
    ];

    protected $hidden = ['mobile_encrypted'];

    protected function casts(): array
    {
        return [
            'dob' => 'date:Y-m-d',
            'mobile_encrypted' => 'encrypted',
        ];
    }

    public function nominee(): BelongsTo { return $this->belongsTo(Nominee::class); }
}
