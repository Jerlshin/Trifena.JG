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
  const appearance = page.getByRole('tab', { name: 'Appearance', exact: true });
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
  // The page scrolled to that button, so the bar has moved out of the way. The keys open it anywhere.
  await page.keyboard.press('Alt+h');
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

test('Settings previews art, remembers pins and opens the dashboard editors', async ({ page }) => {
  await offlineRates(page);
  await settle(page, []);
  await page.goto('/settings');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'River valley' }).click();
  await page.getByRole('tab', { name: 'Light', exact: true }).click();
  await button(page, 'Evening').click();
  await expect(page.getByLabel('Live preview')).toContainText('River valley · Evening');
  await page.getByRole('tab', { name: 'Controls', exact: true }).click();
  const horizon = page.getByRole('switch', { name: 'Pin Horizon Bar' });
  const low = page.getByRole('switch', { name: 'Low-Battery Mode' });
  await horizon.check();
  // The arrow keys walk from one subject to the next.
  await page.getByRole('tab', { name: 'Controls', exact: true }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Dashboard', exact: true })).toBeFocused();
  await low.check();
  await expect(page.locator('.landscape')).toHaveAttribute('data-still', 'true');
  await low.uncheck();
  const pin = page.getByLabel('Dock pin 1');
  await pin.selectOption('journal');
  await page.reload();
  await page.getByRole('tab', { name: 'Controls', exact: true }).click();
  await expect(horizon).toBeChecked();
  await page.getByRole('tab', { name: 'Dashboard', exact: true }).click();
  await expect(pin).toHaveValue('journal');
  await button(page, 'Arrange widgets').click();
  await expect(button(page, 'Add widget')).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Dashboard', exact: true }).click();
  await main.getByRole('button', { name: 'Scenes', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Scenes' })).toBeVisible();
});

test('the Settings preview stays beside the choices and never over them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await onboard(page);
  await page.goto('/settings');
  const sample = page.getByLabel('Live preview');
  for (const name of ['Scenery', 'Feel', 'Dashboard']) {
    await page.getByRole('tab', { name, exact: true }).click();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const box = await sample.boundingBox();
    const panel = await page.locator('.studio-panel[data-state="active"]').boundingBox();
    if (!box || !panel) throw Error('Missing preview or choices');
    expect(box.x + box.width, name).toBeLessThanOrEqual(panel.x);
  }
  await button(page, 'Trifena Forge').click();
  await expect(page.getByLabel('Live sample')).toHaveCSS('position', 'sticky');
});
