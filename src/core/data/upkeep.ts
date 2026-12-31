import type { TrifenaPluginManifest } from '@core/plugins/types';
import { whenIdle } from '@core/ui/idle';
import { change, revise } from './documents';
import type { Item } from './item';
import type { LocalDocuments } from './local';
import { timed } from './save';

/** Work this device does while nobody waits for it. Each part has a daily limit. */
const limits = { dated: 200, filled: 500 };
const nameOf = (uid: string) => `trifena.upkeep.${uid}`;
type Work = keyof typeof limits;
interface Tally {
  day: string;
  dated: number;
  filled: number;
}
function today(uid: string): Tally {
  const day = new Date().toDateString();
  try {
    const kept = JSON.parse(localStorage.getItem(nameOf(uid)) ?? '{}') as Partial<Tally>;
    if (kept.day === day) return { day, dated: kept.dated ?? 0, filled: kept.filled ?? 0 };
  } catch {
    // Counted from zero again.
  }
  return { day, dated: 0, filled: 0 };
}
function left(uid: string, work: Work) {
  return Math.max(0, limits[work] - today(uid)[work]);
}
function spend(uid: string, work: Work, amount: number) {
  const tally = today(uid);
  try {
    localStorage.setItem(nameOf(uid), JSON.stringify({ ...tally, [work]: tally[work] + amount }));
  } catch {
    // Without storage the limit holds for this visit only.
  }
}

const busy = new Set<string>();
/**
 * Gives records the day they want to be seen next, when they have none yet or theirs has passed.
 * Nothing depends on it at once, so a refusal is no news for anyone.
 */
export async function dateRecords(
  repo: LocalDocuments,
  path: string,
  records: Item<unknown>[],
  {
    manifest,
    uid,
    today: day,
    every,
  }: { manifest?: TrifenaPluginManifest; uid: string; today: string; every: boolean },
) {
  if (!manifest?.soon || busy.has(path) || !navigator.onLine) return;
  const due = records
    .filter((r) => !r.deletedAt && (every || r.author === uid))
    .flatMap((r) => {
      const next = timed(r, manifest, day);
      const { soon } = r.payload as { soon?: string };
      // A day in the past stays: something overdue wants to be seen. Only repeats move on.
      if (next === r || (soon && soon >= day)) return [];
      // The time of the last real change stays what it was.
      return [{ ...revise(r, { payload: next.payload }), updatedAt: r.updatedAt }];
    })
    .slice(0, left(uid, 'dated'));
  if (!due.length) return;
  busy.add(path);
  try {
    for (let i = 0; i < due.length; i += 20) {
      const batch = due.slice(i, i + 20);
      spend(uid, 'dated', batch.length);
      await repo.write(batch.map((r) => change(path, r)));
    }
  } catch {
    // Someone else was faster, or the connection ended. The next visit goes on.
  } finally {
    busy.delete(path);
  }
}

/** Brings the rest of someone's own records to this device, room by room. */
export function fillWhileIdle(repo: LocalDocuments, paths: string[]) {
  const { saveData } = (navigator as { connection?: { saveData?: boolean } }).connection ?? {};
  if (saveData) return;
  let live = true;
  let stop = () => {};
  const queue = [...paths];
  const next = () => {
    const path = queue.find((p) => !repo.holds(p));
    if (!live || !path || !navigator.onLine || !left(repo.uid, 'filled')) return;
    queue.splice(0, queue.indexOf(path) + 1);
    stop = whenIdle(() => {
      void repo.all(path).then(
        (rows) => {
          spend(repo.uid, 'filled', Math.max(1, rows.length));
          next();
        },
        () => {},
      );
    }, 10_000);
  };
  const timer = setTimeout(next, 25_000);
  return () => {
    live = false;
    clearTimeout(timer);
    stop();
  };
}

/** Brings lists here that are known to be short, so they are not asked for in parts again. */
export function keepShort(repo: LocalDocuments, paths: string[]) {
  return whenIdle(() => {
    for (const path of paths)
      if (navigator.onLine && !repo.holds(path) && left(repo.uid, 'filled'))
        void repo.all(path).then(
          (rows) => spend(repo.uid, 'filled', Math.max(1, rows.length)),
          () => {},
        );
  });
}
