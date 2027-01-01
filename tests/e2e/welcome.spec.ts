import { expect, type Page, test } from '@playwright/test';
import { scan, sound } from './look';

test.use({ locale: 'en-GB', reducedMotion: 'reduce', colorScheme: 'light' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

for (const [width, height] of [
  [1440, 900],
  [820, 1180],
  [390, 844],
] as const) {
  for (const world of ['Letter', 'River', 'Coast']) {
    test(`signed-out print · ${world} · ${width}`, async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width, height });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto('/');
      await page.locator('#together').waitFor();
      await button(page, world).click();
      await page.evaluate(() =>
        Promise.all(
          Array.from(document.images, (image) => {
            image.loading = 'eager';
            return image.decode();
          }),
        ),
      );
      for (const light of ['Morning', 'Golden hour', 'Evening', 'Night']) {
        const hour = button(page, light);
        await hour.click();
        await expect(hour).toHaveAttribute('aria-pressed', 'true');
        await page.mouse.move(0, 0);
        await page.locator('.cover .woodcut').evaluate(async (print) => {
          const plate = new Image();
          plate.src = getComputedStyle(print).backgroundImage.split('"')[1] ?? '';
          await plate.decode();
        });
        await sound(page);
        expect(
          await page
            .locator('.waterglass')
            .evaluateAll((panels) => panels.every((p) => p.scrollWidth <= p.clientWidth)),
        ).toBe(true);
        await expect(page).toHaveScreenshot(`${width}-${world}-${light.replace(' ', '-')}.png`, {
          fullPage: true,
          animations: 'disabled',
          maxDiffPixelRatio: 0.0007,
          timeout: 15000,
        });
      }
      expect(errors).toEqual([]);
    });
  }
}

for (const [width, height] of [
  [1440, 900],
  [820, 1180],
  [390, 844],
  [320, 640],
] as const)
  test(`the same page in folk art and in paint · ${width}`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.locator('#together').waitFor();
    const book = page.locator('.bookplate img');
    await expect(page.locator('html')).toHaveAttribute('data-art', 'natural');
    await expect(book).toHaveAttribute('src', '/art/natural/book.webp');
    for (const [style, keepsake] of [
      ['Artistic', '/art/book.webp?v=3'],
      ['Painting', '/art/painting/book.webp'],
    ] as const) {
      await button(page, style).click();
      await expect(button(page, style)).toHaveAttribute('aria-pressed', 'true');
      await expect(book).toHaveAttribute('src', keepsake);
      // Every choice stays inside the window, however narrow it is.
      expect(
        await page.locator('.cover-studio button').evaluateAll((all) =>
          all.every((b) => {
            const { left, right } = b.getBoundingClientRect();
            return left >= 0 && right <= innerWidth;
          }),
        ),
      ).toBe(true);
      await page.evaluate(() =>
        Promise.all(
          Array.from(document.images, (image) => {
            image.loading = 'eager';
            return image.decode();
          }),
        ),
      );
      await page.waitForLoadState('networkidle');
      await page.mouse.move(0, 0);
      await sound(page);
      await expect(page).toHaveScreenshot(`${width}-${style}.png`, {
        fullPage: true,
        animations: 'disabled',
        maxDiffPixelRatio: 0.0007,
        timeout: 15000,
      });
    }
  });

