import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/).first()).toBeVisible();
}

test('light grey, the softer dark and compact density are kept on the device', async ({ page }) => {
  await signIn(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Light grey', exact: true }).click();
  await page.getByRole('button', { name: 'Compact', exact: true }).click();
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-light', 'grey');
  await expect(root).toHaveAttribute('data-density', 'compact');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(241, 242, 244)');
  await page.reload();
  await expect(root).toHaveAttribute('data-light', 'grey');
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(28, 31, 36)');
  await page.getByRole('button', { name: 'White', exact: true }).click();
  await page.getByRole('button', { name: 'Comfortable', exact: true }).click();
  await page.getByRole('button', { name: 'System', exact: true }).click();
});

test('quick add colours the words it read', async ({ page }) => {
  await signIn(page);
  // On the phone the add box opens as a sheet.
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  await page.getByRole('textbox', { name: 'Add a task', exact: true }).fill('pay school fees by fri 3pm #groceries');
  await expect(page.locator('.qa-mirror .tok-deadline')).toHaveText('by fri');
  await expect(page.locator('.qa-mirror .tok-time')).toHaveText('3pm');
  await expect(page.locator('.qa-mirror .tok-list')).toHaveText('#groceries');
  await page.getByRole('button', { name: /Drop the time/ }).click();
  await expect(page.locator('.qa-mirror .tok-time')).toHaveCount(0);
});

test('focus mode on the PC shows only today and steps aside on Esc', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'Focus mode is for the PC');
  await signIn(page);
  // Single-key shortcuts don't fire while typing in a box.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('f');
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await expect(page.locator('#sidebar')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sidebar')).toBeVisible();
  // Going in and out keeps whatever is half typed in the add box.
  const box = page.getByRole('textbox', { name: 'Add a task', exact: true });
  await box.fill('half typed');
  await page.getByRole('button', { name: /^Focus/ }).click();
  await expect(page.getByRole('button', { name: /Leave focus/ })).toBeVisible();
  await expect(box).toHaveValue('half typed');
  await page.getByRole('button', { name: /Leave focus/ }).click();
  await expect(page.locator('#sidebar')).toBeVisible();
  await expect(box).toHaveValue('half typed');
  await box.fill('');
});
