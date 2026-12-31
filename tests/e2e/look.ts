import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Every WCAG 2.1 A and AA violation axe can see, with the element and the reason. */
export async function scan(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return result.violations.map((v) => [v.id, v.nodes.map((n) => [n.html, n.failureSummary])]);
}
/** Rows and cards that cover each other pass every accessibility rule, so look for them directly. */
export function overlaps(page: Page) {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const parent of document.querySelectorAll(
      'main .stack, main .page, main .panel, main .line',
    )) {
      const boxes = [...parent.children]
        .filter((c) => !['absolute', 'fixed'].includes(getComputedStyle(c).position))
        .map((c) => [c, c.getBoundingClientRect()] as const)
        .filter(([, r]) => r.width > 1 && r.height > 1);
      boxes.forEach(([a, r], i) => {
        for (const [b, s] of boxes.slice(i + 1))
          if (
            Math.min(r.right, s.right) - Math.max(r.left, s.left) > 2 &&
            Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 2
          )
            found.push(`${a.textContent?.slice(0, 40)} / ${b.textContent?.slice(0, 40)}`);
      });
    }
    // Nothing inside a page may leave the normal flow and float over its neighbours.
    for (const e of document.querySelectorAll('main .line, main .panel'))
      if (getComputedStyle(e).position === 'fixed')
        found.push(`fixed: ${e.textContent?.slice(0, 40)}`);
    return found;
  });
}
/** What every pictured page has to hold: accessible, nothing covered, never wider than the screen. */
export async function sound(page: Page) {
  await expect(page.locator('.skeleton')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  expect(await scan(page)).toEqual([]);
  expect(await overlaps(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
/**
 * Inside a room the dock is only a thread at the edge. This brings it forward the way a person
 * does: with a mouse that comes near, or a tap on the thread.
 */
export async function summon(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Living Dock' });
  if ((await nav.getAttribute('data-low')) !== 'true') return;
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  if (await page.evaluate(() => navigator.maxTouchPoints > 0))
    await page.getByRole('button', { name: 'Show Living Dock' }).tap();
  else await page.mouse.move(width / 2, height - 8);
  await expect(nav).toHaveAttribute('data-low', 'false');
  // A press right after it opened still counts for the thread.
  await page.waitForTimeout(260);
}
/** The Horizon Bar goes away while someone reads or writes. The top edge calls it back. */
export async function lookUp(page: Page) {
  const bar = page.locator('.horizon');
  if ((await bar.getAttribute('data-tucked')) !== 'true') return;
  await page.mouse.move((page.viewportSize()?.width ?? 0) / 2, 4);
  await expect(bar).toHaveAttribute('data-tucked', 'false');
}
export const screens = (
  [
    [1440, 900],
    [820, 1180],
    [390, 844],
  ] as const
).flatMap(([width, height]) =>
  (['light', 'dark'] as const).map((theme) => ({ width, height, theme })),
);
