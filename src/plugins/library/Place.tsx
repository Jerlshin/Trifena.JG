import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import {
  clampTo,
  formatOf,
  isPercent,
  lengthWords,
  placeWords,
  type Row,
  ratioOf,
  type Shelved,
  type Standing,
  usualStep,
} from './engine';
import type { Reach } from './store';

/** How far a work is read, as a bar with its place in words for those who hear it. */
export function Far({ item, now }: Shelved) {
  const p = item.payload;
  const ratio = ratioOf(p, now.progress);
  return ratio === undefined ? null : (
    <Meter bare ratio={ratio} label={`${p.title}: ${placeWords({ ...p, ...now }, now.progress)}`} />
  );
}
const names: Record<string, string> = {
  pages: 'Page',
  percent: 'Percent',
  minutes: 'Minute',
  chapters: 'Chapter',
  lessons: 'Lesson',
  episodes: 'Episode',
  hours: 'Hours',
};
/** The daily line: where someone is now, a plus for the usual step, and one button. */
export function PlaceForm({
  item,
  now,
  save,
  mins = 0,
}: {
  item: Row;
  now: Standing;
  save: (to: Reach) => void;
  /** Minutes on a running timer. They are worth saving also on the same page. */
  mins?: number;
}) {
  const p = item.payload;
  const series = formatOf(p) === 'Series' && p.unit === 'episodes';
  const s = now.season ?? 1;
  const e = now.episode ?? now.progress;
  const [text, setText] = useState(String(now.progress));
  const [season, setSeason] = useState(String(s));
  const [episode, setEpisode] = useState(String(e));
  // Another device may have moved on meanwhile.
  useEffect(() => {
    setText(String(now.progress));
    setSeason(String(s));
    setEpisode(String(e));
  }, [now.progress, s, e]);
  const step = usualStep(p.unit);
  const plus = (value: string, by: number) =>
    String(Math.max(0, Math.round(Number(value)) || 0) + by);
  const whole = (value: string) => /^\d{1,5}$/.test(value.trim());
  const to = whole(text) ? clampTo(p, Number(text)) : undefined;
  const seen =
    whole(season) && whole(episode) && Number(season) && Number(episode)
      ? { season: Number(season), episode: Number(episode) }
      : undefined;
  const changed = series
    ? !!seen && (seen.season !== s || seen.episode !== e)
    : to !== undefined && to !== now.progress;
  const length = lengthWords(p);
  const label = names[p.unit] ?? p.unit;
  return (
    <form
      className="place-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!changed && !mins) return;
        if (series && seen) return save({ to: now.progress, ...seen });
        if (to !== undefined) save({ to });
      }}
    >
      {series && (
        <label className="field">
          Season
          <input
            className="input"
            inputMode="numeric"
            aria-label={`Season of ${p.title}`}
            value={season}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setSeason(event.target.value)}
          />
        </label>
      )}
      <label className="field">
        {label}
        <input
          className="input"
          inputMode="numeric"
          aria-label={`${label} of ${p.title}`}
          data-place={item.id}
          value={series ? episode : text}
          onFocus={(event) => event.target.select()}
          onChange={(event) => (series ? setEpisode : setText)(event.target.value)}
        />
      </label>
      {length && !series && <span className="quiet place-of">of {p.total.toLocaleString()}</span>}
      {isPercent(p) && <span className="quiet place-of">%</span>}
      <Action
        aria-label={`${step} more ${step === 1 ? p.unit.replace(/s$/, '') : p.unit}`}
        onClick={() =>
          series
            ? setEpisode(plus(episode, 1))
            : setText(String(clampTo(p, Number(plus(text, step)))))
        }
      >
        <Plus size={16} aria-hidden="true" />
        {step}
      </Action>
      <Action type="submit" tone="primary" disabled={!(changed || mins)}>
        Save
      </Action>
    </form>
  );
}
