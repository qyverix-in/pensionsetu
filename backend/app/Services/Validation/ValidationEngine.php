<?php

namespace App\Services\Validation;

use App\Models\Application;
use App\Services\Providers\MockBankVerificationProvider;
use Carbon\Carbon;

class ValidationEngine
{
    public const MIN_AGE = 18;
    public const MAX_AGE = 85;
    public const OCR_CONFIDENCE_THRESHOLD = 75;

    /**
     * Evaluate a full Eloquent Application, persist validation_results, and update readiness_score.
     */
    public function evaluateAndPersist(Application $app): array
    {
        $app->load([
            'profile', 'addresses', 'identityVerifications', 'documents.extraction',
            'bankDetail', 'nominees.guardian', 'pensionPreference', 'consents',
        ]);

        $results = $this->evaluateApplicationData($app);
        $readiness = $this->calculateReadiness($app, $results);

        $app->validationResults()->delete();
        foreach ($results as $row) {
            $app->validationResults()->create($row);
        }

        $app->update([
            'readiness_score' => $readiness['score'],
            'readiness_breakdown' => $readiness['breakdown'],
        ]);

        return [
            'results' => $results,
            'readiness' => $readiness,
        ];
    }

    /**
     * Core rules evaluator — returns structured validation result arrays.
     */
    public function evaluateApplicationData(Application $app): array
    {
        $out = [];
        $profile = $app->profile;
        $permAddr = $app->addresses->firstWhere('type', 'permanent');
        $bank = $app->bankDetail;
        $nominee = $app->nominees->first();
        $pref = $app->pensionPreference;
        $latestKyc = $app->identityVerifications->firstWhere('status', 'verified');
        $idDoc = $app->documents->firstWhere('doc_type', 'identity_proof');
        $idExtraction = $idDoc?->extraction;

        // 1. Core Required Personal Fields
        $this->checkRequired(
            $out,
            'REQ_FULL_NAME', 'required', 'profile.full_name', 3,
            !empty(trim((string) $profile?->full_name)),
            'Applicant full name is required.',
            'దరఖాస్తుదారు పూర్తి పేరు తప్పనిసరి.',
            'आवेदक का पूरा नाम अनिवार्य है।',
            'Enter your name matching your sample identity document.',
            'మీ నమూనా ఐడీలోని పేరును నమోదు చేయండి.',
            'अपने नमूना आईडी के अनुसार पूरा नाम दर्ज करें।',
        );

        $this->checkRequired(
            $out,
            'REQ_DOB', 'required', 'profile.dob', 3,
            !empty($profile?->dob),
            'Applicant date of birth is required.',
            'దరఖాస్తుదారు పుట్టిన తేదీ తప్పనిసరి.',
            'आवेदक की जन्म तिथि अनिवार्य है।',
            'Provide your date of birth in YYYY-MM-DD format.',
            'మీ పుట్టిన తేదీని నమోదు చేయండి.',
            'अपनी जन्म तिथि दर्ज करें।',
        );

        $this->checkRequired(
            $out,
            'REQ_GENDER', 'required', 'profile.gender', 3,
            !empty($profile?->gender),
            'Gender selection is required.',
            'లింగం ఎంపిక తప్పనిసరి.',
            'लिंग चयन अनिवार्य है।',
            'Select your gender in Personal Information.',
            'వ్యక్తిగత వివరాలలో లింగాన్ని ఎంచుకోండి.',
            'व्यक्तिगत विवरण में लिंग चुनें।',
        );

        // 2. Date of Birth validity (age 18..85)
        if ($profile?->dob) {
            $dob = Carbon::parse($profile->dob);
            $age = $dob->age;
            if ($dob->isFuture() || $age < self::MIN_AGE || $age > self::MAX_AGE) {
                $out[] = $this->issue(
                    'FMT_INVALID_DOB', 'format', 'profile.dob', 3, 'correction_required',
                    "Date of birth indicates age {$age}, outside illustrative enrollment range (18–85).",
                    "పుట్టిన తేదీ ప్రకారం వయస్సు {$age}. ఇది నమోదు పరిధి (18–85) వెలుపల ఉంది.",
                    "जन्म तिथि के अनुसार आयु {$age} वर्ष है, जो नामांकन सीमा (18–85) से बाहर है।",
                    'Check the birth year entered in Step 3.',
                    'దశ 3 లో పుట్టిన సంవత్సరాన్ని సరిచూసుకోండి.',
                    'चरण 3 में दर्ज जन्म वर्ष जाँचें।',
                    'Age 18–85',
                    (string) $dob->format('Y-m-d'),
                );
            } else {
                $out[] = $this->passed('FMT_INVALID_DOB', 'format', 'profile.dob', 3, 'Applicant date of birth is valid.');
            }
        }

        // 3. Permanent Address & PIN
        $hasAddr = !empty($permAddr?->line1) && !empty($permAddr?->city) && !empty($permAddr?->state);
        $this->checkRequired(
            $out,
            'REQ_ADDRESS', 'required', 'address.permanent.line1', 4,
            $hasAddr,
            'Complete permanent address (line, city, state) is required.',
            'పూర్తి శాశ్వత చిరునామా తప్పనిసరి.',
            'पूर्ण स्थायी पता अनिवार्य है।',
            'Complete address line, city, district, and state in Step 4.',
            'దశ 4 లో పూర్తి చిరునామాను నమోదు చేయండి.',
            'चरण 4 में पूरा पता भरें।',
        );

        if (!empty($permAddr?->pin_code)) {
            $pinOk = (bool) preg_match('/^[1-9]\d{5}$/', $permAddr->pin_code);
            if (!$pinOk) {
                $out[] = $this->issue(
                    'FMT_INVALID_PIN', 'format', 'address.permanent.pin_code', 4, 'correction_required',
                    'PIN code must be a valid 6-digit Indian postal code.',
                    'పిన్ కోడ్ 6 అంకెల సంఖ్యగా ఉండాలి.',
                    'पिन कोड 6 अंकों की मान्य संख्या होनी चाहिए।',
                    'Enter a 6-digit PIN code without spaces.',
                    '6 అంకెల పిన్ కోడ్ నమోదు చేయండి.',
                    'बिना स्थान के 6 अंकों का पिन कोड दर्ज करें।',
                    '6 digits',
                    $permAddr->pin_code,
                );
            } else {
                $out[] = $this->passed('FMT_INVALID_PIN', 'format', 'address.permanent.pin_code', 4, 'PIN code format is valid.');
            }
        }

        // 4. Dynamic Required Documents by KYC route
        $requiredDocs = $app->requiredDocuments();
        $uploadedTypes = $app->documents->pluck('doc_type')->unique()->all();
        $missingDocs = array_values(array_diff($requiredDocs, $uploadedTypes));
        if (!empty($missingDocs)) {
            $label = implode(', ', array_map(fn ($d) => str_replace('_', ' ', $d), $missingDocs));
            $out[] = $this->issue(
                'DOC_MISSING_REQUIRED', 'documents', 'documents', 5, 'correction_required',
                "Required sample document(s) pending for selected KYC route: {$label}.",
                "ఎంచుకున్న KYC మార్గానికి ఈ నమూనా డాక్యుమెంట్లు అవసరం: {$label}.",
                "चुने गए KYC मार्ग के लिए आवश्यक नमूना दस्तावेज़ लंबित हैं: {$label}.",
                'Upload fictional specimen documents in Step 5.',
                'దశ 5 లో కల్పిత నమూనా డాక్యుమెంట్లను అప్‌లోడ్ చేయండి.',
                'चरण 5 में काल्पनिक नमूना दस्तावेज़ अपलोड करें।',
                implode(', ', $requiredDocs),
                'Missing: ' . $label,
            );
        } else {
            $out[] = $this->passed('DOC_MISSING_REQUIRED', 'documents', 'documents', 5, 'All required route-specific sample documents are uploaded.');
        }

        // 5. Document Quality Checks (blur, glare, brightness, incomplete)
        foreach ($app->documents as $doc) {
            if ($doc->is_blurry || $doc->is_glared || $doc->is_low_brightness || $doc->is_incomplete) {
                $issues = array_filter([
                    $doc->is_blurry ? 'blurry' : null,
                    $doc->is_glared ? 'glare detected' : null,
                    $doc->is_low_brightness ? 'low lighting' : null,
                    $doc->is_incomplete ? 'incomplete/cropped edges' : null,
                ]);
                $summary = implode(', ', $issues);
                $out[] = $this->issue(
                    'DOC_QUALITY_ISSUE', 'document_quality', "documents.{$doc->doc_type}", 5, 'correction_required',
                    "Sample {$doc->doc_type} has quality issues: {$summary}.",
                    "నమూనా డాక్యుమెంట్‌లో నాణ్యత లోపాలు ఉన్నాయి: {$summary}.",
                    "नमूना दस्तावेज़ में गुणवत्ता समस्याएँ मिलीं: {$summary}.",
                    'Rescan in even lighting with all four corners visible, or request human review.',
                    'మంచి వెలుతురులో నాలుగు మూలలు కనిపించేలా మళ్ళీ స్కాన్ చేయండి.',
                    'अच्छी रोशनी में चारों कोनों को दिखाते हुए पुनः स्कैन करें।',
                    'Clear, full-frame scan',
                    $summary,
                );
            }
        }

        // 6. OCR Confidence Check
        if ($idExtraction && $idExtraction->overall_confidence < self::OCR_CONFIDENCE_THRESHOLD) {
            $out[] = $this->issue(
                'DOC_LOW_CONFIDENCE', 'ocr', 'documents.identity_proof', 5, 'human_review_required',
                "Sample ID OCR confidence is low ({$idExtraction->overall_confidence}%). Verify extracted values manually.",
                "నమూనా ఐడీ OCR విశ్వసనీయత తక్కువగా ఉంది ({$idExtraction->overall_confidence}%). దయచేసి మాన్యువల్‌గా సరిచూడండి.",
                "नमूना आईडी OCR विश्वसनीयता कम है ({$idExtraction->overall_confidence}%)। कृपया मैन्युअल रूप से जाँचें।",
                'Upload a sharper specimen or request officer review. Do not rely solely on low-confidence OCR.',
                'స్పష్టమైన చిత్రాన్ని అప్‌లోడ్ చేయండి లేదా అధికారి సమీక్ష కోరండి.',
                'स्पष्ट छवि अपलोड करें या अधिकारी समीक्षा का अनुरोध करें।',
                ">= " . self::OCR_CONFIDENCE_THRESHOLD . "%",
                $idExtraction->overall_confidence . '%',
            );
        } elseif ($idExtraction) {
            $out[] = $this->passed('DOC_LOW_CONFIDENCE', 'ocr', 'documents.identity_proof', 5, "Sample ID OCR confidence ({$idExtraction->overall_confidence}%) passed threshold.");
        }

        // 7. Cross-Document DOB Check (prefers OCR doc DOB, falls back to verified mock KYC DOB)
        $referenceDob = $idExtraction?->extracted_fields['dob']
            ?? ($latestKyc?->fetched_summary['dob'] ?? null);
        $formDob = $profile?->dob?->format('Y-m-d');

        if ($formDob && $referenceDob) {
            $refNorm = Carbon::parse($referenceDob)->format('Y-m-d');
            if ($formDob !== $refNorm) {
                // Exact requested EN/TE/HI wording!
                $out[] = $this->issue(
                    'MATCH_DOB_DOC', 'cross_document', 'profile.dob', 3, 'correction_required',
                    'The birth year on your form differs from your ID. Please check it before continuing.',
                    'మీ పుట్టిన సంవత్సరం సరిపోలడం లేదు. దయచేసి ఫారమ్‌లో సరిచూసుకోండి.',
                    'आपकी जन्म तिथि आपके पहचान पत्र से मेल नहीं खाती। कृपया आगे बढ़ने से पहले फ़ॉर्म में इसकी जाँच करें।',
                    'Update Date of Birth in Step 3, replace the sample ID if incorrect, or request human officer review.',
                    'దశ 3 లో పుట్టిన తేదీని సవరించండి, లేదా తగిన నమూనా ఐడీని అప్‌లోడ్ చేయండి, లేదా అధికారి సమీక్ష కోరండి.',
                    'चरण 3 में जन्म तिथि सुधारें, नमूना आईडी बदलें, या अधिकारी समीक्षा का अनुरोध करें।',
                    $refNorm,
                    $formDob,
                );
            } else {
                $out[] = $this->passed('MATCH_DOB_DOC', 'cross_document', 'profile.dob', 3, 'Date of birth matches the reference document.');
            }
        }

        // 8. Cross-Document Name Check (conservative fuzzy match — NEVER auto-rejects!)
        $referenceName = $idExtraction?->extracted_fields['full_name']
            ?? ($latestKyc?->fetched_summary['full_name'] ?? null);
        if (!empty($profile?->full_name) && !empty($referenceName)) {
            $score = MockBankVerificationProvider::nameSimilarityPercent($profile->full_name, $referenceName);
            if ($score < 72) {
                $out[] = $this->issue(
                    'MATCH_NAME_DOC', 'cross_document', 'profile.full_name', 3, 'human_review_required',
                    "Entered name differs noticeably from the sample ID ({$score}% similarity). Human review advised.",
                    "నమోదు చేసిన పేరు నమూనా ఐడీతో భిన్నంగా ఉంది ({$score}% సరిపోలిక). అధికారి సమీక్ష సూచించబడుతోంది.",
                    "दर्ज नाम नमूना आईडी से काफी भिन्न है ({$score}% मिलान)। मानव समीक्षा की सलाह दी जाती है।",
                    'Confirm spelling or request verification officer review.',
                    'పేరు స్పెల్లింగ్ సరిచూసుకోండి లేదా అధికారి సమీక్ష కోరండి.',
                    'वर्तनी की पुष्टि करें या अधिकारी समीक्षा का अनुरोध करें।',
                    $referenceName,
                    $profile->full_name,
                );
            } elseif ($score < 90) {
                $out[] = $this->issue(
                    'MATCH_NAME_DOC', 'cross_document', 'profile.full_name', 3, 'warning',
                    "Minor spelling variation between form name and sample ID ({$score}% similarity).",
                    "ఫారమ్ పేరు మరియు నమూనా ఐడీ మధ్య చిన్న స్పెల్లింగ్ తేడా ఉంది ({$score}% సరిపోలిక).",
                    "फ़ॉर्म नाम और नमूना आईडी के बीच मामूली अंतर है ({$score}% मिलान)।",
                    'Review spelling before submission; minor variations will not auto-reject.',
                    'సమర్పించే ముందు స్పెల్లింగ్ సరిచూసుకోండి.',
                    'जमा करने से पहले वर्तनी जाँचें।',
                    $referenceName,
                    $profile->full_name,
                );
            } else {
                $out[] = $this->passed('MATCH_NAME_DOC', 'cross_document', 'profile.full_name', 3, "Applicant name matches sample ID ({$score}%).");
            }
        }

        // 9. Address PIN cross-check
        $refPin = $idExtraction?->extracted_fields['pin_code']
            ?? ($latestKyc?->fetched_summary['pin_code'] ?? null);
        if (!empty($permAddr?->pin_code) && !empty($refPin) && $permAddr->pin_code !== $refPin) {
            $out[] = $this->issue(
                'MATCH_ADDRESS_DOC', 'cross_document', 'address.permanent.pin_code', 4, 'warning',
                "Entered PIN code ({$permAddr->pin_code}) differs from document PIN ({$refPin}).",
                "నమోదు చేసిన పిన్ కోడ్ ({$permAddr->pin_code}) డాక్యుమెంట్ పిన్ ({$refPin}) తో సరిపోలడం లేదు.",
                "दर्ज पिन कोड ({$permAddr->pin_code}) दस्तावेज़ पिन ({$refPin}) से भिन्न है।",
                'Confirm whether correspondence address differs or update Step 4.',
                'దశ 4 లో చిరునామాను సరిచూసుకోండి.',
                'चरण 4 में पता जाँचें।',
                $refPin,
                $permAddr->pin_code,
            );
        }

        // 10. Bank Holder Name & IFSC
        if ($bank) {
            if (!empty($bank->ifsc_code) && !preg_match('/^[A-Z]{4}0[A-Z0-9]{6}$/i', $bank->ifsc_code)) {
                $out[] = $this->issue(
                    'FMT_INVALID_IFSC', 'bank', 'bank.ifsc_code', 6, 'correction_required',
                    'IFSC code format is invalid. Use 11-character format such as DEMO0001024.',
                    'IFSC కోడ్ ఫార్మాట్ తప్పుగా ఉంది (ఉదా: DEMO0001024).',
                    'IFSC कोड प्रारूप अमान्य है (उदाहरण: DEMO0001024)।',
                    'Verify the 11-character demo IFSC in Step 6.',
                    'దశ 6 లో IFSC కోడ్‌ను సరిచూసుకోండి.',
                    'चरण 6 में IFSC कोड जाँचें।',
                    'AAAA0XXXXXX',
                    $bank->ifsc_code,
                );
            }
            if (!empty($bank->account_holder_name) && !empty($profile?->full_name)) {
                $bankMatch = MockBankVerificationProvider::nameSimilarityPercent($bank->account_holder_name, $profile->full_name);
                if ($bankMatch < 75) {
                    $out[] = $this->issue(
                        'MATCH_BANK_HOLDER', 'bank', 'bank.account_holder_name', 6, 'human_review_required',
                        "Bank account holder name differs from applicant name ({$bankMatch}% similarity).",
                        "బ్యాంక్ ఖాతాదారు పేరు దరఖాస్తుదారు పేరుతో సరిపోలడం లేదు ({$bankMatch}%).",
                        "बैंक खाताधारक का नाम आवेदक के नाम से मेल नहीं खाता ({$bankMatch}%)।",
                        'Confirm the account belongs to the applicant or request officer review.',
                        'ఖాతాదారు పేరును సరిచూసుకోండి.',
                        'खाताधारक का नाम जाँचें।',
                        $profile->full_name,
                        $bank->account_holder_name,
                    );
                } else {
                    $out[] = $this->passed('MATCH_BANK_HOLDER', 'bank', 'bank.account_holder_name', 6, "Bank holder name matches applicant ({$bankMatch}%).");
                }
            }
        }

        // 11. Nominee core fields + Minor Guardian requirement
        $hasNominee = $nominee && !empty(trim((string) $nominee->full_name)) && !empty($nominee->relationship) && !empty($nominee->dob);
        $this->checkRequired(
            $out,
            'REQ_NOMINEE', 'nominee', 'nominee.full_name', 7,
            $hasNominee,
            'Nominee name, relationship, and date of birth are required.',
            'నామినీ పేరు, సంబంధం మరియు పుట్టిన తేదీ తప్పనిసరి.',
            'नॉमिनी का नाम, संबंध और जन्म तिथि अनिवार्य है।',
            'Complete nominee details in Step 7.',
            'దశ 7 లో నామినీ వివరాలను పూర్తి చేయండి.',
            'चरण 7 में नॉमिनी विवरण पूरा करें।',
        );

        if ($nominee?->dob) {
            $nomAge = Carbon::parse($nominee->dob)->age;
            if ($nomAge < 18) {
                $g = $nominee->guardian;
                $hasGuardian = $g && !empty(trim((string) $g->full_name)) && !empty($g->relationship) && !empty($g->dob);
                if (!$hasGuardian) {
                    $out[] = $this->issue(
                        'NOMINEE_MINOR_GUARDIAN', 'nominee', 'nominee.guardian.full_name', 7, 'correction_required',
                        "Nominee is a minor (age {$nomAge}). Guardian name, relationship, and date of birth are required.",
                        "నామినీ మైనర్ (వయస్సు {$nomAge}). గార్డియన్ పేరు, సంబంధం మరియు పుట్టిన తేదీ తప్పనిసరి.",
                        "नॉमिनी नाबालिग है (आयु {$nomAge})। अभिभावक का नाम, संबंध और जन्म तिथि अनिवार्य है।",
                        'Add complete guardian details in Step 7 before submitting.',
                        'దశ 7 లో గార్డియన్ వివరాలను తప్పక నమోదు చేయండి.',
                        'चरण 7 में अभिभावक का विवरण दर्ज करें।',
                        'Guardian details required (age < 18)',
                        'Missing guardian info',
                    );
                } else {
                    $out[] = $this->passed('NOMINEE_MINOR_GUARDIAN', 'nominee', 'nominee.guardian.full_name', 7, "Minor nominee (age {$nomAge}) has valid guardian details.");
                }
            }
        }

        // 12. Pension Preference Allocation Total
        if ($pref) {
            if ($pref->investment_choice === 'active') {
                $total = (int) $pref->equity_pct + (int) $pref->corp_bond_pct + (int) $pref->gov_bond_pct + (int) $pref->alt_assets_pct;
                if ($total !== 100) {
                    $out[] = $this->issue(
                        'ALLOC_INVALID_TOTAL', 'pension', 'pension.equity_pct', 8, 'correction_required',
                        "Active choice allocation must equal exactly 100% (currently {$total}%).",
                        "యాక్టివ్ పెట్టుబడి కేటాయింపు సరిగ్గా 100% ఉండాలి (ప్రస్తుతం {$total}%).",
                        "सक्रिय विकल्प आवंटन ठीक 100% होना चाहिए (वर्तमान में {$total}%)।",
                        'Adjust E, C, G, and A percentages in Step 8 to sum to 100%.',
                        'దశ 8 లో శాతాలను 100% అయ్యేలా సరిదిద్దండి.',
                        'चरण 8 में प्रतिशत को 100% करें।',
                        '100%',
                        "{$total}%",
                    );
                } else {
                    $out[] = $this->passed('ALLOC_INVALID_TOTAL', 'pension', 'pension.equity_pct', 8, 'Active asset allocation totals 100%.');
                }
            } else {
                $out[] = $this->passed('ALLOC_INVALID_TOTAL', 'pension', 'pension.investment_choice', 8, 'Auto choice lifecycle allocation selected.');
            }
        }

        // 13. Consent check
        $hasConsent = $app->consents->where('granted', true)->count() > 0;
        if (!$hasConsent) {
            $out[] = $this->issue(
                'CONSENT_MISSING', 'consent', 'consents', 2, 'correction_required',
                'At least one active onboarding consent record is required.',
                'కనీసం ఒక క్రియాశీల సమ్మతి రికార్డు తప్పనిసరి.',
                'कम से कम एक सक्रिय सहमति रिकॉर्ड आवश्यक है।',
                'Review and grant onboarding consent in Step 2 or Step 9.',
                'దశ 2 లేదా దశ 9 లో సమ్మతిని నిర్ధారించండి.',
                'चरण 2 या चरण 9 में सहमति दें।',
                'Granted consent',
                'No active consent',
            );
        } else {
            $out[] = $this->passed('CONSENT_MISSING', 'consent', 'consents', 2, 'Consent recorded and active.');
        }

        // 14. Duplicate active application check (outside isolated demo scenarios)
        if (!$app->is_demo) {
            $dupExists = Application::where('user_id', $app->user_id)
                ->where('id', '!=', $app->id)
                ->whereIn('status', ['submitted', 'under_officer_review', 'demo_registration_completed'])
                ->exists();
            if ($dupExists) {
                $out[] = $this->issue(
                    'DUPLICATE_APPLICATION', 'duplicate', 'application', 9, 'warning',
                    'You already have an active submitted application under this account.',
                    'ఈ ఖాతాలో ఇప్పటికే సమర్పించిన దరఖాస్తు ఉంది.',
                    'इस खाते में पहले से ही एक सक्रिय आवेदन जमा है।',
                    'Check Application Tracking before submitting a duplicate request.',
                    'ట్రాకింగ్ పేజీని తనిఖీ చేయండి.',
                    'ट्रैकिंग पृष्ठ देखें।',
                );
            }
        }

        return $out;
    }

