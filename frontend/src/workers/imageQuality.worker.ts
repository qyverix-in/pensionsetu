// Web Worker for fast, offline-first document image quality diagnostics & preprocessing.
// Computes Laplacian variance (sharpness/blur), mean luminance (brightness),
// clipped-pixel ratio (glare), resolution check, and edge density/framing coverage (incomplete check)
// using pure TypedArrays with zero external CDN or GPU dependencies.

export interface QualityRequest {
  imageData: ImageData;
  width: number;
  height: number;
}

export interface QualityReport {
  width: number;
  height: number;
  blurVariance: number;
  meanBrightness: number;
  glareRatio: number;
  edgeBalance: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  isBlurry: boolean;
  isLowBrightness: boolean;
  isOverexposed: boolean;
  isGlared: boolean;
  isLowResolution: boolean;
  isIncomplete: boolean;
  qualityScore: number;
  issues: string[];
}

function analyzeImage(req: QualityRequest): QualityReport {
  const { width, height, imageData } = req;
  const data = imageData.data;
  const totalPixels = width * height;

  // 1. Grayscale conversion + brightness + glare stats
  const gray = new Float32Array(totalPixels);
  let sumLum = 0;
  let clippedCount = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    sumLum += lum;
    if (lum >= 251 && r >= 248 && g >= 248 && b >= 248) {
      clippedCount++;
    }
  }

  const meanBrightness = sumLum / Math.max(1, totalPixels);

  // Measure localized bright glare cluster (exclude clean white paper margins by checking
  // high saturation-free hotspots inside the central 70% region!)
  let centralPixels = 0;
  let centralGlare = 0;
  const x0 = Math.floor(width * 0.15);
  const x1 = Math.floor(width * 0.85);
  const y0 = Math.floor(height * 0.15);
  const y1 = Math.floor(height * 0.85);

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      centralPixels++;
      const lum = gray[y * width + x];
      if (lum >= 253.5) {
        // Check neighborhood variance — glare washes out text into smooth white blobs
        const right = gray[y * width + Math.min(width - 1, x + 2)];
        const down = gray[Math.min(height - 1, y + 2) * width + x];
        if (Math.abs(lum - right) < 2 && Math.abs(lum - down) < 2) {
          centralGlare++;
        }
      }
    }
  }
  const whiteRatioAll = clippedCount / Math.max(1, totalPixels);
  const centralGlareRatio = centralGlare / Math.max(1, centralPixels);

  // 2. Discrete Laplacian variance (focus / blur metric)
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = y * width + x;
      const lap =
        gray[c - width] +
        gray[c + width] +
        gray[c - 1] +
        gray[c + 1] -
        4 * gray[c];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapSum / Math.max(1, lapCount);
  const blurVariance = lapSqSum / Math.max(1, lapCount) - lapMean * lapMean;

  // 3. Framing / completeness check: inspect edge strips for abrupt content cutoff
  const strip = Math.max(4, Math.floor(Math.min(width, height) * 0.03));
  const computeEdgeEnergy = (sx0: number, sy0: number, sx1: number, sy1: number) => {
    let dark = 0;
    let total = 0;
    for (let y = sy0; y < sy1; y++) {
      for (let x = sx0; x < sx1; x++) {
        total++;
        if (gray[y * width + x] < 160) dark++;
      }
    }
    return dark / Math.max(1, total);
  };

  const edgeBalance = {
    top: computeEdgeEnergy(0, 0, width, strip),
    bottom: computeEdgeEnergy(0, height - strip, width, height),
    left: computeEdgeEnergy(0, 0, strip, height),
    right: computeEdgeEnergy(width - strip, 0, width, height),
  };

  // Detect cropped aspect or asymmetric cutoff along right/bottom borders
  const aspect = width / Math.max(1, height);
  const isLowResolution = width < 480 || height < 280;
  const isBlurry = blurVariance < 160;
  const isLowBrightness = meanBrightness < 110;
  const isOverexposed = meanBrightness > 246;
  const isGlared =
    centralGlareRatio > 0.45 &&
    // Clean white cards keep high contrast (cStd ~65, dark ink ~11%),
    // whereas glare washes out text into smooth low-contrast white hotspots.
    (() => {
      let cSum = 0;
      let cSq = 0;
      let cDark = 0;
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const v = gray[y * width + x];
          cSum += v;
          cSq += v * v;
          if (v < 100) cDark++;
        }
      }
      const n = Math.max(1, Math.ceil((y1 - y0) / 2) * Math.ceil((x1 - x0) / 2));
      const cMean = cSum / n;
      const cStd = Math.sqrt(Math.max(0, cSq / n - cMean * cMean));
      const darkFrac = cDark / n;
      return cMean > 233 && cStd < 56 && darkFrac < 0.075;
    })();

  const isIncomplete =
    (aspect < 1.15 && width > 500 && height > 300) ||
    edgeBalance.right > 0.42 ||
    edgeBalance.bottom > 0.42;

  const issues: string[] = [];
  let score = 100;

  if (isLowResolution) {
    issues.push('low_resolution');
    score -= 20;
  }
  if (isBlurry) {
    issues.push('blurry');
    score -= 35;
  }
  if (isLowBrightness) {
    issues.push('low_brightness');
    score -= 25;
  }
  if (isOverexposed || isGlared) {
    issues.push('glare');
    score -= 25;
  }
  if (isIncomplete) {
    issues.push('incomplete');
    score -= 25;
  }

  return {
    width,
    height,
    blurVariance: Math.round(blurVariance * 10) / 10,
    meanBrightness: Math.round(meanBrightness * 10) / 10,
    glareRatio: Math.round(centralGlareRatio * 1000) / 1000,
    edgeBalance,
    isBlurry,
    isLowBrightness,
    isOverexposed,
    isGlared: isGlared || isOverexposed,
    isLowResolution,
    isIncomplete,
    qualityScore: Math.max(10, Math.min(100, score)),
    issues,
  };
}

self.onmessage = (event: MessageEvent<QualityRequest>) => {
  const result = analyzeImage(event.data);
  self.postMessage(result);
};
