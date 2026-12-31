import { featureEnabled } from '@core/plugins/live';

export type Feature = 'sleep' | 'hydration' | 'care' | 'measures' | 'workouts' | 'cycle';
export const features: Record<Feature, boolean> = {
  sleep: true,
  hydration: true,
  care: true,
  workouts: true,
  measures: false,
  cycle: false,
};
export const has = (settings: Record<string, unknown> | undefined, key: Feature) =>
  featureEnabled(settings, key, features[key]);

/** What a person set up for their own days. Kept in the settings of the module, beside its flags. */
export const measures = {
  weight: { label: 'Weight', unit: 'kg', field: 'kg100', places: 2, low: 2000, high: 40_000 },
  pulse: { label: 'Resting pulse', unit: 'bpm', field: 'pulse', places: 0, low: 20, high: 250 },
  pressure: { label: 'Blood pressure', unit: 'mmHg', field: 'sys', places: 0, low: 40, high: 300 },
  temperature: {
    label: 'Temperature',
    unit: '°C',
    field: 'temp10',
    places: 1,
    low: 300,
    high: 450,
  },
} as const;
export type Measure = keyof typeof measures;
export const allMeasures = Object.keys(measures) as Measure[];

export interface Prefs {
  /** Cup sizes in millilitres. The first is the one a single tap adds. */
  cups: number[];
  /** Shows water in cups of the first size instead of millilitres. */
  inCups: boolean;
  kinds: string[];
  factors: string[];
  symptoms: string[];
  measures: Measure[];
  /** Seconds between two sets. */
  rest: number;
  /** Minutes of sleep someone aims for. Nobody is given an aim they did not choose. */
  aim?: number;
}
export const standard: Prefs = {
  cups: [250, 500],
  inCups: false,
  kinds: ['Walk', 'Run', 'Strength', 'Mobility', 'Cycle', 'Swim'],
  factors: ['hydrated', 'vitamins', 'meds', 'stretched', 'outdoors', 'late-caffeine'],
  symptoms: ['headache', 'sore', 'tired'],
  measures: ['weight'],
  rest: 90,
};
/** A name becomes the name of a field, so it is kept short and simple. */
export const nameOf = (text: string) =>
  text
    .replace(/[_./[\]*`~\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
const names = (value: unknown, otherwise: string[]) =>
  Array.isArray(value)
    ? [...new Set(value.filter((v) => typeof v === 'string').map(nameOf))]
        .filter(Boolean)
        .slice(0, 24)
    : otherwise;

/** Settings come from another device or a restored file, so nothing about them is taken for granted. */
export function prefsOf(settings: Record<string, unknown> | undefined): Prefs {
  const s = settings ?? {};
  const cups = Array.isArray(s.cups)
    ? s.cups.filter((v): v is number => Number.isInteger(v) && Number(v) >= 20 && Number(v) <= 3000)
    : [];
  const picked = Array.isArray(s.measures) ? s.measures : standard.measures;
  return {
    cups: cups.length ? cups.slice(0, 4) : standard.cups,
    inCups: s.inCups === true,
    kinds: names(s.kinds, standard.kinds),
    factors: names(s.factors, standard.factors),
    symptoms: names(s.symptoms, standard.symptoms),
    measures: allMeasures.filter((m) => picked.includes(m)),
    ...(Number.isInteger(s.aim) && Number(s.aim) >= 60 && Number(s.aim) <= 960
      ? { aim: Number(s.aim) }
      : {}),
    rest:
      Number.isInteger(s.rest) && Number(s.rest) >= 0
        ? Math.min(600, Number(s.rest))
        : standard.rest,
  };
}
