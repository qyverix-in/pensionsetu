import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';
import type { QualityReport } from '@/workers/imageQuality.worker';

export interface ParsedDocumentFields {
  full_name: string | null;
  dob: string | null; // ISO YYYY-MM-DD
  gender: string | null;
  /** PAN, or a masked Aadhaar number (only the last 4 digits are ever kept). */
  id_number: string | null;
  pin_code: string | null;
  address: string | null;
  ifsc_code: string | null;
  account_holder_name: string | null;
}

export interface OcrResult {
  rawText: string;
  overallConfidence: number;
  extractedFields: ParsedDocumentFields;
  fieldConfidences: Record<string, number>;
  processingMs: number;
  engine: string;
}

export async function runImageQualityCheck(source: HTMLImageElement | HTMLCanvasElement | Blob): Promise<QualityReport> {
  const canvas = document.createElement('canvas');
  const maxDim = 640;

  let natW = 0;
  let natH = 0;

  if (source instanceof Blob) {
    const bmp = await createImageBitmap(source);
    natW = bmp.width;
    natH = bmp.height;
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
  } else {
    natW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
    natH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    canvas.width = Math.max(1, Math.round(natW * scale));
    canvas.height = Math.max(1, Math.round(natH * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }

  const ctx = canvas.getContext('2d')!;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  return new Promise<QualityReport>((resolve, reject) => {
    try {
      const worker = new Worker(new URL('../workers/imageQuality.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<QualityReport>) => {
        worker.terminate();
        // Report original natural dimensions while keeping scaled image metrics
        resolve({
          ...event.data,
          width: natW,
          height: natH,
          isLowResolution: natW < 480 || natH < 280,
        });
      };
      worker.onerror = (err) => {
        worker.terminate();
        reject(new Error(err.message || 'Image quality worker failed'));
      };
      worker.postMessage({ imageData, width: canvas.width, height: canvas.height });
    } catch (err) {
      reject(err);
    }
  });
}

export async function transformImageCanvas(
  blob: Blob,
  rotateDeg = 0,
  cropMargins?: { top: number; right: number; bottom: number; left: number },
): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const m = cropMargins ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const sx = Math.round(bmp.width * (m.left / 100));
  const sy = Math.round(bmp.height * (m.top / 100));
  const sw = Math.max(100, Math.round(bmp.width * (1 - (m.left + m.right) / 100)));
  const sh = Math.max(100, Math.round(bmp.height * (1 - (m.top + m.bottom) / 100)));

  const rad = (rotateDeg * Math.PI) / 180;
  const swap = Math.abs(rotateDeg % 180) === 90;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? sh : sw;
  canvas.height = swap ? sw : sh;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(bmp, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  bmp.close();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (out) => (out ? resolve(out) : reject(new Error('Canvas export failed'))),
      'image/png',
      0.92,
    );
  });
}

