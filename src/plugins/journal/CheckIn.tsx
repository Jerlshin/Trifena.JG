import { useSpace } from '@core/connections/Spaces';
import type { Item } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { getTodayLocalDate, type LocalDateString } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { Cloud, CloudLightning, CloudRain, CloudSun, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { blankDay, type DayPage, energies, feelings, moods } from './engine';
import { Question } from './Questions';

const weather = [CloudLightning, CloudRain, Cloud, CloudSun, Sun];
/** Waits for the first answer, because "not written yet" and "not loaded yet" need different pages. */
export function useOne<T extends BaseDocument>(path: string, id: string) {
  const { repo } = useSpace();
  const [found, set] = useState<{ key: string; doc?: T }>();
  const key = `${path}/${id}`;
  useEffect(
    () => repo.watch<T>(path, { id }, (rows) => set({ key: `${path}/${id}`, doc: rows[0] }), 1),
    [repo, path, id],
  );
  return found?.key === key ? { ready: true, doc: found.doc } : { ready: false, doc: undefined };
}
export function useDay(day: LocalDateString) {
  const { space, profile } = useSpace();
  const path = `${space.root}/modules/journal/items`;
  const { ready, doc } = useOne<Item<DayPage>>(path, day);
  return { path, ready, item: doc && !doc.deletedAt ? doc : blankDay(profile.uid, day) };
}
function Scale({
  label,
  names,
  value,
  set,
  icons,
}: {
  label: string;
  names: readonly string[];
  value: number;
  set: (n: number) => void;
  icons?: boolean;
}) {
  return (
    <fieldset className="stack tight">
      <legend className="quiet">{label}</legend>
      <div className="moods">
        {names.map((name, i) => {
          const Icon = weather[i] ?? Sun;
          return (
            <button
              type="button"
              key={name}
              aria-pressed={value === i + 1}
              onClick={() => set(value === i + 1 ? 0 : i + 1)}
            >
              {icons ? (
                <Icon size={24} aria-hidden="true" />
              ) : (
                <span aria-hidden="true" className="text-xl">
                  {i + 1}
                </span>
              )}
              {name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
export function Fields({
  item,
  path,
  brief = false,
}: {
  item: Item<DayPage>;
  path: string;
  brief?: boolean;
}) {
  const { row, status, patch, flush } = useDraft<DayPage>(item, path, { place: 'your journal' });
  const p = row.payload;
  return (
    <div
      className="stack"
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void flush();
      }}
    >
      <Scale label="Mood" names={moods} value={p.mood} set={(mood) => patch({ mood })} icons />
      <Scale label="Energy" names={energies} value={p.energy} set={(energy) => patch({ energy })} />
      <label className="field">
        One line about the day
        <input
          maxLength={280}
          placeholder="Anything worth keeping"
          value={p.line}
          onChange={(e) => patch({ line: e.target.value })}
        />
      </label>
      {!brief && (
        <>
          <fieldset className="stack tight">
            <legend className="quiet">Also feeling</legend>
            <div className="chips">
              {[...new Set([...feelings, ...p.tags])].map((f) => (
                <button
                  type="button"
                  className="action"
                  key={f}
                  aria-pressed={p.tags.includes(f)}
                  onClick={() =>
                    patch({
                      tags: p.tags.includes(f) ? p.tags.filter((t) => t !== f) : [...p.tags, f],
                    })
                  }
                >
                  {f}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="stack tight">
            <legend className="quiet">Grateful for</legend>
            {[0, 1, 2].map((i) => (
              <input
                className="input"
                key={i}
                maxLength={280}
                aria-label={`Gratitude ${i + 1}`}
                value={p.gratitude[i] ?? ''}
                onChange={(e) =>
                  patch({
                    gratitude: [0, 1, 2].map((j) =>
                      j === i ? e.target.value : (p.gratitude[j] ?? ''),
                    ),
                  })
                }
              />
            ))}
          </fieldset>
          <label className="field">
            If you want to write more
            <textarea
              className="paper"
              maxLength={20000}
              value={p.body}
              onChange={(e) => patch({ body: e.target.value })}
            />
          </label>
        </>
      )}
      <p className="quiet" role="status">
        {status === 'Saved' && !row.revision ? 'Private to you' : status}
      </p>
    </div>
  );
}
export function CheckIn({ day, brief }: { day: LocalDateString; brief?: boolean }) {
  const { path, ready, item } = useDay(day);
  return ready ? (
    <Fields key={path + day} item={item} path={path} brief={brief} />
  ) : (
    <p className="quiet">Opening your page…</p>
  );
}
export function Widget() {
  const { mine, space, profile, navigate } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  if (space.circle)
    return (
      <div className="widget stack">
        <span className="eyebrow">Today’s question</span>
        <Question day={today} />
      </div>
    );
  if (!mine) return <p className="quiet widget">Journals are never shared.</p>;
  return (
    <div className="widget stack">
      <span className="eyebrow">Journal</span>
      <h2>10-Second Check-In</h2>
      <CheckIn day={today} brief />
      <button type="button" className="action" onClick={() => navigate('/p/journal')}>
        Open journal
      </button>
    </div>
  );
}
export function Capture({ onComplete }: { onComplete: () => void }) {
  const { space, profile } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  return (
    <>
      {space.circle ? <Question day={today} /> : <CheckIn day={today} brief />}
      <button type="button" className="action primary" onClick={onComplete}>
        Done
      </button>
    </>
  );
}
