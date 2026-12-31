import { linksOf } from '@core/capture/handoff';
import { useSpace } from '@core/connections/Spaces';
import { draftKey, recover } from '@core/data/drafts';
import type { Item } from '@core/data/items';
import { linkable } from '@core/links/graph';
import type { HandoffDraft } from '@core/plugins/types';
import {
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
  listDaysLocalDate as listDays,
} from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { Command } from 'cmdk';
import { useEffect, useRef, useState } from 'react';
import { Crest } from '../../design-system/Crest';
import { Heat } from '../../design-system/Heat';
import { Action, Problem, Skeleton } from '../../design-system/Primitives';
import { describe, useMonth } from './Calendar';
import { useDay } from './Day';
import {
  choicesOf,
  type DayPage,
  type Entry,
  find,
  hasWords,
  momentSize,
  moods,
  pageSize,
  writtenDays,
  wroteWords,
} from './engine';
import { Line, Rate, Scale, useMoment } from './Moment';
import { askFor, changeDay, type Edit, pathIn, sendDay } from './page';
import { Question } from './Questions';

/**
 * Today's page without opening it. Changes go through `changeDay`, so an open page takes them, and
 * what is typed is on this device with every letter.
 */
function useToday(day: Day) {
  const { repo, profile, space, index } = useSpace();
  const { uid } = profile;
  const { ready, item, path } = useDay(day);
  const desk = { repo, uid, root: space.root, index };
  const [mine, say] = useState<{ page: DayPage; revision: number }>();
  const timer = useRef(0);
  const pending = useRef(false);
  const send = useRef(() => {});
  send.current = () => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    pending.current = false;
    void sendDay(desk, day).then((saved) => {
      if (saved && !pending.current) say({ page: saved.payload, revision: saved.revision });
    });
  };
  useEffect(() => {
    const flush = () => send.current();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
  const page =
    mine && mine.revision >= item.revision
      ? mine.page
      : (recover<DayPage>(draftKey(uid, path, day))?.payload ?? item.payload);
  const write = (edit: Edit) => {
    let next: DayPage | undefined;
    const { done } = changeDay(
      desk,
      day,
      (p) => {
        next = edit(p);
        return next;
      },
      { later: true },
    );
    if (next) say({ page: next, revision: Infinity });
    pending.current ||= done;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => send.current(), 1500);
    return done;
  };
  return { ready, page, write };
}
export function Quick({ day, size = 'line' }: { day: Day; size?: 'mood' | 'rate' | 'line' }) {
  const { ready, page, write } = useToday(day);
  const writer = useMoment(day, page, true, write);
  if (!ready) return <Skeleton label="Opening your page…" shape="reading" />;
  if (size === 'mood')
    return (
      <div className="mood-tap">
        <Scale
          label="Mood"
          names={moods}
          value={writer.moment.mood}
          set={(mood) => writer.set({ mood })}
          icons
        />
      </div>
    );
  return (
    <div className="stack check-in">
      <Rate writer={writer} />
      {size === 'line' && <Line writer={writer} />}
    </div>
  );
}
function Month({ today }: { today: Day }) {
  const { jump } = useSpace();
  const month = today.slice(0, 7);
  const marks = useMonth(month);
  const range = listDays(assertLocalDate(`${month}-01`), today);
  return (
    <Heat
      label="This month in your journal"
      finding={wroteWords(
        writtenDays(marks, `${month}-01`, today),
        format(today, undefined, { month: 'long' }),
      )}
      layout="strip"
      steps={5}
      table={false}
      range={range}
      values={range.map((d) => (marks[d]?.mood ? (marks[d]?.mood ?? 0) / 5 : null))}
      marks={range.filter((d) => hasWords(marks[d]))}
      say={(d) => describe({ ...marks[d], w: false })}
      onOpen={(d) => jump({ id: d, pluginId: 'journal' })}
    />
  );
}
export function Widget({ size = '2x1' }: { size?: WidgetSize }) {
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
  if (size === '1x1')
    return (
      <div className="widget stack">
        <Quick day={today} size="mood" />
      </div>
    );
  const wide = size.startsWith('4');
  return (
    <div className="widget stack">
      <Crest
        kicker="Journal"
        title="10-Second Check-In"
        door="Open journal"
        go={() => navigate('/p/journal')}
      />
      {wide && <Month today={today} />}
      {size !== '4x1' && <Quick day={today} size={size.endsWith('x2') ? 'line' : 'rate'} />}
    </div>
  );
}
/** What another room handed over as one line, with the way back in brackets. */
function handed(draft: HandoffDraft) {
  const links = linksOf(draft).map((l) => ({ ...l, label: linkable(l.label) }));
  const back = links.filter((l) => l.label).map((l) => `[[${l.label}]]`);
  const words = [draft.body?.trim() || draft.title?.trim(), ...back].filter(Boolean).join(' ');
  return { words: words.slice(0, momentSize), links };
}
function Handed({ day, draft }: { day: Day; draft: HandoffDraft }) {
  const { page, write, ready } = useToday(day);
  const { words, links } = handed(draft);
  // The address goes along, so the brackets lead somewhere even before that room is here.
  const writer = useMoment(day, page, true, (edit) =>
    write((p) => {
      const next = edit(p);
      return next && { ...next, links: [...next.links, ...links] };
    }),
  );
  const [text, type] = useState(`${words}${words ? ' ' : ''}`);
  const [kept, keep] = useState(false);
  const [full, refuse] = useState(false);
  /** The line of the moment, or, where one stands there already, a line further down the page. */
  function put() {
    const line = text.trim();
    if (!writer.moment.text) writer.set({ text: line });
    else if (
      !write((p) => {
        const body = [p.body.trimEnd(), line].filter(Boolean).join('\n');
        return body.length > pageSize ? undefined : { ...p, body, links: [...p.links, ...links] };
      })
    )
      return refuse(true);
    keep(true);
  }
  if (!ready) return <Skeleton label="Opening your page…" shape="reading" />;
  return (
    <div className="stack">
      {!kept && (
        <>
          <label className="field">
            A line for today
            <textarea
              rows={3}
              maxLength={momentSize}
              value={text}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <Action tone="tonal" disabled={!text.trim()} onClick={put}>
            Put it on today’s page
          </Action>
        </>
      )}
      {full && <Problem>Today’s page is full. Your line is still here.</Problem>}
      {kept && <p role="status">On today’s page.</p>}
      <Rate writer={writer} />
    </div>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  const { space, profile } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const handed = !!draft && (!!draft.title || !!draft.body || linksOf(draft).length > 0);
  return (
    <div className="stack">
      {space.circle ? (
        <Question day={today} />
      ) : handed ? (
        <Handed day={today} draft={draft} />
      ) : (
        <Quick day={today} />
      )}
      <Action tone="primary" onClick={onComplete}>
        Done
      </Action>
    </div>
  );
}
/** Nothing here unless someone switched it on. Pages are looked up on the device and never indexed. */
export function Commands({ query, close }: { query: string; close: () => void }) {
  const { mine, context, repo, profile, jump, navigate } = useSpace();
  const asked = query.trim();
  if (!mine || asked.length < 2 || !choicesOf(context('journal').settings).palette) return null;
  const path = pathIn(`users/${profile.uid}`);
  const here = repo.holds(path)
    ? repo.rows<Item<Entry>>({ path, whole: true }).rows?.filter((r) => !r.deletedAt)
    : undefined;
  const hits = find(here ?? [], asked).slice(0, 5);
  return (
    <Command.Group heading="Journal">
      {hits.map(({ item, snippet }) => (
        <Command.Item
          key={item.id}
          value={`journal-page ${item.id} ${query}`}
          onSelect={() => {
            jump({
              id: item.payload.conflictOf ?? item.id,
              pluginId: 'journal',
            });
            close();
          }}
        >
          {format(item.payload.day)} · {snippet}
        </Command.Item>
      ))}
      <Command.Item
        value={`journal-search ${query}`}
        onSelect={() => {
          askFor(asked);
          navigate('/p/journal');
          close();
        }}
      >
        Search my journal · {query}
      </Command.Item>
    </Command.Group>
  );
}
