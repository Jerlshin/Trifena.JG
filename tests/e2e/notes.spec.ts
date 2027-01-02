import { expect, type Page, test } from '@playwright/test';
import { base } from '../../src/core/data/documents';
import { screens, sound } from './look';
import { offlineRates, settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const path = `users/${uid}/modules/notes/items`;
const button = (page: Page, name: string | RegExp, exact = true) =>
  page.getByRole('button', { name, exact: typeof name === 'string' && exact });
const stamp = (minutes: number) =>
  new Date(Date.UTC(2026, 4, 1, 8) + minutes * 60_000).toISOString();
const written = (id: string, payload: object, minutes: number): [string, unknown] => [
  `${path}/${id}`,
  {
    ...base(uid),
    id,
    author: uid,
    shared: false,
    payload: {
      title: id,
      body: '',
      folder: 'General',
      tags: [],
      links: [],
      activity: {},
      pinned: false,
      ...payload,
    },
    createdAt: stamp(minutes),
    updatedAt: stamp(minutes),
    revision: 1,
  },
];
/** Two hundred notes as an earlier version stored them. The later ones are newer. */
const shelf = () =>
  Array.from({ length: 200 }, (_, i) =>
    written(
      `note-${String(i).padStart(3, '0')}`,
      {
        title: `Page ${i}`,
        body:
          i === 173 ? 'The kettle runs on sunlight.\n\n- [ ] Descale it' : `Words of page ${i}.`,
        folder: i % 3 ? 'Work/Clients' : 'General',
        tags: i % 50 ? [] : ['ideas'],
      },
      i * 1440,
    ),
  );
const link = (id: string, label: string) => ({
  targetId: id,
  targetPlugin: 'notes',
  label,
  uri: `users/${uid}/modules/notes/items/${id}`,
});
async function open(
  page: Page,
  docs: [string, unknown][],
  size = { width: 1440, height: 900 },
  theme = 'light',
) {
  await page.setViewportSize(size);
  await offlineRates(page);
  await settle(page, docs, theme);
  await page.goto('/p/notes');
  await expect(page.getByRole('heading', { name: 'Notes', level: 1 })).toBeVisible();
}
const list = (page: Page) => page.getByRole('region', { name: 'List of notes' });
const stored = (page: Page) =>
  page.evaluate(() =>
    (JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [string, never][])
      .filter(([key]) => key.includes('/modules/notes/items/'))
      .map(([, doc]) => doc as { id: string; deletedAt: string | null; payload: Stored }),
  );
interface Stored {
  title: string;
  body: string;
  folder: string;
  day?: string;
  links: { targetId: string; label: string }[];
}
const saved = (page: Page) => expect(page.getByText('Saved', { exact: true })).toBeVisible();
const phone = { width: 390, height: 844 };

test('phone: a thought is kept with one tap, a line of text and one more tap', async ({ page }) => {
  await open(page, shelf().slice(0, 30), phone);
  // The list comes first, the latest on top. No note is open.
  await expect(list(page).locator('.note-row').first()).toContainText('Page 29');
  await expect(page.locator('.manuscript')).toHaveCount(0);
  let taps = 0;
  const tap = async (what: ReturnType<typeof button>) => {
    taps++;
    await what.click();
  };
  const field = page.getByLabel('A new note in one line');
  await tap(field);
  await page.keyboard.type('Ask about the solar kettle');
  await tap(button(page, 'Add'));
  expect(taps).toBe(2);
  await expect(field).toHaveValue('');
  await expect(list(page).locator('.note-row').first()).toContainText('Ask about the solar kettle');
  // On screen first, and in the store a moment later.
  await expect
    .poll(async () => (await stored(page)).map((n) => n.payload.title))
    .toContain('Ask about the solar kettle');

  // Reading begins with the text. The tools come when someone asks for them.
  await button(page, /^Page 29/).click();
  await expect(page.getByRole('heading', { name: 'Page 29', level: 2 })).toBeVisible();
  await expect(page.getByLabel('Note body')).toBeHidden();
  await expect(page.locator('.manuscript .prose')).toHaveText('Words of page 29.');
  await sound(page);
  await button(page, 'All notes').click();
  await expect(list(page)).toBeVisible();
});

test('laptop: find, open, write and look at two notes without a mouse', async ({ page }) => {
  await open(page, shelf());
  const { keyboard } = page;
  await expect(list(page).getByRole('status')).toHaveText('200 notes');
  await keyboard.press('/');
  await expect(page.getByLabel('Search notes')).toBeFocused();
  await keyboard.type('sunlight kettle');
  const hit = list(page).locator('.note-row');
  await expect(hit).toHaveCount(1);
  await expect(hit.locator('.snippet')).toHaveText('The kettle runs on sunlight.');
  await keyboard.press('ArrowDown');
  await keyboard.press('Enter');
  await expect(page.getByLabel('Note title')).toHaveValue('Page 173');

  // A new note opens itself, however many there are, and leaves the others alone.
  await keyboard.press('n');
  await expect(page.getByLabel('Note title')).toBeFocused();
  await expect(page.getByLabel('Note title')).toHaveValue('');
  await keyboard.type('Evening list');
  await keyboard.press('Enter');
  await expect(page.getByLabel('Note body')).toBeFocused();
  await keyboard.type('Water the ferns');
  await saved(page);
  const now = await stored(page);
  expect(now).toHaveLength(201);
  expect(now.find((n) => n.payload.title === 'Evening list')?.payload.body).toBe('Water the ferns');
  expect(now.find((n) => n.id === 'note-173')?.payload.body).toContain('Descale it');

  await keyboard.press('Control+p');
  await keyboard.type('page 42');
  await expect(page.getByRole('option').first()).toContainText('Page 42');
  await keyboard.press('Enter');
  await expect(page.getByLabel('Note title')).toHaveValue('Page 42');

  await page.locator('body').click({ position: { x: 2, y: 400 } });
  await keyboard.press('Control+\\');
  await expect(list(page)).toHaveCount(0);
  await keyboard.press('Control+\\');
  await expect(list(page)).toBeVisible();

  await keyboard.press('Control+Shift+L');
  await keyboard.type('page 7');
  await expect(page.getByRole('option').first()).toContainText('Page 7');
  await keyboard.press('Enter');
  await expect(page.getByLabel('Note title')).toHaveCount(2);
  await expect(page.getByLabel('Note title').last()).toHaveValue(/^Page 7/);
  await sound(page);
  await page.locator('body').click({ position: { x: 2, y: 400 } });
  await keyboard.press('Escape');
  await expect(page.getByLabel('Note title')).toHaveCount(1);

  await keyboard.press('j');
  await expect(list(page).locator('.note-row:focus')).toHaveCount(1);
  await keyboard.press('j');
  const chosen = await list(page).locator('.note-row:focus strong').innerText();
  await keyboard.press('Enter');
  await expect(page.getByLabel('Note title')).toHaveValue(chosen);
});

test('places: folders with levels, tags like a book index, months, and a new folder name', async ({
  page,
}) => {
  await open(page, shelf());
  const places = page.getByRole('navigation', { name: 'Places' });
  const count = list(page).getByRole('status');
  // Checked by hand: of 0…199, the 67 multiples of three are in General and 133 are not.
  await expect(places.getByRole('button', { name: 'General 67' })).toBeVisible();
  await expect(places.getByRole('button', { name: 'Work 133' })).toBeVisible();
  await places.getByRole('button', { name: 'Clients 133' }).click();
  await expect(count).toHaveText('133 notes');

  const rename = async () => {
    await button(page, 'Rename folder').click();
    await page
      .getByLabel(/^Folder/)
      .last()
      .fill('Work/People');
    await expect(page.getByText('133 notes move to Work/People.')).toBeVisible();
    await button(page, 'Rename').click();
    await expect(places.getByRole('button', { name: 'People 133' })).toBeVisible();
  };
  // The notice with Undo stays for six seconds. Saving 133 notes can take longer on a busy computer.
  await rename();
  await button(page, 'Undo').click();
  await expect(places.getByRole('button', { name: 'Clients 133' })).toBeVisible();
  // The list follows the name back, instead of staying on a folder that is gone.
  await expect(count).toHaveText('133 notes');
  const saved = (folder: string) =>
    expect
      .poll(async () => (await stored(page)).filter((n) => n.payload.folder === folder).length, {
        timeout: 20_000,
      })
      .toBe(133);
  await saved('Work/Clients');
  await rename();
  await saved('Work/People');

  await places.getByRole('button', { name: 'Tags' }).click();
  await sound(page);
  await page.getByRole('dialog').getByRole('button', { name: 'ideas 4 notes' }).click();
  await expect(count).toHaveText('4 notes');
  await button(page, 'Remove filter #ideas').click();
  await expect(count).toHaveText('200 notes');

  await places.getByRole('button', { name: 'When you wrote' }).click();
  // The calendar starts in the current year. Its only other year is the sample shelf's.
  const previous = button(page, 'Year before');
  if (await previous.isEnabled()) await previous.click();
  await expect(page.getByText(/^200 notes on 200 days in 2026/)).toBeVisible();
  await sound(page);
  await page.getByRole('button', { name: '31 notes in May 2026' }).click();
  await expect(count).toHaveText('31 notes');

  await page.getByLabel('Search notes').fill('no such words anywhere');
  await expect(page.getByText('No notes match this.')).toBeVisible();
  await button(page, 'Show all notes').click();
  await expect(count).toHaveText('200 notes');
});

test('links: the exact title is meant, and a new title reaches every note that says it', async ({
  page,
}) => {
  await open(page, [
    written('plan', { title: 'Plan', body: 'The one that is meant.' }, 1),
    written('wedding', { title: 'Planning the wedding', body: '' }, 2),
    ...['one', 'two', 'three'].map((id, i) =>
      written(
        id,
        { title: id, body: `See [[Plan]] (${id}).`, links: [link('plan', 'Plan')] },
        3 + i,
      ),
    ),
    written('loose', { title: 'Loose', body: 'Also [[Plan]], typed by hand.' }, 9),
  ]);
  await button(page, /^Loose/).click();
  await button(page, 'Read').click();
  await page.locator('.manuscript .wikilink').click();
  await expect(page.getByLabel('Note title')).toHaveValue('Plan');
  await page.getByText(/^Neighbours/).click();
  await expect(page.getByText('4 notes mention it.')).toBeVisible();
  await button(page, 'Mentions in the list').click();
  await expect(list(page).getByRole('status')).toHaveText('4 notes');

  await page.getByLabel('Note title').fill('The big plan');
  await page.getByLabel('Note body').focus();
  await expect(page.getByText('4 notes mention this. Update the words?')).toBeVisible();
  await button(page, 'Update').click();
  const said = async () =>
    (await stored(page))
      .filter((n) => n.payload.body.includes('[['))
      .map((n) => [n.payload.body.includes('[[The big plan]]'), n.payload.links[0]?.targetId]);
  await expect.poll(said).toEqual(Array(4).fill([true, 'plan']));
  // No second note has appeared, and the other plan kept its name.
  expect((await stored(page)).map((n) => n.payload.title).sort()).toEqual([
    'Loose',
    'Planning the wedding',
    'The big plan',
    'one',
    'three',
    'two',
  ]);
});

test('two versions stand side by side, and nothing is lost on the way to one', async ({
  page,
  context,
}) => {
  await open(page, [written('shared', { title: 'Garden', body: 'Beans\n\nRoses' }, 1)]);
  const second = await context.newPage();
  await second.setViewportSize({ width: 1440, height: 900 });
  await second.goto('/p/notes/item/shared');
  await expect(second.getByLabel('Note body')).toHaveValue('Beans\n\nRoses');
  await context.setOffline(true);
  await page.getByLabel('Note body').fill('Beans and peas\n\nRoses');
  await second.getByLabel('Note body').fill('Beans\n\nRoses and mint');
  await expect(page.getByText('Draft saved on this device')).toBeVisible();
  await expect(second.getByText('Draft saved on this device')).toBeVisible();
  await context.setOffline(false);
  await expect.poll(async () => (await stored(page)).length).toBe(2);
  const bodies = async () =>
    (await stored(page)).filter((n) => !n.deletedAt).map((n) => n.payload.body);
  expect((await bodies()).sort()).toEqual(
    ['Beans and peas\n\nRoses', 'Beans\n\nRoses and mint'].sort(),
  );

  await page
    .getByRole('navigation', { name: 'Places' })
    .getByRole('button', { name: /Two versions/ })
    .click();
  await list(page).locator('.note-row').click();
  await button(page, 'Compare').click();
  await sound(page);
  const compare = page.getByRole('region', { name: 'Compare two versions' });
  await expect(compare).toBeVisible();
  await compare.getByRole('button', { name: 'Keep all: This copy' }).click();
  await expect(compare.getByRole('status')).toHaveText('Everything is decided.');
  const copy = await stored(page).then((all) => all.find((n) => n.id !== 'shared'));
  await button(page, 'Save this text').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move to Trash' }).click();
  await expect.poll(bodies).toEqual([copy?.payload.body]);
  const left = (await stored(page)).filter((n) => !n.deletedAt).map((n) => n.id);
  expect(left).toEqual(['shared']);
  await expect(page.getByLabel('Note body')).toHaveValue(copy?.payload.body ?? '');
});

test('today has one note, begun from a template of one’s own', async ({ page }) => {
  await open(page, [
    written(
      'morning',
      { title: 'Morning page', body: '## {{weekday}}\n\n- [ ] ', template: true },
      1,
    ),
  ]);
  await button(page, 'Module options').click();
  await page.getByLabel('Today’s note starts with').selectOption({ label: 'Morning page' });
  await page.keyboard.press('Escape');
  await button(page, 'Today’s note').click();
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: zone }).format();
  const body = page.getByLabel('Note body');
  await expect(body).toHaveValue(`## ${weekday}\n\n- [ ] `);
  // Nothing is stored before there is something to store.
  expect(await stored(page)).toHaveLength(1);
  await body.fill(`## ${weekday}\n\n- [ ] Call the baker`);
  await saved(page);
  await button(page, 'Today’s note').click();
  await expect(body).toHaveValue(/Call the baker/);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format();
  expect((await stored(page)).map((n) => [n.id, n.payload.day]).sort()).toEqual([
    [`day-${day}`, day],
    ['morning', undefined],
  ]);
});

