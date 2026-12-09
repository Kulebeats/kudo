import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/)).toBeVisible();
}

test('asks for the password and refuses a wrong one', async ({ page }) => {
  await page.goto('/backlog');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter your password.');
  await page.getByLabel('Password', { exact: true }).fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('That password is not right.');
  // The address asked for is still there after signing in.
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Backlog', level: 1 })).toBeVisible();
});

test('stays signed in after a reload and signs out from Settings', async ({ page }) => {
  await signIn(page);
  await page.reload();
  await expect(page.getByText(/to do today|Nothing left for today/)).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByText('App version')).toBeVisible();
  await expect(page.locator('.row', { hasText: 'Server version' })).toContainText(/\d+\.\d+\.\d+/);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('shows the PC shell: sidebar, kinds, lists and a sidebar that folds away', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc');
  await signIn(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const name of ['Plan', 'Suggested', 'Backlog', 'Insights', 'Connections', 'People', 'Work', 'Errands', 'Projects', 'Groceries']) {
    await expect(nav.getByRole('link', { name: new RegExp(`^${name}( \\d+)?$`) })).toBeVisible();
  }
  await expect(nav.getByRole('link', { name: /^Plan/ })).toHaveAttribute('aria-current', 'page');

  await nav.getByRole('link', { name: /^Insights/ }).click();
  await expect(page).toHaveURL(/\/insights$/);
  await expect(page.getByRole('heading', { name: 'Insights', level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByText(/to do today|Nothing left for today/)).toBeVisible();

  await page.getByRole('button', { name: 'Kinds' }).click();
  await expect(nav.getByRole('link', { name: /^People/ })).toBeHidden();

  await page.getByRole('button', { name: 'Hide sidebar' }).click();
  await expect(nav).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Show sidebar' })).toBeVisible();
});

test('shows the phone shell: bottom tabs and no sidebar', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone');
  await signIn(page);
  await expect(page.locator('.side')).toHaveCount(0);
  const tabs = page.getByRole('navigation', { name: 'Main' });
  await expect(tabs.getByRole('link')).toHaveText(['Plan', 'Backlog', 'Lists', 'Insights']);

  await tabs.getByRole('link', { name: 'Lists' }).click();
  await page.getByRole('link', { name: 'Open Groceries' }).click();
  await expect(page.getByRole('heading', { name: 'Groceries', level: 1 })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Lists' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kinds, lists and views', level: 1 })).toBeVisible();

  await tabs.getByRole('link', { name: 'Plan' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('link', { name: 'Connections' })).toBeVisible();

  // Nothing is wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('switches theme, remembers it and follows the system', async ({ page }) => {
  await signIn(page);
  await page.goto('/settings');
  const html = page.locator('html');
  const theme = page.getByRole('group', { name: 'Theme' });

  await theme.getByRole('button', { name: 'Dark' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(28, 31, 36)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1C1F24');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await theme.getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');

  await theme.getByRole('button', { name: 'System' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.getByRole('switch', { name: 'Higher contrast' }).click();
  await expect(html).toHaveAttribute('data-contrast', 'high');
  await page.getByRole('switch', { name: 'Higher contrast' }).click();
});

test('is installable: manifest, icons and a service worker', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ name: 'Lelo', display: 'standalone', start_url: '/' });
  for (const icon of manifest.icons as { src: string }[]) {
    const res = await request.get(icon.src);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');
  }
  expect((manifest.icons as { purpose: string }[]).some((i) => i.purpose === 'maskable')).toBe(true);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toMatch(/\/$/);
});

test('opens with no connection once it has been loaded', async ({ page, context }) => {
  await signIn(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No connection' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/)).toBeVisible();
});

test('the component sheet opens its drawer and sheet', async ({ page }) => {
  await signIn(page);
  await page.goto('/components');
  await page.getByRole('button', { name: 'Open drawer' }).click();
  await expect(page.getByRole('dialog', { name: 'Task details' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Task details' })).toBeHidden();
  await page.getByRole('button', { name: 'Open sheet' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog', { name: 'Pick a day' })).toBeHidden();
});
