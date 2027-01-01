import { expect, test } from '@playwright/test';
import { fullLife } from '../fullLife';
import { faint } from './painted';
import { offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });

// The glass lets the land through, so the words are measured against what is really behind them.
const rooms = ['/', '/p/habits', '/p/notes', '/p/scripture', '/p/money', '/river', '/settings'];
const styles = ['Natural', 'Artistic', 'Painting'] as const;
const lights = ['Morning', 'Golden hour', 'Evening', 'Night'] as const;

for (const style of styles)
  for (const world of ['Love letter', 'River valley', 'Open coast'])
    for (const light of lights)
      for (const [size, width, height] of [
        ['desktop', 1440, 900],
        ['phone', 390, 844],
      ] as const)
        test(`words stay readable on the picture, ${style}, ${world}, ${light}, ${size}`, async ({
          page,
        }) => {
          test.setTimeout(90_000);
          await page.setViewportSize({ width, height });
          await page.clock.setFixedTime(new Date('2026-06-18T10:30:00+02:00'));
          await offlineRates(page);
          await settle(
            page,
            fullLife(),
            light === 'Night' || light === 'Evening' ? 'dark' : 'light',
          );
          await page.goto('/settings');
          const main = page.locator('main');
          await page.getByRole('tab', { name: 'Light', exact: true }).click();
          await main.getByRole('button', { name: light, exact: true }).click();
          await page.getByRole('tab', { name: 'Art', exact: true }).click();
          await main.getByRole('button', { name: style, exact: true }).click();
          await expect(page.locator('html')).toHaveAttribute('data-art', style.toLowerCase());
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
            // Home goes on from the sky to the shore, with the land behind everything in between.
            if (room === '/')
              for (const part of [0.25, 0.5, 0.75, 1]) {
                await page.evaluate((y) => {
                  scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * y);
                }, part);
                await page.waitForTimeout(80);
                expect.soft(await faint(page), `Home at ${part}`).toEqual([]);
              }
          }
        });

// Nobody has signed in yet, and the words stand straight on the print.
for (const style of styles)
  for (const world of ['Letter', 'River', 'Coast'])
    for (const [width, height] of [
      [1440, 900],
      [1100, 800],
      [820, 1180],
      [390, 844],
      [320, 640],
    ] as const)
      test(`the cover stays readable in ${world}, ${style}, at ${width}px`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width, height });
        await page.goto('/');
        await page.getByRole('button', { name: world, exact: true }).click();
        await page.getByRole('button', { name: style, exact: true }).click();
        await expect(page.locator('html')).toHaveAttribute('data-world', world.toLowerCase());
        await expect(page.locator('html')).toHaveAttribute('data-art', style.toLowerCase());
        for (const light of lights) {
          await page.getByRole('button', { name: light, exact: true }).click();
          await expect(page.locator('.cover-studio button[aria-pressed="true"]')).toHaveCount(3);
          await page.evaluate(() => {
            scrollTo(0, 0);
            return document.fonts.ready;
          });
          await page.waitForLoadState('networkidle');
          await page.waitForTimeout(250);
          expect.soft(await faint(page), light).toEqual([]);
          if ([1440, 820, 390].includes(width)) {
            for (const fraction of [0.25, 0.5, 0.75, 1]) {
              await page.evaluate((part) => {
                scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * part);
              }, fraction);
              expect.soft(await faint(page), `${light} at ${fraction}`).toEqual([]);
            }
          }
        }
      });
