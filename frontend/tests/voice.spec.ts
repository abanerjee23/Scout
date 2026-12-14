import { test, expect } from '@playwright/test';

test.skip(!process.env.TEST_DATABASE_URL, 'Requires isolated PostgreSQL/API workspace');
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

test('microphone records WAV, inserts an editable draft and never sends it automatically', async ({ page }) => {
  await page.route('**/api/voice/status', route => route.fulfill({ json: { available: true, maxSeconds: 60 } }));
  let transcriptions = 0, proposals = 0;
  await page.route('**/api/voice/transcriptions', async route => {
    transcriptions++;
    const body = route.request().postDataBuffer()!;
    expect(body.subarray(0, 4).toString()).toBe('RIFF');
    expect(body.subarray(8, 12).toString()).toBe('WAVE');
    expect(body.length).toBeGreaterThan(8000);
    expect(route.request().headers()['xi-api-key']).toBeUndefined();
    expect(route.request().headers()['x-csrf-token']).toBeTruthy();
    await route.fulfill({ json: { text: 'London 1–4 October 2026 for a client workshop' } });
  });
  page.on('request', request => { if (request.url().endsWith('/report-proposals')) proposals++; });
  await page.goto('/');
  await page.getByLabel('Describe your report').fill('Please prepare ');
  await page.getByRole('button', { name: 'Dictate message', exact: true }).click();
  await expect(page.getByText('Recording · 1s / 60s', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Propose report' })).toBeDisabled();
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByLabel('Describe your report')).toHaveValue('Please prepare London 1–4 October 2026 for a client workshop');
  expect(transcriptions).toBe(1); expect(proposals).toBe(0);
  await page.getByLabel('Describe your report').fill('Edited report description');
  await expect(page.getByRole('button', { name: 'Propose report' })).toBeEnabled();
});

test('cancel and leaving chat stop recording without uploading audio', async ({ page }) => {
  await page.route('**/api/voice/status', route => route.fulfill({ json: { available: true } }));
  let uploads = 0;
  page.on('request', request => { if (request.url().endsWith('/voice/transcriptions')) uploads++; });
  await page.goto('/');
  await page.getByRole('button', { name: 'Dictate message', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Dictate message', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Dictate message', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Company policy', exact: true }).click();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Dictate message', exact: true })).toBeEnabled();
  expect(uploads).toBe(0);
});

test('blocked microphone leaves typed text intact and typing available', async ({ page }) => {
  await page.route('**/api/voice/status', route => route.fulfill({ json: { available: true } }));
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); }; });
  await page.goto('/');
  await page.getByLabel('Describe your report').fill('My draft');
  await page.getByRole('button', { name: 'Dictate message', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Microphone access was blocked');
  await expect(page.getByLabel('Describe your report')).toHaveValue('My draft');
  await expect(page.getByRole('button', { name: 'Propose report' })).toBeEnabled();
});
