<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PensionPreference extends Model
{
    protected $fillable = [
        'application_id', 'tier_i_enabled', 'tier_ii_enabled', 'fund_manager_code',
        'fund_manager_name', 'investment_choice', 'lifecycle_fund',
        'equity_pct', 'corp_bond_pct', 'gov_bond_pct', 'alt_assets_pct',
        'contribution_amount', 'contribution_frequency',
        'tax_residency_declared', 'illustrative_disclaimer_accepted',
    ];

    protected function casts(): array
    {
        return [
            'tier_i_enabled' => 'boolean',
            'tier_ii_enabled' => 'boolean',
            'contribution_amount' => 'float',
            'tax_residency_declared' => 'boolean',
            'illustrative_disclaimer_accepted' => 'boolean',
        ];
    }

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
}
