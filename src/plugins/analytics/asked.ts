import type { NormalizedTimeSeries as Series } from '@core/plugins/types';
import { useEffect, useState } from 'react';

/** The words of a comparison on their way from the capture line to the page. Never stored. */
let waiting: [string, string] | undefined;
const heard = new Set<() => void>();
export function wonder(words: [string, string]) {
  waiting = words;
  for (const tell of heard) tell();
}
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/** The measure somebody means by a word: its whole name first, then a name that begins with it. */
export function meant(word: string, series: readonly Series[]) {
  const said = plain(word);
  if (!said) return undefined;
  const names = series.map((s) => ({ s, name: plain(s.label) }));
  return (
    names.find((n) => n.name === said) ??
    names.find((n) => n.name.startsWith(said)) ??
    names.find((n) => n.name.split(/\s+/).some((w) => w.startsWith(said)))
  )?.s;
}
/** The pair that was asked for, once the measures are here. A word nobody knows is left empty. */
export function useAsked(series: readonly Series[], ready: boolean) {
  const [found, set] = useState<{ a: string; b: string }>();
  const [turn, again] = useState(0);
  useEffect(() => {
    const tell = () => again((n) => n + 1);
    heard.add(tell);
    return () => void heard.delete(tell);
  }, []);
  useEffect(() => {
    if (!ready || !waiting) return;
    const [a, b] = waiting.map((w) => meant(w, series)?.seriesId ?? '');
    waiting = undefined;
    set({ a: a ?? '', b: b ?? '' });
  }, [ready, turn]);
  return found;
}
