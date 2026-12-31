import type { LocalDateString as Day } from '@shared/dates/localDate';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { type FormEvent, useState } from 'react';
import { SettledInput } from '../../design-system/Fields';
import { Gauge } from '../../design-system/Gauge';
import { Action } from '../../design-system/Primitives';
import { enough, minuteOf, night, sleepPatch, usualNight, usualOf } from './engine';
import { NightBar } from './NightBar';
import type { Prefs } from './prefs';
import type { Diary } from './useBody';
import { Wheel } from './Wheel';
import { besideUsual, length, nightWords } from './words';

type Way = 'wheels' | 'times' | 'length';
const readLength = (text: string) => {
  const [, h = '', m = ''] =
    /^\s*(\d{1,2})\s*(?::|h)\s*(\d{0,2})\s*(?:m|min)?\s*$/i.exec(text) ?? [];
  const minutes = h ? Number(h) * 60 + Number(m) : Number(text.replace(',', '.')) * 60;
  return minutes > 0 && minutes <= 1440 ? Math.round(minutes) : null;
};
/** Two times, or only a length. Nothing is stored before Save. */
export function NightForm({ diary, done }: { diary: Diary; done?: () => void }) {
  const { day, days, noted, timezone } = diary;
  const usual = usualNight(days, day);
  const [bed, setBed] = useState(noted.bed ?? usual?.bed ?? '23:00');
  const [up, setUp] = useState(noted.up ?? usual?.up ?? '07:00');
  const exact = [bed, up].every((t) => minuteOf(t) % 5 === 0);
  const [way, go] = useState<Way>(
    noted.slept !== null && !noted.bed ? 'length' : exact ? 'wheels' : 'times',
  );
  const [text, type] = useState(noted.slept === null ? '' : length(noted.slept));
  const minutes = way === 'length' ? readLength(text) : night(day, bed, up, timezone);
  const fits = minutes !== null && minutes > 0 && minutes <= 16 * 60;
  function submit(e: FormEvent) {
    e.preventDefault();
    const patch = fits && sleepPatch(day, way === 'length' ? { minutes } : { bed, up }, timezone);
    if (!patch) return;
    diary.save(patch, `${length(minutes)} of sleep noted`);
    done?.();
  }
  return (
    <div className="night-ask">
      <form className="stack night-form" onSubmit={submit}>
        {way === 'wheels' && (
          <div className="wheels">
            <Wheel label="Went to bed" value={bed} set={setBed} start={720} />
            <Wheel label="Got up" value={up} set={setUp} />
          </div>
        )}
        {way === 'times' && (
          <div className="controls">
            <label className="field">
              Went to bed
              <input type="time" required value={bed} onChange={(e) => setBed(e.target.value)} />
            </label>
            <label className="field">
              Got up
              <input type="time" required value={up} onChange={(e) => setUp(e.target.value)} />
            </label>
          </div>
        )}
        {way === 'length' && (
          <label className="field">
            Sleep (hours)
            <input
              inputMode="decimal"
              placeholder="7:30"
              value={text}
              onChange={(e) => type(e.target.value)}
            />
          </label>
        )}
        <div className="line">
          <Action type="submit" tone="primary" className="grow" disabled={!fits}>
            {fits ? `Save ${length(minutes)}` : 'Save'}
          </Action>
          {done && (
            <Action tone="ghost" onClick={done}>
              Cancel
            </Action>
          )}
        </div>
        {way !== 'length' && minutes !== null && !fits && (
          <p className="quiet">That is more than 16 hours. Please check the two times.</p>
        )}
        <div className="line">
          {(
            [
              ['wheels', 'Turn the wheels'],
              ['times', 'Type the times'],
              ['length', 'Only a length'],
            ] as const
          )
            .filter(([w]) => w !== way && (w !== 'wheels' || exact))
            .map(([w, label]) => (
              <Action key={w} tone="ghost" onClick={() => go(w)}>
                {label}
              </Action>
            ))}
        </div>
      </form>
      {/* It moves with the wheels, so the night is seen before it is saved. */}
      <NightBar
        bed={way === 'length' || !fits ? null : bed}
        up={up}
        usual={usual && usual.n >= enough ? usual : null}
      />
    </div>
  );
}
/** One choice out of a few numbers. Pressing it again takes it back, so "not noted" stays possible. */
function Scale({
  label,
  values,
  value,
  words,
  set,
}: {
  label: string;
  values: readonly number[];
  value: number | null;
  words: (n: number) => string;
  set: (n: number | null) => void;
}) {
  return (
    <fieldset className="choices">
      <legend>{label}</legend>
      <div className="chips">
        {values.map((n) => (
          <Action
            key={n}
            aria-label={words(n)}
            aria-pressed={value === n}
            onClick={() => set(value === n ? null : n)}
          >
            {n === 5 && values[0] === 0 ? '5+' : n}
          </Action>
        ))}
      </div>
    </fieldset>
  );
}
const heading = (day: Day, today: Day) =>
  day === today ? 'Last night' : `The night to ${format(day)}`;

