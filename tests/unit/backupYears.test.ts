import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import {
  commitImportPersonalBackup,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
} from '@core/backup/backupService';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { Entry } from '@plugins/money/engine';
import type { BaseDocument } from '@shared/schemas/base';
import { expect, it } from 'vitest';
import { fullLife } from '../fullLife';
import { uid } from '../life';

const user = { uid, displayName: 'Ana', email: null, photoUrl: null } as const;
/** What a store adds by itself. Everything else has to come back as it was. */
const plain = ({ syncedAt: _, ...doc }: BaseDocument & { syncedAt?: unknown }) => doc;

function marksOf<T = unknown>(doc: BaseDocument) {
  return (doc as { marks?: Record<string, T> }).marks ?? {};
}

it('two years in sixteen modules survive the way into an empty account, record by record', async () => {
  const registry = createDefaultPluginRegistry();
  const from = new InMemoryDataStore({ persistToBrowserStorage: false });
  await loadOrBootstrapWorkspace(from, { ...user, provider: 'local-sandbox' });
  const own = fullLife().filter(([path]) => path.startsWith(`users/${uid}/`));
  await from.documents.write(own.map(([path, data]) => ({ path, data })));
  const text = JSON.stringify(await exportPersonalBackupJson(from, registry, uid));

  const to = new InMemoryDataStore({ persistToBrowserStorage: false });
  const { archive } = await dryRunImportPersonalBackup(to, uid, text, 'skip_existing');
  await commitImportPersonalBackup(to, uid, archive, 'skip_existing');

  const sums: Record<string, number> = {};
  const move = (wallet: string | undefined, amount = 0) => {
    if (wallet) sums[wallet] = (sums[wallet] ?? 0) + amount;
  };
  for (const [path, doc] of own)
    if (/ledgerMonths/.test(path))
      for (const e of Object.values(marksOf<Entry>(doc))) {
        move(e.wallet, e.amount);
        move(e.toWallet, e.toAmount);
      }
  const lost: string[] = [];
  const changed: string[] = [];
  const modules = new Set<string>();
  for (const [path] of own) {
    const [was, is] = await Promise.all([from.documents.read(path), to.documents.read(path)]);
    if (!was) throw Error(`${path} was never stored`);
    const module = /modules\/(\w+)\//.exec(path)?.[1];
    if (module) modules.add(module);
    if (!is) lost.push(path);
    else if (path.endsWith('ledgerBalances/current')) {
      // Every wallet holds what its entries add up to, to the last unit, on both sides of a transfer.
      expect(marksOf<number>(is)).toEqual(sums);
      expect(Object.keys(sums).length).toBeGreaterThan(1);
    } else
      try {
        // A ledger is posted again, so its months count their revisions afresh.
        if (/ledgerMonths/.test(path)) expect(marksOf(is)).toEqual(marksOf(was));
        else expect(plain(is)).toEqual(plain(was));
      } catch {
        changed.push(path);
      }
  }
  expect({ lost, changed }).toEqual({ lost: [], changed: [] });
  expect(own.length).toBeGreaterThan(2_000);
  console.log('backup', own.length, 'records', [...modules].sort().join(' '));
}, 60_000);
