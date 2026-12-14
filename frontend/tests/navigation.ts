import { expect, type Page } from '@playwright/test';
export async function navigate(page: Page, name: string) {
  const target = page.getByRole('button', { name: name === 'Policy' ? 'Company policy' : name, exact: true });
  if ((page.viewportSize()?.width ?? 1280) <= 700 && !(await page.getByRole('dialog', { name: 'Sidebar' }).isVisible())) await page.getByRole('button', { name: 'Toggle navigation', exact: true }).click();
  await expect(target).toBeVisible();
  await target.click();
}
