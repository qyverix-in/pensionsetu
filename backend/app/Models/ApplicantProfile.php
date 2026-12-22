<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ApplicantProfile extends Model
{
    protected $fillable = [
        'application_id', 'full_name', 'dob', 'gender', 'nationality', 'place_of_birth',
        'mobile_encrypted', 'mobile_masked', 'email_encrypted', 'email_masked',
        'marital_status', 'occupation', 'income_range',
        'pan_reference_encrypted', 'pan_reference_masked',
        'pep_declaration', 'tax_resident_india_only', 'fatca_declared', 'ckyc_consent',
    ];

    protected $hidden = ['mobile_encrypted', 'email_encrypted', 'pan_reference_encrypted'];

    protected function casts(): array
    {
        return [
            'dob' => 'date:Y-m-d',
            'mobile_encrypted' => 'encrypted',
            'email_encrypted' => 'encrypted',
            'pan_reference_encrypted' => 'encrypted',
            'pep_declaration' => 'boolean',
            'tax_resident_india_only' => 'boolean',
            'fatca_declared' => 'boolean',
            'ckyc_consent' => 'boolean',
        ];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
