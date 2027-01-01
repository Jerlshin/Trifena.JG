import { expect, type Page, test } from '@playwright/test';
import { assertLocalDate } from '@shared/dates/localDate';
import { lookUp, screens, sound, summon } from './look';
import { company, life, offlineRates, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const instant = '2026-06-18T09:30:00.000Z';
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: name !== 'Draft Shelf' });
const docked = ['Home', 'Notes', 'Tasks', 'Money', 'Almanac', 'Draft Shelf'];
async function press(page: Page, name: string) {
  if (docked.includes(name)) await summon(page);
  // In a room this button waits under the larger one until a pointer comes near.
  if (name === 'Room actions') await page.locator('.orb').hover();
  await button(page, name).click();
}
const dial = (page: Page) => page.getByRole('group', { name: 'Room actions' });
async function ready(page: Page, theme = 'light') {
  await page.clock.setFixedTime(new Date(instant));
  await offlineRates(page);
  await settle(
    page,
    life(assertLocalDate('2026-06-18')).map(([id, row]) => [
      id,
      { ...row, createdAt: instant, updatedAt: instant },
    ]),
    theme,
  );
  await page.goto('/p/notes');
  // A phone opens Notes with its list, wider screens show a page beside it.
  await expect(page.getByRole('region', { name: 'List of notes' })).toBeVisible();
}
for (const { width, height, theme } of screens) {
  test(`three zones · ${width} ${theme}`, async ({ page }) => {
    test.setTimeout(60000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) errors.push(m.text());
    });
    await page.setViewportSize({ width, height });
    await ready(page, theme);
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page
        .locator('.dock .destination span')
        .evaluateAll((labels) =>
          labels.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent),
        ),
    ).toEqual([]);
    const picture = async (label: string) => {
      await sound(page);
      await expect(page).toHaveScreenshot(`${width}-${theme}-${label}.png`, {
        animations: 'disabled',
        maxDiffPixelRatio: 0.0007,
      });
    };
    await page.keyboard.press('Alt+h');
    await expect(button(page, 'Pin Horizon Bar')).toBeVisible();
    await picture('horizon');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Trifena Horizon menu')).toBeFocused();
    await page.keyboard.press('Alt+a');
    await expect(page.getByRole('dialog', { name: 'Almanac' })).toBeVisible();
    await expect(page.locator('.rooms button')).toHaveCount(16);
    await picture('almanac');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Trifena Horizon menu')).toBeFocused();
    await page.keyboard.press('Alt+v');
    const first = dial(page).getByRole('button').first();
    await expect(first).toBeFocused();
    await expect(first).toHaveAccessibleName('New note');
    await picture('lens');
    await page.keyboard.press('ArrowLeft');
    await expect(first).toHaveAccessibleName('Almanac');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Search or capture ⌘ K')).toBeFocused();
    await page.keyboard.press('Alt+s');
    await expect(page.getByRole('navigation', { name: 'Living Dock' })).toHaveCount(0);
    await picture('sanctuary');
    await page.keyboard.press('Escape');
    await press(page, 'Art studio');
    await press(page, 'Open coast');
    const subject = (name: string) => page.getByRole('tab', { name, exact: true }).click();
    await subject('Light');
    await press(page, theme === 'light' ? 'Morning' : 'Evening');
    await subject('Controls');
    await page.getByRole('switch', { name: 'Left-handed dial' }).click();
    await press(page, 'Lighter glass');
    await subject('Art');
    const range = page.getByRole('slider', { name: 'Immersion' });
    await range.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(range).toHaveValue('99');
    await press(page, 'Done');
    await page.reload();
    await expect(page.locator('.desk')).toHaveAttribute('data-glass', 'light');
    await expect(page.locator('.woodcut')).toHaveCSS('opacity', '0.99');
    await expect(page.getByRole('region', { name: 'List of notes' })).toBeVisible();
    await press(page, 'Room actions');
    await expect(first).toBeFocused();
    await picture('coastal-dial');
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });
}
test('Draft Shelf keeps inline text, selection and a posted-entry form independent', async ({
  page,
}) => {
  await ready(page);
  await press(page, 'Tasks');
  const task = page.getByLabel('New task', { exact: true });
  await task.fill('Write a letter');
  await task.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 7));
  await expect(button(page, 'Draft Shelf')).toBeVisible();
  await press(page, 'Money');
  await press(page, 'New entry');
  const form = page.getByRole('dialog', { name: 'New entry' });
  await form.locator('input.amount').fill('23.70');
  await press(page, 'Keep on Draft Shelf');
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  await expect(form).not.toBeVisible();
  await press(page, 'Draft Shelf');
  await page
    .getByRole('dialog', { name: 'Draft Shelf' })
    .getByRole('button', { name: 'Money' })
    .click();
  await expect(form.locator('input.amount')).toHaveValue('23.70');
  await page.keyboard.press('Escape');
  await press(page, 'Draft Shelf');
  await expect(task).toHaveValue('Write a letter');
  await expect(task).toBeFocused();
  expect(
    await task.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([4, 7]);
  await press(page, 'Add task');
  await expect(button(page, 'Draft Shelf')).toHaveCount(0);
});
test('Quick capture parks without committing, and disabled rooms leave the shelf', async ({
  page,
}) => {
  await ready(page);
  // Inside a room, `n` begins something of that room. On the dashboard it opens the capture sheet.
  await press(page, 'Home');
  await page.keyboard.press('n');
  await page.getByLabel('Universal quick capture').fill('Visit the orchard tomorrow');
  await press(page, 'Keep on Draft Shelf');
  await press(page, 'Home');
  await press(page, 'Draft Shelf');
  await expect(page.getByLabel('Universal quick capture')).toHaveValue(
    'Visit the orchard tomorrow',
  );
  await page.keyboard.press('Escape');
  await press(page, 'Notes');
  await page.getByLabel('Note body').fill('Across the orchard');
  await press(page, 'Home');
  await press(page, 'Draft Shelf');
  await expect(page.getByLabel('Note body')).toHaveValue('Across the orchard');
  await page.keyboard.press('Alt+h');
  await press(page, 'Manage modules');
  await page.getByRole('switch', { name: /Toggle Notes/ }).click();
  await expect(button(page, 'Draft Shelf')).toHaveCount(0);
  await expect(page.locator('.manuscript')).toHaveCount(0);
});
test('drag the dock, hold and turn the dial, flick to an action, and return home', async ({
  page,
}) => {
  await ready(page);
  await summon(page);
  const dock = await button(page, 'Almanac').boundingBox();
  if (!dock) throw Error('missing Almanac');
  const x = dock.x + dock.width / 2;
  await page.mouse.move(x, dock.y + dock.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, dock.y - 12, { steps: 9 });
  await page.mouse.up();
  await page
    .getByRole('dialog', { name: 'Almanac' })
    .getByRole('button', { name: 'Habits', exact: true })
    .click();
  await expect(page.locator('.daily-checks')).toBeVisible();
  const orb = await button(page, 'Search or capture ⌘ K').boundingBox();
  if (!orb) throw Error('missing dial');
  const cx = orb.x + orb.width / 2,
    cy = orb.y + orb.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await expect(dial(page)).toBeVisible();
  await page.mouse.up();
  const first = dial(page).getByRole('button').first();
  await expect(first).toHaveAccessibleName('Log habit');
  await page.mouse.move(cx - 180, cy - 50);
  await page.mouse.wheel(0, 150);
  await expect(first).toHaveAccessibleName('Rest day');
  await page.mouse.down();
  await page.mouse.move(cx - 40, cy - 185, { steps: 12 });
  await page.mouse.up();
  await expect(first).toHaveAccessibleName('New habit');
  await page.keyboard.press('Escape');
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 185, cy - 42, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Log habit' })).toBeVisible();
  await page.keyboard.press('Escape');
  await press(page, 'Home');
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
});

