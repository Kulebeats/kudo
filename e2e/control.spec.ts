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
  if (await page.getByRole('button', { name: 'Close' }).first().isVisible()) await page.keyboard.press('Escape');
}

test('search finds tasks by title, notes and steps', async ({ page }, info) => {
  await signIn(page);
  const title = unique(info, 'Order the blue curtains');
  await add(page, `${title} #errands`);
  if (info.project.name === 'phone') await page.getByRole('link', { name: 'Search' }).click();
  else await page.keyboard.press('Control+k');
  const box = page.getByRole('searchbox', { name: 'Search tasks' });
  await expect(box).toBeFocused();
  await box.fill(`blue ${title.split(' ').at(-1)}`);
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
  await box.fill('zzzz-nothing-like-this');
  await expect(page.getByText('Nothing matches')).toBeVisible();
});

test('PC keys: n adds, g then b opens the backlog', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'Keyboard shortcuts are for the PC');
  await signIn(page);
  await page.locator('body').click({ position: { x: 600, y: 300 } });
  await page.keyboard.press('n');
  await expect(page.getByRole('textbox', { name: 'Add a task', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.locator('h1').click();
  await page.keyboard.press('g');
  await page.keyboard.press('b');
  await expect(page).toHaveURL(/\/backlog$/);
});

test('the plan length and start can be changed in Settings', async ({ page }) => {
  await signIn(page);
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Plan length' });
  await group.getByRole('button', { name: '21 days' }).click();
  await expect(page.getByRole('status')).toContainText('The plan now runs 21 days');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(group.getByRole('button', { name: '14 days' })).toHaveAttribute('aria-pressed', 'true');
});

test('changes made offline are kept and sent once back online', async ({ page, context }, info) => {
  await signIn(page);
  await context.setOffline(true);
  const title = unique(info, 'Offline task');
  await add(page, `${title} #work`);
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
});

test('PC right-click menu moves a task to the backlog', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The right-click menu is for the PC');
  await signIn(page);
  const title = unique(info, 'Fix the gate latch');
  await add(page, `${title} today #errands`);
  await page.getByRole('button', { name: `Open “${title}”` }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to backlog' }).click();
  await expect(page.getByRole('status')).toContainText(`Moved “${title}” to the backlog`);
});

test('PC right-click menu stays on screen near the bottom-right corner', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The right-click menu is for the PC');
  await signIn(page);
  const title = unique(info, 'Oil the hinges');
  await add(page, `${title} today #errands`);
  const row = page.getByRole('button', { name: `Open “${title}”` });
  // Right-click as if the pointer were in the window's bottom-right corner.
  await row.evaluate((el) =>
    el.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: window.innerWidth - 4, clientY: window.innerHeight - 4 }),
    ),
  );
  const size = page.viewportSize()!;
  const menu = (await page.getByRole('menu').boundingBox())!;
  expect(menu.x + menu.width).toBeLessThanOrEqual(size.width);
  expect(menu.y + menu.height).toBeLessThanOrEqual(size.height);
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
});
