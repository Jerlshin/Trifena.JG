import { isValidTimezone } from '@shared/dates/localDate';
import type { UserPreferences } from '@shared/schemas/base';
import { useLayoutEffect } from 'react';

type Mode = UserPreferences['themeMode'];
export const lights = [
  ['auto', 'Auto'],
  ['light', 'Morning'],
  ['golden', 'Golden hour'],
  ['evening', 'Evening'],
  ['dark', 'Night'],
  ['system', 'Device'],
] as const;

/** The places behind every page. Everyone starts in the first, and a choice once made is kept. */
export const worlds = [
  ['letter', 'Love letter', 'An old wisteria over still water, and two people in no hurry.'],
  ['river', 'River valley', 'Pines above a slow river, and one house with its lamp lit.'],
  ['coast', 'Open coast', 'Long waves, a white lighthouse and fennel on the cliff.'],
] as const;
export type World = (typeof worlds)[number][0];
export const firstWorld: World = 'letter';
/** The pigment that suits each place. It is only a suggestion until someone picks their own. */
export const pigments: Record<World, UserPreferences['accent']> = {
  letter: 'plum',
  river: 'sage',
  coast: 'slate',
};

export type Light = ReturnType<typeof daylight>;
export type Art = Pick<UserPreferences, 'artWorld' | 'richness' | 'immersion'>;

// A preview is carried into first-time setup only. Never write through to a returning account.
export const preview: Art & { themeMode?: Mode } = {};

export function daylight(mode: Mode, dark: boolean, timeZone?: string, now = new Date()) {
  if (mode === 'auto') {
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        hour: 'numeric',
        hourCycle: 'h23',
        timeZone: timeZone && !isValidTimezone(timeZone) ? 'UTC' : timeZone,
      }).format(now),
    );
    if (hour < 5 || hour >= 21) return 'night';
    if (hour < 16) return 'morning';
    return hour < 18 ? 'golden' : 'evening';
  }
  if (mode === 'golden' || mode === 'evening') return mode;
  return mode === 'dark' || (mode === 'system' && dark) ? 'night' : 'morning';
}

export function applyThemeTokens(
  themeMode: Mode,
  accent: UserPreferences['accent'],
  surfaceStyle: UserPreferences['surfaceStyle'] = 'linen',
  density: UserPreferences['density'] = 'balanced',
  fontScale = 100,
  serifHeadings = true,
  { artWorld = firstWorld, richness = 'full', immersion }: Art = {},
  zone?: string,
): void {
  if (typeof document === 'undefined') return;
  const light = daylight(
    themeMode,
    themeMode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches,
    zone,
  );
  const root = document.documentElement;
  root.dataset.theme = light === 'evening' || light === 'night' ? 'dark' : 'light';
  root.dataset.light = light;
  root.dataset.world = artWorld;
  root.dataset.richness = richness;
  if (immersion === undefined) root.style.removeProperty('--print-opacity');
  else root.style.setProperty('--print-opacity', String(immersion * 0.01));
  root.dataset.accent = accent;
  root.dataset.surface = surfaceStyle;
  root.dataset.density = density;
  root.dataset.serif = String(serifHeadings);
  root.style.fontSize = fontScale === 100 ? '' : `${fontScale}%`;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg-canvas').trim());
}

export function useThemeSync(
  themeMode: Mode,
  accent: UserPreferences['accent'],
  surfaceStyle: UserPreferences['surfaceStyle'] = 'linen',
  density: UserPreferences['density'] = 'balanced',
  fontScale = 100,
  serifHeadings = true,
  { artWorld, richness, immersion }: Art = {},
  zone?: string,
  enabled = true,
): void {
  useLayoutEffect(() => {
    if (!enabled) return;
    const update = () =>
      applyThemeTokens(
        themeMode,
        accent,
        surfaceStyle,
        density,
        fontScale,
        serifHeadings,
        { artWorld, richness, immersion },
        zone,
      );
    update();
    if (themeMode === 'auto') {
      const timer = window.setInterval(update, 60_000);
      document.addEventListener('visibilitychange', update);
      return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', update);
      };
    }
    if (themeMode !== 'system') return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [
    themeMode,
    accent,
    surfaceStyle,
    density,
    fontScale,
    serifHeadings,
    artWorld,
    richness,
    immersion,
    zone,
    enabled,
  ]);
}
