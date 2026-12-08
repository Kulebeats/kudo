import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

// The browser's speech service is replaced by a stand-in that "hears" what the test says.
declare global {
  interface Window {
    hear(text: string, final?: boolean): void;
  }
}

async function withFakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      results: { isFinal: boolean; length: number; 0: { transcript: string } }[] = [];
      start() {
        window.hear = (text, final = true) => {
          const result = { isFinal: final, length: 1, 0: { transcript: text } };
          const last = this.results.at(-1);
          if (last && !last.isFinal) this.results[this.results.length - 1] = result;
          else this.results.push(result);
          const results = Object.assign([...this.results], { length: this.results.length });
          this.onresult?.({ resultIndex: this.results.length - 1, results });
        };
      }
      stop() {
        setTimeout(() => this.onend?.(), 0);
      }
      abort() {
        this.stop();
      }
    }
    // Newer Chromium has its own SpeechRecognition as well as the webkit one: replace both.
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition'])
      Object.defineProperty(window, name, { value: FakeRecognition, configurable: true, writable: true });
  });
}

let n = 0;
const unique = (info: { project: { name: string } }, text: string) => `${text} ${info.project.name}${Date.now() % 100000}${n++}`;

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/to do today|Nothing left for today/)).toBeVisible();
}

test('speaking tasks puts each one on its own line, read the same as typing', async ({ page }, info) => {
  await withFakeSpeech(page);
  await signIn(page);
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  const milk = unique(info, 'Buy milk');
  const bank = unique(info, 'Call the bank');

  await page.getByRole('button', { name: 'Speak tasks' }).click();
  const stop = page.getByRole('button', { name: 'Stop listening' });
  await expect(stop).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Listening. Say “next task” between tasks')).toBeVisible();

  await page.evaluate((t) => window.hear(t, false), `${milk} tomor`);
  await expect(page.locator('.heard')).toContainText(`${milk} tomor`);
  await page.evaluate((t) => window.hear(t), `${milk} tomorrow next task ${bank} on Friday at 3 p.m.`);

  const box = page.getByRole('textbox', { name: 'Add a task', exact: true });
  await expect(box).toHaveValue(`${milk} tomorrow\n${bank} on Friday at 3 p.m`);
  await stop.click();
  await expect(page.getByRole('button', { name: 'Speak tasks' })).toBeVisible();

  await page.getByRole('button', { name: 'Add 2' }).click();
  await expect(page.getByText('Added 2 tasks')).toBeVisible();
  if (await page.getByRole('button', { name: 'Close' }).first().isVisible()) await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: `Open “${milk}”` })).toBeVisible();
  await expect(page.getByRole('button', { name: `Open “${bank}”` })).toBeVisible();
});

test('speaking into notes adds to what is there and saves it', async ({ page }, info) => {
  await withFakeSpeech(page);
  await signIn(page);
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  const title = unique(info, 'Plan the trip');
  const box = page.getByRole('textbox', { name: 'Add a task', exact: true });
  await box.fill(`${title} tomorrow`);
  await box.press('Enter');
  await expect(page.getByRole('status')).toContainText(`Added “${title}”`);
  if (await page.getByRole('button', { name: 'Close' }).first().isVisible()) await page.keyboard.press('Escape');

  await page.getByRole('button', { name: `Open “${title}”` }).click();
  const notes = page.getByRole('textbox', { name: 'Notes' });
  await notes.fill('Book flights.');
  await page.getByRole('button', { name: 'Speak notes' }).click();
  // Two phrases finishing at once both count.
  await page.evaluate(() => {
    window.hear('Ask about the visa.');
    window.hear('Pack the charger.');
  });
  await expect(notes).toHaveValue('Book flights. Ask about the visa. Pack the charger.');
  // Words the browser finishes after leaving the box are still saved.
  await page.evaluate(() => window.hear('Call the', false));
  await notes.blur();
  await page.evaluate(() => window.hear('Call the hotel.'));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: `Open “${title}”` }).click();
  await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue('Book flights. Ask about the visa. Pack the charger. Call the hotel.');
});

test('without a speech service there is no mic button', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });
  await signIn(page);
  if (await page.locator('.bottom-add .add-box').isVisible()) await page.locator('.bottom-add .add-box').click();
  await expect(page.getByRole('textbox', { name: 'Add a task', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Speak tasks' })).toHaveCount(0);
});
