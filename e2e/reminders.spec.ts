import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

let n = 0;
const unique = (info: { project: { name: string } }, text: string) => `${text} ${info.project.name}${Date.now() % 100000}${n++}`;

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/)).toBeVisible();
}

async function add(page: Page, line: string) {
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  const box = page.getByRole('textbox', { name: 'Add a task', exact: true });
  await box.fill(line);
  await box.press('Enter');
  await expect(page.getByRole('status')).toContainText('Added');
  if (await page.locator('.bottom-add .add-box').isHidden() && (await page.getByRole('button', { name: 'Close' }).first().isVisible()))
    await page.keyboard.press('Escape');
}

test('reminder settings are kept and sync like the rest', async ({ page }, info) => {
  await signIn(page);
  // Load Settings and wait for the first sync, so the switches show the saved values before they are read.
  const synced = page.waitForResponse((r) => r.url().endsWith('/api/sync'));
  await page.goto('/settings');
  await synced;
  await page.waitForTimeout(300);
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Reminders' }) });
  await expect(section).toContainText('On this device');
  const evening = section.getByRole('switch', { name: 'Evening nudge' });
  // The other project's run may have left either value, so flip whatever is there.
  const before = await evening.getAttribute('aria-checked');
  const after = before === 'true' ? 'false' : 'true';
  const minute = info.project.name === 'phone' ? '07:31' : '07:32';
  await section.getByLabel('Morning summary time').fill(minute);
  await evening.click();
  await expect(evening).toHaveAttribute('aria-checked', after);
  await expect(section.getByLabel('Evening nudge time')).toHaveCount(after === 'true' ? 1 : 0);
  await page.reload();
  await expect(section.getByRole('switch', { name: 'Evening nudge' })).toHaveAttribute('aria-checked', after);
  await expect(section.getByLabel('Morning summary time')).toHaveValue(minute);
});

test('a task says when its reminder will go off', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Ring the garage');
  await add(page, `${title} today 11pm`);
  await page.getByRole('button', { name: `Open “${title}”` }).click();
  await page.getByLabel('Reminder').selectOption('10-min');
  await expect(page.getByText('Reminds you: Today at 22:50.').or(page.getByText('The reminder time has passed: Today at 22:50.'))).toBeVisible();
  await page.getByLabel('Reminder').selectOption('day-before');
  await expect(page.getByText('Reminds you: Yesterday at 23:00.').or(page.getByText('The reminder time has passed: Yesterday at 23:00.'))).toBeVisible();
});
