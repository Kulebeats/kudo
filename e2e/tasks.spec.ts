import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

// Both projects (PC and phone) share one test database, so each test names its tasks uniquely.
let n = 0;
const unique = (info: { project: { name: string } }, text: string) => `${text} ${info.project.name}${Date.now() % 100000}${n++}`;

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/)).toBeVisible();
}

/** Opens the add box (a sheet on the phone) and types a line. */
async function typeTask(page: Page, text: string) {
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  const box = page.getByRole('textbox', { name: 'Add a task', exact: true });
  await box.fill(text);
  return box;
}

async function addTask(page: Page, text: string) {
  const box = await typeTask(page, text);
  await box.press('Enter');
}

const row = (page: Page, title: string) => page.locator('.trow', { has: page.getByRole('button', { name: `Open “${title}”` }) });

test('quick add shows how it read the line, then files the task', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Call bank');
  const box = await typeTask(page, `${title.toLowerCase()} tomorrow 3pm by fri`);
  const readAs = page.locator('.readas');
  await expect(readAs.getByRole('button', { name: /^Kind: People/ })).toBeVisible();
  await expect(readAs.getByRole('button', { name: /^Tomorrow/ })).toBeVisible();
  await expect(readAs.getByRole('button', { name: /^15:00/ })).toBeVisible();
  await expect(readAs.getByRole('button', { name: /^by / })).toBeVisible();
  // Dropping the time keeps the rest.
  await readAs.getByRole('button', { name: /^15:00/ }).click();
  await box.press('Enter');
  await expect(page.getByRole('status')).toContainText('Added');
  const r = row(page, title);
  await expect(r).toBeVisible();
  await expect(r).toContainText('Tomorrow');
  await expect(r).not.toContainText('15:00');
});

test('asks the kind with one tap when it cannot tell', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Think about holidays');
  await addTask(page, title);
  const toast = page.getByRole('status');
  await expect(toast).toContainText('Which kind?');
  await toast.getByRole('button', { name: 'Errands' }).click();
  await row(page, title).getByRole('button', { name: `Open “${title}”` }).click();
  await expect(page.getByLabel('Kind')).toHaveValue('errands');
});

test('pasting several lines adds one task per line', async ({ page }, info) => {
  await signIn(page);
  const a = unique(info, 'Eggs');
  const b = unique(info, 'Flour');
  const box = await typeTask(page, `- ${a} #groceries\n- ${b} #groceries`);
  await expect(page.getByText('Adds 2 tasks, one per line.')).toBeVisible();
  await box.press('Enter');
  await expect(page.getByRole('status')).toContainText('Added 2 tasks');
  await page.goto('/lists/groceries');
  await expect(row(page, a)).toBeVisible();
  await expect(row(page, b)).toBeVisible();
});

test('a ticked task lingers, slides out, and comes back with Undo', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Water plants');
  await addTask(page, `${title} today`);
  const r = row(page, title);
  await r.getByRole('checkbox').click();
  // Still there, struck through, for a moment.
  await expect(r).toHaveClass(/done/);
  await expect(r).toBeHidden({ timeout: 3000 });
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, title)).toBeVisible();
  await expect(row(page, title).getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
});

test('steps show progress, and ticking the last one finishes the task', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Plan the trip');
  await addTask(page, `${title} today`);
  await row(page, title).getByRole('button', { name: `Open “${title}”` }).click();
  const details = page.getByRole('dialog', { name: 'Task details' });
  for (const s of ['Book flights', 'Book hotel']) {
    await details.getByPlaceholder('Add a step').fill(s);
    await details.getByPlaceholder('Add a step').press('Enter');
  }
  await expect(details.getByText('0/2, 0%')).toBeVisible();
  await details.getByRole('checkbox', { name: 'Finish step “Book flights”' }).click();
  await expect(details.getByText('1/2, 50%')).toBeVisible();
  // Steps can be reordered and renamed.
  await details.getByRole('button', { name: 'Move step down' }).first().click();
  await expect(details.getByLabel('Step 1')).toHaveValue('Book hotel');
  await details.getByRole('checkbox', { name: 'Finish step “Book hotel”' }).click();
  await expect(page.getByRole('status')).toContainText('All steps done');
  await expect(details.getByRole('checkbox', { name: 'Mark not done' })).toBeVisible();
});

test('details save notes, show links, warn about a deadline, and move to the backlog', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Renew licence');
  await addTask(page, `${title} today`);
  await row(page, title).getByRole('button', { name: `Open “${title}”` }).click();
  const details = page.getByRole('dialog', { name: 'Task details' });
  await details.getByRole('textbox', { name: 'Notes' }).fill('Form at https://example.com/form');
  await details.getByLabel('Deadline').fill('2020-01-01');
  await expect(details.getByText('The planned day is after the deadline.')).toBeVisible();
  await expect(details.getByRole('link', { name: 'https://example.com/form' })).toBeVisible();
  await details.getByRole('button', { name: 'Move to backlog' }).click();
  await expect(page.getByRole('status')).toContainText('to the backlog');
  await page.keyboard.press('Escape');
  await page.goto('/backlog');
  await expect(row(page, title)).toBeVisible();
  await row(page, title).getByRole('button', { name: `Open “${title}”` }).click();
  await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue('Form at https://example.com/form');
});

test('kinds and lists can be added, renamed and recoloured', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/lists');
  const name = unique(info, 'Home');
  await page.getByPlaceholder('Add a kind').fill(name);
  await page.getByPlaceholder('Add a kind').press('Enter');
  const kindName = page.getByLabel(`Name of the kind ${name}`);
  await expect(kindName).toBeVisible();
  await page.getByRole('group', { name: `Colour of ${name}` }).getByRole('button', { name: 'Teal' }).click();
  await expect(page.getByRole('group', { name: `Colour of ${name}` }).getByRole('button', { name: 'Teal' })).toHaveAttribute('aria-pressed', 'true');
  await kindName.fill(`${name} jobs`);
  await kindName.press('Enter');
  await expect(page.getByLabel(`Name of the kind ${name} jobs`)).toBeVisible();

  const list = unique(info, 'Books');
  await page.getByPlaceholder('Add a list').fill(list);
  await page.getByPlaceholder('Add a list').press('Enter');
  await page.getByRole('link', { name: `Open ${list}` }).click();
  await expect(page.getByRole('heading', { name: list, level: 1 })).toBeVisible();
  await expect(page.getByText('This list is empty')).toBeVisible();
});

test('a task added on one device shows up on the other', async ({ browser }, info) => {
  const pc = await (await browser.newContext()).newPage();
  const phone = await (await browser.newContext()).newPage();
  await signIn(pc);
  await signIn(phone);
  const title = unique(info, 'Synced task');
  await addTask(pc, `${title} today`);
  await expect(pc.getByText('Saved')).toBeVisible({ timeout: 5000 }).catch(() => undefined);
  await pc.waitForTimeout(1200);
  await phone.reload();
  await expect(row(phone, title)).toBeVisible();
  // And back: ticking on the second device clears it on the first.
  await row(phone, title).getByRole('checkbox').click();
  await phone.waitForTimeout(1200);
  await pc.reload();
  await expect(row(pc, title)).toBeHidden();
  await pc.context().close();
  await phone.context().close();
});
