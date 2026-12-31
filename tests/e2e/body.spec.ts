import { base } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { expect, type Page, test } from '@playwright/test';
import type { Mark } from '@plugins/body/engine';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { screens, sound } from './look';
import { settle, uid, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const root = `users/${uid}`;
const today = getTodayLocalDate(zone);
const schema = createDefaultPluginRegistry().getById('body')?.payloadSchema;
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

const item = (id: string, more: object): [string, BaseDocument] => {
  const payload = {
    kind: 'care',
    category: 'Care',
    targetMins: 0,
    body: '',
    tags: [],
    links: [],
    activity: {},
    ...more,
  };
  // The app hides what it cannot read, so a typo here must fail loudly instead.
  schema?.parse(payload);
  return [`${root}/modules/body/items/${id}`, { ...makeItem(uid, payload), id } as BaseDocument];
};
/** Four months of someone who notes most things. The oldest days come from an earlier version. */
function life({ morning = false } = {}): [string, BaseDocument][] {
  const months: Record<string, Record<string, Mark>> = {};
  for (let i = morning ? 1 : 0; i < 120; i++) {
    const day = add(today, -i);
    const month = day.slice(0, 7);
    const late = i % 3 === 0;
    const wave = Math.round(Math.sin(i * 1.3) * 20);
    const bed = late ? '00:15' : '23:10';
    const run = i % 4 === 1;
    months[month] ??= {};
    months[month][day] =
      i > 90
        ? {
            sleepHours: 7.5,
            moveMins: 20,
            moveType: 'Walk',
            water: 5,
            recovery: 'Steady',
            factors: [],
            note: '',
          }
        : i % 11 === 10
          ? {}
          : {
              bed,
              up: '06:50',
              sleepHours: late ? 6.58 : 7.67,
              quality: late ? 3 : 4,
              moves: run
                ? [
                    { id: `r${i}`, kind: 'Run', mins: 28, metres: 5000, effort: 2 },
                    { id: `w${i}`, kind: 'Walk', mins: 15 },
                  ]
                : [{ id: `w${i}`, kind: 'Walk', mins: 30 + wave }],
              moveMins: run ? 43 : 30 + wave,
              moveType: run ? 'Run' : 'Walk',
              ml: 1500 + wave * 10,
              water: 6,
              recovery: late ? 'Light' : 'Strong',
              factors: i % 3 === 1 ? ['late-caffeine'] : ['outdoors'],
              m: { kg100: 7140 + wave + i, pulse: 58 + (i % 4), sys: 118, dia: 76 },
              ...(i % 9 === 0 ? { sym: { headache: 2 } } : {}),
              ...(i ? { meds: { d: ['08:10'] } } : {}),
              ...(i === 3 ? { lifts: [{ x: 'Squat', sets: [{ reps: 5, kg10: 600 }] }] } : {}),
              ...(i % 29 < 4 ? { flow: 2 } : {}),
            };
  }
  return [
    ...Object.entries(months).map(([month, marks]): [string, BaseDocument] => [
      `${root}/bodyRollups/${month}`,
      { ...base(month), marks } as BaseDocument,
    ]),
    item('d', {
      title: 'Vitamin D',
      times: ['08:00'],
      left: 30,
      perDay: 1,
      refillAt: add(today, 12),
      soon: add(today, 12),
    }),
    item('stretch', { title: 'Evening stretch', times: ['23:55'] }),
    item('squat', {
      kind: 'workout',
      title: 'Strength A',
      category: 'Strength',
      targetMins: 40,
      moves: [{ id: 'x', name: 'Squat', sets: 2, reps: 5, kg10: 600 }],
    }),
  ];
}
async function start(page: Page, docs = life(), theme: 'light' | 'dark' = 'light') {
  await settle(page, docs, theme);
  await page.goto('/p/body');
  await expect(page.getByRole('heading', { name: 'Body', level: 1 })).toBeVisible();
}
const stored = (page: Page, day: Day = today) =>
  page.evaluate(
    ([path, d]) => {
      const rows = JSON.parse(localStorage.getItem('trifena.sandbox.documents') ?? '[]') as [
        string,
        { marks?: Record<string, Mark> },
      ][];
      return rows.find(([p]) => p === path)?.[1].marks?.[d as string];
    },
    [`${root}/bodyRollups/${day.slice(0, 7)}`, day] as const,
  );
/** Measurements and the cycle start switched off, so a person turns them on first. */
async function turnOn(page: Page, ...names: string[]) {
  await button(page, 'Module options').click();
  for (const name of names) await page.getByRole('switch', { name: new RegExp(name) }).click();
  await page.keyboard.press('Escape');
}
const vital = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('a morning on a phone: two wheels, one save, one glass, one word', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, life({ morning: true }));
  // The wheels stand where the last weeks began and ended.
  const bed = page.getByRole('spinbutton', { name: 'Went to bed' });
  const up = page.getByRole('spinbutton', { name: 'Got up' });
  await expect(bed).toHaveAttribute('aria-valuetext', '23:10');
  await expect(up).toHaveAttribute('aria-valuetext', '6:50');
  await expect(button(page, 'Save 7 h 40')).toBeInViewport({ ratio: 1 });
  // A thumb turns the list by four lines, twenty minutes.
  await up.evaluate((e) => {
    e.scrollTop += 4 * (e.querySelector('span')?.getBoundingClientRect().height ?? 0);
  });
  await expect(up).toHaveAttribute('aria-valuetext', '7:10');
  let taps = 0;
  const tap = async (name: string | RegExp) => {
    taps++;
    await button(page, name).first().click();
  };
  await tap('Save 8 h');
  expect(taps).toBe(1);
  await expect(page.getByText('8 h', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/^Longer than your usual/)).toBeVisible();
  await tap('+250 ml');
  await expect(vital(page, 'Water')).toContainText('250 ml');
  await tap('Strong');
  expect(taps).toBe(3);
  await expect
    .poll(() => stored(page))
    .toEqual({
      bed: '23:10',
      up: '07:10',
      sleepHours: 8,
      ml: 250,
      water: 1,
      recovery: 'Strong',
    });
  // Pressing the word again takes it back: nothing noted, and never a default.
  await tap('Strong');
  await expect.poll(async () => (await stored(page))?.recovery).toBeUndefined();
});
test('an earlier day keeps what it says while one thing is added', async ({ page }) => {
  await start(page);
  await page.getByLabel('Another day').fill(add(today, -95));
  await expect(vital(page, 'Movement')).toContainText('20 min');
  await expect(vital(page, 'Water')).toContainText('1,250 ml');
  await button(page, '+500 ml').click();
  await expect
    .poll(() => stored(page, add(today, -95)))
    .toEqual({
      sleepHours: 7.5,
      moveMins: 20,
      moveType: 'Walk',
      water: 7,
      ml: 1750,
      recovery: 'Steady',
      factors: [],
      note: '',
    });
});
test('the weeks on a laptop, by keyboard alone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page);
  await turnOn(page, 'Measurements', 'Cycle');
  const press = async (name: string | RegExp) => {
    await button(page, name).first().focus();
    await page.keyboard.press('Enter');
  };
  await press('Look back');
  await expect(page.getByText(/^Usually 23:10 to 6:50\. \w+ began 1 h 5 later\.$/)).toBeVisible();
  await expect(page.getByText(/of movement on \d+ of 14 days/)).toBeVisible();
  await expect(page.getByText(/^71\.\d+ kg on average over seven days, /)).toBeVisible();
  await press('30 days');
  // Caffeine late in the day comes before the nights that begin after midnight.
  await page.getByLabel('Factor or symptom').focus();
  await page.keyboard.type('Late caffeine');
  await expect(
    page.getByText(/^Sleep, the night after: \d+ days with, \d+ without\. Not a cause/),
  ).toBeVisible();
  await press('A year');
  await expect(page.getByText(/^3 cycles lasted 28 to 30 days\./)).toBeVisible();
  // The wheels answer to arrow keys, by five minutes and by an hour.
  await press('Today');
  await press('Change');
  const bed = page.getByRole('spinbutton', { name: 'Went to bed' });
  const before = await bed.getAttribute('aria-valuenow');
  await bed.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('PageUp');
  await expect(bed).toHaveAttribute('aria-valuenow', String((Number(before) + 65) % 1440));
});
test('movement: several in a day, changed and taken back', async ({ page }) => {
  await start(page, life({ morning: true }));
  await button(page, 'Add movement').click();
  const sheet = page.getByRole('dialog', { name: 'Add movement' });
  await sheet.getByRole('button', { name: 'Run', exact: true }).click();
  await sheet.getByLabel('Minutes').fill('28');
  await sheet.getByLabel(/^Distance/).fill('5,2');
  await sheet.getByLabel('Minutes').press('Enter');
  await expect(sheet).toHaveCount(0);
  await expect(vital(page, 'Movement')).toContainText('Run · 5.2 km · 28 min');
  await button(page, 'Add movement').click();
  await sheet.getByLabel(/^Another kind/).fill('Climbing');
  await sheet.getByLabel('Minutes').fill('90');
  await button(page, 'Save movement').click();
  await expect(vital(page, 'Movement')).toContainText('1 h 58');
  await expect
    .poll(() => stored(page))
    .toMatchObject({ moveMins: 118, moveType: 'Climbing', moves: [{ metres: 5200 }, {}] });
  await button(page, /^Climbing/).click();
  await button(page, 'Remove').click();
  await expect(vital(page, 'Movement')).not.toContainText('Climbing');
  await button(page, 'Undo').last().click();
  await expect(vital(page, 'Movement')).toContainText('Climbing');
});
test('care and a workout are noted on the day, with a way back', async ({ page }) => {
  await start(page);
  await button(page, 'Vitamin D, planned for 8:00: note as taken').click();
  await expect(page.getByText(/^Taken \d+:\d\d/).first()).toBeVisible();
  await expect.poll(async () => (await stored(page))?.meds?.d?.length).toBe(1);
  await button(page, 'Undo').click();
  await expect.poll(async () => (await stored(page))?.meds?.d).toBeUndefined();

  await button(page, 'Care').click();
  await expect(page.getByText(/^This page is a notebook and not a medical device/)).toBeVisible();
  await expect(page.getByText(/About 12 left if taken as planned/)).toBeVisible();
  await button(page, 'Workouts').click();
  await button(page, 'Start Strength A').click();
  const sheet = page.getByRole('dialog', { name: 'Strength A' });
  await expect(sheet.getByText(/: 5 × 60 kg$/)).toBeVisible();
  await sheet.getByLabel('Squat, set 1, weight in kg').fill('62,5');
  await sheet.getByRole('button', { name: 'Squat, set 1 done' }).click();
  await expect(sheet.getByRole('timer')).toContainText(/Rest 1:\d\d/);
  await sheet.getByLabel('Minutes').fill('42');
  await button(page, 'Finish').click();
  await expect
    .poll(async () => (await stored(page))?.lifts)
    .toEqual([{ x: 'Squat', sets: [{ reps: 5, kg10: 625 }] }]);
  expect((await stored(page))?.moves?.at(-1)).toMatchObject({ kind: 'Strength', mins: 42 });
  await expect(page.getByText(/last on/)).toBeVisible();
});
test('nothing noted yet, and a record opened by its address', async ({ page }) => {
  await start(page, []);
  await expect(page.getByRole('heading', { name: 'How did you sleep?' })).toBeVisible();
  await expect(vital(page, 'Water')).toContainText('Not noted');
  await expect(vital(page, 'Movement')).toContainText('Not noted');
  await button(page, 'Look back').click();
  await expect(
    page.getByText('Your nights appear here once you note when you slept.'),
  ).toBeVisible();
  await button(page, 'Workouts').click();
  await expect(page.getByRole('heading', { name: 'A workout you repeat?' })).toBeVisible();
  await button(page, 'Care').click();
  await button(page, 'Add care or medicine').click();
  await page.getByRole('dialog').getByLabel('Name').fill('Eye drops');
  await page
    .getByRole('dialog')
    .getByLabel(/^How many are there now/)
    .fill('10');
  await button(page, 'Save').click();
  await expect(page.getByText(/About 10 left if taken as planned/)).toBeVisible();
  await button(page, /^Eye drops/)
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: 'Eye drops' })).toBeVisible();
});
test('an address opens its record', async ({ page }) => {
  await start(page);
  await page.goto('/p/body/item/d');
  await expect(page.getByRole('dialog', { name: 'Vitamin D' })).toBeVisible();
});
test('a part that is turned off leaves nothing behind', async ({ page }) => {
  await start(page);
  await button(page, 'Module options').click();
  for (const name of ['Sleep', 'Water', 'Care', 'Workouts'])
    await page.getByRole('switch', { name: new RegExp(name) }).click();
  await page.keyboard.press('Escape');
  const words = async () => (await page.locator('main').innerText()).toLowerCase();
  for (const tab of ['Today', 'Look back']) {
    await button(page, tab).first().click();
    expect(await words()).not.toMatch(/sleep|night|water|\bml\b|vitamin|factor|symptom|workout/);
  }
  await page.goto('/');
  const tile = page.locator('.widget').filter({ hasText: 'Body' }).first();
  await expect(tile).toContainText('Movement');
  expect(await tile.innerText()).not.toMatch(/sleep|water/i);
});
test('weight from a file fills gaps and can be taken back', async ({ page }) => {
  await start(page);
  await turnOn(page, 'Measurements');
  await button(page, 'Look back').click();
  await button(page, 'Import from CSV').click();
  const old = add(today, -95);
  await page.getByLabel('CSV file').setInputFiles({
    name: 'scale.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`Date;Weight (kg)\n${old};72,4\n${add(today, -1)};99,9\n`),
  });
  await expect(page.getByText('2 days found.')).toBeVisible();
  await button(page, 'Fill in these days').click();
  // Yesterday already had a weight, so only the gap was filled.
  await expect(page.getByText('1 day filled in.')).toBeVisible();
  await expect.poll(async () => (await stored(page, old))?.m).toEqual({ kg100: 7240 });
  await button(page, 'Take all back').click();
  await expect.poll(async () => (await stored(page, old))?.m?.kg100).toBeUndefined();
  expect((await stored(page, old))?.sleepHours).toBe(7.5);
});
test('the page for the doctor holds only what was picked, in black on white', async ({ page }) => {
  await start(page, life(), 'dark');
  await turnOn(page, 'Measurements');
  await button(page, 'Look back').click();
  await button(page, 'A page for the doctor').click();
  await button(page, 'Weight').click();
  await button(page, 'Care and medicine').click();
  const sheet = page.getByRole('article', { name: 'Page for the doctor' });
  await expect(sheet).toContainText('Vitamin D, 8:00: noted on');
  await expect(sheet).toContainText(/71\.\d+ kg to 7\d\.\d+ kg, middle/);
  await expect(sheet).not.toContainText(/sleep|water/i);
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(page.getByRole('heading', { name: 'A page for the doctor' })).toBeHidden();
  await expect(sheet.locator('td').first()).toHaveCSS('color', 'rgb(17, 17, 17)');
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.horizon')).toBeHidden();
  // The shade under the dock would print as a grey band across the numbers.
  const shade = () =>
    getComputedStyle(document.querySelector('.desk') as Element, '::after').display;
  expect(await page.evaluate(shade)).toBe('none');
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/print.png`, fullPage: true });
});
for (const { width, height, theme } of screens)
  test(`body is sound at ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, life(), theme);
    await turnOn(page, 'Measurements', 'Cycle');
    const look = async (name: string) => {
      await sound(page);
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/${width}-${theme}-${name}.png`,
          fullPage: true,
        });
    };
    await look('today');
    await button(page, 'Change').click();
    await look('wheels');
    for (const tab of ['Look back', 'Care', 'Workouts']) {
      await button(page, tab).click();
      await look(tab);
    }
    await button(page, 'Start Strength A').click();
    await look('workout');
    await page.keyboard.press('Escape');
    await button(page, 'Module options').click();
    await button(page, 'Edit').click();
    await look('setup');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await button(page, 'Care').click();
    await button(page, 'Add care or medicine').click();
    await look('new-care');
    await page.keyboard.press('Escape');
    await button(page, 'Workouts').click();
    await button(page, 'New routine').click();
    await button(page, 'Add an exercise').click();
    await look('routine');
    await page.keyboard.press('Escape');
    await button(page, 'Look back').click();
    await button(page, 'A page for the doctor').click();
    await button(page, 'Sleep').click();
    await look('doctor');
    expect(errors).toEqual([]);
  });
