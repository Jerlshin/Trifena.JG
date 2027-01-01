import { expect, type Page } from '@playwright/test';
import { rates } from '../life';

export { company, life, uid, zone } from '../life';

export async function onboard(page: Page, theme = 'light') {
  const button = (name: RegExp) => page.getByRole('button', { name });
  await page.goto('/');
  await button(/Continue/).click();
  await page
    .getByRole('button', { name: theme === 'light' ? 'Morning' : 'Night', exact: true })
    .click();
  await button(/Choose modules/).click();
  await button(/Review & launch/).click();
  await button(/Open my dashboard/).click();
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
}
/** Turns every module on through the interface, then loads the sample life into the sandbox. */
export async function settle(page: Page, docs: [string, unknown][], theme = 'light') {
  await onboard(page, theme);
  await page.goto('/plugins');
  const off = page.getByRole('switch', { checked: false });
  await expect(page.getByRole('switch').first()).toBeVisible();
  for (let left = await off.count(); left > 0; left--) {
    await off.first().click();
    await expect(off).toHaveCount(left - 1);
  }
  // These records come without the server's stamp, so an app that already read its lists as empty
  // would never hear of them. It is left first, and forgets what it knew about the modules.
  await page.goto('/healthz');
  await page.evaluate(async (rows) => {
    localStorage.setItem('trifena.sandbox.documents', JSON.stringify(rows));
    const name = 'trifena_rows_v1_local-sandbox-owner';
    if (!(await indexedDB.databases()).some((d) => d.name === name)) return;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const table = db.transaction('lists', 'readwrite');
      const lists = table.objectStore('lists');
      const keys = lists.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result) if (String(key).includes('/modules/')) lists.delete(key);
      };
      table.oncomplete = () => resolve();
      table.onerror = () => reject(table.error);
    });
    db.close();
  }, docs);
}
/** Exchange rates never leave the test: the page gets a fixed table instead of the internet. */
export async function offlineRates(page: Page, day?: typeof rates.asOf) {
  await page.addInitScript(
    (table) => {
      localStorage.setItem('trifena.fx', JSON.stringify(table));
    },
    day ? { ...rates, date: day, asOf: day } : rates,
  );
  await page.route(/frankfurter|jsdelivr/, (route) => route.abort());
}
