import { expect, test } from '@playwright/test';
import { fullLife } from '../fullLife';
import { faint } from './painted';
import { offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });

// The glass lets the land through, so the words are measured against what is really behind them.
const rooms = ['/', '/p/habits', '/p/notes', '/p/scripture', '/p/money', '/river', '/settings'];
const lights = ['Morning', 'Golden hour', 'Evening', 'Night'] as const;

for (const world of ['River valley', 'Open coast'])
  for (const light of lights)
    for (const [size, width, height] of [
      ['desktop', 1440, 900],
      ['phone', 390, 844],
    ] as const)
      test(`words stay readable on the picture, ${world}, ${light}, ${size}`, async ({ page }) => {
        test.setTimeout(60_000);
        await page.setViewportSize({ width, height });
        await page.clock.setFixedTime(new Date('2026-06-18T10:30:00+02:00'));
        await offlineRates(page);
        await settle(page, fullLife(), light === 'Night' || light === 'Evening' ? 'dark' : 'light');
        await page.goto('/settings');
        const main = page.locator('main');
        await main.getByRole('button', { name: light, exact: true }).click();
        const print = main.getByRole('button', { name: world });
        if ((await print.getAttribute('aria-pressed')) !== 'true') await print.click();
        await expect(print).toHaveAttribute('aria-pressed', 'true');
        for (const room of rooms) {
          await page.goto(room);
          await expect(page.locator('h1').first()).toBeVisible();
          await expect(page.locator('.skeleton')).toHaveCount(0);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(250);
          expect.soft(await faint(page), room).toEqual([]);
        }
      });