test('typed words survive a page that closes in the same moment', async ({ page }) => {
  await open(page, [written('letter', { title: 'Letter', body: 'Dear' }, 1)]);
  await page.getByLabel('Note body').fill('Dear friend');
  await page.goto('about:blank');
  await page.goto('/p/notes');
  await expect(page.getByLabel('Note body')).toHaveValue('Dear friend');
  await expect.poll(async () => (await stored(page))[0]?.payload.body).toBe('Dear friend');
});

test('an address opens its note, and says so when there is none', async ({ page }) => {
  await open(page, shelf().slice(0, 60));
  await page.goto('/p/notes/item/note-003');
  await expect(page.getByLabel('Note title')).toHaveValue('Page 3');
  await page.goto('/p/notes/item/gone');
  await expect(page.locator('main')).toContainText(/not here|no longer|cannot be found|not found/i);
});

test('script and unsafe links stay words', async ({ page }) => {
  await open(page, [
    written(
      'odd',
      { title: 'Odd', body: '<img src=x onerror="window.hit=1"> [go](javascript:window.hit=1)' },
      1,
    ),
  ]);
  await button(page, 'Read').click();
  await expect(page.locator('.manuscript')).toContainText('<img src=x');
  await expect(page.locator('.manuscript img, .manuscript a[href^="javascript"]')).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, 'hit'))).toBeUndefined();
});

