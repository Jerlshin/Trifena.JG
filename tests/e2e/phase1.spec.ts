import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { summon } from './look';

async function completePhase1SignInAndOnboarding(page: import('@playwright/test').Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Continue/i })).toBeVisible();
  await page.getByRole('button', { name: /Continue/i }).click();

  // Step 1 -> Step 2
  await expect(page.getByRole('heading', { name: /Make Trifena feel like yours/i })).toBeVisible();
  await page.getByRole('button', { name: 'EUR', exact: true }).click();
  await page.getByRole('button', { name: /Choose modules/i }).click();

  // Step 2 -> Step 3
  await expect(page.getByRole('heading', { name: /Assemble your starting space/i })).toBeVisible();
  await page.getByRole('button', { name: /Review & launch/i }).click();

  // Step 3 -> Dashboard
  await expect(
    page.getByRole('heading', { name: /Ready for your private sanctuary/i }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Open my dashboard/i }).click();
  await expect(page.getByRole('heading', { name: /Welcome back/i })).toBeVisible();
}

test.describe('Phase 1 — Cross-Device Craft, Plugin Isolation, Offline & WCAG AA', () => {
  test('Desktop (1440x900): onboarding, soft-state plugin toggle, Cmd+K, Light & Dark WCAG AA', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await completePhase1SignInAndOnboarding(page);

    // Verify Light mode accessibility
    const lightScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(lightScan.violations).toEqual([]);

    // An enabled module without entries waits among the quiet rooms, never as an empty card.
    const seed = page.locator('.seed', { hasText: 'Habits' });
    await expect(seed).toBeVisible();
    await expect(page.locator('.tile[data-form="habits"]')).toHaveCount(0);

    // Navigate to Plugins and disable Habits (zero-bloat soft-state toggle)
    await page.getByRole('button', { name: 'Trifena Horizon menu' }).click();
    await page.getByRole('button', { name: 'Manage modules', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Assemble your Trifena/i })).toBeVisible();
    await page.getByRole('switch', { name: /Toggle Habits & Routines/i }).click();
    await expect(page.getByText(/Habits & Routines is off/i)).toBeVisible();

    // Return to Dashboard — disabled plugin renders 0 widgets, and no seed either
    await summon(page);
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
    await expect(seed).toHaveCount(0);
    await expect(page.locator('.tile[data-form="habits"]')).toHaveCount(0);

    // Open Settings -> Switch to Dark mode -> Run WCAG AA scan in Dark mode
    await page.getByRole('button', { name: 'Trifena Horizon menu' }).click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByRole('tab', { name: 'Light', exact: true }).click();
    await page.getByRole('button', { name: 'Night', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const darkScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(darkScan.violations).toEqual([]);

    // Verify JSON Backup tab renders export & import controls cleanly
    await page.getByRole('tab', { name: /Backup & Restore/i }).click();
    await expect(page.getByRole('button', { name: /Export JSON Backup/i })).toBeVisible();
  });

  test('Tablet (820x1180): Horizon menu & clean responsive layout', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await completePhase1SignInAndOnboarding(page);

    const horizon = page.getByRole('button', { name: 'Trifena Horizon menu' });
    await expect(horizon).toBeVisible();
    await horizon.click();
    await expect(page.getByRole('button', { name: 'Pin Horizon Bar' })).toBeVisible();

    const axeScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeScan.violations).toEqual([]);
  });

  test('Mobile PWA (390x844): thumb-zone bottom bar, Quick-Add sheet & offline resilience', async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await completePhase1SignInAndOnboarding(page);

    // The orb offers search and quick capture together.
    const quickAdd = page.getByRole('button', { name: /Search or capture/i });
    await expect(quickAdd).toBeVisible();
    await quickAdd.click();
    await page.getByRole('option', { name: 'Type a quick entry' }).click();
    await expect(page.getByRole('heading', { name: /Quick Capture/i })).toBeVisible();
    await page.getByRole('button', { name: /Close quick capture/i }).click();

    // Toggle offline mode and verify calm offline banner + continued navigation
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByText(/Offline mode — changes save locally/i)).toBeVisible();

    // Navigate to Settings while offline
    await page.getByRole('button', { name: 'Trifena Horizon menu' }).click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));

    const mobileAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(mobileAxe.violations).toEqual([]);
  });
});
