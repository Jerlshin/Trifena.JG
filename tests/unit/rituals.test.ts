import { sentence } from '@core/automations/AutomationsPanel';
import { DEFAULT_AUTOMATION_RECIPES } from '@core/automations/engine';
import { readParts } from '@core/rituals/Rituals';
import { assertLocalDate, localMidnightMillis } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

describe('Rituals', () => {
  it('opens a note when its day begins where the person lives', () => {
    const at = (day: string, zone: string) =>
      new Date(localMidnightMillis(assertLocalDate(day), zone)).toISOString();
    expect(at('2026-12-31', 'Europe/Berlin')).toBe('2026-12-30T23:00:00.000Z');
    expect(at('2026-07-01', 'Europe/Berlin')).toBe('2026-06-30T22:00:00.000Z');
    expect(at('2026-07-01', 'Asia/Kolkata')).toBe('2026-06-30T18:30:00.000Z');
    expect(at('2026-07-01', 'America/Los_Angeles')).toBe('2026-07-01T07:00:00.000Z');
    // The clocks change on this day, and its first minute still counts.
    expect(at('2026-03-29', 'Europe/Berlin')).toBe('2026-03-28T23:00:00.000Z');
  });
  it('gives every part of an answer back, including paragraphs inside one', () => {
    const parts = readParts('Joyful: Tomatoes.\n\nOn the roof.\n\nHeavy: Two weeks: no rest.');
    expect(parts).toEqual([
      { key: 'Joyful', text: 'Tomatoes.\n\nOn the roof.' },
      { key: 'Heavy', text: 'Two weeks: no rest.' },
    ]);
    expect(readParts('Just a line.')).toEqual([{ key: '', text: 'Just a line.' }]);
    expect(readParts('')).toEqual([{ key: '', text: '' }]);
  });
});
describe('Suggestions', () => {
  it('says what a rule does, with its conditions and how often', () => {
    const name = (id: string) => id.toUpperCase();
    const said = DEFAULT_AUTOMATION_RECIPES.map((r) => sentence(r, name));
    expect(said).toContain(
      'When a check-in is saved, and energy is at most 2, offer Low-Battery Mode. At most once a day.',
    );
    for (const line of said) expect(line).not.toMatch(/undefined|\bnull\b|\.\.$/);
  });
});
