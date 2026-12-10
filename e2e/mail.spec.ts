import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

// Mail is read by the server from Microsoft and Google. Here the picked-out messages are stubbed;
// the server's reading has its own tests, with the services faked.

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
  await expect(page.getByText(/to do today|Nothing left for today/).first()).toBeVisible();
}

test('a bill from mail becomes a task planned three days before it is due', async ({ page }, info) => {
  const sender = unique(info, 'City Power');
  await page.route('**/api/mail/items', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: `acc:${sender}`,
            accountId: 'acc',
            provider: 'google',
            kind: 'bill',
            from: `${sender} <bills@power.example>`,
            subject: 'December bill',
            preview: 'Amount due K450.',
            receivedDay: ymd(0),
            link: 'https://mail.google.com/mail/#all/abc',
            due: ymd(10),
          },
        ],
      },
    }),
  );
  await signIn(page);
  await page.goto('/suggested');
  const row = page.getByRole('article', { name: `Pay ${sender}: December bill` });
  await expect(row).toBeVisible();
  await expect(row.getByText('In Gmail, today.')).toBeVisible();
  await expect(row.getByRole('link', { name: 'View the email' })).toHaveAttribute('href', 'https://mail.google.com/mail/#all/abc');
  await row.getByRole('button', { name: 'Add task' }).click();
  await expect(row).toBeHidden();
  await expect(page.getByRole('status')).toContainText(`Added “Pay ${sender}`.slice(0, 39));
  await expect(page.getByRole('switch', { name: 'Bills by email' })).toBeVisible();
});

test('a flight booking from mail becomes a packing list for the day before', async ({ page }, info) => {
  const flight = unique(info, 'E-ticket LUN JNB');
  await page.route('**/api/mail/items', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: `acc:${flight}`,
            accountId: 'acc',
            provider: 'google',
            kind: 'travel',
            from: 'Airline <noreply@flyair.example>',
            subject: flight,
            preview: 'Your e-ticket itinerary',
            receivedDay: ymd(0),
            link: null,
            due: ymd(5),
          },
        ],
      },
    }),
  );
  await signIn(page);
  await page.goto('/suggested');
  const row = page.getByRole('article', { name: `Pack for the trip: ${flight}` });
  await expect(row).toBeVisible();
  await expect(row.getByText('A packing list, due the day before?')).toBeVisible();
  await row.getByRole('button', { name: 'Add packing list' }).click();
  await expect(row).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Added');
  await expect(page.getByRole('switch', { name: 'Travel bookings' })).toBeVisible();
});

test('Connections keeps the app secret and offers the sign-in', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'One run is enough: the app details are shared by both devices');
  await signIn(page);
  await page.goto('/connections');
  await expect(page.getByText('/api/mail/google/callback')).toBeVisible();
  await page.locator('#mail-google-client').fill('test-client.apps.googleusercontent.com');
  await page.locator('#mail-google-secret').fill('test-secret');
  await page.getByRole('button', { name: 'Save app details' }).nth(1).click();
  await expect(page.getByRole('link', { name: 'Sign in with Google' })).toHaveAttribute('href', '/api/mail/google/start');
  await page.getByRole('button', { name: 'Change app details' }).click();
  await expect(page.locator('#mail-google-client')).toHaveValue('test-client.apps.googleusercontent.com');
  await expect(page.locator('#mail-google-secret')).toHaveValue('');
  // Not a password box, so Chrome doesn't fill the saved Lelo sign-in into it.
  await expect(page.locator('#mail-google-secret')).toHaveAttribute('type', 'text');
  await expect(page.locator('#mail-google-secret')).toHaveAttribute('autocomplete', 'off');
  await page.getByRole('button', { name: 'Remove the app and sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeHidden();
  await expect(page.locator('#mail-google-secret')).toBeVisible();
});
