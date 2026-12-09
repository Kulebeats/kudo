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

async function stubEvents(page: Page, events: object[]) {
  await page.route('**/api/calendar/events?*', (route) =>
    route.fulfill({ json: { events: events.map((e) => ({ calendarId: 'cal-test', location: null, ...e })), calendars: [] } }),
  );
}

const card = (page: Page, name: string | RegExp) => page.getByRole('article', { name });

test('a deadline that is not planned in time is suggested, and accepting plans it', async ({ page }, info) => {
  await stubEvents(page, []);
  await signIn(page);
  const title = unique(info, 'Renew the licence');
  // Due the day after tomorrow with no day: nothing plans it before its deadline.
  const due = new Date();
  due.setDate(due.getDate() + 2);
  await add(page, `${title} by ${due.getDate()} ${due.toLocaleString('en', { month: 'short' }).toLowerCase()}`);
  await page.goto('/suggested');
  const row = card(page, title);
  await expect(row).toContainText('It has no day yet');
  await row.getByRole('button', { name: 'Plan for today' }).click();
  await expect(row).toBeHidden();
  await page.goto('/');
  await expect(page.getByRole('button', { name: `Open “${title}”` })).toBeVisible();
});

test('a calendar event gets a get-ready task, offered once', async ({ page }, info) => {
  const meeting = unique(info, 'Budget review');
  await stubEvents(page, [{ id: `m-${meeting}`, title: meeting, startDay: ymd(3), endDay: ymd(3), start: '10:00', end: '11:00' }]);
  await signIn(page);
  await page.goto('/suggested');
  const row = card(page, `Get ready for ${meeting}`);
  await expect(row).toContainText('From your calendar');
  await row.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByRole('status')).toContainText('Added');
  await expect(row).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'What Lelo looks at' })).toBeVisible();
  await expect(card(page, `Get ready for ${meeting}`)).toBeHidden();
});

test('Not now turns one down, and a rule can be switched off and on', async ({ page }, info) => {
  const one = unique(info, 'Interview');
  const two = unique(info, 'Dentist');
  await stubEvents(page, [
    { id: `a-${one}`, title: one, startDay: ymd(2), endDay: ymd(2), start: '09:00', end: '10:00' },
    { id: `b-${two}`, title: two, startDay: ymd(4), endDay: ymd(4), start: '15:00', end: '15:30' },
  ]);
  await signIn(page);
  await page.goto('/suggested');
  await card(page, `Get ready for ${one}`).getByRole('button', { name: 'Not now' }).click();
  await expect(card(page, `Get ready for ${one}`)).toBeHidden();
  await expect(card(page, `Get ready for ${two}`)).toBeVisible();

  await card(page, `Get ready for ${two}`).getByRole('button', { name: 'Stop suggesting these' }).click();
  await expect(card(page, `Get ready for ${two}`)).toBeHidden();
  const rule = page.getByRole('switch', { name: 'Getting ready for events' });
  await expect(rule).not.toBeChecked();
  const back = page.waitForResponse((r) => r.url().endsWith('/api/sync') && (r.request().postData() ?? '').includes('"muted":[]'));
  await rule.click();
  await back;
  await expect(card(page, `Get ready for ${two}`)).toBeVisible();
  await expect(card(page, `Get ready for ${one}`)).toBeHidden();
});

test('switching Trips off also hides the packing prompt on the plan', async ({ page }, info) => {
  const trip = unique(info, 'Trip to the hills');
  await stubEvents(page, [{ id: `h-${trip}`, title: trip, startDay: ymd(6), endDay: ymd(9), start: null, end: null }]);
  await signIn(page);
  const prompt = page.getByRole('complementary', { name: 'Trip on your calendar' });
  await expect(prompt).toContainText(trip);
  await page.goto('/suggested');
  const rule = page.getByRole('switch', { name: 'Trips' });
  await rule.click();
  await expect(rule).not.toBeChecked();
  await page.goto('/');
  await expect(page.getByText(/to do today|Nothing left for today/).first()).toBeVisible();
  await expect(prompt).toBeHidden();
  // Back on, for the other tests.
  await page.goto('/suggested');
  const synced = page.waitForResponse((r) => r.url().endsWith('/api/sync') && r.request().method() === 'POST' && (r.request().postData() ?? '').includes('"muted":[]'));
  await page.getByRole('switch', { name: 'Trips' }).click();
  await expect(page.getByRole('switch', { name: 'Trips' })).toBeChecked();
  await synced;
});
