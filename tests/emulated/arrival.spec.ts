import { expect, type Page, test } from '@playwright/test';
import { onboard } from './house';

// The emulator stands in for Google's pages and lives on another port, which the policy of the real
// site rightly knows nothing about.
test.use({
  bypassCSP: true,
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const google = (page: Page) => page.getByRole('button', { name: 'Continue with Google' });
/** Signs in through the window itself, as a new person or as the one who was here before. */
async function through(page: Page, name: string, known = false) {
  const opened = page.waitForEvent('popup');
  await google(page).last().tap();
  const popup = await opened;
  if (known) await popup.getByText(name).first().click();
  else {
    await expect(async () => {
      await popup.locator('#add-account-button').click();
      await expect(popup.locator('#email-input')).toBeVisible({ timeout: 500 });
    }).toPass();
    await popup.locator('#email-input').fill(`${name}@example.com`);
    await popup.locator('#display-name-input').fill(name);
    await popup.getByRole('button', { name: /Sign in with/ }).click();
  }
}

test('signing in ends at Home, from a chapter, from an old address and after signing out', async ({
  page,
}, { repeatEachIndex }) => {
  const name = `Ada${Date.now() % 1e6}${repeatEachIndex}`;
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(e.message));
  await page.goto('/#ownership');
  await through(page, name);
  // Somebody new sees the introduction once.
  await expect(page.getByRole('button', { name: /Choose modules/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await onboard(page);

  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sign out' }).tap();
  await expect(google(page).first()).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => localStorage.getItem('trifena.boot.v1'))).toBeNull();

  // An address from before the session ended, opened while signed out and read to the end.
  await page.goto('/p/money');
  await google(page).last().scrollIntoViewIfNeeded();
  await through(page, name, true);
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('.dock')).toHaveAttribute('data-low', 'false');

  // The session ends without a word from this device, and then someone sends an invitation.
  await page.goto('/healthz');
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open('firebaseLocalStorageDb');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const clear = open.result.transaction('firebaseLocalStorage', 'readwrite');
          clear.objectStore('firebaseLocalStorage').clear();
          clear.oncomplete = () => done();
        };
      }),
  );
  await page.goto('/#invite=ABCD-EFGH-JKLM');
  await expect(google(page).first()).toBeVisible();
  await expect(page).toHaveURL(/#invite=ABCD-EFGH-JKLM$/);
  expect(broken).toEqual([]);
});

test('closing the Google window says so and leaves the button ready', async ({ page }) => {
  await page.goto('/');
  const opened = page.waitForEvent('popup');
  await google(page).first().tap();
  await (await opened).close();
  await expect(page.getByText(/window closed before/).first()).toBeVisible({ timeout: 20_000 });
  await expect(google(page).first()).toBeEnabled();
});
