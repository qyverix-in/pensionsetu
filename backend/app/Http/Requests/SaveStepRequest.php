<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * Validates every nested section of an onboarding step save. Previously nested
 * arrays were accepted wholesale; now each field has a type, length and format.
 */
class SaveStepRequest extends FormRequest
{
    private const NAME_REGEX = "/^[\pL\pM .'\-]+$/u";
    private const MOBILE_REGEX = '/^[6-9]\d{9}$/';
    // Permanent Account Number: 5 letters, 4 digits, 1 letter (4th letter P for individuals).
    private const PAN_REGEX = '/^[A-Z]{3}P[A-Z][0-9]{4}[A-Z]$/';
    private const IFSC_REGEX = '/^[A-Z]{4}0[A-Z0-9]{6}$/';

    public function authorize(): bool
    {
        return true; // Policy authorization happens in the controller (needs the model).
    }

    protected function prepareForValidation(): void
    {
        $bank = $this->input('bank');
        if (is_array($bank)) {
            if (isset($bank['ifsc_code'])) {
                $bank['ifsc_code'] = strtoupper(trim((string) $bank['ifsc_code']));
            }
            if (isset($bank['account_number'])) {
                $bank['account_number'] = preg_replace('/\s+/', '', (string) $bank['account_number']);
            }
            $this->merge(['bank' => $bank]);
        }
        $profile = $this->input('profile');
        if (is_array($profile) && isset($profile['pan_reference']) && is_string($profile['pan_reference'])) {
            $profile['pan_reference'] = strtoupper(trim($profile['pan_reference']));
            $this->merge(['profile' => $profile]);
        }
    }

