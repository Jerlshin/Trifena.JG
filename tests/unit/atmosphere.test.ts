import { existsSync, readFileSync } from 'node:fs';
import { applyThemeTokens, daylight, firstWorld, pigments, worlds } from '@core/theme/useTheme';
import { ThemeModeSchema, UserPreferencesSchema } from '@shared/schemas/base';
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
it('accepts previous preferences and only known prints and levels', () => {
  const schema = UserPreferencesSchema.pick({ themeMode: true, artWorld: true, richness: true });
  expect(schema.parse({ themeMode: 'system' })).toEqual({ themeMode: 'system' });
  const prefs = { themeMode: 'auto', artWorld: 'coast', richness: 'wash' };
  expect(schema.parse(prefs)).toEqual(prefs);
  expect(schema.safeParse({ ...prefs, artWorld: 'url(example)' }).success).toBe(false);
  expect(schema.safeParse({ ...prefs, richness: 2 }).success).toBe(false);
});
it('opens every place in every light with a print of its own, lying and upright', () => {
  const palette = readFileSync('src/design-system/tokens.css', 'utf8');
  for (const [world] of worlds)
    for (const hour of ['morning', 'golden', 'evening', 'night'])
      for (const shape of ['', '-phone']) {
        const print = `/art/${world}-${hour}${shape}.webp`;
        const edition = world === 'letter' ? '?v=2' : '';
        expect(palette).toContain(`--${world}: url("${print}${edition}")`);
        expect(existsSync(`public${print}`), print).toBe(true);
      }
});
it('gives the water its own print in every light', () => {
  const palette = readFileSync('src/design-system/tokens.css', 'utf8');
  for (const hour of ['morning', 'golden', 'evening', 'night']) {
    const path = `/art/letter-${hour}-bank.webp`;
    expect(palette).toContain(`--letter-bank: url("${path}")`);
    expect(existsSync(`public${path}`), path).toBe(true);
  }
});
it('starts in the love letter and leaves a place someone chose alone', () => {
  const world = () => document.documentElement.dataset.world;
  applyThemeTokens('light', 'sage');
  expect(firstWorld).toBe('letter');
  expect(world()).toBe('letter');
  for (const [artWorld] of worlds) {
    applyThemeTokens('light', 'sage', 'linen', 'balanced', 100, true, { artWorld });
    expect(world()).toBe(artWorld);
  }
});

it('every place suggests a pigment of its own', () => {
  const suggested = worlds.map(([id]) => pigments[id]);
  expect(new Set(suggested).size).toBe(worlds.length);
  for (const accent of suggested)
    expect(UserPreferencesSchema.shape.accent.safeParse(accent).success).toBe(true);
});
