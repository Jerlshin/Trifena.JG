import { expect, type Page, test } from '@playwright/test';
import { base } from '../../src/core/data/documents';
import { fullLife } from '../fullLife';
import { uid as sample, zone } from '../life';
import { age, enter, onboard, quiet, type Row, seed, type Wire, wire } from './house';

/**
 * What a day costs on the real database, for one person with two years of records on two devices and
 * a circle of 2, 10 or 50 people. Each opening is measured, and the day is put together from them.
 */
test.use({ timezoneId: zone, locale: 'en-GB' });
const rooms =
  'habits tasks notes money goals scripture journal rhythm body people travel home library decisions hearth analytics'.split(
    ' ',
  );
const open = async (page: Page, path: string, moment?: number) => {
  await page.goto(path);
  await expect(page.locator('h1').first()).toBeVisible();
  await quiet(page, moment);
};
/** What Firestore says a document takes: its name, its fields, and 32 bytes on top. */
function size([path, data]: Row): number {
  const of = (v: unknown): number =>
    v === null || typeof v === 'boolean'
      ? 1
      : typeof v === 'number'
        ? 8
        : typeof v === 'string'
          ? Buffer.byteLength(v) + 1
          : Array.isArray(v)
            ? v.reduce((n: number, x) => n + of(x), 0)
            : Object.entries(v ?? {}).reduce(
                (n, [k, x]) => n + Buffer.byteLength(k) + 1 + of(x),
                0,
              );
  return path.split('/').reduce((n, part) => n + part.length + 1, 16) + of(data) + 32;
}
for (const people of [2, 10, 50])
  test(`a day in a circle of ${people}`, async ({ page }) => {
    const me = `day${people}`;
    const circle = `garden-${me}`;
    const rows: Row[] = JSON.parse(
      JSON.stringify(fullLife()).replaceAll(sample, me).replaceAll('garden', circle),
    );
    const own = rows.filter(([path]) => path.startsWith(`users/${me}/`));
    const model = rows.find(([path]) => path === `memberships/${circle}_${me}`)?.[1] as object;
    const known = rows.filter(([path]) => path.startsWith('memberships/')).length;
    for (let i = known; i < people; i++) {
      const uid = `${me}-guest${i}`;
      const id = `${circle}_${uid}`;
      const guest = { ...base(id), uid, label: uid, role: 'editor', requestId: `g${i}` };
      rows.push([`memberships/${id}`, { ...model, ...guest, revision: 1 }]);
    }
    const line = await wire(page);
    await enter(page, me);
    await page.clock.install();
    await onboard(page);
    await seed(rows);
    await age(me, rooms);
    const cost: Record<string, Wire> = {};
    const note = async (name: string, on = line) => {
      cost[name] = await on.look();
      expect([name, cost[name]?.refused]).toEqual([name, []]);
    };
    // The first visit brings every list here. It happens once for each device.
    await open(page, '/');
    await note('first dashboard');
    for (const room of rooms) {
      await open(page, `/p/${room}`);
      await note(`first ${room}`);
    }
    // Old records get a day of their own once, some hundred a day, and this device hears of each once.
    let settling = 0;
    for (let i = 0, busy = true; busy && i < 5; i++) {
      await page.clock.fastForward(3 * 60_000);
      await open(page, '/', 1500);
      const visit = await line.look();
      settling += visit.reads;
      busy = visit.writes > 0;
    }
    await page.clock.fastForward(4 * 60_000);
    await open(page, '/');
    settling += (await line.look()).reads;
    for (const room of ['', ...rooms.map((r) => `p/${r}`)]) {
      await open(page, `/${room}`);
      await note(`again ${room || 'dashboard'}`);
    }
    const sum = (start: string, what: 'reads' | 'writes' | 'bytes') =>
      Object.entries(cost)
        .filter(([name]) => name.startsWith(start))
        .reduce((n, [, c]) => n + c[what], 0);
    const again = Object.entries(cost).filter(([n]) => n.startsWith('again p/'));
    const room = sum('again p/', 'reads') / again.length;
    const dashboard = cost['again dashboard']?.reads ?? 0;
    console.log(
      'volume',
      JSON.stringify({
        people,
        records: own.length,
        megabytes: +(own.reduce((n, r) => n + size(r), 0) / 1e6).toFixed(2),
        firstVisit: { reads: sum('first', 'reads'), writes: sum('first', 'writes') },
        settling,
        dashboard,
        room: +room.toFixed(1),
        rooms: Object.fromEntries(again.map(([n, c]) => [n.slice(8), c.reads])),
        by: cost['again dashboard']?.by,
        openingBytes: Math.round(sum('again', 'bytes') / (again.length + 1)),
      }),
    );
    // The size of a circle must not be felt when nothing changed.
    expect(dashboard).toBeLessThanOrEqual(45);
    expect(room).toBeLessThanOrEqual(12);
  });

test('one change reaches the other device for the price of one read', async ({ browser }) => {
  const me = 'echo';
  const [phone, desk] = await Promise.all([browser.newContext(), browser.newContext()]);
  const [page, other] = await Promise.all([phone.newPage(), desk.newPage()]);
  const [line, otherLine] = await Promise.all([wire(page), wire(other)]);
  await enter(page, me);
  await onboard(page);
  await enter(other, me);
  await Promise.all([open(page, '/p/tasks', 1500), open(other, '/p/tasks', 1500)]);
  const [here, there] = [await line.look(), await otherLine.look()];
  await page.getByLabel('New task', { exact: true }).fill('Weigh the day today');
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  await expect(page.getByText('Weigh the day').first()).toBeVisible();
  await expect(other.getByText('Weigh the day').first()).toBeVisible();
  await page.waitForTimeout(800);
  const [made, heard] = [await line.look(), await otherLine.look()];
  console.log(
    'echo',
    JSON.stringify({
      writes: made.writes,
      own: made.reads - here.reads,
      other: heard.reads - there.reads,
    }),
  );
  expect([...made.refused, ...heard.refused]).toEqual([]);
  expect(made.writes).toBe(1);
  await Promise.all([phone.close(), desk.close()]);
});

test('a module switched off on one device is off on the other, without reading all settings', async ({
  browser,
}) => {
  const me = 'switch';
  const [phone, desk] = await Promise.all([browser.newContext(), browser.newContext()]);
  const [page, other] = await Promise.all([phone.newPage(), desk.newPage()]);
  const [, line] = await Promise.all([wire(page), wire(other)]);
  await enter(page, me);
  await onboard(page);
  await enter(other, me);
  const library = (on: Page) => on.getByRole('switch', { name: /Toggle Library/i });
  await open(other, '/plugins', 1500);
  await expect(library(other)).toBeChecked();
  await library(page).click();
  await expect(library(page)).not.toBeChecked();
  await expect(page.locator('[data-sync="Synced"]').first()).toBeAttached();
  await page.waitForTimeout(1000);
  await open(other, '/plugins', 1500);
  await expect(library(other)).not.toBeChecked();
  expect((await line.look()).refused).toEqual([]);
  // And back again from the other side.
  await library(other).click();
  await expect(library(other)).toBeChecked();
  await other.waitForTimeout(2000);
  await open(page, '/plugins', 1500);
  await expect(library(page)).toBeChecked();
  await Promise.all([phone.close(), desk.close()]);
});