test('a part that is switched off leaves no trace', async ({ page }) => {
  await open(page, [
    written(
      'hub',
      {
        title: 'Hub',
        body: '# One\n\n[[Leaf]]\n\n# Two\n\n# Three',
        links: [link('leaf', 'Leaf')],
      },
      3,
    ),
    written('leaf', { title: 'Leaf' }, 2),
  ]);
  const parts = [
    page.getByRole('button', { name: 'Split', exact: true }),
    page.getByText('Seal as a time capsule'),
    button(page, 'From a template'),
    button(page, 'Today’s note'),
    page.getByText(/^Outline · 3/),
    page.getByText(/^Neighbours/),
  ];
  for (const part of parts) await expect(part).toHaveCount(1);
  await button(page, 'Module options').click();
  const on = page.getByRole('dialog').getByRole('switch', { checked: true });
  for (let left = await on.count(); left; left--) {
    await on.first().click();
    await expect(on).toHaveCount(left - 1);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const part of parts) await expect(part).toHaveCount(0);
  await expect(page.getByLabel('Note body')).toHaveValue(/Three/);
  await page.keyboard.press('t');
  await expect(page.getByLabel('Note title')).toHaveValue('Hub');
});

for (const { width, height, theme } of screens)
  test(`long names and other scripts fit, ${width} ${theme}`, async ({ page }) => {
    const long = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
    const tamil = 'வாழ்க்கையின் அமைதியான நாட்கள் மற்றும் நினைவுகள்';
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await open(
      page,
      [
        written(
          'a',
          {
            title: long,
            body: `# ${tamil}\n\n[[${tamil}]]\n\n## Zwei\n\n## Drei`,
            folder: `${long}/${tamil}/Drei/Vier`,
            tags: [long, tamil],
            links: [link('b', tamil)],
            pinned: true,
          },
          3,
        ),
        written('b', { title: tamil, body: `[[${long}]]`, links: [link('a', long)] }, 2),
      ],
      { width, height },
      theme,
    );
    await sound(page);
    if (width < 768) {
      await button(page, new RegExp(`^${long}`)).click();
      await button(page, 'Write').click();
    }
    await page.getByText(/^Outline/).click();
    await page.getByText(/^Neighbours/).click();
    await button(page, 'One step further').click();
    // Scrolling down tucks the bar at the top away. Checked is what people read.
    await page.evaluate(() => scrollTo(0, 0));
    await sound(page);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/notes-${width}-${theme}.png`,
        fullPage: true,
      });
  });

test('a new page never pulls anyone out of the line they are writing', async ({ page }) => {
  await open(page, []);
  // A busy computer draws late. The frame that puts the cursor in the title comes after the typing.
  await page.evaluate(() => {
    const draw = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) => draw(() => setTimeout(() => run(0), 600));
  });
  await button(page, 'New note').click();
  await page.getByLabel('Note title').fill('Orchard');
  await page.getByLabel('Note body').click();
  await page.waitForTimeout(900);
  await page.keyboard.type('Pears first');
  await expect(page.getByLabel('Note body')).toHaveValue('Pears first');
  await expect(page.getByLabel('Note title')).toHaveValue('Orchard');
});
