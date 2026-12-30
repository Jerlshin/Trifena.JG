import type { LifeArea } from '@shared/schemas/base';

export const DEFAULT_LIFE_AREAS: readonly LifeArea[] = [
  { id: 'health', label: 'Health & Body', tone: 'positive' },
  { id: 'faith', label: 'Faith & Inner Life', tone: 'accent' },
  { id: 'finances', label: 'Finances', tone: 'warning' },
  { id: 'us', label: 'Relationships & Us', tone: 'shared' },
  { id: 'home', label: 'Home & Logistics', tone: 'neutral' },
  { id: 'growth', label: 'Work & Growth', tone: 'accent' },
];

export function resolveLifeAreas(custom?: readonly LifeArea[]): LifeArea[] {
  return custom && custom.length > 0 ? [...custom] : [...DEFAULT_LIFE_AREAS];
}

export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const norm = normalizeTag(t);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out.slice(0, 20);
}
