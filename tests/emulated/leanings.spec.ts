import { expect, type Page, test } from '@playwright/test';
import { base } from '../../src/core/data/documents';
import { makeItem } from '../../src/core/data/item';
import { zone } from '../life';
import { askAs, enter, onboard, type Row, seed, wire } from './house';

/** A circle leans before it decides, on the real rules and with the server's own clock. */
test.use({ timezoneId: zone, locale: 'en-GB' });
const circle = 'lean';
const people = ['Bea', 'Cleo'].map((name) => ({ name, uid: `${circle}-${name.toLowerCase()}` }));

test('two people seal what they lean to, and neither can look before the moment', async ({
  browser,
}) => {
  test.slow();
  const scopes = { decisions: 'full_edit' };
  await seed(
    people.map(({ name, uid }, i): Row => {
      const id = `${circle}_${uid}`;
      const about = { circle, uid, label: name, name: 'House', role: i ? 'editor' : 'owner' };
      const rest = { active: true, scopes, requestId: `r${i}`, inviteHash: '' };
      return [`memberships/${id}`, { ...base(id), ...about, ...rest, owner: people[0]?.uid ?? '' }];
    }),
  );
  const devices = await Promise.all(
    people.map(async ({ uid }) => {
      const page = await (await browser.newContext()).newPage();
      const line = await wire(page);
      await enter(page, uid);
      await onboard(page);
      return { uid, page, line };
    }),
  );
  const [bea, cleo] = devices;
  if (!bea || !cleo) throw Error('Two people are needed');
  // Midnight is far away, so this question opens in less than a minute.
  const opensAt = Date.now() + 45_000;
  const day = new Date(opensAt).toISOString().slice(0, 10);
  const question = {
    ...{ kind: 'decision', phase: 'weighing', title: 'Where to go this summer', context: '' },
    ...{ options: ['The sea', 'The mountains'], chosen: '', assumptions: '', emotionalState: '' },
    ...{ status: 'Open', tags: [], links: [], activity: {}, opensAt, opensOn: day, soon: day },
  };
  const path = `circles/${circle}/modules/decisions/items/summer`;
  await seed([[path, { ...makeItem(bea.uid, question), id: 'summer', shared: true }]]);
  const part = (page: Page) => page.getByRole('region', { name: 'What each of us leans to' });
  const lean = async (page: Page, choice: string, why: string) => {
    await page.goto(`/p/decisions/item/summer?in=${circle}`);
    await part(page).getByRole('button', { name: choice }).click();
    await part(page).getByLabel('Why?').fill(why);
    await part(page).getByRole('button', { name: 'Seal it' }).click();
    await expect(part(page)).toContainText('Only you can read this for now.');
  };
  await lean(bea.page, 'The sea', 'The water is warm');
  await lean(cleo.page, 'The mountains', 'It is cooler there');
  const sealed = (uid: string) => `circles/${circle}/leanings/summer_${uid}`;
  expect(await askAs(bea.uid, sealed(bea.uid))).toBe(200);
  // Not even the owner, and not even past the app.
  expect(await askAs(bea.uid, sealed(cleo.uid))).toBe(403);
  await expect(part(bea.page)).toContainText('Sealed so far: You, Cleo.');
  await expect(part(bea.page)).not.toContainText('It is cooler there');
  expect(Date.now()).toBeLessThan(opensAt);

  // The page stays open, and the seal opens on it.
  for (const { page } of devices)
    await expect(part(page)).toContainText('You are even between The sea and The mountains.', {
      timeout: 70_000,
    });
  await expect(part(bea.page)).toContainText('It is cooler there');
  await expect(part(cleo.page)).toContainText('The water is warm');
  expect(await askAs(bea.uid, sealed(cleo.uid))).toBe(200);
  for (const { line } of devices) expect((await line.look()).refused).toEqual([]);
  await Promise.all(devices.map((d) => d.page.context().close()));
});
