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

async function addTask(page: Page, text: string) {
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  const box = page.getByRole('textbox', { name: 'Add a task', exact: true });
  await box.fill(text);
  await box.press('Enter');
  await expect(page.getByRole('status')).toContainText('Added');
}

test('important and labelled tasks show in a saved view', async ({ page }, info) => {
  const title = unique(info, 'Chase the quote');
  const label = `w${Date.now() % 100000}${n++}`;
  await signIn(page);
  await addTask(page, `${title} @${label} ! today`);
  const row = page.locator('.trow', { has: page.getByRole('button', { name: `Open “${title}”` }) });
  await expect(row.getByLabel('Important')).toBeVisible();

  await page.goto('/lists');
  await page.getByRole('button', { name: 'Add a view' }).click();
  await page.locator('.view-form').getByLabel('Name', { exact: true }).fill(`Waiting ${label}`);
  await page.locator('.view-form').getByLabel('Label', { exact: true }).fill(`@${label}`);
  const synced = page.waitForResponse((r) => r.url().endsWith('/api/sync') && (r.request().postData() ?? '').includes(`"Waiting ${label}"`));
  await page.getByRole('button', { name: 'Add the view' }).click();
  expect((await synced).ok()).toBe(true);
  // Editing a saved view keeps the change.
  await page.getByRole('button', { name: `Edit Waiting ${label}` }).click();
  await page.locator('.view-form').getByLabel('Name', { exact: true }).fill(`Chasing ${label}`);
  await page.getByRole('button', { name: 'Save the view' }).click();
  await expect(page.getByRole('status')).toContainText(`Saved the view “Chasing`);
  await page.getByRole('link', { name: `Open Chasing ${label}` }).click();
  await expect(page.getByRole('heading', { name: `Chasing ${label}`, level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
});

test('a list splits into sections, and a template adds its lines', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'One run is enough: lists and templates are shared by both devices');
  const name = unique(info, 'Shop');
  const section = `Dairy ${n++}`;
  await signIn(page);
  await page.goto('/lists');
  await page.getByRole('textbox', { name: 'Add a list' }).fill(name);
  await page.getByRole('textbox', { name: 'Add a list' }).press('Enter');
  await page.getByRole('link', { name: `Open ${name}` }).click();
  await page.getByRole('textbox', { name: 'Add a section' }).fill(section);
  await page.getByRole('textbox', { name: 'Add a section' }).press('Enter');
  await page.getByRole('textbox', { name: `Add to ${section}` }).fill('Yoghurt');
  await page.getByRole('textbox', { name: `Add to ${section}` }).press('Enter');
  const group = page.locator('.list-section', { has: page.getByRole('button', { name: new RegExp(section) }) });
  await expect(group.getByRole('button', { name: 'Open “Yoghurt”' })).toBeVisible();

  await page.goto('/lists');
  const tpl = unique(info, 'Month end');
  await page.getByRole('textbox', { name: 'Add a template' }).fill(tpl);
  await page.getByRole('textbox', { name: 'Add a template' }).press('Enter');
  const card = page.locator('.tpl', { has: page.getByRole('textbox', { name: `Name of the template ${tpl}` }) });
  const items = card.getByLabel('Items, one per line');
  await items.fill('Pay rent\nSend invoices\nBack up phone');
  await items.blur();
  await expect(card.getByText('3 items')).toBeVisible();
  await card.getByRole('button', { name: 'Use' }).click();
  await expect(page.getByRole('status')).toContainText(`Added “${tpl}`.slice(0, 39));
  await page.goto('/');
  await expect(page.getByRole('button', { name: `Open “${tpl}”` })).toBeVisible();
});
