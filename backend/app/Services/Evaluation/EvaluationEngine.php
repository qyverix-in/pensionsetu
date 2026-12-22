<?php

namespace App\Services\Evaluation;

use App\Models\EvaluationCase;
use App\Models\EvaluationResult;
use App\Models\EvaluationRun;
use App\Models\User;
use App\Services\Validation\ValidationEngine;

class EvaluationEngine
{
    public function run(?User $actor = null): EvaluationRun
    {
        $cases = EvaluationCase::orderBy('case_code')->get();

        $baselineCounts = ['tp' => 0, 'fp' => 0, 'tn' => 0, 'fn' => 0];
        $psCounts = ['tp' => 0, 'fp' => 0, 'tn' => 0, 'fn' => 0];
        $baselineCat = [];
        $psCat = [];
        $rows = [];

        foreach ($cases as $case) {
            $expected = (bool) $case->expected_has_issue;
            $cat = $case->category;

            $baselineCat[$cat] ??= ['total' => 0, 'flagged' => 0, 'passed' => 0];
            $psCat[$cat] ??= ['total' => 0, 'flagged' => 0, 'passed' => 0];
            $baselineCat[$cat]['total']++;
            $psCat[$cat]['total']++;

            // Engine 1: 5-field baseline
            $bRes = ValidationEngine::evaluateSyntheticBaseline($case->input_payload);
            $bOutcome = $this->outcome($expected, $bRes['flagged']);
            $baselineCounts[$bOutcome]++;
            $baselineCat[$cat][$bRes['flagged'] ? 'flagged' : 'passed']++;

            // Engine 2: PensionSetu rules
            $pRes = ValidationEngine::evaluateSyntheticPensionSetu(
                $case->input_payload,
                $case->simulated_ocr_payload,
            );
            $pOutcome = $this->outcome($expected, $pRes['flagged']);
            $psCounts[$pOutcome]++;
            $psCat[$cat][$pRes['flagged'] ? 'flagged' : 'passed']++;

            $rows[] = [
                'evaluation_case_id' => $case->id,
                'engine_name' => 'baseline',
                'predicted_has_issue' => $bRes['flagged'],
                'triggered_rules' => $bRes['rules'],
                'outcome' => $bOutcome,
                'explanation' => $bRes['explanation'],
            ];
            $rows[] = [
                'evaluation_case_id' => $case->id,
                'engine_name' => 'pensionsetu',
                'predicted_has_issue' => $pRes['flagged'],
                'triggered_rules' => $pRes['rules'],
                'outcome' => $pOutcome,
                'explanation' => $pRes['explanation'],
            ];
        }

        $baselineMetrics = $this->metrics($baselineCounts, $baselineCat);
        $psMetrics = $this->metrics($psCounts, $psCat);

        $run = EvaluationRun::create([
            'run_by_user_id' => $actor?->id,
            'dataset_version' => config('pensionsetu.dataset_version', 'ps-eval-v1.0-24cases'),
            'total_cases' => $cases->count(),
            'baseline_metrics' => $baselineMetrics,
            'pensionsetu_metrics' => $psMetrics,
            'notes' => 'Synthetic rule-engine evaluation executed live against 24 database-stored fixtures with simulated OCR readings. Does not represent measured real-world OCR accuracy or production KYC effectiveness.',
            'ran_at' => now(),
        ]);

        foreach ($rows as $r) {
            $r['evaluation_run_id'] = $run->id;
            EvaluationResult::create($r);
        }

        return $run;
    }

    public function formatRun(EvaluationRun $run): array
    {
        $run->load('results.evaluationCase');
        $grouped = [];

        foreach ($run->results as $res) {
            $c = $res->evaluationCase;
            $code = $c->case_code;
            $grouped[$code] ??= [
                'case_code' => $code,
                'category' => $c->category,
                'title' => $c->title,
                'description' => $c->description,
                'expected_has_issue' => (bool) $c->expected_has_issue,
                'expected_issue_type' => $c->expected_issue_type,
                'is_known_limitation' => (bool) $c->is_known_limitation,
            ];
            $grouped[$code][$res->engine_name] = [
                'predicted_has_issue' => (bool) $res->predicted_has_issue,
                'outcome' => $res->outcome,
                'triggered_rules' => $res->triggered_rules ?? [],
                'explanation' => $res->explanation,
            ];
        }

        ksort($grouped);

        return [
            'run' => [
                'uuid' => $run->uuid,
                'dataset_version' => $run->dataset_version,
                'total_cases' => $run->total_cases,
                'baseline_metrics' => $run->baseline_metrics,
                'pensionsetu_metrics' => $run->pensionsetu_metrics,
                'notes' => $run->notes,
                'ran_at' => $run->ran_at?->toIso8601String(),
            ],
            'cases' => array_values($grouped),
        ];
    }

    private function outcome(bool $expected, bool $predicted): string
    {
        if ($expected && $predicted) return 'tp';
        if (!$expected && $predicted) return 'fp';
        if (!$expected && !$predicted) return 'tn';
        return 'fn';
    }

    private function metrics(array $c, array $byCategory): array
    {
        $total = $c['tp'] + $c['fp'] + $c['tn'] + $c['fn'];
        $prob = $c['tp'] + $c['fn'];
        $valid = $c['tn'] + $c['fp'];
        $precision = ($c['tp'] + $c['fp']) > 0 ? round($c['tp'] / ($c['tp'] + $c['fp']), 4) : 0.0;
        $recall = $prob > 0 ? round($c['tp'] / $prob, 4) : 0.0;
        $accuracy = $total > 0 ? round(($c['tp'] + $c['tn']) / $total, 4) : 0.0;
        $f1 = ($precision + $recall) > 0 ? round(2 * ($precision * $recall) / ($precision + $recall), 4) : 0.0;

        return [
            'total_cases' => $total,
            'problematic_cases' => $prob,
            'valid_cases' => $valid,
            'tp' => $c['tp'],
            'fp' => $c['fp'],
            'tn' => $c['tn'],
            'fn' => $c['fn'],
            'problems_detected' => $c['tp'],
            'problems_missed' => $c['fn'],
            'precision' => $precision,
            'recall' => $recall,
            'accuracy' => $accuracy,
            'f1' => $f1,
            'by_category' => $byCategory,
        ];
    }
}
