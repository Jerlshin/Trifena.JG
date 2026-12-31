import { useHandoff } from '@core/capture/handoff';
import { Facts } from '@core/facts/Facts';
import { entityUri } from '@core/links/types';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { RecordFoot } from '@core/ui/Record';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { Fragment, type ReactNode } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  type Answer,
  cityOf,
  crossing,
  distance,
  type Happening,
  happeningsIn,
  kinds,
  lengthWords,
  repeatWords,
  ruleOf,
  thereWords,
  untilWords,
} from './engine';
import { saveFile } from './file';
import type { Model, Row } from './useTime';

const answers: Record<Answer, string> = { yes: 'Coming', maybe: 'Maybe', no: 'Not coming' };
/** Only addresses that open a page, a mail or a call. Files bring all kinds. */
const safe = (url: string) => /^(?:https?|mailto|tel):/i.test(url);

export function Remaining({ day, today, since }: { day: Day; today: Day; since?: boolean }) {
  const { figure, rest } = distance(day, today, since);
  return (
    <p className="interval">
      <strong data-word={!rest}>{figure}</strong>
      {rest && ` ${rest}`}
    </p>
  );
}
/** The full line of when: day, clock, length, and what clocks show there. */
export function whenWords(h: Happening) {
  const full = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const;
  const first = format(h.day, undefined, full);
  if (!h.time)
    return h.endDay > h.day ? `${first} until ${format(h.endDay, undefined, full)}` : first;
  const end = h.endTime
    ? h.endDay > h.day && h.endTime !== '00:00'
      ? ` until ${format(h.endDay, undefined, { weekday: 'long' })}, ${h.endTime}`
      : `–${h.endTime}`
    : '';
  return [`${first}, ${h.time}${end}`, h.minutes ? lengthWords(h.minutes) : '']
    .filter(Boolean)
    .join(' · ');
}

export function Event({
  model,
  item,
  h,
  open,
  edit,
  close,
}: {
  model: Model;
  item: Row;
  /** Which time of it is open. */
  h: Happening;
  open: (h: Happening) => void;
  edit: () => void;
  close: () => void;
}) {
  const { today, now, zone, space, people, uid, rows } = model;
  const e = item.payload;
  const hand = useHandoff('rhythm');
  const editable = model.canEdit(item);
  const rule = ruleOf(e);
  const uri = entityUri(space.root, 'rhythm', 'items', item.id);
  const beside = crossing(h, happeningsIn(rows, h.day, h.endDay, zone));
  const area = resolveLifeAreas(model.lifeAreas).find((a) => a.id === e.areaId);
  const name = (id: string) =>
    id === uid ? 'You' : (people.find((p) => p.uid === id)?.label ?? 'Former member');
  const mine = e.who?.[uid];
  const task = hand('tasks', { title: e.title, day: h.day }, item);
  const facts: [string, ReactNode][] = [];
  if (e.place) facts.push(['Place', e.place]);
  if (e.url)
    facts.push([
      'Link',
      safe(e.url) ? (
        <a key="url" href={e.url} target="_blank" rel="noreferrer noopener">
          {e.url.replace(/^https?:\/\//i, '')}
        </a>
      ) : (
        e.url
      ),
    ]);
  if (rule) facts.push(['Repeats', repeatWords(e)]);
  if (h.there) facts.push(['There', `${thereWords(h)}, where it takes place`]);
  else if (e.tz && e.tz !== zone) facts.push(['Time zone', cityOf(e.tz)]);
  if (area) facts.push(['Life area', area.label]);
  if (e.alarm !== undefined && model.flags.ics)
    facts.push([
      'Alarm',
      `${e.alarm > 0 ? `${lengthWords(e.alarm)} before` : 'At the start'}, in calendars that open the exported file`,
    ]);
  if (space.circle) facts.push(['Added by', name(item.author)]);
  return (
    <>
      <div className="stack tight">
        {e.kind === 'countdown' ? (
          <Remaining day={h.day} today={today} since={e.since} />
        ) : (
          <p className="interval">
            <strong data-word="true">{untilWords(h, today, now)}</strong>
          </p>
        )}
        <p>{whenWords(h)}</p>
        {e.kind !== 'event' && <p className="quiet">{kinds[e.kind]}</p>}
      </div>
      {beside.length > 0 && (
        <p className="quiet">
          Overlaps with{' '}
          {beside.slice(0, 3).map((other, i) => (
            <span key={`${other.id} ${other.of}`}>
              {i > 0 && ', '}
              <button type="button" className="wikilink" onClick={() => open(other)}>
                {other.entry.title}
              </button>
            </span>
          ))}
          {beside.length > 3 && ` and ${beside.length - 3} more`}
        </p>
      )}
      {facts.length > 0 && (
        <dl className="facts">
          {facts.map(([label, value]) => (
            <Fragment key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {e.body && <p className="record-text">{e.body}</p>}
      {e.tags.length > 0 && (
        <p className="chips">
          {e.tags.map((t) => (
            <span key={t} className="pill">
              #{t}
            </span>
          ))}
        </p>
      )}
      {space.circle && e.kind !== 'countdown' && (
        <section className="record-block" aria-label="Who is coming">
          <h3 className="eyebrow">Who is coming</h3>
          {editable ? (
            <fieldset className="filters">
              <legend className="sr-only">Your answer</legend>
              {(Object.keys(answers) as Answer[]).map((answer) => (
                <Action
                  key={answer}
                  aria-pressed={mine === answer}
                  onClick={() =>
                    void model.update(item, {
                      who: { ...e.who, [uid]: mine === answer ? undefined : answer } as Record<
                        string,
                        Answer
                      >,
                    })
                  }
                >
                  {answers[answer]}
                </Action>
              ))}
            </fieldset>
          ) : (
            <p className="quiet">
              Answer in a comment below. Editors can mark their own answer here.
            </p>
          )}
          {(Object.keys(answers) as Answer[]).map((answer) => {
            const names = Object.entries(e.who ?? {})
              .filter(([, given]) => given === answer)
              .map(([id]) => name(id));
            return names.length ? (
              <p key={answer}>
                {answers[answer]}: {names.join(', ')}
              </p>
            ) : null;
          })}
        </section>
      )}
      <Facts about={{ uri }} except="rhythm" />
      {(task || model.flags.ics || (rule && editable)) && (
        <div className="line">
          {task && <Action onClick={task}>Make a task for it</Action>}
          {model.flags.ics && (
            <Action onClick={() => void saveFile(model, [item], e.title)}>Save as .ics</Action>
          )}
          {rule && editable && (
            <>
              <Action
                onClick={() => {
                  if (model.leaveOut(item, h.of)) close();
                }}
              >
                Leave out {format(h.day, undefined, { day: 'numeric', month: 'long' })}
              </Action>
              {h.of > (e.own?.date ?? e.date) && (
                <Action
                  onClick={() => {
                    if (model.endBefore(item, add(h.of, -1))) close();
                  }}
                >
                  End the series before this day
                </Action>
              )}
            </>
          )}
        </div>
      )}
      <RecordFoot model={model} item={item} plugin="rhythm" edit={edit} close={close} />
    </>
  );
}
