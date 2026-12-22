import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const target = path.join(root, 'public', 'tesseract');
const coreTarget = path.join(target, 'core');
const langTarget = path.join(target, 'lang-data');

fs.mkdirSync(coreTarget, { recursive: true });
fs.mkdirSync(langTarget, { recursive: true });

function copyIfExists(src, dest) {
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    return true;
  }
  return false;
}

// 1. Copy worker.min.js from tesseract.js
const workerSrc = path.join(root, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');
if (copyIfExists(workerSrc, path.join(target, 'worker.min.js'))) {
  console.log('Copied tesseract worker.min.js');
}

// 2. Copy tesseract-core wasm & js loaders
const coreDir = path.join(root, 'node_modules', 'tesseract.js-core');
if (fs.existsSync(coreDir)) {
  for (const file of fs.readdirSync(coreDir)) {
    if (
      file.endsWith('.wasm') ||
      file.endsWith('.wasm.js') ||
      file.startsWith('tesseract-core')
    ) {
      copyIfExists(path.join(coreDir, file), path.join(coreTarget, file));
    }
  }
  console.log('Copied tesseract.js-core assets');
}

// 3. Copy English traineddata (fast 4.0.0_best_int / standard)
const engCandidates = [
  path.join(root, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'),
  path.join(root, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0', 'eng.traineddata.gz'),
];
for (const cand of engCandidates) {
  if (copyIfExists(cand, path.join(langTarget, 'eng.traineddata.gz'))) {
    console.log('Copied eng.traineddata.gz from', cand);
    break;
  }
}
