import { useSpace } from '@core/connections/Spaces';
import { entryId, put } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { binned } from '@core/data/save';
import { useDraft } from '@core/data/useDraft';
import { useRows } from '@core/data/useRows';
import { useDaylightSignal } from '@core/layout/instruments';
import { linked } from '@core/links/graph';
import { featureEnabled } from '@core/plugins/live';
import { useDays } from '@core/river/gather';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { Prose } from '@core/ui/Prose';
import { Compare } from '@core/writing/Compare';
import { Writing } from '@core/writing/Writing';
import {
  addMonthsLocalDate as addMonths,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useEffect, useRef, useState } from 'react';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { Calendar, describe, useMonth } from './Calendar';
import {
  blankDay,
  choicesOf,
  copiesOf,
  copyMark,
  type DayPage,
  type Entry,
  isBlank,
  type Moment,
  pageSize,
  questionsNow,
  type Reply,
  setMoment,
  withoutMoment,
  wordsOf,
} from './engine';
import { Feelings, Line, Rate, Thread, useClock, useMoment } from './Moment';
import { remember, remembered } from './memory';
import { type Edit, opened, pathIn, withLinks } from './page';

/** Waits for the first answer, because "not written yet" and "not loaded yet" need different pages. */
export function useOne<T extends BaseDocument>(path: string, id: string) {
  const { repo } = useSpace();
  const { rows } = useRows<T>(repo, path, { id }, 1);
  return { ready: !!rows || !path, doc: rows?.[0] };
}
export function useDay(day: Day) {
  const { space, profile } = useSpace();
  const path = pathIn(space.root);
  const { ready, doc } = useOne<Item<DayPage>>(path, day);
  return { path, ready, item: doc && !doc.deletedAt ? doc : blankDay(profile.uid, day) };
}

export function DayView(props: { day: Day; today: Day; set: (day: Day) => void }) {
  const { path, ready, item } = useDay(props.day);
  if (!ready) return <Skeleton label="Opening your page…" shape="reading" />;
  return <Sitting key={path + props.day} {...props} item={item} path={path} />;
}
function Sitting({
  day,
  today,
  set,
  item,
  path,
}: {
  day: Day;
  today: Day;
  set: (day: Day) => void;
  item: Item<DayPage>;
  path: string;
}) {
  const { index, space, context, jump, survey } = useSpace();
  const { settings } = context('journal');
  const on = (key: string) => featureEnabled(settings, key);
  const { row, status, edit, current, flush } = useDraft<DayPage>(item, path, {
    place: 'your journal',
    derive: (d) => withLinks(d, index, space.root),
  });
  const page = row.payload;
  const write = (change: Edit) => {
    const next = change(current().payload);
    if (next) edit({ ...current(), payload: next });
    return !!next;
  };
  const patch = (more: Partial<DayPage>) => write((p) => ({ ...p, ...more }));
  // A line from the palette or the capture sheet is written on this page, not underneath it.
  const writer = useRef(write);
  writer.current = write;
  useEffect(() => opened(path, day, (change) => writer.current(change)), [path, day]);

  const live = day === today;
  const moments = useMoment(day, page, live, write);
  useDaylightSignal('journal', day, isBlank(page) ? 0 : 1);
  const copies = copiesOf(useMonth(day.slice(0, 7))[day]);
  const { help } = choicesOf(settings);
  const removed = (gone: Moment) => {
    write((p) => withoutMoment(p, gone.id));
    useShellStore.getState().pushToast({
      message: 'One moment taken away',
      undoLabel: 'Undo',
      onUndo: () => void write((p) => setMoment(p, gone)),
    });
  };
  const insert = (line: string) => {
    const body = current().payload.body.trimEnd();
    patch({ body: `${body}${body ? '\n' : ''}- ${line}\n`.slice(0, pageSize) });
  };
  return (
    <div className="spread daybook">
      <div
        className="stack check-in"
        data-settled={status === 'Saved'}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) void flush();
        }}
      >
        {copies.length > 0 && <Copies ids={copies} page={page} path={path} patch={patch} />}
        <Rate writer={moments} />
        <Line writer={moments} />
        <Feelings writer={moments} />
        {on('questions') && <Replies day={day} live={live} page={page} patch={patch} />}
        <section className="stack day-page" aria-label="Your page">
          <Writing
            label="Your page"
            placeholder="If you want to write more…"
            max={pageSize}
            value={page.body}
            onChange={(body) => patch({ body })}
            modes={['write', 'read']}
            mode={!live && page.body ? 'read' : 'write'}
            index={index}
            links={page.links}
            survey={survey}
            onOpen={jump}
            onLinked={(to, label) =>
              write((p) => ({ ...p, links: linked(p.links, to, label, space.root) }))
            }
          />
        </section>
        {on('gratitude') && (
          <fieldset className="choices gratitude">
            <legend>Grateful for</legend>
            {[0, 1, 2].map((i) => (
              <input
                className="input"
                key={i}
                maxLength={280}
                dir="auto"
                aria-label={`Gratitude ${i + 1}`}
                value={page.gratitude[i] ?? ''}
                onChange={(e) =>
                  patch({
                    gratitude: [0, 1, 2].map((j) =>
                      j === i ? e.target.value : (page.gratitude[j] ?? ''),
                    ),
                  })
                }
              />
            ))}
          </fieldset>
        )}
        {page.links.length > 0 && (
          <section className="stack tight" aria-label="Linked on this page">
            <h2 className="eyebrow">Linked on this page</h2>
            <div className="chips">
              {page.links.map((l) => (
                <Action
                  key={`${l.targetPlugin}:${l.targetId}:${l.label}`}
                  onClick={() => jump({ id: l.targetId, pluginId: l.targetPlugin })}
                >
                  {l.label}
                </Action>
              ))}
            </div>
          </section>
        )}
        <Around day={day} insert={insert} />
        <p className="quiet" role="status">
          {status === 'Saved' && !row.revision ? 'Private to you' : status}
        </p>
        {help && (
          <p className="quiet" dir="auto">
            {help}
          </p>
        )}
      </div>
      <aside className="stack">
        <Thread writer={moments} remove={removed} />
        <Calendar day={day} today={today} set={set} />
        {live && on('onThisDay') && <Before today={today} open={set} />}
      </aside>
    </div>
  );
}

