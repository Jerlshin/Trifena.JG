import { linksOf } from '@core/capture/handoff';
import { makeItem } from '@core/data/items';
import type { HandoffDraft } from '@core/plugins/types';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { TagInput } from '@core/ui/TagInput';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  isValidLocalDate,
  isValidTimezone,
} from '@shared/dates/localDate';
import { firstOf } from '@shared/repeat';
import { useId, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import {
  cityOf,
  clockAt,
  happening,
  isPlainYear,
  type Kind,
  kinds,
  lengthWords,
  minuteOf,
  type Reach,
  type RhythmEntry,
  retimed,
  ruleOf,
  type Timing,
  thereWords,
  timingOf,
} from './engine';
import { People, Repeats } from './Fields';
import type { Model, Row } from './useTime';

/** What an empty hour, a chosen day or another room hands to a new entry. */
export interface Start {
  kind?: Kind;
  day?: Day;
  time?: string;
  minutes?: number;
  draft?: HandoffDraft;
}
export const reaches: Record<Reach, string> = {
  one: 'Only this one',
  later: 'This and later',
  all: 'All of them',
};

/** A record that came from another room says what kind of time it needs. */
function kindOf(draft: HandoffDraft | undefined, parts: Model['parts']): Kind {
  if (draft?.from?.targetPlugin === 'tasks' && parts.blocks) return 'timeblock';
  if (draft?.from?.targetPlugin === 'travel' && parts.countdowns && !draft.at) return 'countdown';
  return 'event';
}
/** The next morning goes without saying when the end is earlier than the start. */
const withoutNight = ({ endDay, ...timing }: Timing): Timing =>
  endDay && timing.time && timing.end && timing.end < timing.time && endDay === add(timing.day, 1)
    ? timing
    : { ...timing, endDay };
const blank: RhythmEntry = {
  kind: 'event',
  title: '',
  date: '2000-01-01',
  body: '',
  tags: [],
  links: [],
  activity: {},
};
const asDay = (value: string | undefined, other: Day) =>
  value && isValidLocalDate(value) ? value : other;
const orUndefined = (text: string) => text.trim() || undefined;

export function Form({
  model,
  item,
  of,
  start,
  done,
}: {
  model: Model;
  item?: Row;
  /** The day of a series that was open, on the event's own clock. */
  of?: Day;
  start?: Start;
  done: (id: string) => void;
}) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const series = !!old && !!ruleOf(old);
  const { today, zone, parts } = model;
  const draft = start?.draft;
  const zones = useId();

  const [reach, setReach] = useState<Reach>(series && of ? 'one' : 'all');
  // A time without a zone was meant for any clock. Someone who only mends a word leaves it so.
  const circle = model.circle && !(old?.time && !old.tz);
  const timing = (which: Reach) =>
    old && withoutNight(timingOf(old, which === 'all' ? undefined : of));
  const first = (): Timing => {
    const known = timing(reach);
    if (known) return known;
    const time = start?.time ?? (/^\d\d:\d\d$/.test(draft?.at ?? '') ? draft?.at : undefined);
    const minutes = start?.minutes ?? draft?.minutes;
    const day = start?.day ?? asDay(draft?.day, today);
    const endDay = draft?.endDay ? asDay(draft.endDay, day) : undefined;
    const end = time && minutes ? clockAt((minuteOf(time) + minutes) % 1440) : undefined;
    return withoutNight({ day, time, end, endDay });
  };
  const [initial] = useState(first);
  const [kind, setKind] = useState<Kind>(old?.kind ?? start?.kind ?? kindOf(draft, parts));
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [day, setDay] = useState<string>(initial.day);
  const [time, setTime] = useState(initial.time ?? '');
  const [end, setEnd] = useState(initial.end ?? '');
  const [endDay, setEndDay] = useState<string>(initial.endDay ?? '');
  const [tz, setTz] = useState(initial.tz && initial.tz !== zone ? initial.tz : '');
  const [rule, setRule] = useState(old && ruleOf(old));
  const [anchor, setAnchor] = useState(old?.anchor);
  const [place, setPlace] = useState(old?.place ?? '');
  const [url, setUrl] = useState(old?.url ?? draft?.url ?? '');
  const [alarm, setAlarm] = useState(old?.alarm === undefined ? '' : String(old.alarm));
  const [since, setSince] = useState(!!old?.since);
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [tags, setTags] = useState<string[]>(old?.tags ?? draft?.tags ?? []);
  const [area, setArea] = useState(old?.areaId ?? '');
  const [links, setLinks] = useState(old?.links ?? linksOf(draft));

  const offered = (Object.keys(kinds) as Kind[]).filter(
    (k) => k === 'event' || k === kind || (k === 'countdown' ? parts.countdowns : parts.blocks),
  );
  const zoneOk = !tz || isValidTimezone(tz);
  const dayOk = isValidLocalDate(day);
  const lastOk = !endDay || (isValidLocalDate(endDay) && (!dayOk || endDay >= day));
  const ok = !!title.trim() && dayOk && lastOk && zoneOk;

  function choose(next: Reach) {
    setReach(next);
    // A series starts on its own first day, one evening of it on its own date.
    const [from, to] = [timing(reach), timing(next)];
    if (from && to && day === from.day) setDay(to.day);
    if (from && to && endDay === (from.endDay ?? '')) setEndDay(to.endDay ?? '');
  }
  const repeating = reach === 'one' ? undefined : rule;
  const touched =
    !old || day !== timing(reach)?.day || rule !== ruleOf(old) || anchor !== old.anchor;
  // "Every Monday", begun on a Thursday, begins on Monday.
  const begins = (from: Day) => (repeating && touched ? firstOf(repeating, from, anchor) : from);
  /** The entry as the form has it now, on top of what it was. */
  function fill(base: RhythmEntry): RhythmEntry {
    const chosen = assertLocalDate(day);
    const own = begins(chosen);
    const last = endDay ? add(assertLocalDate(endDay), diff(chosen, own)) : undefined;
    const clock = kind === 'countdown' ? undefined : orUndefined(time);
    return {
      ...retimed(
        base,
        {
          day: own,
          time: clock,
          end: clock && orUndefined(end),
          endDay: last,
          tz: orUndefined(tz),
        },
        zone,
        circle,
      ),
      kind,
      title: title.trim(),
      every: repeating,
      repeatYearly: isPlainYear(repeating),
      anchor: repeating?.unit === 'month' && anchor !== Number(own.slice(8)) ? anchor : undefined,
      skip: repeating ? base.skip : undefined,
      place: orUndefined(place),
      url: orUndefined(url),
      alarm: alarm === '' ? undefined : Number(alarm),
      since: (kind === 'countdown' && since) || undefined,
      body: body.trim(),
      tags,
      links,
      areaId: area || undefined,
    };
  }
  function save() {
    if (!ok) return;
    if (!opened) {
      const made = makeItem(model.uid, fill(blank), !model.mine);
      if (model.save(made)) done(made.id);
      return;
    }
    if (reach !== 'all' && of) {
      const say = reach === 'one' ? 'Only this one changed' : 'This one and later ones changed';
      const id = model.divide(opened, of, reach, fill, say);
      if (id) done(id);
      return;
    }
    // Fields that end up empty have to go away, so nothing is left out of the draft here.
    if (model.edit(opened, { ...opened, payload: fill(opened.payload) })) done(opened.id);
  }

  const own = dayOk ? day : today;
  const starts = dayOk ? begins(day) : today;
  const preview =
    dayOk && lastOk && zoneOk && time && kind !== 'countdown'
      ? happening('', fill(old ?? blank), starts, zone)
      : undefined;
  const there = preview && thereWords(preview);
  const minutes = preview?.minutes ?? 0;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {series && of && (
        <fieldset className="stack tight">
          <legend className="eyebrow">What should change</legend>
          <Tabs
            values={Object.values(reaches)}
            value={reaches[reach]}
            set={(name) =>
              choose((Object.keys(reaches) as Reach[]).find((r) => reaches[r] === name) ?? 'one')
            }
          />
        </fieldset>
      )}
      {offered.length > 1 && (
        <Tabs
          values={offered.map((k) => kinds[k])}
          value={kinds[kind]}
          set={(name) => setKind(offered.find((k) => kinds[k] === name) ?? 'event')}
        />
      )}
      <label className="field">
        Title
        <input
          required
          maxLength={240}
          placeholder={
            { event: 'Dentist', countdown: 'Kyoto', timeblock: 'Write the second chapter' }[kind]
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          {series && reach === 'all' ? 'First day' : 'Day'}
          <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        {kind !== 'countdown' && (
          <>
            <label className="field">
              Starts
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <label className="field">
              Ends
              <input
                type="time"
                value={end}
                disabled={!time}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </>
        )}
        {kind !== 'timeblock' && (
          <label className="field">
            Last day
            <input
              type="date"
              min={dayOk ? day : undefined}
              value={endDay}
              onChange={(e) => setEndDay(e.target.value)}
            />
          </label>
        )}
      </div>
      {!lastOk && <p role="alert">The last day comes before the first one.</p>}
      {preview && (
        <p className="quiet" aria-live="polite">
          {[
            minutes ? lengthWords(minutes) : 'No length yet',
            preview.endDay > preview.day && !endDay ? 'ends on the next day' : '',
            there ? `${preview.time} for you, ${there}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {reach !== 'one' && (
        <Repeats
          day={own}
          starts={starts}
          rule={rule}
          anchor={anchor}
          set={(next, aim) => {
            setRule(next);
            setAnchor(aim);
          }}
        />
      )}
      {kind === 'countdown' && (
        <label className="check-line">
          <input type="checkbox" checked={since} onChange={(e) => setSince(e.target.checked)} />
          Count on after the day, as in “212 days since”
        </label>
      )}
      {kind !== 'countdown' && (
        <label className="field">
          Place
          <input maxLength={500} value={place} onChange={(e) => setPlace(e.target.value)} />
        </label>
      )}
      <label className="field">
        Notes
        <textarea maxLength={20_000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <details
        className="disclosure"
        open={!!(url || tz || area || alarm || links.length) || undefined}
      >
        <summary>Link, people, time zone and more</summary>
        <label className="field">
          Link
          <input
            type="url"
            inputMode="url"
            maxLength={2000}
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <People model={model} value={links} set={setLinks} />
        <div className="controls">
          {kind !== 'countdown' && (
            <label className="field">
              Time zone
              <input
                list={zones}
                placeholder={`Mine, ${cityOf(zone)}`}
                value={tz}
                aria-invalid={!zoneOk}
                onChange={(e) => setTz(e.target.value.trim())}
              />
              <datalist id={zones}>
                {Intl.supportedValuesOf('timeZone').map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
          )}
          <label className="field">
            Life area
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">None</option>
              {resolveLifeAreas(model.lifeAreas).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {model.flags.ics && kind !== 'countdown' && (
            <label className="field">
              Alarm in exported files
              <select value={alarm} onChange={(e) => setAlarm(e.target.value)}>
                <option value="">None</option>
                {[...new Set([0, 5, 15, 30, 60, 1440, ...(alarm ? [Number(alarm)] : [])])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n === 0
                        ? 'At the start'
                        : n === 1440
                          ? 'A day before'
                          : `${lengthWords(n)} before`}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
        {!zoneOk && <p role="alert">This time zone is not known. Try Europe/Berlin.</p>}
      </details>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!ok}>
          Save {kinds[kind].toLowerCase()}
        </Action>
      </div>
    </form>
  );
}