test('keyboard opens the letter, explores all sixteen rooms and keeps the story local', async ({
  page,
  context,
}) => {
  const plugins: string[] = [];
  context.on('request', (request) => {
    if (request.url().includes('/assets/plugin-')) plugins.push(request.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const note = button(page, 'A note for you');
  await note.press('Enter');
  const letter = page.getByRole('dialog');
  await expect(letter).toContainText('someone I love');
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(note).toBeFocused();
  await page.getByRole('link', { name: 'Wander inside' }).click();
  await expect(page.locator('#modules')).toBeInViewport();
  await context.setOffline(true);
  for (const [scene, rooms] of [
    ['Morning rhythm', ['Habits', 'Notes', 'Body', 'Time']],
    ['Quiet study', ['Scripture', 'Journal', 'Library', 'Tasks']],
    ['Home & travel', ['Travel', 'People', 'Upkeep', 'Hearth']],
    ['Calm finances', ['Money', 'Goals', 'Insights', 'Decisions']],
  ] as const) {
    await button(page, scene).press('Enter');
    for (const name of rooms) {
      await button(page, name).press('Space');
      await expect(button(page, name)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.sample-page h4')).not.toBeEmpty();
    }
  }
  await button(page, 'The River').click();
  await button(page, 'Read in Story Mode').click();
  await expect(page.locator('.sample-page')).toContainText('By June');
  await button(page, 'Trifena Forge').click();
  await page.getByLabel('Name your room').fill('Wildflowers');
  await expect(page.locator('.sample-page')).toContainText('Wildflowers');
  await context.setOffline(false);
  expect(plugins).toEqual([]);
});

test('each ritual unfolds in private, and a second tap seals it again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await button(page, 'Night').click();
  const choice = page.getByRole('switch');
  for (const [name, words] of [
    ['Together Days', 'Five walks'],
    ['Appreciation Jar', 'porch light'],
    ['Time-Capsule Letters', 'magnolias'],
    ['Secret Wishlists', 'binoculars'],
    ['State of Us', 'Sunday mornings'],
  ] as const) {
    if (name !== 'Together Days') await button(page, name).press('Enter');
    await expect(button(page, name)).toHaveAttribute('aria-expanded', 'true');
    await page.locator('.ritual-words button').press('Space');
    await expect(page.locator('.ritual-words')).toContainText(words);
    await expect(choice).not.toBeChecked();
    await button(page, 'Tuck it away').click();
    await expect(page.locator('.ritual-words')).not.toContainText(words);
  }
  await choice.press('Space');
  await expect(choice).toBeChecked();
  await sound(page);
  await page.reload();
  await expect(choice).not.toBeChecked();
});

test('art can be paused, responds to motion changes and takes the light path on a small device', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 }),
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const main = page.locator('.welcome');
  await expect(main).toHaveAttribute('data-still', 'false');
  await button(page, 'Pause artwork').click();
  await expect(main).toHaveAttribute('data-still', 'true');
  await button(page, 'Play artwork').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(main).toHaveAttribute('data-still', 'true');
  await expect(page.locator('.blossoms i').first()).toHaveCSS('animation-name', 'none');
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(main).toHaveAttribute('data-matte', 'true');
  expect(
    await page.locator('.cover-studio').evaluate((dial) => dial.scrollWidth <= dial.clientWidth),
  ).toBe(true);
  await sound(page);
  await button(page, 'Start your space').click();
  await expect(button(page, 'Choose modules')).toBeVisible();
});
test('the words and the controls stay in front while the picture turns', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
    const turn = document.startViewTransition.bind(document);
    document.startViewTransition = ((change: ViewTransitionUpdateCallback) => {
      const turning = turn(change);
      void turning.ready.then(() => {
        document.documentElement.dataset.layers = document
          .getAnimations()
          .map((a) => (a.effect as KeyframeEffect).pseudoElement ?? '')
          .join(' ');
      });
      return turning;
    }) as typeof document.startViewTransition;
  });
  await page.goto('/');
  const studio = page.locator('.cover-studio');
  for (const name of ['Evening', 'Coast']) {
    await page.evaluate(() => delete document.documentElement.dataset.layers);
    await studio.getByRole('button', { name, exact: true }).click();
    for (const layer of ['landscape', 'cover-words', 'cover-mast', 'cover-controls'])
      await expect(page.locator('html')).toHaveAttribute(
        'data-layers',
        new RegExp(`view-transition-new\\(${layer}\\)`),
      );
  }
});

test('the choices on the cover are never cut off, at any width', async ({ page }) => {
  await page.goto('/');
  const studio = page.locator('.cover-studio');
  await studio.waitFor();
  for (const width of [320, 390, 721, 801, 820, 900, 1024, 1100, 1440, 1561, 1920])
    for (const height of [700, 1180]) {
      await page.setViewportSize({ width, height });
      for (const light of ['Morning', 'Golden hour']) {
        const hour = studio.getByRole('button', { name: light, exact: true });
        await hour.click();
        await expect(hour).toHaveAttribute('aria-pressed', 'true');
        expect(
          await studio.evaluate((bar) => {
            const edge = bar.getBoundingClientRect();
            return Array.from(bar.querySelectorAll('button')).every((b) => {
              const { left, right } = b.getBoundingClientRect();
              return left >= Math.max(0, edge.left) && right <= Math.min(innerWidth, edge.right);
            });
          }),
          `${light} at ${width} by ${height}`,
        ).toBe(true);
      }
    }
});