    /**
     * Pure array-based evaluation for the 24 synthetic evaluation benchmark cases.
     * Baseline checks only 5 core required fields.
     * PensionSetu checks baseline + DOB cross-check + minor guardian + uncertain OCR reading.
     */
    public static function evaluateSyntheticBaseline(array $input): array
    {
        $triggered = [];
        $required = [
            'applicant_name' => 'REQ_APPLICANT_NAME',
            'applicant_dob' => 'REQ_APPLICANT_DOB',
            'nominee_name' => 'REQ_NOMINEE_NAME',
            'nominee_relationship' => 'REQ_NOMINEE_RELATIONSHIP',
            'nominee_dob' => 'REQ_NOMINEE_DOB',
        ];
        foreach ($required as $key => $code) {
            if (empty(trim((string) ($input[$key] ?? '')))) {
                $triggered[] = $code;
            }
        }
        return [
            'flagged' => count($triggered) > 0,
            'rules' => $triggered,
            'explanation' => count($triggered) > 0
                ? 'Missing core required field(s): ' . implode(', ', $triggered)
                : 'All 5 core required fields are populated.',
        ];
    }

    public static function evaluateSyntheticPensionSetu(array $input, array $ocr): array
    {
        $base = self::evaluateSyntheticBaseline($input);
        $triggered = $base['rules'];

        // Additional Rule 1: Birth date cross-document comparison (form vs simulated OCR)
        $formDob = trim((string) ($input['applicant_dob'] ?? ''));
        $ocrDob = trim((string) ($ocr['extracted_dob'] ?? ''));
        if ($formDob !== '' && $ocrDob !== '' && $formDob !== $ocrDob) {
            $triggered[] = 'MATCH_DOB_DOC';
        }

        // Additional Rule 2: Minor nominee guardian requirement
        $nomDob = trim((string) ($input['nominee_dob'] ?? ''));
        if ($nomDob !== '') {
            try {
                // Anchor deterministically to 2026-12-22 for reproducible evaluation across dates
                $age = Carbon::parse($nomDob)->diffInYears(Carbon::create(2026, 12, 22));
                if ($age < 18) {
                    $gName = trim((string) ($input['guardian_name'] ?? ''));
                    $gRel = trim((string) ($input['guardian_relationship'] ?? ''));
                    $gDob = trim((string) ($input['guardian_dob'] ?? ''));
                    if ($gName === '' || $gRel === '' || $gDob === '') {
                        $triggered[] = 'NOMINEE_MINOR_GUARDIAN';
                    }
                }
            } catch (\Throwable) {
                $triggered[] = 'FMT_INVALID_NOMINEE_DOB';
            }
        }

        // Additional Rule 3: Uncertain simulated document reading (confidence < 75%)
        $conf = $ocr['ocr_confidence'] ?? null;
        if ($conf !== null && (int) $conf < self::OCR_CONFIDENCE_THRESHOLD) {
            $triggered[] = 'DOC_LOW_CONFIDENCE';
        }

        return [
            'flagged' => count($triggered) > 0,
            'rules' => $triggered,
            'explanation' => count($triggered) > 0
                ? 'Flagged by rule(s): ' . implode(', ', $triggered)
                : 'Passed all 5-field baseline, DOB cross-check, minor guardian, and OCR confidence rules.',
        ];
    }