test.describe('One-handed touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the dock opens by swipe and a mirrored flick reaches the same command as the keyboard', async ({
    page,
  }) => {
    await ready(page);
    const finger = await page.context().newCDPSession(page);
    async function swipe(name: string, dx: number, dy: number) {
      const box = await button(page, name).boundingBox();
      if (!box) throw Error(name);
      for (let step = 0; step <= 8; step++) {
        await finger.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [
            {
              x: box.x + box.width / 2 + (dx * step) / 8,
              y: box.y + box.height / 2 + (dy * step) / 8,
            },
          ],
        });
      }
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect(page.locator('.dock')).toHaveAttribute('data-low', 'false');
    await page.getByRole('searchbox').first().tap();
    await expect(page.locator('.dock')).toHaveAttribute('data-low', 'true');
    // A short pull on the thread brings the dock, a longer one on the dock opens the Almanac.
    await swipe('Show Living Dock', 0, -40);
    await expect(page.locator('.dock')).toHaveAttribute('data-low', 'false');
    await swipe('Home', 0, -95);
    const atlas = page.getByRole('dialog', { name: 'Almanac' });
    await atlas.getByRole('button', { name: 'Habits', exact: true }).tap();
    await expect(page.locator('.daily-checks')).toBeVisible();
    await button(page, 'Art studio').tap();
    await page.getByRole('tab', { name: 'Controls', exact: true }).tap();
    await page.getByRole('switch', { name: 'Left-handed dial' }).tap();
    await button(page, 'Done').tap();
    await expect(page.locator('.desk')).toHaveAttribute('data-left', 'true');
    await swipe('Search or capture ⌘ K', 184, -42);
    await expect(page.getByRole('dialog', { name: 'Log habit' })).toBeVisible();
    await button(page, 'Close log habit').tap();
    await button(page, 'Search or capture ⌘ K').tap();
    await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
    await button(page, 'Esc · Close search').tap();
    await button(page, 'Enter Sanctuary').tap();
    await button(page, 'Leave Sanctuary').tap();
    await expect(button(page, 'Home')).toBeVisible();
    await finger.detach();
  });
});

test('changing audience removes personal drafts and room verbs from the active shell', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(instant));
  await offlineRates(page);
  const day = assertLocalDate('2026-06-18');
  await settle(page, [...life(day), ...company(day)]);
  await page.goto('/p/tasks');
  await page.getByLabel('New task', { exact: true }).fill('Private unsubmitted errand');
  await expect(button(page, 'Draft Shelf')).toBeVisible();
  await button(page, 'Home').focus();
  await page.keyboard.press('n');
  await page.getByLabel('Universal quick capture').fill('Private unsubmitted reflection');
  await press(page, 'Keep on Draft Shelf');
  await lookUp(page);
  await page.getByRole('button', { name: /Switch space, Mine/ }).click();
  await page.getByRole('button', { name: /Garden · Circle/ }).click();
  await expect(button(page, 'Return to Mine')).toBeVisible();
  await expect(button(page, 'Draft Shelf')).toHaveCount(0);
  expect(
    await page
      .locator('input')
      .evaluateAll((fields) =>
        fields.some(
          (f) => f instanceof HTMLInputElement && f.value === 'Private unsubmitted errand',
        ),
      ),
  ).toBe(false);
  await page.keyboard.press('n');
  await expect(page.getByLabel('Universal quick capture')).toHaveValue('');
  await page.keyboard.press('Escape');
  await press(page, 'Almanac');
  await expect(page.locator('.rooms').getByRole('button', { name: 'Body' })).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Trifena Forge' })).toHaveCount(
    0,
  );
});
