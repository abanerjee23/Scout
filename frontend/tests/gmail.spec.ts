import { navigate } from './navigation';
import { test, expect } from '@playwright/test';

test('unconfigured Gmail is honest, manual intake stays independent and manager hides it', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Describe your report').fill('London 1–4 October 2026 for a client workshop');
  await page.getByRole('button', { name: 'Propose report', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm and create report' }).click();
  await expect(page.getByRole('region', { name: 'Workspace evidence' })).toBeVisible();
  await navigate(page, 'Integrations');
  const gmail = page.getByRole('region', { name: 'Gmail evidence' });
  await expect(gmail).toContainText('Gmail is not configured');
  await expect(gmail).toContainText('Connect your Gmail inbox');
  await expect(page.getByRole('button', { name: 'Connect Gmail', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(gmail).toContainText('Gmail is not configured');
  await navigate(page, 'Manager');
  await expect(gmail).toHaveCount(0);
});

test('compact connected integration requires explicit report scan consent (mock Gmail)', async ({ page }) => {
  // Gmail responses only are mocked; no provider or inbox is contacted.
  let scans = 0;
  await page.route('**/api/gmail', route => route.fulfill({ json: { configured: true, status: 'connected', account: 'synthetic@example.test' } }));
  await page.route('**/api/reports/*/gmail-window', route => route.fulfill({ json: { reportFingerprint: 'synthetic-fingerprint', windowStart: '2026-07-03T00:00:00Z', windowEndExclusive: '2026-10-12T00:00:00Z', maxMessages: 15, maxFiles: 10, permissionMinutes: 20 } }));
  await page.route('**/api/reports/*/gmail-scans', async route => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ confirmed: true, reportFingerprint: 'synthetic-fingerprint' });
      scans += 1; await route.fulfill({ json: { id: 'synthetic-scan' } });
    } else await route.fulfill({ json: { scans: [] } });
  });
  await page.goto('/');
  await navigate(page, 'Integrations');
  await expect(page.getByRole('button', { name: 'Find receipts', exact: true })).toBeDisabled();
  expect(scans).toBe(0);
  await navigate(page, 'Chat');
  await page.getByLabel('Describe your report').fill('London 1–4 October 2026 for a client workshop');
  await page.getByRole('button', { name: 'Propose report', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm and create report' }).click();
  await expect(page.getByRole('region', { name: 'Workspace evidence' })).toBeVisible();
  await navigate(page, 'Integrations');
  await expect(page.getByRole('button', { name: 'Scan authorized window' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Find receipts', exact: true }).click();
  const scan = page.getByRole('button', { name: 'Scan authorized window' });
  await expect(scan).toBeDisabled();
  expect(scans).toBe(0);
  await page.getByLabel('Authorize one scan for this report.', { exact: false }).check();
  await scan.click();
  await expect(page.getByText('Scan queued.', { exact: true })).toBeVisible();
  expect(scans).toBe(1);
  await expect(scan).toBeDisabled();
});
