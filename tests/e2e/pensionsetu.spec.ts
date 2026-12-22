import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: '360', width: 360, height: 800 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1366', width: 1366, height: 768 },
  { name: '1920', width: 1920, height: 1080 },
];

test('landing page loads, switches to Telugu, and renders across 5 viewports', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('/');
  await expect(page.getByText(/Digital pension onboarding/i)).toBeVisible();
  await expect(page.getByText(/Independent Demonstration Prototype/i).first()).toBeVisible();

  // Switch to Telugu
  await page.getByRole('button', { name: 'తెలుగు' }).click();
  await expect(page.getByText(/సమర్పించే ముందే తప్పులను గుర్తించే/i)).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();

  // Verify no horizontal overflow at each required viewport
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Horizontal overflow at ${vp.name}px`).toBeLessThanOrEqual(4);
  }

  expect(errors.filter((e) => !e.includes('favicon'))).toEqual([]);
});

test('citizen demo Lakshmi DOB mismatch -> fix -> submit -> officer -> admin -> evaluation', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: /Enter as Citizen/i }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText(/PS-DEMO-LAKSHMI/i)).toBeVisible();

  // Open Fix Before Submitting
  await page.getByRole('link', { name: /Fix Before Submitting/i }).first().click();
  await expect(page.getByText(/birth year on your form differs/i)).toBeVisible();

  // Evaluation page renders live benchmark
  await page.goto('/evaluation');
  await expect(page.getByText(/14/)).toBeVisible();
  await expect(page.getByText(/EV-01/)).toBeVisible();

  // Switch to Officer portal via Demo Centre
  await page.goto('/demo');
  await page.getByRole('button', { name: /Officer Demo Portal/i }).click();
  await expect(page).toHaveURL(/\/officer/);
  await expect(page.getByText(/Verification Officer Portal/i)).toBeVisible();

  // Switch to Admin portal via Demo Centre
  await page.goto('/demo');
  await page.getByRole('button', { name: /Admin Demo Portal/i }).click();
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.getByText(/104/)).toBeVisible();
});
