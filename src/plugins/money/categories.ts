import type { Group } from './engine';

export interface Category {
  id: string;
  name: string;
  icon: string;
  group: Group;
  /** Other names that count as this one. The ledger keeps the words it was written with. */
  reads?: string[];
}
export const groups: readonly Group[] = ['Fixed', 'Everyday', 'Occasional'];

const usual = (name: string, icon: string, group: Group): Category => ({
  id: name.toLowerCase().replace(/\W+/g, '-'),
  name,
  icon,
  group,
});
/** What someone starts with. The names are the ones entries have always carried. */
export const starters: readonly Category[] = [
  usual('Groceries', 'basket', 'Everyday'),
  usual('Eating out', 'utensils', 'Everyday'),
  usual('Home', 'home', 'Fixed'),
  usual('Transport', 'bus', 'Everyday'),
  usual('Health', 'heart', 'Everyday'),
  usual('Fun', 'ticket', 'Occasional'),
  usual('Travel', 'plane', 'Occasional'),
  usual('Subscriptions', 'repeat', 'Fixed'),
  usual('Learning', 'book', 'Occasional'),
  usual('Gifts', 'gift', 'Occasional'),
  usual('Giving', 'hand', 'Occasional'),
  usual('Other', 'dots', 'Everyday'),
];

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** Someone's own list from the module's settings, or the first one. Nonsense in there is skipped. */
export function categoriesOf(settings: Record<string, unknown> | undefined): Category[] {
  const kept = settings?.categories;
  if (!Array.isArray(kept)) return [...starters];
  const seen = new Set<string>();
  const list = kept.flatMap((raw: Partial<Category> | null) => {
    const name = text(raw?.name).slice(0, 40);
    const id = text(raw?.id);
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    return [
      {
        id,
        name,
        icon: text(raw?.icon) || 'dots',
        group: groups.find((g) => g === raw?.group) ?? 'Occasional',
        ...(raw?.reads?.length ? { reads: raw.reads.map(text).filter(Boolean) } : {}),
      },
    ];
  });
  return list.length ? list : [...starters];
}

export interface Book {
  list: Category[];
  /** The category a name in the ledger counts as. A name nobody listed stands for itself. */
  of(name: string): Category;
}
export function bookOf(list: Category[]): Book {
  const byName = new Map<string, Category>();
  const key = (name: string) => name.trim().toLowerCase();
  for (const c of list) for (const name of c.reads ?? []) byName.set(key(name), c);
  // A category that exists by this name comes before one that only reads it.
  for (const c of list) byName.set(key(c.name), c);
  return {
    list,
    of: (name) =>
      byName.get(key(name)) ?? {
        id: name,
        name: name || 'Other',
        icon: 'dots',
        group: 'Occasional',
      },
  };
}

/** Two become one. Nothing moves in the ledger: the names of the second now read as the first. */
export function mergeInto(list: Category[], from: string, into: string): Category[] {
  const gone = list.find((c) => c.id === from);
  if (!gone || from === into || !list.some((c) => c.id === into)) return list;
  return list
    .filter((c) => c.id !== from)
    .map((c) =>
      c.id === into
        ? { ...c, reads: [...new Set([...(c.reads ?? []), gone.name, ...(gone.reads ?? [])])] }
        : c,
    );
}
/** Entries made under the old name keep counting. */
export function renameTo(list: Category[], id: string, name: string): Category[] {
  const next = name.trim().slice(0, 40);
  if (!next || list.some((c) => c.id !== id && c.name.toLowerCase() === next.toLowerCase()))
    return list;
  return list.map((c) =>
    c.id !== id || c.name === next
      ? c
      : {
          ...c,
          name: next,
          reads: [...new Set([...(c.reads ?? []), c.name])].filter((r) => r !== next),
        },
  );
}
