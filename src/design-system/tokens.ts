import type { UserPreferences } from '@shared/schemas/base';

export const accents = [
  'sage',
  'clay',
  'slate',
  'plum',
  'ochre',
  'pine',
] as const satisfies readonly UserPreferences['accent'][];
export const motion = {
  sheet: { type: 'spring', damping: 34, stiffness: 430, mass: 0.95 },
  inspector: { type: 'spring', damping: 40, stiffness: 445, mass: 1 },
  dismissDistance: 76,
} as const;