/** One question at a time. Passing over one is not kept anywhere. */
function Replies({
  day,
  live,
  page,
  patch,
}: {
  day: Day;
  live: boolean;
  page: DayPage;
  patch: (more: Partial<DayPage>) => void;
}) {
  const { context } = useSpace();
  const now = useClock();
  const [fresh] = useState(entryId);
  const [passed, pass] = useState(0);
  const [away, leave] = useState(false);
  const answers = page.answers ?? [];
  const offers = live ? questionsNow(choicesOf(context('journal').settings), day, now) : [];
  const begun = answers.some((a) => offers.includes(a.question));
  const next = begun || away ? undefined : offers[passed % Math.max(1, offers.length)];
  const rows: Reply[] = [...answers, ...(next ? [{ id: fresh, question: next, text: '' }] : [])];
  if (!rows.length) return null;
  const answer = (row: Reply, text: string) => {
    const known = answers.some((a) => a.id === row.id);
    const list = known
      ? answers.map((a) => (a.id === row.id ? { ...a, text } : a))
      : [...answers, { ...row, text }];
    patch({ answers: list.filter((a) => a.id !== fresh || a.text) });
  };
  return (
    <section className="stack" aria-label="A question of yours">
      {rows.map((row) => (
        <label className="field reflection" key={row.id}>
          <span dir="auto">{row.question}</span>
          <textarea
            rows={3}
            maxLength={6000}
            value={row.text}
            onChange={(e) => answer(row, e.target.value)}
          />
        </label>
      ))}
      {next && (
        <div className="line">
          {offers.length > 1 && (
            <Action tone="ghost" onClick={() => pass(passed + 1)}>
              Another question
            </Action>
          )}
          <Action tone="ghost" onClick={() => leave(true)}>
            Not now
          </Action>
        </div>
      )}
    </section>
  );
}

