import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { offlineRates, onboard, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB' });

async function audit(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes.map((n) => [n.html, n.failureSummary])]),
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

test.describe('Trifena v2.0 — Core Fabric, Tier 2 Life-OS, Forge & Mobile Craft', () => {
  test('Mobile PWA (390x844): deduplicated bottom bar (0 duplicate Plugins), Omnibox & More drawer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await onboard(page);

    const nav = page.getByRole('navigation', { name: 'Mobile bottom navigation' });
    await expect(nav).toBeVisible();
    // Fix verified: never renders duplicate Plugins buttons!
    expect(
      await nav.getByRole('button', { name: 'Plugins', exact: true }).count(),
    ).toBeLessThanOrEqual(1);
    await expect(nav.getByRole('button', { name: 'Home', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
    await audit(page);

    // Open More destinations drawer -> verify River, Forge & Low-Battery toggle
    await page.getByRole('button', { name: 'More destinations' }).click();
    await expect(page.getByRole('button', { name: /The River/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Trifena Forge/ })).toBeVisible();
    await page.getByRole('button', { name: /Turn on Low-Battery Mode/ }).click();
    await expect(page.getByText(/Low-Battery Mode/i).first()).toBeVisible();
    await audit(page);
  });

  test('Desktop Light & Dark: Scenes, The River, Tier 2 Life-OS modules, Forge Studio & Rituals', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await offlineRates(page);
    await settle(page, []);

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    // 1. Dashboard Context Modes (Scenes) + Universal Omnibox
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
    await page.getByRole('button', { name: 'Quick capture' }).click();
    const omnibox = page.getByLabel('Universal quick capture');
    await expect(omnibox).toBeVisible();
    await omnibox.fill('read Deep Work');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(/Saved to Library/i)).toBeVisible();

    // 2. Verify all 8 new Tier 2 Life-OS modules boot cleanly with 0 axe violations
    const tier2: Array<[string, RegExp]> = [
      ['/p/rhythm', /Time, Rhythm/i],
      ['/p/body', /Body, Fitness/i],
      ['/p/people', /^People$/i],
      ['/p/travel', /Travel & Packing/i],
      ['/p/home', /Home, Chores/i],
      ['/p/library', /Books, Media/i],
      ['/p/decisions', /Decisions & Life Ledger/i],
      ['/p/hearth', /Hearth, Meals/i],
    ];
    for (const [route, heading] of tier2) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
      await audit(page);
    }

    // Verify our Omnibox-captured book arrived in Library!
    await page.goto('/p/library');
    await page.getByRole('button', { name: 'Want', exact: true }).click();
    await expect(page.getByText('Deep Work')).toBeVisible();

    // 3. The River (Unified Timeline: Stream & Story Mode)
    await page.goto('/river');
    await expect(page.getByRole('heading', { name: /The River/i })).toBeVisible();
    await page.getByRole('button', { name: 'Story Mode', exact: true }).click();
    await audit(page);

    // 4. Trifena Forge: Install 1-tap Espresso blueprint & log an entry
    await page.goto('/forge');
    await expect(page.getByRole('heading', { name: /Craft your own modules/i })).toBeVisible();
    await audit(page);
    await page.getByRole('button', { name: 'Install blueprint' }).first().click();
    await expect(page.getByRole('heading', { name: 'Espresso Dial-In' })).toBeVisible();
    await page.getByRole('button', { name: 'Log entry' }).click();
    await page.getByLabel('Entry title').fill('Morning Cortado');
    await page.getByLabel('Bean / Roaster').fill('La Cabra');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Morning Cortado')).toBeVisible();
    await audit(page);

    // 5. Rituals + Dark Mode check
    await page.goto('/rituals');
    await expect(page.getByRole('heading', { name: /Shared Rituals/i })).toBeVisible();
    await audit(page);

    await page.goto('/settings');
    await page.getByRole('button', { name: 'dark', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await audit(page);

    expect(errors).toEqual([]);
  });
});
