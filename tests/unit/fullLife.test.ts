import { expect, it } from 'vitest';
import { fullLife } from '../fullLife';

it('fills all sixteen modules with the volume the budgets are measured against', () => {
  const docs = fullLife();
  const count: Record<string, number> = {};
  for (const [path] of docs) {
    const [space, , , plugin, kind] = path.split('/');
    if (space === 'users' && kind === 'items' && plugin) count[plugin] = (count[plugin] ?? 0) + 1;
  }
  // Insights keeps no records of its own, and Money counts in ledger months.
  const sparse = ['money'];
  for (const [plugin, n] of Object.entries(count))
    if (!sparse.includes(plugin)) expect([plugin, n >= 60]).toEqual([plugin, true]);
  expect(Object.keys(count)).toHaveLength(15);
  expect(docs.filter(([path]) => path.includes('/ledgerMonths/')).length).toBeGreaterThan(20);
  expect(new Set(docs.map(([path]) => path)).size).toBe(docs.length);
});
