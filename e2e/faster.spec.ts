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
  if ((await page.locator('.bottom-add .add-box').isHidden()) && (await page.getByRole('button', { name: 'Close' }).first().isVisible()))
    await page.keyboard.press('Escape');
}

/** Starts selecting with the row: Ctrl+click on the PC, a held finger on the phone. */
async function startSelecting(page: Page, title: string, phone: boolean) {
  const open = page.getByRole('button', { name: `Open “${title}”` });
  if (!phone) {
    await open.click({ modifiers: ['ControlOrMeta'] });
    return;
  }
  // The row's name changes once it is selected, so hold on to the element itself.
  const el = (await open.elementHandle())!;
  const box = (await el.boundingBox())!;
  const at = { pointerType: 'touch', isPrimary: true, clientX: box.x + 20, clientY: box.y + box.height / 2, bubbles: true };
  await el.dispatchEvent('pointerdown', at);
  await page.waitForTimeout(600);
  await el.dispatchEvent('pointerup', at);
}

test('several tasks change at once, with one Undo', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  const a = unique(info, 'Send the forms');
  const b = unique(info, 'Book the hall');
  await signIn(page);
  await add(page, `${a} today`);
  await add(page, `${b} today`);

  await startSelecting(page, a, phone);
  const bar = page.getByRole('toolbar', { name: 'Change the selected tasks' });
  await expect(bar).toContainText('1 selected');
  // Once selecting, a tap on a row picks it instead of opening it.
  await page.getByRole('button', { name: `Select “${b}”` }).click();
  await expect(bar).toContainText('2 selected');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await bar.getByRole('button', { name: 'Important', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Marked 2 tasks important');
  await expect(bar).toHaveCount(0);
  for (const t of [a, b]) {
    const row = page.locator('.trow', { has: page.getByRole('button', { name: `Open “${t}”` }) });
    await expect(row.getByLabel('Important')).toBeVisible();
  }
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  for (const t of [a, b]) {
    const row = page.locator('.trow', { has: page.getByRole('button', { name: `Open “${t}”` }) });
    await expect(row.getByLabel('Important')).toHaveCount(0);
  }

  // Esc stops selecting without changing anything.
  await startSelecting(page, a, phone);
  await expect(bar).toContainText('1 selected');
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);

  await startSelecting(page, a, phone);
  await page.getByRole('button', { name: `Select “${b}”` }).click();
  await bar.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('status')).toContainText('Finished 2 tasks');

  // Select all picks only what is shown: the finished tasks sit in a folded group and stay out.
  const c = unique(info, 'Return the drill');
  await add(page, `${c} today`);
  await startSelecting(page, c, phone);
  await bar.getByRole('button', { name: 'Select all' }).click();
  await expect(page.locator('.trow.selected', { hasText: c })).toHaveCount(1);
  for (const t of [a, b]) await expect(page.locator('.trow.selected', { hasText: t })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
});

test('a task can remind more than once, and again until it is done', async ({ page }, info) => {
  const title = unique(info, 'Collect the suit');
  await signIn(page);
  // Tomorrow, so none of the times has gone by when the test runs.
  await add(page, `${title} tomorrow 8pm`);
  await page.getByRole('button', { name: `Open “${title}”` }).click();
  await page.getByLabel('Reminder').selectOption('at-time');
  await expect(page.getByText('Reminds you: Tomorrow at 20:00.')).toBeVisible();
  await page.getByRole('button', { name: 'Add another reminder' }).click();
  await expect(page.getByLabel('Also')).toHaveValue('10-min');
  await expect(page.getByText('Reminds you: Tomorrow at 19:50, then 1 more time.')).toBeVisible();
  await page.getByLabel('Again until done').selectOption('1-hour');
  await expect(page.getByText('Reminds you: Tomorrow at 19:50, then 3 more times.')).toBeVisible();
  await expect(page.getByText('Comes back until it’s done, up to 10 pm.')).toBeVisible();
  await page.getByLabel('Also').selectOption('none');
  await expect(page.getByLabel('Also')).toHaveCount(0);
  await expect(page.getByText('Reminds you: Tomorrow at 20:00, then 2 more times.')).toBeVisible();
});

test('the daily goal shows quietly beside the plan', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The goal is one setting for both devices; one run is enough');
  await signIn(page);
  // Wait for the first sync, so the saved settings are in before one is changed.
  const synced = page.waitForResponse((r) => r.url().endsWith('/api/sync'));
  await page.goto('/settings');
  await synced;
  await page.waitForTimeout(300);
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/sync') && (r.request().postData() ?? '').includes('"dailyGoal":2'));
  await page.getByLabel('Daily goal').selectOption('2');
  await saved;
  await page.goto('/');
  const goal = page.locator('.plan-goal');
  await expect(goal).toHaveText(/Today \d of 2|Today’s goal of 2 is done/);
  for (const t of [unique(info, 'Water the plants'), unique(info, 'Fold the washing')]) {
    await add(page, `${t} today`);
    await page.getByRole('checkbox', { name: `Finish “${t}”` }).click();
  }
  await expect(goal).toHaveText('Today’s goal of 2 is done');
  await page.goto('/settings');
  await page.getByLabel('Daily goal').selectOption('0');
  await page.goto('/');
  await expect(goal).toHaveCount(0);
});
