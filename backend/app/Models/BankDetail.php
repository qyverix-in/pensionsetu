<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BankDetail extends Model
{
    protected $fillable = [
        'application_id', 'bank_name', 'account_number_encrypted', 'account_masked',
        'account_holder_name', 'ifsc_code', 'branch_name', 'verification_status',
        'name_match_score', 'verified_at',
    ];

    protected $hidden = ['account_number_encrypted'];

    protected function casts(): array
    {
        return [
            'account_number_encrypted' => 'encrypted',
            'verified_at' => 'datetime',
        ];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
