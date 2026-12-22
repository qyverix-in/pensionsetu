import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Upload,
  Camera,
  RotateCcw,
  RotateCw,
  Crop,
  ScanLine,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileImage,
} from 'lucide-react';
import { Button, Badge, ProgressBar } from '@/components/ui/primitives';
import {
  runImageQualityCheck,
  transformImageCanvas,
  runLocalOcr,
  type OcrResult,
} from '@/services/ocrService';
import type { QualityReport } from '@/workers/imageQuality.worker';
import { api } from '@/lib/api';
import type { ApplicationDocument } from '@/types';

const SPECIMEN_PRESETS: Array<{ key: string; label: string; path: string; docType: string; hint: string }> = [
  { key: 'lakshmi-mismatch', label: 'Lakshmi ID (DOB 1985 Mismatch)', path: '/demo-assets/sample-id-lakshmi-mismatch.png', docType: 'identity_proof', hint: 'Clean specimen · triggers DOB mismatch vs 1986' },
  { key: 'clean', label: 'Clean ID (Ravi Reddy)', path: '/demo-assets/sample-id-clean.png', docType: 'identity_proof', hint: 'Clean specimen · high OCR confidence' },
  { key: 'blurry', label: 'Blurry ID Sample', path: '/demo-assets/sample-id-blurry.png', docType: 'identity_proof', hint: 'Fails sharpness/blur Laplacian check' },
  { key: 'glare', label: 'Glared ID Sample', path: '/demo-assets/sample-id-glare.png', docType: 'identity_proof', hint: 'Fails central glare hotspot check' },
  { key: 'dark', label: 'Dark / Low-Light ID', path: '/demo-assets/sample-id-dark.png', docType: 'identity_proof', hint: 'Fails brightness threshold' },
  { key: 'incomplete', label: 'Cropped / Incomplete ID', path: '/demo-assets/sample-id-incomplete.png', docType: 'identity_proof', hint: 'Fails aspect & border cutoff check' },
  { key: 'address', label: 'Address Proof Specimen', path: '/demo-assets/sample-address-proof.png', docType: 'address_proof', hint: 'Synthetic utility bill specimen' },
  { key: 'bank', label: 'Bank Cheque Specimen', path: '/demo-assets/sample-bank-proof.png', docType: 'bank_proof', hint: 'Synthetic cancelled demo cheque' },
  { key: 'photo', label: 'Sample Portrait', path: '/demo-assets/sample-photo.png', docType: 'photo', hint: 'Synthetic portrait placeholder' },
  { key: 'signature', label: 'Sample Signature', path: '/demo-assets/sample-signature.png', docType: 'signature', hint: 'Synthetic signature specimen' },
];

interface DocumentScannerProps {
  applicationUuid: string;
  requiredDocTypes: string[];
  existingDocuments: ApplicationDocument[];
  initialSpecimenKey?: string | null;
  onUpdated: () => void;
}

