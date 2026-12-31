import { expect, type Page, test } from '@playwright/test';
import { offlineRates, onboard, settle, zone } from './seed';

test.use({ timezoneId: zone, locale: 'en-GB', reducedMotion: 'reduce' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('settings sections have their own address, and suggestions can be written and taken back', async ({
  page,
}) => {
  await onboard(page);
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Rhythms & Areas' }).click();
  await expect(page).toHaveURL(/\/settings\/automations$/);
  await page.getByLabel('Rule name').fill('After a task');
  await page.getByLabel('What it should say').fill('Worth a line?');
  await button(page, 'Add this rule').click();
  const own = page.getByRole('switch', { name: 'Toggle automation After a task' });
  await expect(own).toBeChecked();
  await page.reload();
  await expect(own).toBeChecked();
  await button(page, 'Remove After a task').click();
  await expect(own).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(own).toBeVisible();
  await page.goBack();
  const appearance = page.getByRole('tab', { name: 'Appearance & Locale' });
  await expect(appearance).toHaveAttribute('aria-selected', 'true');
  await appearance.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page).toHaveURL(/\/settings\/backup$/);
  await expect(page.locator('[role="tab"][aria-selected="true"]')).toBeFocused();
});

test('modules change order and place without losing the keyboard', async ({ page }) => {
  await offlineRates(page);
  await settle(page, []);
  await page.goto('/plugins');
  const names = page.locator('.module-row h3');
  const first = await names.nth(0).innerText();
  const second = await names.nth(1).innerText();
  await page.getByText('What it does').first().click();
  await button(page, `Move ${first} down`).click();
  await expect(names.nth(0)).toHaveText(second);
  await page.reload();
  await expect(names.nth(0)).toHaveText(second);
  await expect(names.nth(1)).toHaveText(first);
  const toggle = page.getByRole('switch', { name: `Toggle ${second}` });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Available' })).toBeVisible();
});

test('nothing leaves Trash for good without a second, named step', async ({ page }) => {
  await onboard(page);
  await page.goto('/p/tasks');
  await page.getByLabel('New task', { exact: true }).fill('Old errand');
  await button(page, 'Add task').click();
  await button(page, 'Old errand').click();
  await page
    .getByRole('region', { name: 'Task details' })
    .getByRole('button', { name: /trash/i })
    .click();
  // The page scrolled to that button, so the bar has moved out of the way. The top edge brings it back.
  await page.mouse.move(640, 4);
  await button(page, 'Trifena Horizon menu').click();
  await button(page, 'Settings').click();
  await page.getByRole('tab', { name: 'Trash' }).click();
  await button(page, 'Delete permanently Old errand').click();
  const sheet = page.getByRole('dialog', { name: 'Delete permanently' });
  await sheet.getByRole('button', { name: 'Keep it' }).click();
  await expect(button(page, 'Restore Old errand')).toBeVisible();
  await button(page, 'Delete permanently Old errand').click();
  await sheet.getByRole('button', { name: 'Permanently delete 1 item' }).click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();
});
