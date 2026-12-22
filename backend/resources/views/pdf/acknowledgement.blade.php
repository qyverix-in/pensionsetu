<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>PensionSetu Onboarding Acknowledgement</title>
<style>
  body { font-family: DejaVu Sans, sans-serif; color: #123536; font-size: 11px; line-height: 1.5; margin: 24px; }
  .header { background: #083B3C; color: #FFFFFF; padding: 18px 22px; border-radius: 8px; }
  .header h1 { margin: 0; font-size: 20px; letter-spacing: -0.3px; }
  .header p { margin: 4px 0 0; color: #A6E4D3; font-size: 10px; }
  .badge { display: inline-block; background: #FFAA6A; color: #083B3C; font-weight: bold; padding: 3px 8px; border-radius: 4px; font-size: 9px; margin-top: 8px; }
  .section { margin-top: 16px; border: 1px solid #C9E2DC; border-radius: 6px; padding: 12px 14px; }
  .section h2 { margin: 0 0 8px; font-size: 12px; color: #087F78; text-transform: uppercase; border-bottom: 1px solid #E4F5F1; padding-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 4px 6px; vertical-align: top; }
  .label { color: #4B6A6A; font-weight: bold; width: 34%; }
  .disclaimer { margin-top: 20px; background: #FFFAF0; border: 1px solid #FFAA6A; padding: 10px 12px; font-size: 9.5px; color: #5C330A; border-radius: 6px; }
  .footer { margin-top: 22px; font-size: 9px; color: #668080; text-align: center; }
</style>
</head>
<body>
  <div class="header">
    <h1>PensionSetu — Onboarding Acknowledgement</h1>
    <p>Your retirement journey, simplified.</p>
  </div>

  <div class="section">
    <h2>Application Summary</h2>
    <table>
      <tr><td class="label">Reference Number</td><td><strong>{{ $app->reference_number }}</strong></td></tr>
      <tr><td class="label">Status</td><td>{{ ucwords(str_replace('_', ' ', $app->status)) }}</td></tr>
      <tr><td class="label">PRAN</td><td><strong>{{ $app->pran ?? 'Pending completion' }}</strong></td></tr>
      <tr><td class="label">Selected KYC Route</td><td>{{ ucwords(str_replace('_', ' ', $app->kyc_route ?? '—')) }}</td></tr>
      <tr><td class="label">Readiness Score (Completeness Only)</td><td>{{ $app->readiness_score }} / 100</td></tr>
      <tr><td class="label">Submitted At</td><td>{{ $app->submitted_at?->format('d M Y, H:i') ?? 'Not yet submitted' }} UTC</td></tr>
    </table>
  </div>

  <div class="section">
    <h2>Applicant Profile (Masked)</h2>
    <table>
      <tr><td class="label">Full Name</td><td>{{ $app->profile?->full_name ?? '—' }}</td></tr>
      <tr><td class="label">Date of Birth</td><td>{{ $app->profile?->dob?->format('d M Y') ?? '—' }}</td></tr>
      <tr><td class="label">Gender</td><td>{{ $app->profile?->gender ?? '—' }}</td></tr>
      <tr><td class="label">Mobile (Masked)</td><td>{{ $app->profile?->mobile_masked ?? '—' }}</td></tr>
      <tr><td class="label">Email (Masked)</td><td>{{ $app->profile?->email_masked ?? '—' }}</td></tr>
      <tr><td class="label">Bank Account (Masked)</td><td>{{ $app->bankDetail?->account_masked ?? '—' }} ({{ $app->bankDetail?->ifsc_code ?? '—' }})</td></tr>
    </table>
  </div>

  @if($app->nominees->count() > 0)
  <div class="section">
    <h2>Nominee &amp; Guardian Details</h2>
    @foreach($app->nominees as $nom)
    <table>
      <tr><td class="label">Nominee Name</td><td>{{ $nom->full_name }} ({{ $nom->relationship }}, {{ $nom->share_percentage }}%)</td></tr>
      <tr><td class="label">Minor Status</td><td>{{ $nom->is_minor ? 'Yes (Guardian required)' : 'No' }}</td></tr>
      @if($nom->guardian)
      <tr><td class="label">Guardian</td><td>{{ $nom->guardian->full_name }} ({{ $nom->guardian->relationship }})</td></tr>
      @endif
    </table>
    @endforeach
  </div>
  @endif

  <div class="section">
    <h2>Pension Preferences</h2>
    <table>
      <tr><td class="label">Pension Fund Manager</td><td>{{ $app->pensionPreference?->fund_manager_name ?? '—' }}</td></tr>
      <tr><td class="label">Tiers Enabled</td><td>Tier I: {{ $app->pensionPreference?->tier_i_enabled ? 'Yes' : 'No' }} | Tier II: {{ $app->pensionPreference?->tier_ii_enabled ? 'Yes' : 'No' }}</td></tr>
      <tr><td class="label">Investment Choice</td><td>{{ ucfirst($app->pensionPreference?->investment_choice ?? 'auto') }} (E:{{ $app->pensionPreference?->equity_pct ?? 50 }}% C:{{ $app->pensionPreference?->corp_bond_pct ?? 30 }}% G:{{ $app->pensionPreference?->gov_bond_pct ?? 20 }}% A:{{ $app->pensionPreference?->alt_assets_pct ?? 0 }}%)</td></tr>
      <tr><td class="label">Contribution</td><td>INR {{ number_format((float) ($app->pensionPreference?->contribution_amount ?? 0), 2) }} ({{ $app->pensionPreference?->contribution_frequency ?? 'monthly' }})</td></tr>
    </table>
  </div>

  <div class="disclaimer">
    <strong>Important Disclaimer:</strong> {{ $disclaimer }} This acknowledgement confirms receipt of your onboarding details only. Readiness score indicates form completeness and is never an approval probability. Keep your PRAN confidential.
  </div>

  <div class="footer">
    Generated {{ now()->format('d M Y H:i') }} UTC &nbsp;·&nbsp; PensionSetu &nbsp;·&nbsp; Qyverix Software Solutions
  </div>
</body>
</html>