/** Gathered from one's own rooms when asked for, and written down only line by line. */
function Around({ day, insert }: { day: Day; insert: (line: string) => void }) {
  const [open, show] = useState(false);
  return (
    <details className="disclosure" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>What was going on</summary>
      {open && <Gathered day={day} insert={insert} />}
    </details>
  );
}
function Gathered({ day, insert }: { day: Day; insert: (line: string) => void }) {
  const { registry } = useSpace();
  const days = useDays({ startDate: day, endDate: day });
  if (!days)
    return (
      <p className="quiet" role="status">
        Looking through your rooms…
      </p>
    );
  const events = days.events.filter((e) => e.pluginId !== 'journal');
  const missing = days.missing.filter((name) => name !== registry.getById('journal')?.displayName);
  return (
    <div className="stack">
      {events.length ? (
        <>
          <p className="quiet">This stays here unless you put a line on your page.</p>
          <ul className="entries">
            {events.map((e) => (
              <li className="entry" key={`${e.pluginId}:${e.id}:${e.title}`}>
                <PluginIcon
                  name={registry.getById(e.pluginId)?.icon ?? 'calendar'}
                  className="module-icon"
                />
                <span className="entry-name" dir="auto">
                  <strong>{e.title}</strong>
                  <small>
                    {[e.at, registry.getById(e.pluginId)?.displayName].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <Action
                  tone="ghost"
                  aria-label={`Put “${e.title}” on the page`}
                  onClick={() => insert(e.title)}
                >
                  Insert
                </Action>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="quiet">Nothing in your other rooms on this day.</p>
      )}
      {missing.length > 0 && (
        <p className="quiet">Not known on this device yet: {missing.join(', ')}.</p>
      )}
    </div>
  );
}

/** This day in earlier years, read once a day. While there is none, the page of a month ago. */
function Before({ today, open }: { today: Day; open: (day: Day) => void }) {
  const { repo, profile } = useSpace();
  const [pages, set] = useState<Item<DayPage>[]>([]);
  const { uid } = profile;
  useEffect(() => {
    let live = true;
    const read = async (day: Day) => {
      const item = await repo.read<Item<DayPage>>(`${pathIn(`users/${uid}`)}/${day}`);
      return item && !item.deletedAt && !isBlank(item.payload) ? [item] : [];
    };
    void (async () => {
      const known = await remembered(uid, today);
      if (known) return known;
      const years = [1, 2, 3, 4, 5].map((n) => addMonths(today, -12 * n));
      const found = (await Promise.all(years.map(read))).flat();
      const all = found.length ? found : await read(addMonths(today, -1));
      void remember(uid, { day: today, pages: all });
      return all;
    })().then(
      (all) => live && set(all),
      // Without a connection there is nothing to show, and the next visit asks again.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [repo, uid, today]);
  return pages.map(({ id, payload: page }) => {
    const years = Number(today.slice(0, 4)) - Number(page.day.slice(0, 4));
    const near = page.day === addMonths(today, -1);
    const name = near ? 'A month ago' : years === 1 ? 'A year ago' : `${years} years ago`;
    return (
      <section className="record-block" key={id} aria-label={name}>
        <h2 className="eyebrow">{name}</h2>
        {page.mood || page.energy ? <p className="quiet">{describe(page)}</p> : null}
        {page.line && (
          <p className="memory" dir="auto">
            {page.line}
          </p>
        )}
        {page.body && <Prose brief body={page.body.slice(0, 600)} />}
        <Action tone="ghost" className="start" onClick={() => open(page.day)}>
          Open {format(page.day)}
        </Action>
      </section>
    );
  });
}

/** Another version of this page, kept when two devices wrote different words in the same place. */
export function Copies({
  ids,
  page,
  path,
  patch,
}: {
  ids: string[];
  page: Entry;
  path: string;
  patch: (more: { body: string }) => void;
}) {
  const { repo, profile } = useSpace();
  const [open, show] = useState(false);
  const [id = ''] = ids;
  const { ready, doc } = useOne<Item<Entry>>(open ? path : '', id);
  const other = doc && !doc.deletedAt ? doc : undefined;
  function done() {
    if (other)
      void put(repo, [
        { path: `${path}/${id}`, data: binned(other, profile.uid) },
        copyMark(path, page.day, id, false),
      ]);
    show(false);
  }
  return (
    <div className="scope stack">
      <p>
        <strong>Two versions.</strong> This page was written in two places at once. Nothing was
        lost: the words that did not fit together are kept beside it.
      </p>
      <Action className="start" onClick={() => show(true)}>
        Look at both
      </Action>
      {open && (
        <Sheet title="Two versions" close={() => show(false)}>
          {!ready ? (
            <Skeleton label="Opening the other version…" shape="reading" />
          ) : other ? (
            <Compare
              left={{ name: 'This page', body: page.body }}
              right={{ name: 'The other version', body: wordsOf(other.payload) }}
              onMerge={(body) => patch({ body: body.slice(0, pageSize) })}
              onTrash={done}
              onClose={() => show(false)}
            />
          ) : (
            <div className="stack">
              <p>The other version is no longer here.</p>
              <Action
                onClick={() => {
                  void put(repo, [copyMark(path, page.day, id, false)]);
                  show(false);
                }}
              >
                Close
              </Action>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
