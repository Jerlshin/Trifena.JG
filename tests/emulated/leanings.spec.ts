import { expect, type Page, test } from '@playwright/test';
import { base } from '../../src/core/data/documents';
import { makeItem } from '../../src/core/data/item';
import { zone } from '../life';
import { enter, onboard, type Row, seed, wire } from './house';

/** A circle leans before it decides, each person on a device of their own and on the real rules. */
test.use({ timezoneId: zone, locale: 'en-GB' });
const circle = 'lean';
const people = ['Bea', 'Cleo', 'Vera'].map((name) => ({
  name,
  uid: `${circle}-${name.toLowerCase()}`,
}));

test('two people say what they lean to, and a third may only read it', async ({ browser }) => {
  test.slow();
  const roles = ['owner', 'editor', 'viewer'];
  const question = {
    ...{ kind: 'decision', phase: 'weighing', title: 'Where to go this summer', context: '' },
    ...{ options: ['The sea', 'The mountains'], chosen: '', assumptions: '', emotionalState: '' },
    ...{ status: 'Open', tags: [], links: [], activity: {} },
  };
  const owner = people[0]?.uid ?? '';
  await seed([
    ...people.map(({ name, uid }, i): Row => {
      const id = `${circle}_${uid}`;
      const about = { circle, uid, label: name, name: 'House', role: roles[i], owner };
      const rest = { active: true, requestId: `r${i}`, inviteHash: '' };
      const scopes = { decisions: 'full_edit' };
      return [`memberships/${id}`, { ...base(id), ...about, ...rest, scopes }];
    }),
    [
      `circles/${circle}/modules/decisions/items/summer`,
      { ...makeItem(owner, question), id: 'summer', shared: true },
    ],
  ]);
  const part = (page: Page) => page.getByRole('region', { name: 'What each of us leans to' });
  const devices = [];
  // One after the other, so this asks little of the computer it runs on.
  for (const { uid } of people) {
    const page = await (await browser.newContext()).newPage();
    const line = await wire(page);
    await enter(page, uid);
    await onboard(page);
    await page.goto(`/p/decisions/item/summer?in=${circle}`);
    await expect(page.getByRole('heading', { name: 'Where to go this summer' })).toBeVisible();
    devices.push({ page, line });
  }
  const [bea, cleo, vera] = devices.map((d) => d.page);
  if (!bea || !cleo || !vera) throw Error('Three people are needed');
  const lean = async (page: Page, choice: string, why: string) => {
    await expect(part(page)).toContainText('Everyone in this circle who can open Decisions');
    await part(page).getByRole('button', { name: choice }).click();
    await part(page).getByLabel('Why?').fill(why);
    await part(page).getByRole('button', { name: 'Show it to the circle' }).click();
  };
  await lean(bea, 'The sea', 'The water is warm');
  await expect(part(cleo)).toContainText('Bea: The sea');
  await lean(cleo, 'The mountains', 'It is cooler there');
  for (const page of [bea, cleo, vera]) {
    await expect(part(page)).toContainText('You are even between The sea and The mountains.');
    await expect(part(page)).toContainText('It is cooler there');
  }
  // A lantern explains the part to everyone. Nothing else here can be pressed.
  await expect(part(vera).getByRole('button', { name: /^(?!About )/ })).toHaveCount(0);
  for (const { line } of devices) expect((await line.look()).refused).toEqual([]);
  for (const page of [bea, cleo, vera]) await page.context().close();
});