export function DocumentScanner({
  applicationUuid,
  requiredDocTypes,
  existingDocuments,
  initialSpecimenKey,
  onUpdated,
}: DocumentScannerProps) {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const [docType, setDocType] = useState<string>(requiredDocTypes[0] || 'identity_proof');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [filename, setFilename] = useState<string>('specimen.png');
  const [rotation, setRotation] = useState(0);
  const [cropMode, setCropMode] = useState(false);

  const [quality, setQuality] = useState<QualityReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusText, setOcrStatusText] = useState('');
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<ApplicationDocument | null>(null);
  const [applyToForm, setApplyToForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (initialSpecimenKey) {
      const preset = SPECIMEN_PRESETS.find((p) => p.key === initialSpecimenKey);
      if (preset) {
        void loadPreset(preset.path, preset.docType, `${preset.key}.png`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSpecimenKey]);

  const setActiveBlob = async (nextBlob: Blob, nextName: string) => {
    setError(null);
    setStatusMsg(null);
    setOcrResult(null);
    setUploadedDoc(null);
    setBlob(nextBlob);
    setFilename(nextName);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(nextBlob);
    setPreviewUrl(url);

    setAnalyzing(true);
    try {
      const q = await runImageQualityCheck(nextBlob);
      setQuality(q);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quality analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Unsupported format. Please choose PNG, JPG, or WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('File exceeds 5 MB maximum size.');
      return;
    }
    setRotation(0);
    await setActiveBlob(file, file.name);
  };

  const loadPreset = async (path: string, presetDocType: string, name: string) => {
    try {
      setDocType(presetDocType);
      const res = await fetch(path);
      if (!res.ok) throw new Error('Could not load demo specimen');
      const b = await res.blob();
      setRotation(0);
      await setActiveBlob(b, name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load specimen');
    }
  };

  const handleRotate = async (deg: number) => {
    if (!blob) return;
    const rotated = await transformImageCanvas(blob, deg);
    setRotation((r) => (r + deg) % 360);
    await setActiveBlob(rotated, filename);
  };

  const handleCropMargins = async () => {
    if (!blob) return;
    const cropped = await transformImageCanvas(blob, 0, { top: 4, right: 4, bottom: 4, left: 4 });
    setCropMode(false);
    await setActiveBlob(cropped, filename);
  };

  const handleUploadAndScan = async () => {
    if (!blob) return;
    setError(null);
    setStatusMsg(null);
    setScanning(true);
    setOcrProgress(5);
    setOcrStatusText('Uploading specimen privately to sandbox...');

    try {
      // 1. Upload image privately to Laravel backend (stored outside web root)
      const fd = new FormData();
      fd.append('doc_type', docType);
      fd.append('file', blob, filename);
      if (quality) {
        fd.append('width', String(quality.width));
        fd.append('height', String(quality.height));
        fd.append('quality_score', String(quality.qualityScore));
        fd.append('quality_flags', JSON.stringify(quality));
        fd.append('is_blurry', String(quality.isBlurry));
        fd.append('is_glared', String(quality.isGlared));
        fd.append('is_low_brightness', String(quality.isLowBrightness));
        fd.append('is_incomplete', String(quality.isIncomplete));
      }

      const uploadRes = await api.post<{ document: ApplicationDocument }>(
        `/applications/${applicationUuid}/documents`,
        fd,
      );
      setUploadedDoc(uploadRes.document);

      // 2. For text-bearing docs, execute real browser-based Tesseract.js OCR locally!
      if (['identity_proof', 'address_proof', 'bank_proof'].includes(docType)) {
        const res = await runLocalOcr(blob, (p, txt) => {
          setOcrProgress(p);
          setOcrStatusText(txt);
        });
        setOcrResult(res);

        // Save extraction metadata (NOT auto-overwriting applicant form without consent!)
        await api.post(
          `/applications/${applicationUuid}/documents/${uploadRes.document.uuid}/extraction`,
          {
            engine: res.engine,
            raw_text: res.rawText.slice(0, 4000),
            extracted_fields: res.extractedFields,
            field_confidences: res.fieldConfidences,
            overall_confidence: res.overallConfidence,
            processing_ms: res.processingMs,
            user_confirmed: false,
            apply_to_form: false,
          },
        );
        setStatusMsg('On-device OCR complete. Review extracted values carefully before confirming.');
      } else {
        setOcrProgress(100);
        setOcrStatusText('Uploaded successfully');
        setStatusMsg(`${docType.replace(/_/g, ' ')} saved privately to sandbox.`);
      }

      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan or upload failed');
    } finally {
      setScanning(false);
    }
  };

  const handleConfirmExtraction = async () => {
    if (!uploadedDoc || !ocrResult) return;
    try {
      await api.post(
        `/applications/${applicationUuid}/documents/${uploadedDoc.uuid}/extraction`,
        {
          engine: ocrResult.engine,
          raw_text: ocrResult.rawText.slice(0, 4000),
          extracted_fields: ocrResult.extractedFields,
          field_confidences: ocrResult.fieldConfidences,
          overall_confidence: ocrResult.overallConfidence,
          processing_ms: ocrResult.processingMs,
          user_confirmed: true,
          apply_to_form: applyToForm,
        },
      );
      setStatusMsg(
        applyToForm
          ? 'Confirmed and applied selected extracted values. Cross-document rules re-evaluated.'
          : 'Extracted values confirmed for validation comparison (form fields unchanged).',
      );
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm extraction');
    }
  };

  const uploadedSet = new Set(existingDocuments.map((d) => d.doc_type));

  return (
    <div className="space-y-5">
      {/* Dynamic Required Docs Indicator */}
      <div className="rounded-xl border border-border bg-ivory/70 p-4 dark:bg-[#0B2A2B]">
        <p className="text-xs font-bold uppercase tracking-wider text-teal-primary dark:text-mint mb-2">
          Required for your selected KYC route (duplicates skipped automatically)
        </p>
        <div className="flex flex-wrap gap-2">
          {requiredDocTypes.map((dt) => {
            const done = uploadedSet.has(dt);
            return (
              <button
                key={dt}
                type="button"
                onClick={() => setDocType(dt)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                  docType === dt
                    ? 'bg-teal-deep text-white border-teal-deep dark:bg-mint dark:text-teal-deep'
                    : done
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'bg-white text-ink border-border hover:bg-teal-soft dark:bg-[#082223] dark:text-mint'
                }`}
              >
                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <FileImage className="h-3.5 w-3.5" />}
                {dt.replace(/_/g, ' ')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Upload / Camera Dropzone */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-3">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            className="rounded-2xl border-2 border-dashed border-teal-primary/40 bg-teal-soft/35 p-4 text-center space-y-3 dark:bg-[#092425]"
          >
            {previewUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-border bg-white">
                <img
                  src={previewUrl}
                  alt="Preview of selected fictional sample document"
                  className="w-full max-h-[300px] object-contain mx-auto"
                />
                {scanning && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-accent-orange shadow-[0_0_20px_rgba(255,170,106,0.95)] animate-scan-sweep"
                  />
                )}
              </div>
            ) : (
              <div className="py-8 space-y-2">
                <Upload className="h-8 w-8 text-teal-primary mx-auto dark:text-mint" aria-hidden="true" />
                <p className="text-sm font-bold text-teal-deep dark:text-white">
                  Drag &amp; drop a fictional specimen image here
                </p>
                <p className="text-xs text-muted-foreground">PNG, JPG, or WEBP · max 5 MB · processed locally in your browser</p>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />

            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" size="sm" variant="primary" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {t('wizard.doc.uploadBtn')}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => cameraRef.current?.click()}>
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                {t('wizard.doc.cameraBtn')}
              </Button>
              {blob && (
                <>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void handleRotate(-90)} aria-label={t('wizard.doc.rotateLeft')}>
                    <RotateCcw className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void handleRotate(90)} aria-label={t('wizard.doc.rotateRight')}>
                    <RotateCw className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={cropMode ? 'accent' : 'ghost'}
                    onClick={() => (cropMode ? void handleCropMargins() : setCropMode(true))}
                  >
                    <Crop className="h-3.5 w-3.5" />
                    {cropMode ? t('wizard.doc.applyCrop') : t('wizard.doc.cropToggle')}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Preset Specimen Picker */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-teal-deep dark:text-mint flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
              Try bundled fictional demo specimens (clean &amp; intentionally problematic)
            </p>
            <div className="grid sm:grid-cols-2 gap-2">
              {SPECIMEN_PRESETS.slice(0, 6).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => void loadPreset(p.path, p.docType, `${p.key}.png`)}
                  className="text-left rounded-xl border border-border bg-white p-2.5 hover:border-teal-primary hover:bg-teal-soft/40 transition-colors dark:bg-[#0B2A2B] dark:hover:bg-teal-deep/70"
                >
                  <p className="text-xs font-bold text-teal-deep dark:text-white">{p.label}</p>
                  <p className="text-[11px] text-muted-foreground">{p.hint}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Quality Checks + OCR Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-teal-deep dark:text-white">
                Web Worker Quality Check
              </h3>
              {quality && (
                <Badge variant={quality.issues.length === 0 ? 'success' : 'danger'}>
                  {quality.qualityScore}/100
                </Badge>
              )}
            </div>

            {analyzing ? (
              <p className="text-xs text-muted-foreground">{t('wizard.doc.analyzing')}</p>
            ) : quality ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { label: t('wizard.doc.blur'), ok: !quality.isBlurry, val: `var ${quality.blurVariance}` },
                  { label: t('wizard.doc.brightness'), ok: !quality.isLowBrightness && !quality.isOverexposed, val: `${Math.round(quality.meanBrightness)}/255` },
                  { label: t('wizard.doc.glare'), ok: !quality.isGlared, val: `${Math.round(quality.glareRatio * 100)}%` },
                  { label: t('wizard.doc.resolution'), ok: !quality.isLowResolution, val: `${quality.width}×${quality.height}` },
                  { label: t('wizard.doc.completeness'), ok: !quality.isIncomplete, val: quality.isIncomplete ? 'Cropped' : 'Full frame' },
                ].map((m) => (
                  <div
                    key={m.label}
                    className={`rounded-lg border p-2 ${
                      m.ok
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                        : 'border-rose-200 bg-rose-50/80 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
                    }`}
                  >
                    <p className="text-[10px] font-bold uppercase flex items-center gap-1">
                      {m.ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {m.label}
                    </p>
                    <p className="font-bold mt-0.5">{m.val}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Select or load a sample image to run local sharpness, glare, brightness, resolution, and framing diagnostics.</p>
            )}

            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={!blob || scanning}
              onClick={() => void handleUploadAndScan()}
            >
              <ScanLine className="h-4 w-4" aria-hidden="true" />
              {scanning ? t('wizard.doc.scanning') : t('wizard.doc.scanBtn')}
            </Button>

            {scanning && (
              <div className="space-y-1">
                <ProgressBar value={ocrProgress} label="OCR progress" />
                <p className="text-[11px] text-muted-foreground">{ocrStatusText}</p>
              </div>
            )}
          </div>

          {/* Extracted Fields Preview */}
          {ocrResult && (
            <div className="rounded-2xl border border-mint bg-teal-soft/55 p-4 space-y-3 dark:bg-[#0B2D2E]">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-teal-deep dark:text-white">Extracted Fields (Local OCR)</h4>
                <Badge variant={ocrResult.overallConfidence >= 75 ? 'success' : 'orange'}>
                  {ocrResult.overallConfidence}% · {ocrResult.processingMs}ms
                </Badge>
              </div>

              <div className="space-y-1.5 text-xs">
                {Object.entries(ocrResult.extractedFields).map(([k, v]) =>
                  v ? (
                    <div key={k} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 border border-border dark:bg-[#082223]">
                      <span className="capitalize text-muted-foreground">{k.replace(/_/g, ' ')}</span>
                      <span className="font-bold text-teal-deep dark:text-white">
                        {v}{' '}
                        <span className="text-[10px] text-teal-primary dark:text-mint font-normal">
                          ({ocrResult.fieldConfidences[k] ?? ocrResult.overallConfidence}%)
                        </span>
                      </span>
                    </div>
                  ) : null,
                )}
              </div>

              <label className="flex items-start gap-2 text-xs text-ink dark:text-mint/90">
                <input
                  type="checkbox"
                  checked={applyToForm}
                  onChange={(e) => setApplyToForm(e.target.checked)}
                  className="mt-0.5 rounded border-border"
                />
                <span>Also update my form fields with these extracted values (unchecked keeps entered form values for mismatch comparison).</span>
              </label>

              <Button type="button" size="sm" variant="primary" className="w-full" onClick={() => void handleConfirmExtraction()}>
                {t('wizard.doc.confirmExtracted')}
              </Button>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}
          {statusMsg && (
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
              {statusMsg}
            </div>
          )}

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            <strong>Safety note:</strong> {t('wizard.doc.notAuthenticity')} {t('wizard.doc.autoOverwriteNote')}
          </p>
        </div>
      </div>
    </div>
  );
}