    public function calculateReadiness(Application $app, array $results): array
    {
        $items = [
            [
                'key' => 'kyc_consent',
                'label' => 'KYC Route & Consent',
                'points' => 15,
                'complete' => !empty($app->kyc_route) && $app->consents->where('granted', true)->count() > 0,
            ],
            [
                'key' => 'personal',
                'label' => 'Personal Information',
                'points' => 15,
                'complete' => !empty($app->profile?->full_name) && !empty($app->profile?->dob) && !empty($app->profile?->gender),
            ],
            [
                'key' => 'address',
                'label' => 'Address & PIN Code',
                'points' => 10,
                'complete' => $app->addresses->where('type', 'permanent')->filter(fn ($a) => !empty($a->line1) && !empty($a->pin_code))->count() > 0,
            ],
            [
                'key' => 'documents',
                'label' => 'Required Sample Documents',
                'points' => 15,
                'complete' => empty(array_diff($app->requiredDocuments(), $app->documents->pluck('doc_type')->unique()->all()))
                    && !$app->documents->contains(fn ($d) => $d->is_blurry || $d->is_glared || $d->is_low_brightness || $d->is_incomplete),
            ],
            [
                'key' => 'cross_checks',
                'label' => 'Cross-Document Checks',
                'points' => 15,
                'complete' => !collect($results)->contains(fn ($r) => in_array($r['rule_code'], ['MATCH_DOB_DOC', 'MATCH_NAME_DOC', 'DOC_LOW_CONFIDENCE'], true) && in_array($r['severity'], ['correction_required', 'human_review_required'], true)),
            ],
            [
                'key' => 'bank',
                'label' => 'Bank Details & IFSC Match',
                'points' => 10,
                'complete' => !empty($app->bankDetail?->ifsc_code) && !empty($app->bankDetail?->account_masked),
            ],
            [
                'key' => 'nominee',
                'label' => 'Nominee & Guardian Rules',
                'points' => 10,
                'complete' => $app->nominees->count() > 0
                    && !collect($results)->contains(fn ($r) => in_array($r['rule_code'], ['REQ_NOMINEE', 'NOMINEE_MINOR_GUARDIAN'], true) && $r['severity'] === 'correction_required'),
            ],
            [
                'key' => 'pension',
                'label' => 'Pension Preferences (100% Alloc)',
                'points' => 10,
                'complete' => $app->pensionPreference !== null
                    && !collect($results)->contains(fn ($r) => $r['rule_code'] === 'ALLOC_INVALID_TOTAL' && $r['severity'] === 'correction_required'),
            ],
        ];

        $earned = 0;
        $possible = 0;
        foreach ($items as &$item) {
            $item['earned'] = $item['complete'] ? $item['points'] : 0;
            $earned += $item['earned'];
            $possible += $item['points'];
        }

        return [
            'score' => $possible > 0 ? (int) round(($earned / $possible) * 100) : 0,
            'breakdown' => [
                'earned' => $earned,
                'possible' => $possible,
                'note' => 'Completeness indicator only — never a probability of government approval.',
                'items' => $items,
            ],
        ];
    }

