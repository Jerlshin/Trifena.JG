import { existsSync, readFileSync } from 'node:fs';
import { paint } from '@core/theme/plates';
import {
  applyThemeTokens,
  daylight,
  firstHours,
  pigments,
  styles,
  worlds,
} from '@core/theme/useTheme';
import { ArtLayerSchema, ThemeModeSchema, UserPreferencesSchema } from '@shared/schemas/base';
import { expect, it } from 'vitest';

it('follows the profile clock including half-hour offsets and midnight', () => {
  for (const [stamp, phase] of [
    ['23:29', 'night'],
    ['23:30', 'morning'],
    ['10:29', 'morning'],
    ['10:30', 'golden'],
    ['12:29', 'golden'],
    ['12:30', 'evening'],
    ['15:29', 'evening'],
    ['15:30', 'night'],
    ['18:30', 'night'],
  ] as const)
    expect(daylight('auto', false, 'Asia/Kolkata', new Date(`2026-06-17T${stamp}:00Z`))).toBe(
      phase,
    );
});
it('keeps the local shell usable when the platform cannot recognise a saved timezone', () => {
  expect(daylight('auto', false, 'Missing/Zone', new Date('2026-06-17T19:30:00Z'))).toBe('evening');
});
it('keeps device and manual modes independent of the clock', () => {
  for (const [value, phase] of [
    ['light', 'morning'],
    ['golden', 'golden'],
    ['evening', 'evening'],
    ['dark', 'night'],
  ] as const)
    for (const dark of [true, false])
      expect(daylight(ThemeModeSchema.parse(value), dark)).toBe(phase);
  expect(daylight('system', true)).toBe('night');
  expect(daylight('system', false)).toBe('morning');
});
it('keeps the hours someone chose for the light', () => {
  const at = (hour: string) =>
    daylight('auto', false, 'UTC', new Date(`2026-06-17T${hour}:00Z`), {
      morning: 7,
      golden: 17,
      evening: 20,
      night: 23,
    });
  expect(['06:59', '07:00', '16:59', '17:00', '20:00', '22:59', '23:00'].map(at)).toEqual([
    'night',
    'morning',
    'morning',
    'golden',
    'evening',
    'evening',
    'night',
  ]);
});
it('accepts previous preferences and only known prints, styles, layers and levels', () => {
  const schema = UserPreferencesSchema.pick({
    themeMode: true,
    artWorld: true,
    artStyle: true,
    artHidden: true,
    artMotion: true,
    lightHours: true,
    richness: true,
  });
  expect(schema.parse({ themeMode: 'system' })).toEqual({ themeMode: 'system' });
  const prefs = {
    themeMode: 'auto',
    artWorld: 'coast',
    artStyle: 'artistic',
    artHidden: ['mist', 'shore'],
    artMotion: 'slow',
    lightHours: firstHours,
    richness: 'wash',
  };
  expect(schema.parse(prefs)).toEqual(prefs);
  for (const wrong of [
    { artWorld: 'url(example)' },
    { artStyle: 'photographic' },
    { artHidden: ['words'] },
    { artMotion: 2 },
    { lightHours: { ...firstHours, evening: 16 } },
    { lightHours: { ...firstHours, night: 24 } },
    { richness: 2 },
  ])
    expect(schema.safeParse({ ...prefs, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
});
it('opens every place in every style and light with prints of its own, and names the same files', () => {
  const palette = readFileSync('src/design-system/tokens.css', 'utf8');
  for (const [style] of styles)
    for (const [world] of worlds)
      for (const hour of ['morning', 'golden', 'evening', 'night'] as const)
        for (const [token, shape] of [
          [world, ''],
          [world, '-phone'],
          [`${world}-bank`, '-bank'],
        ] as const) {
          const print = paint(style, `${world}-${hour}${shape}`);
          expect(palette).toContain(`--${token}: url("${print}")`);
          expect(existsSync(`public${print.split('?')[0]}`), print).toBe(true);
        }
});
it('starts in the natural river valley and leaves what someone chose alone', () => {
  const { dataset } = document.documentElement;
  applyThemeTokens('light', 'sage');
  expect([dataset.art, dataset.world]).toEqual(['natural', 'river']);
  for (const [artStyle] of styles)
    for (const [artWorld] of worlds) {
      applyThemeTokens('light', 'sage', 'linen', 'balanced', 100, true, { artWorld, artStyle });
      expect([dataset.art, dataset.world]).toEqual([artStyle, artWorld]);
    }
});
it('tells the stylesheet what was left out and how fast the weather moves', () => {
  const { dataset } = document.documentElement;
  applyThemeTokens('light', 'sage', 'linen', 'balanced', 100, true, {
    artHidden: ['mist', 'shore'],
    artMotion: 'slow',
  });
  expect([dataset.hide, dataset.pace]).toEqual(['mist shore', 'slow']);
  applyThemeTokens('light', 'sage');
  expect([dataset.hide, dataset.pace]).toEqual(['', 'flowing']);
  const sheets = ['landscape', 'base', 'tokens']
    .map((name) => readFileSync(`src/design-system/${name}.css`, 'utf8'))
    .join('');
  // Two of them are left out by the views themselves.
  for (const layer of ArtLayerSchema.options)
    if (layer !== 'ornaments' && layer !== 'depth')
      expect(sheets).toContain(`[data-hide~="${layer}"]`);
});

it('every place suggests a pigment of its own', () => {
  const suggested = worlds.map(([id]) => pigments[id]);
  expect(new Set(suggested).size).toBe(worlds.length);
  for (const accent of suggested)
    expect(UserPreferencesSchema.shape.accent.safeParse(accent).success).toBe(true);
});
