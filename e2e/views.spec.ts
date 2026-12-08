import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

let n = 0;
const unique = (info: { project: { name: string } }, text: string) => `${text} ${info.project.name}${Date.now() % 100000}${n++}`;

function ymd(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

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

const views = (page: Page) => page.getByRole('group', { name: 'Plan view' });

test('PC week view shows the week as columns and remembers the choice', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The week view is for the PC');
  await signIn(page);
  const title = unique(info, 'Book the plumber');
  await add(page, `${title} today #errands`);
  await views(page).getByRole('button', { name: 'Week' }).click();
  const today = page.locator(`[data-day="${ymd(0)}"]`);
  await expect(today).toContainText('Today');
  await expect(today.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
  await expect(page.getByText(/Week \d of \d/)).toBeVisible();
  await page.reload();
  await expect(views(page).getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true');
  await views(page).getByRole('button', { name: 'List' }).click();
});

test('PC calendar shows the whole plan and a task drags onto a day', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'Dragging is for the PC');
  await signIn(page);
  const title = unique(info, 'Draft the speech');
  await add(page, `${title} #work`);
  await views(page).getByRole('button', { name: 'Calendar' }).click();
  await expect(page.getByText('The whole plan')).toBeVisible();
  const days = page.locator('.cal [data-day]');
  expect(await days.count()).toBeGreaterThanOrEqual(14);
  const chip = page.locator('.unplanned .wchip', { has: page.getByRole('button', { name: `Open “${title}”` }) });
  const tomorrow = page.locator(`.cal [data-day="${ymd(1)}"]`);
  // Drive the drag with real drag events, so a long list between the two can't push the day off screen.
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await chip.dispatchEvent('dragstart', { dataTransfer: transfer });
  await tomorrow.dispatchEvent('dragover', { dataTransfer: transfer });
  await tomorrow.dispatchEvent('drop', { dataTransfer: transfer });
  await chip.dispatchEvent('dragend', { dataTransfer: transfer });
  await expect(page.getByRole('status')).toContainText(`Planned “${title}” for tomorrow`);
  await expect(tomorrow.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
  await expect(page.locator('.unplanned').getByRole('button', { name: `Open “${title}”` })).toHaveCount(0);
  await views(page).getByRole('button', { name: 'List' }).click();
});

test('phone calendar lists the day you tap', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'The phone calendar');
  await signIn(page);
  const title = unique(info, 'Return the drill');
  await add(page, `${title} tomorrow #errands`);
  await views(page).getByRole('button', { name: 'Calendar' }).click();
  await expect(page.locator('.group-head', { hasText: /^Today, / })).toBeVisible();
  await page.getByRole('button', { name: /^Tomorrow, .*open$/ }).click();
  await expect(page.locator('.group-head', { hasText: /^Tomorrow, / })).toBeVisible();
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
  await views(page).getByRole('button', { name: 'Day' }).click();
});