export function LastNight({
  diary,
  prefs,
  today,
  changing,
  change,
}: {
  diary: Diary;
  prefs: Prefs;
  today: Day;
  changing: boolean;
  change: (on: boolean) => void;
}) {
  const { day, days, noted, save, ready } = diary;
  const { slept } = noted;
  const usual = usualOf(days, day, (d) => d.slept);
  const hours = usualNight(days, day);
  const more = [
    noted.quality !== null && `Felt like ${noted.quality} of 5`,
    noted.woke !== null &&
      (noted.woke === 0
        ? 'slept straight through'
        : `awake ${noted.woke === 1 ? 'once' : `${noted.woke === 5 ? '5+' : noted.woke} times`}`),
    noted.nap !== null && `${length(noted.nap)} nap`,
  ].filter(Boolean);
  if (slept === null || changing)
    return (
      <section className="night" aria-labelledby="last-night">
        <h2 id="last-night">
          {slept !== null
            ? heading(day, today)
            : day === today
              ? 'How did you sleep?'
              : `How did you sleep before ${format(day)}?`}
        </h2>
        {!ready && <p className="quiet">What you noted before is still on its way.</p>}
        <NightForm
          key={`${day} ${days.size > 0}`}
          diary={diary}
          done={slept === null ? undefined : () => change(false)}
        />
      </section>
    );
  return (
    <section className="night" aria-labelledby="last-night">
      <div className="line">
        <h2 id="last-night" className="eyebrow grow">
          {heading(day, today)}
        </h2>
        <Action tone="ghost" onClick={() => change(true)}>
          Change
        </Action>
        <Action
          tone="ghost"
          onClick={() => save({ sleepHours: null, bed: null, up: null }, 'Sleep removed')}
        >
          Remove
        </Action>
      </div>
      <p className="night-line">
        <strong className="vital-now">{length(slept)}</strong>
        <span className="quiet">{nightWords(noted)}</span>
      </p>
      {noted.bed && noted.up && (
        <NightBar bed={noted.bed} up={noted.up} usual={hours && hours.n >= enough ? hours : null} />
      )}
      <div className="night-beside">
        {usual || prefs.aim ? (
          <Gauge
            label="Last night beside your usual"
            finding={
              besideUsual(slept, usual) || 'What is usual for you shows after seven noted nights.'
            }
            value={slept}
            format={length}
            {...(usual ? { low: usual.low, high: usual.high } : {})}
            {...(prefs.aim ? { target: { value: prefs.aim, label: 'Your aim' } } : {})}
            valueLabel="Slept"
          />
        ) : (
          <p className="quiet">What is usual for you shows after seven noted nights.</p>
        )}
        <details className="disclosure">
          <summary>
            <span>
              Quality, times awake and naps
              {more.length > 0 && <span className="quiet under">{more.join(' · ')}</span>}
            </span>
          </summary>
          <Scale
            label="How it felt, 1 to 5"
            values={[1, 2, 3, 4, 5]}
            value={noted.quality}
            words={(n) => `Sleep felt like ${n} of 5`}
            set={(quality) => save({ quality })}
          />
          <Scale
            label="Times awake"
            values={[0, 1, 2, 3, 4, 5]}
            value={noted.woke}
            words={(n) => `Awake ${n === 5 ? '5+' : n} ${n === 1 ? 'time' : 'times'}`}
            set={(woke) => save({ woke })}
          />
          <label className="field narrow">
            Nap (minutes)
            <SettledInput
              inputMode="numeric"
              value={noted.nap === null ? '' : String(noted.nap)}
              commit={(v) => {
                const nap = Math.round(Number(v));
                save({ nap: nap > 0 && nap <= 720 ? nap : null });
              }}
            />
          </label>
        </details>
      </div>
    </section>
  );
}
