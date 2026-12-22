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
  await expect(page.getByText(/demo/i)).toHaveCount(0);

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

test('new citizen registers, starts an application and sees submission blockers', async ({ page }) => {
  const suffix = Date.now().toString().slice(-8);
  const email = `e2e-${suffix}@example.org`;
  const mobile = `9${suffix}${Math.floor(Math.random() * 10)}`;

  await page.goto('/register');
  await page.getByLabel(/Full name/i).fill('Asha Verma');
  await page.getByLabel(/Email/i).fill(email);
  await page.getByLabel(/Mobile number/i).fill(mobile);
  await page.getByLabel(/^Password/i).fill('StrongPass#2026');
  await page.getByLabel(/Confirm password/i).fill('StrongPass#2026');
  await page.getByRole('button', { name: /Create Account/i }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto('/onboarding?step=10');
  await expect(page.getByText(/Initial contribution/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Pay ₹/ })).toBeDisabled();

  // Internal benchmark is admin-only.
  await page.goto('/evaluation');
  await expect(page).toHaveURL(/\/dashboard/);
});

test('sandbox entry points are gone', async ({ page, request }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Enter as/i })).toHaveCount(0);
  const res = await request.post('/api/demo/session', { data: { role: 'citizen' } });
  expect(res.status()).toBe(404);
});
