<?php

namespace Tests\Unit;

use App\Services\Providers\MockBankVerificationProvider;
use App\Services\Security\AuditLogger;
use App\Services\Security\PiiMasker;
use App\Services\Validation\ValidationEngine;
use PHPUnit\Framework\TestCase;

class ValidationEngineTest extends TestCase
{
    public function test_baseline_checks_only_five_core_fields(): void
    {
        $missing = ValidationEngine::evaluateSyntheticBaseline([
            'applicant_name' => 'Lakshmi',
            'applicant_dob' => '',
            'nominee_name' => 'Kavya',
            'nominee_relationship' => 'Daughter',
            'nominee_dob' => '2014-05-10',
        ]);
        $this->assertTrue($missing['flagged']);
        $this->assertContains('REQ_APPLICANT_DOB', $missing['rules']);

        // Baseline misses DOB mismatch and missing minor guardian!
        $blindSpot = ValidationEngine::evaluateSyntheticBaseline([
            'applicant_name' => 'Lakshmi',
            'applicant_dob' => '1986-08-15',
            'nominee_name' => 'Kavya',
            'nominee_relationship' => 'Daughter',
            'nominee_dob' => '2016-05-10',
        ]);
        $this->assertFalse($blindSpot['flagged']);
    }

    public function test_pensionsetu_detects_dob_mismatch_missing_guardian_and_low_confidence(): void
    {
        $dobMismatch = ValidationEngine::evaluateSyntheticPensionSetu(
            [
                'applicant_name' => 'Lakshmi',
                'applicant_dob' => '1986-08-15',
                'nominee_name' => 'Suresh',
                'nominee_relationship' => 'Spouse',
                'nominee_dob' => '1982-03-19',
            ],
            ['extracted_dob' => '1985-08-15', 'ocr_confidence' => 93]
        );
        $this->assertTrue($dobMismatch['flagged']);
        $this->assertContains('MATCH_DOB_DOC', $dobMismatch['rules']);

        $minorNoGuard = ValidationEngine::evaluateSyntheticPensionSetu(
            [
                'applicant_name' => 'Ravi',
                'applicant_dob' => '1990-04-22',
                'nominee_name' => 'Aarav',
                'nominee_relationship' => 'Son',
                'nominee_dob' => '2016-09-12',
            ],
            ['extracted_dob' => '1990-04-22', 'ocr_confidence' => 92]
        );
        $this->assertTrue($minorNoGuard['flagged']);
        $this->assertContains('NOMINEE_MINOR_GUARDIAN', $minorNoGuard['rules']);

        $lowOcr = ValidationEngine::evaluateSyntheticPensionSetu(
            [
                'applicant_name' => 'Meera',
                'applicant_dob' => '1991-09-09',
                'nominee_name' => 'Rani',
                'nominee_relationship' => 'Mother',
                'nominee_dob' => '1965-05-05',
            ],
            ['extracted_dob' => '1991-09-09', 'ocr_confidence' => 48]
        );
        $this->assertTrue($lowOcr['flagged']);
        $this->assertContains('DOC_LOW_CONFIDENCE', $lowOcr['rules']);
    }

    public function test_pii_masking_and_audit_redaction(): void
    {
        $this->assertSame('XXXXXX4821', PiiMasker::maskMobile('9876544821'));
        $this->assertSame('XXXX XXXX 4821', PiiMasker::maskAccount('000011114821'));
        $this->assertGreaterThanOrEqual(80, MockBankVerificationProvider::nameSimilarityPercent('Mrs. Lakshmi Narayanan', 'lakshmi narayanan'));

        $redacted = AuditLogger::redact([
            'action' => 'login',
            'password' => 'secret123',
            'otp_code' => '123456',
            'account_number' => '123456789012',
            'nested' => ['raw_text' => 'sensitive ocr text', 'step' => 5],
        ]);
        $this->assertSame('[REDACTED]', $redacted['password']);
        $this->assertSame('[REDACTED]', $redacted['otp_code']);
        $this->assertSame('[REDACTED]', $redacted['account_number']);
        $this->assertSame('[REDACTED]', $redacted['nested']['raw_text']);
        $this->assertSame(5, $redacted['nested']['step']);
    }
}
