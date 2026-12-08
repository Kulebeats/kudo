import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

// Calendars are read by the server from private links. Here the events answer is stubbed, so the
// tests don't depend on a real calendar; the server's reading of ICS files has its own tests.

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

interface Ev {
  id: string;
  title: string;
  startDay: string;
  endDay: string;
  start: string | null;
  end: string | null;
}

async function stubEvents(page: Page, events: Ev[]) {
  await page.route('**/api/calendar/events?*', (route) =>
    route.fulfill({
      json: {
        events: events.map((e) => ({ calendarId: 'cal-test', location: null, ...e })),
        calendars: [{ id: 'cal-test', name: 'Test calendar', source: 'other', enabled: true, fetchedAt: Date.now(), error: null }],
      },
    }),
  );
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

test('calendar events show beside the plan in each view', async ({ page }, info) => {
  const meeting = unique(info, 'Board meeting');
  await stubEvents(page, [{ id: `m-${meeting}`, title: meeting, startDay: ymd(0), endDay: ymd(0), start: '10:00', end: '11:30' }]);
  await signIn(page);
  await add(page, `${unique(info, 'Print the agenda')} today #work`);
  const events = page.getByRole('list', { name: 'On your calendar' });
  await expect(events.getByText(meeting)).toBeVisible();
  await expect(events.getByText('10:00–11:30')).toBeVisible();

  await views(page).getByRole('button', { name: 'Calendar' }).click();
  if (info.project.name === 'phone') {
    await expect(page.getByRole('button', { name: /^Today, .*on your calendar/ })).toBeVisible();
    await expect(events.getByText(meeting)).toBeVisible();
    await views(page).getByRole('button', { name: 'Day' }).click();
  } else {
    await expect(page.locator(`.cal [data-day="${ymd(0)}"]`).getByText(meeting)).toBeVisible();
    await views(page).getByRole('button', { name: 'Week' }).click();
    await expect(page.locator(`.week [data-day="${ymd(0)}"]`).getByText(meeting)).toBeVisible();
    await views(page).getByRole('button', { name: 'List' }).click();
  }
});

test('a trip on the calendar offers a packing list with the steps from Settings', async ({ page }, info) => {
  const trip = unique(info, 'Trip to the lake');
  await stubEvents(page, [{ id: `t-${trip}`, title: trip, startDay: ymd(5), endDay: ymd(8), start: null, end: null }]);
  await signIn(page);

  // Set a short list first, so the steps are known whatever earlier tests left.
  await page.goto('/settings');
  const box = page.getByLabel(/^Packing list/);
  await box.fill('Passport\nCharger\n\nSun cream');
  await box.blur();
  await expect(page.getByText('3 items')).toBeVisible();

  await page.goto('/');
  const prompt = page.getByRole('complementary', { name: 'Trip on your calendar' });
  await expect(prompt).toContainText(trip);
  await prompt.getByRole('button', { name: 'Add packing list' }).click();
  await expect(page.getByRole('status')).toContainText(`Added`);
  await expect(prompt).toBeHidden();

  await page.getByRole('button', { name: new RegExp(`^Open “Pack for ${trip}`) }).first().click();
  await expect(page.getByRole('textbox', { name: 'Step 3' })).toHaveValue('Sun cream');
  await expect(page.getByRole('textbox', { name: 'Step 2' })).toHaveValue('Charger');
  await page.keyboard.press('Escape');

  // Once handled, the same trip isn't offered again.
  await page.reload();
  await expect(page.getByText(/to do today|Nothing left for today/).first()).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Trip on your calendar' })).toBeHidden();
});

test('No thanks turns a trip down without adding anything', async ({ page }, info) => {
  const trip = unique(info, 'Flight to the conference');
  await stubEvents(page, [{ id: `f-${trip}`, title: trip, startDay: ymd(3), endDay: ymd(3), start: '07:00', end: '09:00' }]);
  await signIn(page);
  const prompt = page.getByRole('complementary', { name: 'Trip on your calendar' });
  await expect(prompt).toContainText(trip);
  await prompt.getByRole('button', { name: 'No thanks' }).click();
  await expect(prompt).toBeHidden();
  await expect(page.getByRole('button', { name: new RegExp(`^Open “Pack for ${trip}`) })).toHaveCount(0);
});

test('Connections refuses a link that is not https', async ({ page }) => {
  await signIn(page);
  await page.goto('/connections');
  await expect(page.getByRole('heading', { name: 'Calendars' })).toBeVisible();
  await page.getByLabel('Private link (ICS)').fill('http://calendar.example/feed.ics');
  await page.getByRole('button', { name: 'Add calendar' }).click();
  await expect(page.getByRole('alert')).toContainText('https://');
});
