import { base, change, type Documents } from '@core/data/documents';
import { addDaysLocalDate, assertLocalDate, type LocalDateString } from '@shared/dates/localDate';
import {
  type FxTable,
  FxTableSchema,
  plausible,
  readCurrencyApi,
  readFrankfurter,
} from '@shared/money/fx';
import type { BaseDocument } from '@shared/schemas/base';

const store = 'trifena.fx';
function known(): FxTable | null {
  try {
    const parsed = FxTableSchema.safeParse(JSON.parse(localStorage.getItem(store) ?? 'null'));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
function keep(table: FxTable) {
  try {
    localStorage.setItem(store, JSON.stringify(table));
  } catch {
    // The table is a convenience copy. A full device can fetch it again.
  }
  return table;
}
async function fetchJson(url: string) {
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error(`Rates unavailable (${response.status})`);
  return response.json();
}
/** Two free public sources without keys. Neither request carries anything about the person. */
async function upstream(day: string): Promise<FxTable | null> {
  try {
    return readFrankfurter(await fetchJson('https://api.frankfurter.dev/v2/rates?base=EUR'), day);
  } catch {
    try {
      return readCurrencyApi(
        await fetchJson(
          'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.min.json',
        ),
        day,
      );
    } catch {
      return null;
    }
  }
}
async function cached(repo: Documents, day: string) {
  try {
    const parsed = FxTableSchema.safeParse(await repo.read(`fxRates/${day}`));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
/** The table somebody saved on a day, for a balance of that day. One read, and no guess without it. */
export const storedRates = (repo: Documents, day: LocalDateString) => cached(repo, day);
/**
 * The first person to need rates on a UTC day fetches them for everyone. Later readers cost one
 * read. If the shared copy looks wrong next to the last table this device saw, the source decides.
 */
export async function loadRates(repo: Documents, uid: string): Promise<FxTable | null> {
  const day = assertLocalDate(new Date().toISOString().slice(0, 10));
  const last = known();
  if (last?.date === day) return last;
  if (!navigator.onLine) return last;
  const shared = await cached(repo, day);
  if (shared && plausible(shared, last)) return keep(shared);
  const fresh = await upstream(day);
  if (fresh) {
    if (!shared) {
      const doc = { ...base(day), ...fresh, by: uid } as BaseDocument;
      // Sharing it is a kindness to the next reader. This one already has the rates.
      void repo.write([change('fxRates', doc)]).catch(() => {});
    }
    return keep(fresh);
  }
  if (last) return last;
  for (let back = 1; back <= 5; back++) {
    const older = await cached(repo, addDaysLocalDate(day, -back));
    if (older) return keep(older);
  }
  return null;
}
