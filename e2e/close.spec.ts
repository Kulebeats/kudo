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

test('a task can be closed with a reason, counted, and reopened', async ({ page }, info) => {
  await signIn(page);
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  const title = unique(info, 'Renew the old gym pass');
  const box = page.getByRole('textbox', { name: 'Add a task', exact: true });
  await box.fill(`${title} tomorrow`);
  await box.press('Enter');
  await expect(page.getByRole('status')).toContainText(`Added “${title}”`);
  if (await page.getByRole('button', { name: 'Close' }).first().isVisible()) await page.keyboard.press('Escape');

  await page.getByRole('button', { name: `Open “${title}”` }).click();
  await page.getByRole('button', { name: 'Close…' }).click();
  const close = page.getByRole('button', { name: 'Close task' });
  await expect(close).toBeDisabled();
  await page.getByLabel('Not needed any more').check();
  await page.getByPlaceholder('A few words, if you like').fill('Moved house');
  await close.click();
  await expect(page.getByRole('status')).toContainText(`Closed “${title}”: not needed any more`);
  await expect(page.getByText(/Closed today: not needed any more\. “Moved house”/)).toBeVisible();
  await page.keyboard.press('Escape');

  // It leaves the plan and waits, folded, under Closed with its reason.
  const closedHead = page.getByRole('button', { name: /^Closed/ });
  await expect(closedHead).toBeVisible();
  await expect(closedHead).toContainText('not needed any more');
  await closedHead.click();
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toContainText('Closed: not needed any more, “Moved house”');

  await page.goto('/insights');
  await expect(page.getByRole('row', { name: /Not needed any more/ })).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: /^Closed/ }).click();
  await page.getByRole('button', { name: `Open “${title}”` }).click();
  await page.getByRole('button', { name: 'Reopen' }).click();
  await expect(page.getByRole('status')).toContainText('is open again');
  await expect(page.getByRole('button', { name: 'Close…' })).toBeVisible();
});
