import { daylight } from '@core/theme/useTheme';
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