    public function rules(): array
    {
        $address = fn (string $prefix) => [
            "{$prefix}" => ['nullable', 'array'],
            "{$prefix}.line1" => ['nullable', 'string', 'max:200'],
            "{$prefix}.line2" => ['nullable', 'string', 'max:200'],
            "{$prefix}.city" => ['nullable', 'string', 'max:100'],
            "{$prefix}.district" => ['nullable', 'string', 'max:100'],
            "{$prefix}.state" => ['nullable', 'string', 'max:100'],
            "{$prefix}.pin_code" => ['nullable', 'regex:/^[1-9][0-9]{5}$/'],
            "{$prefix}.country" => ['nullable', 'string', 'max:60'],
            "{$prefix}.same_as_permanent" => ['nullable', 'boolean'],
        ];

        return array_merge([
            'step' => ['required', 'integer', 'min:1', 'max:10'],
            'language' => ['nullable', 'in:en,te,hi'],
            'assisted_mode' => ['nullable', 'boolean'],
            'kyc_route' => ['nullable', 'in:aadhaar_otp,digilocker,ckyc,bank_kyc,manual_upload'],
            'mark_complete' => ['nullable', 'boolean'],
            'client_revision' => ['nullable', 'integer', 'min:1'],
            'same_as_permanent' => ['nullable', 'boolean'],
            'consent_granted' => ['nullable', 'boolean'],
            'consent_purpose' => ['nullable', 'string', 'max:80', 'regex:/^[a-z0-9_]+$/'],
            'esign_completed' => ['nullable', 'boolean'],

            'profile' => ['nullable', 'array'],
            'profile.full_name' => ['nullable', 'string', 'min:2', 'max:150', 'regex:' . self::NAME_REGEX],
            'profile.dob' => ['nullable', 'date_format:Y-m-d', 'before:today', 'after:1900-01-01'],
            'profile.gender' => ['nullable', 'in:Female,Male,Other'],
            'profile.nationality' => ['nullable', 'string', 'max:60'],
            'profile.place_of_birth' => ['nullable', 'string', 'max:120'],
            'profile.marital_status' => ['nullable', 'in:Single,Married,Other'],
            'profile.occupation' => ['nullable', 'string', 'max:80'],
            'profile.income_range' => ['nullable', 'string', 'max:20'],
            'profile.mobile' => ['nullable', 'regex:' . self::MOBILE_REGEX],
            'profile.email' => ['nullable', 'email', 'max:150'],
            'profile.pan_reference' => ['nullable', 'regex:' . self::PAN_REGEX],
            'profile.pep_declaration' => ['nullable', 'boolean'],
            'profile.tax_resident_india_only' => ['nullable', 'boolean'],
            'profile.fatca_declared' => ['nullable', 'boolean'],
            'profile.ckyc_consent' => ['nullable', 'boolean'],

            'bank' => ['nullable', 'array'],
            'bank.bank_name' => ['nullable', 'string', 'max:120'],
            'bank.branch_name' => ['nullable', 'string', 'max:120'],
            'bank.account_holder_name' => ['nullable', 'string', 'max:150', 'regex:' . self::NAME_REGEX],
            'bank.ifsc_code' => ['nullable', 'regex:' . self::IFSC_REGEX],
            'bank.account_number' => ['nullable', 'regex:/^[0-9]{6,24}$/'],

            'nominee' => ['nullable', 'array'],
            'nominee.full_name' => ['nullable', 'string', 'max:150', 'regex:' . self::NAME_REGEX],
            'nominee.relationship' => ['nullable', 'string', 'max:40'],
            'nominee.dob' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today', 'after:1900-01-01'],
            'nominee.share_percentage' => ['nullable', 'integer', 'min:1', 'max:100'],

            'guardian' => ['nullable', 'array'],
            'guardian.full_name' => ['nullable', 'string', 'max:150', 'regex:' . self::NAME_REGEX],
            'guardian.relationship' => ['nullable', 'string', 'max:40'],
            'guardian.dob' => ['nullable', 'date_format:Y-m-d', 'before:today', 'after:1900-01-01'],
            'guardian.address' => ['nullable', 'string', 'max:300'],
            'guardian.mobile' => ['nullable', 'regex:' . self::MOBILE_REGEX],

            'pension' => ['nullable', 'array'],
            'pension.tier_i_enabled' => ['nullable', 'boolean'],
            'pension.tier_ii_enabled' => ['nullable', 'boolean'],
            'pension.fund_manager_code' => ['nullable', 'in:' . implode(',', array_keys(config('pensionsetu.fund_managers', [])))],
            'pension.fund_manager_name' => ['nullable', 'string', 'max:150'],
            'pension.investment_choice' => ['nullable', 'in:auto,active'],
            'pension.lifecycle_fund' => ['nullable', 'in:' . implode(',', array_keys(config('pensionsetu.lifecycle_funds', [])))],
            'pension.equity_pct' => ['nullable', 'integer', 'min:0', 'max:100'],
            'pension.corp_bond_pct' => ['nullable', 'integer', 'min:0', 'max:100'],
            'pension.gov_bond_pct' => ['nullable', 'integer', 'min:0', 'max:100'],
            'pension.alt_assets_pct' => ['nullable', 'integer', 'min:0', 'max:100'],
            'pension.contribution_amount' => ['nullable', 'numeric', 'min:' . (int) config('pensionsetu.min_contribution', 500), 'max:10000000'],
            'pension.contribution_frequency' => ['nullable', 'in:monthly,quarterly,annual,one_time'],
            'pension.tax_residency_declared' => ['nullable', 'boolean'],
            'pension.illustrative_disclaimer_accepted' => ['nullable', 'boolean'],
        ], $address('permanent_address'), $address('correspondence_address'));
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                $g = $this->input('guardian');
                if (is_array($g) && !empty($g['dob'])) {
                    try {
                        if (\Carbon\Carbon::parse($g['dob'])->age < 18) {
                            $validator->errors()->add('guardian.dob', 'Guardian must be an adult (18 years or older).');
                        }
                    } catch (\Throwable) {
                        // date_format rule already reports malformed dates
                    }
                }
            },
        ];
    }

    public function messages(): array
    {
        return [
            '*.pin_code.regex' => 'PIN code must be a valid 6-digit Indian PIN.',
            'bank.ifsc_code.regex' => 'IFSC must be 11 characters: 4 letters, 0, then 6 letters/digits.',
            'bank.account_number.regex' => 'Account number must be 6–24 digits.',
            'profile.pan_reference.regex' => 'Enter a valid individual PAN (e.g. ABCPE1234F).',
            'profile.mobile.regex' => 'Enter a valid 10-digit Indian mobile number.',
            'guardian.mobile.regex' => 'Enter a valid 10-digit Indian mobile number.',
            'profile.dob.before' => 'Date of birth must be in the past.',
        ];
    }
}
