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
  const toast = page.getByRole('status');
  await expect(toast).toContainText('Added');
  if (await page.locator('.bottom-add .add-box').isHidden() && (await page.getByRole('button', { name: 'Close' }).first().isVisible()))
    await page.keyboard.press('Escape');
  return toast;
}

const row = (page: Page, title: string) => page.locator('.trow', { has: page.getByRole('button', { name: `Open “${title}”` }) });

test('the plan strip shows the day of the plan and its progress', async ({ page }) => {
  await signIn(page);
  await expect(page.getByLabel('This plan')).toContainText(/Day \d+ of 14|Plan ended|Starts /);
  await expect(page.getByLabel('This plan')).toContainText(/\d+ of \d+ done/);
  await expect(page.getByLabel('This plan').getByRole('button', { name: /^Today: \d+ open/ })).toBeVisible();
});

test('a late task rolls over into today and says where it came from', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Return the drill');
  await add(page, `${title} today`);
  await page.getByRole('button', { name: `Open “${title}”` }).click();
  const y = new Date(Date.now() - 86_400_000);
  const ymd = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  await page.locator('#d-day').fill(ymd);
  await page.locator('#d-day').blur();
  await expect(page.getByRole('status')).toContainText('Changed the day');
  await page.keyboard.press('Escape');
  await expect(row(page, title)).toContainText(/from \w+/);
});

test('finishing a repeating task brings the next one on its next day', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Water the plants');
  await add(page, `${title} today every week`);
  await row(page, title).getByRole('checkbox').click();
  await expect(page.getByRole('status')).toContainText(`Finished “${title}”. Next on`);
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toHaveCount(1, { timeout: 5000 });
  await page.getByRole('button', { name: `Open “${title}”` }).click();
  await expect(page.getByLabel('Repeat')).toHaveValue('weekly');
  await page.keyboard.press('Escape');

  // Reopening the finished one by hand takes its next copy away again, so nothing doubles up.
  await page.getByRole('button', { name: /^Finished/ }).click();
  await page.getByRole('checkbox', { name: `Mark “${title}” not done` }).click();
  await expect(page.getByRole('status')).toContainText('is open again');
  await expect(page.getByRole('checkbox', { name: `Finish “${title}”` })).toHaveCount(1);
});

test('adding the same task again and again offers a repeat', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Pay the rent');
  await add(page, `${title} #work`);
  await add(page, `${title} #work`);
  const toast = await add(page, `${title} #work`);
  await expect(toast).toContainText('You add this often. Make it repeat?');
  await toast.getByRole('button', { name: 'Every month' }).click();
});

test('the wrap-up sends each open task somewhere and starts the next plan, with Undo', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Sort the garage');
  await add(page, `${title} #errands`);
  await page.getByRole('link', { name: 'Wrap up plan' }).click();
  await expect(page.getByRole('heading', { name: 'Wrap up the plan' })).toBeVisible();
  const choice = page.getByRole('group', { name: `Where “${title}” goes` });
  await expect(choice.getByRole('button', { name: 'Carry' })).toHaveAttribute('aria-pressed', 'true');
  await choice.getByRole('button', { name: 'Drop' }).click();
  await page.getByRole('button', { name: 'Start the next plan' }).click();
  const toast = page.getByRole('status');
  await expect(toast).toContainText('Started the plan from');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
});