export function normalizeDobToIso(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[Oo]/g, '0').replace(/[.]/g, '/').replace(/-/g, '/');
  const dmy = cleaned.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})\b/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const d = dd.padStart(2, '0');
    const m = mm.padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${yyyy}-${m}-${d}`;
    }
  }
  const ymd = cleaned.match(/\b(\d{4})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  if (ymd) {
    const [, yyyy, mm, dd] = ymd;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return null;
}

export function parseDocumentText(rawText: string, overallConfidence: number): {
  extractedFields: ParsedDocumentFields;
  fieldConfidences: Record<string, number>;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const findAfterLabel = (labelRegex: RegExp): string | null => {
    for (let i = 0; i < lines.length; i++) {
      if (labelRegex.test(lines[i])) {
        const inline = lines[i].replace(labelRegex, '').replace(/^[:\s-]+/, '').trim();
        if (inline.length >= 2 && !/^(DATE OF BIRTH|DOB|GENDER|ADDRESS|IFSC|PERMANENT ACCOUNT)/i.test(inline)) {
          return inline;
        }
        if (i + 1 < lines.length) {
          return lines[i + 1].trim();
        }
      }
    }
    return null;
  };

  // Full name
  let fullName = findAfterLabel(/(?:SUBSCRIBER\s+)?NAME\b/i);
  if (fullName) {
    fullName = fullName.replace(/\b(?:PHOTO|DATE|OF|BIRTH|DOB|GENDER|FATHER|ID|NUMBER)\b.*/i, '').trim();
    if (fullName.length < 3) fullName = null;
  }

  // Account holder (for bank cheque)
  let accountHolder = findAfterLabel(/ACCOUNT\s+HOLDER/i);
  if (accountHolder) {
    accountHolder = accountHolder.replace(/\b(?:IFSC|ACCOUNT|NUMBER|VOID|CANCELLED)\b.*/i, '').trim();
    if (accountHolder.length < 3) accountHolder = null;
  }

  // DOB
  const dobMatch = rawText.match(/\b(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})\b/);
  const dob = normalizeDobToIso(dobMatch ? dobMatch[1] : findAfterLabel(/DATE\s+OF\s+BIRTH|DOB/i));

  // Gender
  const genderMatch = rawText.match(/\b(Female|Male|Other|Transgender)\b/i);
  const gender = genderMatch ? genderMatch[1].charAt(0).toUpperCase() + genderMatch[1].slice(1).toLowerCase() : null;

  // ID number: PAN as printed, or Aadhaar reduced to its last 4 digits. The full Aadhaar
  // number is never extracted or stored (Aadhaar Act restrictions on storage).
  const panMatch = rawText.match(/\b([A-Z]{5}\d{4}[A-Z])\b/);
  const aadhaarMatch = rawText.match(/\b[2-9]\d{3}\s?\d{4}\s?(\d{4})\b/);
  const idNumber = panMatch ? panMatch[1] : aadhaarMatch ? `XXXX XXXX ${aadhaarMatch[1]}` : null;

  // PIN code
  const pinMatch = rawText.match(/PIN[:\s]*([1-9]\d{5})/i) || rawText.match(/\b([1-9]\d{5})\b/);
  const pinCode = pinMatch ? pinMatch[1] : null;

  // IFSC
  const ifscMatch = rawText.match(/\b([A-Z]{4}0[A-Z0-9]{6})\b/i);
  const ifscCode = ifscMatch ? ifscMatch[1].toUpperCase() : null;

  // Address
  let address: string | null = null;
  const addrIdx = lines.findIndex((l) => /\b(SERVICE\s+)?ADDRESS\b/i.test(l));
  if (addrIdx >= 0) {
    const collected: string[] = [];
    for (let i = addrIdx + 1; i < Math.min(lines.length, addrIdx + 4); i++) {
      if (/NOTICE|STATEMENT\s+DATE|AMOUNT\s+DUE/i.test(lines[i])) break;
      collected.push(lines[i]);
    }
    if (collected.length) address = collected.join(', ');
  }

  const base = Math.max(0, Math.min(99, Math.round(overallConfidence)));
  const conf = (val: string | null, boost = 0) => (val ? Math.max(15, Math.min(99, base + boost)) : 0);

  return {
    extractedFields: {
      full_name: fullName,
      dob,
      gender,
      id_number: idNumber,
      pin_code: pinCode,
      address,
      ifsc_code: ifscCode,
      account_holder_name: accountHolder,
    },
    fieldConfidences: {
      full_name: conf(fullName, 2),
      dob: conf(dob, 1),
      gender: conf(gender, 3),
      id_number: conf(idNumber, 4),
      pin_code: conf(pinCode, 3),
      address: conf(address, -4),
      ifsc_code: conf(ifscCode, 2),
      account_holder_name: conf(accountHolder, 1),
    },
  };
}

// Preprocess canvas (mild contrast stretch) for better Tesseract OCR accuracy
async function preprocessForOcr(blob: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const enhanced = lum < 175 ? Math.max(0, (lum - 30) * 1.1) : Math.min(255, lum + 18);
    d[i] = enhanced;
    d[i + 1] = enhanced;
    d[i + 2] = enhanced;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export async function runLocalOcr(
  blob: Blob,
  onProgress?: (progress: number, status: string) => void,
): Promise<OcrResult> {
  const start = performance.now();
  let worker: TesseractWorker | null = null;
  try {
    onProgress?.(5, 'Initializing local Tesseract.js engine...');
    const processedCanvas = await preprocessForOcr(blob);

    // Strictly local assets — NO CDN calls!
    worker = await createWorker('eng', 1, {
      workerPath: '/tesseract/worker.min.js',
      corePath: '/tesseract/core',
      langPath: '/tesseract/lang-data',
      gzip: true,
      logger: (msg) => {
        if (msg.status === 'recognizing text') {
          onProgress?.(20 + Math.round(msg.progress * 75), 'Recognizing document text locally...');
        } else if (msg.status) {
          onProgress?.(Math.min(20, Math.round((msg.progress || 0.1) * 20)), msg.status);
        }
      },
    });

    const result = await worker.recognize(processedCanvas);
    const rawText = result.data.text || '';
    const overallConfidence = Math.round(result.data.confidence || 0);
    const { extractedFields, fieldConfidences } = parseDocumentText(rawText, overallConfidence);

    onProgress?.(100, 'Extraction complete');

    return {
      rawText,
      overallConfidence,
      extractedFields,
      fieldConfidences,
      processingMs: Math.round(performance.now() - start),
      engine: 'tesseract.js-local',
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
