<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>PensionSetu Admin Analytics Report</title>
<style>
  body { font-family: DejaVu Sans, sans-serif; color: #123536; font-size: 11px; margin: 24px; }
  .header { background: #083B3C; color: #FFFFFF; padding: 16px 20px; border-radius: 8px; }
  .header h1 { margin: 0; font-size: 18px; }
  .header p { margin: 4px 0 0; color: #A6E4D3; font-size: 10px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th, td { border: 1px solid #C9E2DC; padding: 6px 8px; text-align: left; }
  th { background: #E4F5F1; font-size: 10px; }
  .note { margin-top: 16px; padding: 10px; background: #FFFAF0; border: 1px solid #FFAA6A; font-size: 9.5px; }
</style>
</head>
<body>
  <div class="header">
    <h1>PensionSetu — Administrator Analytics Report</h1>
    <p>Operations Summary · Generated {{ now()->format('d M Y H:i') }} UTC</p>
  </div>

  <h3>Overview KPIs</h3>
  <table>
    <tr><th>Metric</th><th>Value</th></tr>
    <tr><td>Total Applications</td><td>{{ $analytics['kpis']['total_applications'] }}</td></tr>
    <tr><td>Completed (PRAN Issued)</td><td>{{ $analytics['kpis']['completed_applications'] }}</td></tr>
    <tr><td>Pending Review / Payment</td><td>{{ $analytics['kpis']['pending_applications'] }}</td></tr>
    <tr><td>Correction Required</td><td>{{ $analytics['kpis']['correction_requests'] }}</td></tr>
    <tr><td>Completion Rate</td><td>{{ $analytics['kpis']['completion_rate'] }}%</td></tr>
    <tr><td>Average Processing Time</td><td>{{ $analytics['kpis']['avg_processing_hours'] }} hrs</td></tr>
  </table>

  @if($eval)
  <h3>Rule-Engine Regression Benchmark ({{ $eval->total_cases }} Cases)</h3>
  <table>
    <tr><th>Engine</th><th>Detected (TP)</th><th>Missed (FN)</th><th>False Positives (FP)</th><th>Precision</th><th>Recall</th></tr>
    <tr>
      <td>5-Field Baseline</td>
      <td>{{ $eval->baseline_metrics['tp'] }}</td>
      <td>{{ $eval->baseline_metrics['fn'] }}</td>
      <td>{{ $eval->baseline_metrics['fp'] }}</td>
      <td>{{ round($eval->baseline_metrics['precision'] * 100, 1) }}%</td>
      <td>{{ round($eval->baseline_metrics['recall'] * 100, 1) }}%</td>
    </tr>
    <tr>
      <td>PensionSetu Rules</td>
      <td>{{ $eval->pensionsetu_metrics['tp'] }}</td>
      <td>{{ $eval->pensionsetu_metrics['fn'] }}</td>
      <td>{{ $eval->pensionsetu_metrics['fp'] }}</td>
      <td>{{ round($eval->pensionsetu_metrics['precision'] * 100, 1) }}%</td>
      <td>{{ round($eval->pensionsetu_metrics['recall'] * 100, 1) }}%</td>
    </tr>
  </table>
  @endif

  <div class="note">
    <strong>Notice:</strong> Application figures are computed live from the production database. The rule-engine benchmark runs against a fixed synthetic test dataset and measures validation-rule regressions only, not real-world OCR accuracy. Readiness scores measure form completeness, never approval probability.
  </div>
</body>
</html>
