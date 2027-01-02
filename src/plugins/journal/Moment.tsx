import { emitCoreEvent } from '@core/automations/engine';
import { useSpace } from '@core/connections/Spaces';
import { entryId } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { Cloud, CloudLightning, CloudRain, CloudSun, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { useMedia } from '../../design-system/useMedia';
import {
  choicesOf,
  clockIn,
  clockWords,
  current,
  type DayPage,
  energies,
  groupNames,
  groups,
  type Moment,
  momentSize,
  momentsOf,
  moods,
  setMoment,
} from './engine';
import type { Edit } from './page';

const weather = [CloudLightning, CloudRain, Cloud, CloudSun, Sun];
/** The time on the clock, looked at once a minute. */
export function useClock() {
  const { profile } = useSpace();
  const [now, look] = useState(() => clockIn(profile.timezone));
  useEffect(() => {
    const again = () => look(clockIn(profile.timezone));
    const every = setInterval(again, 60_000);
    document.addEventListener('visibilitychange', again);
    again();
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', again);
    };
  }, [profile.timezone]);
  return now;
}
const stay = 30 * 60_000;
/**
 * The moment being written. Today that is the one of the last half hour, or a new one. Someone who
 * comes back in the evening begins a new moment and never changes the one from the morning.
 */
export function useMoment(
  day: string,
  page: DayPage,
  live: boolean,
  write: (edit: Edit) => boolean,
) {
  const { context, profile } = useSpace();
  const { settings } = context('journal');
  const separate = featureEnabled(settings, 'moments');
  const now = useClock();
  const [chosen, choose] = useState<{ id: string; until: number }>();
  const [fresh, renew] = useState(entryId);
  const list = momentsOf(page);
  const held = separate && chosen && Date.now() < chosen.until ? chosen.id : undefined;
  const found = !separate
    ? list.at(-1)
    : held
      ? list.find((m) => m.id === held)
      : live
        ? current(list, now)
        : list[0];
  // A page that holds only one thing stays as simple as it always was.
  const id = held ?? (separate && (live || list.length) ? fresh : 'day');
  const moment: Moment = found ?? { id, at: '' };
  const pick = (next: string) => choose({ id: next, until: live ? Date.now() + stay : Infinity });
  function set(change: Partial<Moment>) {
    const known = list.some((m) => m.id === moment.id);
    const at = !known && separate && live ? clockIn(profile.timezone) : moment.at;
    const next = { ...moment, at, ...change };
    if (!write((p) => setMoment(p, next))) {
      useShellStore.getState().pushToast({
        message: 'This day is full. It holds 24 moments.',
        tone: 'warning',
      });
      return;
    }
    pick(next.id);
    if (next.id === fresh) renew(entryId());
    // Numbers only. What was written stays on the page.
    if (change.energy || (change.mood && !featureEnabled(settings, 'energy')))
      emitCoreEvent({
        event: 'journal.checkin_saved',
        pluginId: 'journal',
        itemId: day,
        day,
        data: { mood: next.mood ?? 0, energy: next.energy ?? 0 },
      });
  }
  return {
    moment,
    list,
    separate,
    set,
    pick,
    add: () => pick(entryId()),
    first: !list.length || list[0]?.id === moment.id,
  };
}
export type Writer = ReturnType<typeof useMoment>;