    private function checkRequired(
        array &$out,
        string $ruleCode,
        string $category,
        string $fieldPath,
        int $step,
        bool $ok,
        string $en,
        string $te,
        string $hi,
        string $hintEn,
        string $hintTe,
        string $hintHi,
    ): void {
        if ($ok) {
            $passedLabel = str_replace(' is required.', ' provided.', $en);
            $out[] = $this->passed($ruleCode, $category, $fieldPath, $step, $passedLabel);
        } else {
            $out[] = $this->issue(
                $ruleCode, $category, $fieldPath, $step, 'correction_required',
                $en, $te, $hi, $hintEn, $hintTe, $hintHi,
            );
        }
    }

    private function passed(string $code, string $cat, string $field, int $step, string $msg): array
    {
        return [
            'rule_code' => $code,
            'category' => $cat,
            'field_path' => $field,
            'step_number' => $step,
            'severity' => 'passed',
            'status' => 'resolved',
            'message_en' => $msg,
            'message_te' => $msg,
            'message_hi' => $msg,
        ];
    }

    private function issue(
        string $code,
        string $cat,
        string $field,
        int $step,
        string $severity,
        string $en,
        string $te,
        string $hi,
        string $hintEn = '',
        string $hintTe = '',
        string $hintHi = '',
        ?string $expected = null,
        ?string $actual = null,
    ): array {
        return [
            'rule_code' => $code,
            'category' => $cat,
            'field_path' => $field,
            'step_number' => $step,
            'severity' => $severity,
            'status' => 'open',
            'message_en' => $en,
            'message_te' => $te,
            'message_hi' => $hi,
            'suggestion_en' => $hintEn ?: null,
            'suggestion_te' => $hintTe ?: null,
            'suggestion_hi' => $hintHi ?: null,
            'expected_value' => $expected,
            'actual_value' => $actual,
        ];
    }
}
