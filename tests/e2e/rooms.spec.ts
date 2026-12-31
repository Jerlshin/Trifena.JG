import { expect, test } from '@playwright/test';
import { fullLife } from '../fullLife';
import { screens, sound } from './look';
import { offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const rooms = [
  'habits',
  'tasks',
  'goals',
  'rhythm',
  'notes',
  'journal',
  'scripture',
  'decisions',
  'money',
  'analytics',
  'body',
  'library',
  'people',
  'travel',
  'home',
  'hearth',
];
/** The longest words people write, and a script that needs more height than Latin letters. */
const extremes = [
  'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft',
  'வாழ்க்கையின் அமைதியான நாட்கள் மற்றும் நினைவுகள்',
];
const stretched = () => {
  const met: Record<string, number> = {};
  return fullLife().map(([path, doc]) => {
    const payload = Reflect.get(doc, 'payload') as { title?: string } | undefined;
    const module = /\/modules\/([^/]+)\/items\//.exec(path)?.[1];
    if (!module || typeof payload?.title !== 'string') return [path, doc];
    met[module] = (met[module] ?? 0) + 1;
    const title = extremes[(met[module] ?? 0) - 1];
    return [path, title ? { ...doc, payload: { ...payload, title } } : doc];
  }) as [string, unknown][];
};

for (const { width, height, theme } of screens)
  test(`every room with two years of records, ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await offlineRates(page);
    await settle(page, stretched(), theme);
    for (const room of rooms)
      await test.step(room, async () => {
        await page.goto(`/p/${room}`);
        await expect(page.locator('h1').first()).toBeVisible();
        await expect.soft(sound(page), room).resolves.toBeUndefined();
        if (process.env.SHOTS)
          await page.screenshot({ path: `${process.env.SHOTS}/${width}-${theme}-${room}.png` });
      });
    // Rates are kept away from the test, so those requests fail on purpose.
    expect(errors.filter((e) => !/Failed to load resource|net::ERR_FAILED/.test(e))).toEqual([]);
  });