export function Scale({
  label,
  names,
  value = 0,
  set,
  icons,
}: {
  label: string;
  names: readonly string[];
  value?: number;
  set: (n: number) => void;
  icons?: boolean;
}) {
  return (
    <fieldset className="choices">
      <legend>{label}</legend>
      <div className="scale pebbles" data-kind={icons ? 'mood' : 'energy'}>
        {names.map((name, i) => {
          const Icon = weather[i] ?? Sun;
          return (
            <button
              type="button"
              key={name}
              aria-pressed={value === i + 1}
              onClick={() => set(value === i + 1 ? 0 : i + 1)}
            >
              <span className="pebble" data-filled={i < value} aria-hidden="true">
                {icons && <Icon size={24} />}
              </span>
              {name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
export function Rate({ writer: { moment, set } }: { writer: Writer }) {
  const { context } = useSpace();
  return (
    <>
      <Scale label="Mood" names={moods} value={moment.mood} set={(mood) => set({ mood })} icons />
      {featureEnabled(context('journal').settings, 'energy') && (
        <Scale
          label="Energy"
          names={energies}
          value={moment.energy}
          set={(energy) => set({ energy })}
        />
      )}
    </>
  );
}
export function Line({ writer: { moment, set, separate, first } }: { writer: Writer }) {
  return (
    <label className="field">
      {first ? 'One line about the day' : 'One line about now'}
      <textarea
        className="journal-line"
        rows={1}
        placeholder="Anything worth keeping"
        maxLength={separate ? momentSize : 280}
        value={moment.text ?? ''}
        onChange={(e) => set({ text: e.target.value })}
      />
    </label>
  );
}
function Words({
  words,
  chosen,
  toggle,
}: {
  words: readonly string[];
  chosen: readonly string[];
  toggle: (word: string) => void;
}) {
  return (
    <div className="chips">
      {words.map((w) => (
        <Action key={w} aria-pressed={chosen.includes(w)} onClick={() => toggle(w)}>
          {w}
        </Action>
      ))}
    </div>
  );
}
/** Lively above and quiet below, heavy on the left and light on the right, as in the year. */
const compass = ['tense', 'bright', 'low', 'calm'] as const;
/** A word or two. All four groups are drawn alike, and any word goes with any number. */
export function Feelings({ writer: { moment, set } }: { writer: Writer }) {
  const { context } = useSpace();
  const { settings } = context('journal');
  const wide = useMedia('(min-width: 768px)');
  if (!featureEnabled(settings, 'feelings')) return null;
  const { words } = choicesOf(settings);
  const chosen = moment.feelings ?? [];
  const toggle = (word: string) =>
    set({ feelings: chosen.includes(word) ? chosen.filter((w) => w !== word) : [...chosen, word] });
  const named = groups.flatMap((g) => words[g]);
  const own = chosen.filter((w) => !named.includes(w));
  return (
    <details className="disclosure">
      <summary>
        {chosen.length ? `Feeling: ${chosen.join(', ')}` : 'A word for how it feels'}
      </summary>
      <div className="stack choices">
        {featureEnabled(settings, 'compass') ? (
          <div className="compass">
            {(wide ? compass : groups).map((group) => (
              <fieldset key={group}>
                <legend>{groupNames[group]}</legend>
                <Words words={words[group]} chosen={chosen} toggle={toggle} />
              </fieldset>
            ))}
            {own.length > 0 && (
              <fieldset className="compass-own">
                <legend>Your own words</legend>
                <Words words={own} chosen={chosen} toggle={toggle} />
              </fieldset>
            )}
          </div>
        ) : (
          <Words words={[...named, ...own]} chosen={chosen} toggle={toggle} />
        )}
        <Tip about="journal.feeling" name="naming a feeling">
          <QuickAdd
            label="Your own word"
            placeholder="Another word…"
            maxLength={28}
            add={(word) => {
              const clean = word.toLowerCase();
              if (!chosen.includes(clean)) toggle(clean);
            }}
          />
        </Tip>
      </div>
    </details>
  );
}
const told = (m: Moment) =>
  [
    m.mood && moods[m.mood - 1],
    m.energy && `energy ${energies[m.energy - 1]?.toLowerCase()}`,
    m.feelings?.join(', '),
  ]
    .filter(Boolean)
    .join(', ');
/** The day as a line by time. A higher stone is more energy, a fuller one a brighter mood. */
export function Thread({
  writer: { list, moment, separate, pick, add, set },
  remove,
}: {
  writer: Writer;
  remove: (moment: Moment) => void;
}) {
  if (!separate || !list.length) return null;
  const known = list.some((m) => m.id === moment.id);
  return (
    <section className="day-thread" aria-label="Moments of this day">
      <h2 className="eyebrow">Moments</h2>
      <ol>
        {list.map((m) => (
          <li key={m.id}>
            <button type="button" aria-pressed={m.id === moment.id} onClick={() => pick(m.id)}>
              <span className="thread-stone" aria-hidden="true">
                <i className="mood-ink" data-mood={m.mood} data-energy={m.energy} />
              </span>
              <span className="grow">
                <small>{clockWords(m.at) || 'That day'}</small>
                <strong>{told(m) || 'Words'}</strong>
                {m.text && (
                  <span className="thread-text" dir="auto">
                    {m.text}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="line">
        <Action tone="tonal" onClick={add}>
          Add a moment
        </Action>
        {known && (
          <Action tone="ghost" onClick={() => remove(moment)}>
            Take this one away
          </Action>
        )}
      </div>
      {known && (
        <label className="field thread-time">
          Time of this moment
          <input type="time" value={moment.at} onChange={(e) => set({ at: e.target.value })} />
        </label>
      )}
    </section>
  );
}
