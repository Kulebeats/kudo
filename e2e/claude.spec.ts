import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

// The access key for Claude is made in Connections, shown once, and opens the connector's address.

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/).first()).toBeVisible();
}

test('a key made in Connections lets Claude add a task, until the key is removed', async ({ page, request }, info) => {
  await signIn(page);
  await page.goto('/connections');
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Claude', exact: true }) });
  const name = `Key ${info.project.name}${Date.now() % 100000}`;
  await section.getByLabel('Name (optional)').fill(name);
  await section.getByRole('button', { name: 'Make a key' }).click();
  await expect(section.getByText('Copy the key now.')).toBeVisible();
  const key = (await section.locator('.claude-value').nth(1).textContent())!;
  expect(key).toMatch(/^lelo_/);

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const call = (title: string) =>
    request.post('/mcp', {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_task', arguments: { title, day: today } } },
    });
  const title = `From Claude ${info.project.name}${Date.now() % 100000}`;
  expect((await call(title)).status()).toBe(200);

  // The key is gone from the page after a reload; the task Claude added is in the app.
  await page.reload();
  await expect(section.getByText(name)).toBeVisible();
  await expect(page.getByText(key)).toHaveCount(0);

  await section.getByRole('button', { name: `Remove the key ${name}` }).click();
  await expect(section.getByText(name)).toHaveCount(0);
  expect((await call('Should not arrive')).status()).toBe(401);

  await page.goto('/');
  await expect(page.getByText(title).first()).toBeVisible();
});
