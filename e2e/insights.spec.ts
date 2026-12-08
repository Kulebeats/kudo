import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

let n = 0;
const unique = (info: { project: { name: string } }, text: string) => `${text} ${info.project.name}${Date.now() % 100000}${n++}`;

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/).first()).toBeVisible();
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

test('Insights answers for this plan and shows the tasks behind a figure', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Send the invoice');
  await add(page, `${title} today #work`);
  await page.getByRole('checkbox', { name: `Finish “${title}”` }).click();
  await expect(page.getByRole('status')).toContainText('Finished');

  await page.goto('/insights');
  await expect(page.getByRole('heading', { name: 'Is this plan on track?' })).toBeVisible();
  await expect(page.locator('.ins-answer')).not.toBeEmpty();
  const fig = page.getByRole('button', { name: /^Finished/ });
  await expect(fig).toContainText(/\d+ of \d+/);
  await fig.click();
  await expect(fig).toHaveAttribute('aria-pressed', 'true');
  const records = page.getByRole('region', { name: 'Tasks behind “Finished”' });
  await expect(records.getByRole('button', { name: title })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Done in this plan/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /^Work/ })).toBeVisible();

  // A record opens its task.
  await records.getByRole('button', { name: title }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
});
