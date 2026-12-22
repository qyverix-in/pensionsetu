import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_PATH = 'C:\\Users\\amara\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe';
const BASE_URL = 'http://127.0.0.1:5173';
const OUT_DIR = path.resolve('W:/hack/screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  // 1. Landing Page across 5 viewports
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, 'landing-desktop-1366.png'), fullPage: false });

  // Telugu landing
  await page.getByRole('button', { name: 'తెలుగు' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, 'landing-telugu-1366.png'), fullPage: false });
  await page.getByRole('button', { name: 'English' }).click();
  await page.waitForTimeout(200);

  // Check overflow at all 5 viewports & screenshot mobile/tablet/wide
  const viewports = [
    { name: '360', w: 360, h: 800, save: 'landing-mobile-360.png' },
    { name: '390', w: 390, h: 844, save: 'landing-mobile-390.png' },
    { name: '768', w: 768, h: 1024, save: 'landing-tablet-768.png' },
    { name: '1366', w: 1366, h: 768, save: null },
    { name: '1920', w: 1920, h: 1080, save: 'landing-wide-1920.png' },
  ];
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`VIEWPORT ${vp.name}px overflow=${overflow}px`);
    if (vp.save) {
      await page.screenshot({ path: path.join(OUT_DIR, vp.save), fullPage: false });
    }
  }

  await page.setViewportSize({ width: 1366, height: 768 });

  // 2. Demo Centre
  await page.goto(`${BASE_URL}/demo`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, 'demo-centre-1366.png'), fullPage: false });

  // 3. Citizen Demo Login -> Dashboard -> Fix Before Submitting (Telugu)
  await page.getByRole('button', { name: /Citizen Demo/i }).click();
  await page.waitForURL('**/dashboard', { timeout: 10_000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT_DIR, 'citizen-dashboard-1366.png'), fullPage: false });

  await page.getByRole('button', { name: 'తెలుగు' }).click();
  await page.waitForTimeout(300);
  await page.locator('main a[href^="/fix-before-submit/"]').first().click();
  await page.waitForURL('**/fix-before-submit/**', { timeout: 10_000 });
  await page.waitForTimeout(700);
  const fixText = await page.evaluate(() => document.body.innerText);
  console.log('TELUGU_DOB_ALERT_PRESENT=', fixText.includes('మీ పుట్టిన సంవత్సరం సరిపోలడం లేదు'));
  await page.screenshot({ path: path.join(OUT_DIR, 'fix-before-submit-telugu-1366.png'), fullPage: false });

  // Switch back to English and test REAL Tesseract.js OCR + Web Worker quality check on Step 5!
  await page.getByRole('button', { name: 'English' }).click();
  const currentUrl = page.url();
  const appUuid = currentUrl.split('/').pop();
  await page.goto(`${BASE_URL}/onboarding/${appUuid}?step=5`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  // Test blurry detection first
  await page.getByRole('button', { name: /Blurry ID Sample/i }).click();
  await page.waitForTimeout(1200);
  const blurText = await page.evaluate(() => document.body.innerText);
  console.log('BLUR_TEST_SCORE_PRESENT=', blurText.includes('/100'));
  await page.screenshot({ path: path.join(OUT_DIR, 'ocr-blurry-check-1366.png'), fullPage: false });

  // Test clean Lakshmi mismatch specimen + REAL local Tesseract.js OCR scan!
  await page.getByRole('button', { name: /Lakshmi ID \(DOB 1985 Mismatch\)/i }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: /Scan with On-Device OCR/i }).click();
  try {
    await page.getByText(/Extracted Fields \(Local OCR\)/i).waitFor({ timeout: 45_000 });
    const ocrText = await page.evaluate(() => document.body.innerText);
    console.log('LOCAL_OCR_COMPLETED=true');
    console.log('OCR_FOUND_1985=', ocrText.includes('1985-08-15') || ocrText.includes('1985'));
    console.log('OCR_FOUND_LAKSHMI=', ocrText.toLowerCase().includes('lakshmi'));
    console.log('OCR_FOUND_500033=', ocrText.includes('500033'));
  } catch (e) {
    console.log('LOCAL_OCR_ERROR=', e.message);
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'ocr-scan-result-1366.png'), fullPage: false });

  // 4. Test Glare specimen quality check
  await page.getByRole('button', { name: /Glared ID Sample/i }).click();
  await page.waitForTimeout(1000);
  const glareQuality = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('div')).map((d) => d.innerText);
    return cards.find((c) => c.includes('Web Worker Quality Check') && c.includes('/100'))?.slice(0, 160);
  });
  console.log('GLARE_QUALITY_PANEL=', glareQuality?.replace(/\n+/g, ' | '));

  // 5. Officer Portal
  await page.goto(`${BASE_URL}/demo`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Officer Demo Portal/i }).click();
  await page.waitForURL('**/officer', { timeout: 10_000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT_DIR, 'officer-portal-1366.png'), fullPage: false });

  // 6. Admin Portal
  await page.goto(`${BASE_URL}/demo`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Admin Demo Portal/i }).click();
  await page.waitForURL('**/admin', { timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT_DIR, 'admin-portal-1366.png'), fullPage: false });

  // 7. Evaluation Dashboard
  await page.goto(`${BASE_URL}/evaluation`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT_DIR, 'evaluation-1366.png'), fullPage: false });

  // Check zero sensitive data leaked into localStorage
  const lsKeys = await page.evaluate(() => Object.keys(window.localStorage));
  console.log('LOCAL_STORAGE_KEYS=', JSON.stringify(lsKeys));
  console.log('CONSOLE_ERRORS=', JSON.stringify(consoleErrors));
  console.log('PAGE_ERRORS=', JSON.stringify(pageErrors));

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
