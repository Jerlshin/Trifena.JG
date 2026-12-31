import { entryId } from '@core/data/documents';
import { addressOf } from '@core/links/graph';
import { useShellStore } from '@core/state/shellStore';
import { Prose } from '@core/ui/Prose';
import { RecordFoot } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { Copy, ExternalLink, Mail, Phone, X } from 'lucide-react';
import { Fragment, useRef, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { FreshnessBar } from '../../design-system/Freshness';
import { Heat } from '../../design-system/Heat';
import { Action } from '../../design-system/Primitives';
import { TickRow } from '../../design-system/Tick';
import {
  agoWords,
  coming,
  contactYear,
  type How,
  inDays,
  longDay,
  rhythmWords,
  shortDay,
  spokeWords,
  type Talk,
  toldWords,
  warmthWords,
  wayNames,
  webAddress,
  yearsWords,
  yearWords,
} from './engine';
import { PersonForm, SayForm } from './Forms';
import { Gifts } from './Gifts';
import type { Friend, People } from './store';

/** The signature of a page: a small mark for every week with a contact, like stamps on a letter. */
function Marks({ model, friend }: { model: People; friend: Friend }) {
  const { item, talks } = friend;
  const { title } = item.payload;
  const rhythm = model.on('warmth');
  const year = contactYear(
    talks,
    rhythm ? item.payload : { ...item.payload, noRhythm: true },
    model.today,
    model.weekStart,
  );
  // Only a contact noted while this page is open is stamped. Opening it again finds the mark there.
  const before = useRef(friend.now.since);
  return (
    <div className="postage" data-stamp={friend.now.since === 0 && before.current !== 0}>
      <Heat
        layout="strip"
        steps={4}
        label={`A year of contact with ${title}`}
        finding={yearWords(year)}
        range={year.weeks}
        values={year.values}
        marks={year.rhythm}
        keys={{ marks: 'your rhythm' }}
        say={(week) => {
          const list = year.talks[year.weeks.indexOf(week)] ?? [];
          return list.length
            ? list
                .map((t) => (t.how ? wayNames[t.how] : 'Spoke') + (t.line ? `: ${t.line}` : ''))
                .join(', ')
            : 'no contact noted this week';
        }}
      />
    </div>
  );
}

function Reaching({ model, friend }: { model: People; friend: Friend }) {
  const [used, use] = useState<How>();
  const ways = friend.item.payload.reach ?? [];
  if (!ways.length) return null;
  const { pushToast } = useShellStore.getState();
  const copy = (value: string) =>
    void navigator.clipboard.writeText(value).then(
      () => pushToast({ message: 'Copied' }),
      () => pushToast({ message: 'This could not be copied.', tone: 'warning' }),
    );
  return (
    <section className="stack tight" aria-label="Ways to reach them">
      <div className="reach-bar">
        {ways.map((r) => {
          if (r.kind === 'phone')
            return (
              <a
                key={r.id}
                className="action"
                href={`tel:${r.value.replace(/[^\d+*#]/g, '')}`}
                onClick={() => use('call')}
              >
                <Phone size={16} aria-hidden="true" />
                {r.value}
              </a>
            );
          if (r.kind === 'mail')
            return (
              <a
                key={r.id}
                className="action"
                href={`mailto:${encodeURIComponent(r.value).replaceAll('%40', '@')}`}
                onClick={() => use('message')}
              >
                <Mail size={16} aria-hidden="true" />
                {r.value}
              </a>
            );
          const url = r.kind === 'link' ? webAddress(r.value) : undefined;
          if (url)
            return (
              <a
                key={r.id}
                className="action"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                onClick={() => use('message')}
              >
                <ExternalLink size={16} aria-hidden="true" />
                {new URL(url).hostname}
              </a>
            );
          return (
            <Action key={r.id} aria-label={`Copy ${r.value}`} onClick={() => copy(r.value)}>
              <Copy size={16} aria-hidden="true" />
              {r.value}
            </Action>
          );
        })}
      </div>
      {used && model.canNote(friend) && (
        <div className="line reach-prompt" role="status">
          <span className="quiet">
            {used === 'call' ? 'Note this call?' : 'Note this message?'}
          </span>
          <Action
            tone="tonal"
            onClick={() => {
              use(undefined);
              model.note(friend, { day: model.today, how: used });
            }}
          >
            Note it
          </Action>
          <Action tone="ghost" onClick={() => use(undefined)}>
            Not this time
          </Action>
        </div>
      )}
    </section>
  );
}

function Asks({ model, friend }: { model: People; friend: Friend }) {
  const { item } = friend;
  const { asks = [] } = item.payload;
  const editable = model.canEdit(item);
  const open = asks.filter((a) => !a.done);
  const before = asks.filter((a) => a.done);
  if (!editable && !asks.length) return null;
  return (
    <section className="record-block" aria-label="Things to ask">
      <h3 className="eyebrow">Things to ask</h3>
      {open.length > 0 && (
        <div>
          {open.map((a) => (
            <div className="removable" key={a.id}>
              <TickRow
                label={a.text}
                on={false}
                disabled={!editable}
                set={() =>
                  void model.update(
                    item,
                    { asks: asks.map((x) => (x.id === a.id ? { ...x, done: model.today } : x)) },
                    'Came up',
                  )
                }
              />
              {editable && (
                <Action
                  tone="ghost"
                  aria-label={`Remove question ${a.text}`}
                  onClick={() =>
                    void model.update(item, { asks: asks.filter((x) => x.id !== a.id) }, 'Removed')
                  }
                >
                  <X size={16} aria-hidden="true" />
                </Action>
              )}
            </div>
          ))}
        </div>
      )}
      {editable && (
        <QuickAdd
          label="New question"
          placeholder="How was the exam?"
          add={(text) => void model.update(item, { asks: [...asks, { id: entryId(), text }] })}
        />
      )}
      {before.length > 0 && (
        <details className="disclosure">
          <summary>Came up before ({before.length})</summary>
          <ul>
            {before.map((a) => (
              <li key={a.id}>
                {a.text} · {a.done && shortDay(a.done as Day, model.today)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Talks({ model, friend }: { model: People; friend: Friend }) {
  const [all, showAll] = useState(false);
  const [changing, change] = useState<Talk>();
  const { talks, item } = friend;
  if (!talks.length) return null;
  const shown = all ? talks : talks.slice(0, 5);
  const { circle } = model.space;
  return (
    <section className="record-block" aria-label="Last talks">
      <h3 className="eyebrow">Last talks</h3>
      <div className="entries">
        {shown.map((t, i) => {
          const key = t.key ?? `${t.day} ${i}`;
          if (changing === t || (changing?.key && changing.key === t.key))
            return (
              <div className="leaf plain" key={key}>
                <SayForm
                  model={model}
                  friend={friend}
                  talk={t}
                  save={(_, saying) => {
                    model.correct(friend, t, saying);
                    change(undefined);
                  }}
                />
                <div className="line">
                  <Action onClick={() => change(undefined)}>Cancel</Action>
                  <Action
                    tone="ghost"
                    onClick={() => {
                      change(undefined);
                      model.forget(friend, t);
                    }}
                  >
                    Remove
                  </Action>
                </div>
              </div>
            );
          const what = t.line ?? spokeWords(t.how, item.payload.title);
          return (
            <div className="entry" key={key}>
              <span className="entry-name">
                <strong>{what}</strong>
                <small>
                  {[
                    shortDay(t.day, model.today),
                    t.line && t.how && wayNames[t.how],
                    circle && t.by && model.nameOf(t.by),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              {model.canCorrect(friend, t) && (
                <Action
                  tone="ghost"
                  aria-label={`Change ${what}, ${shortDay(t.day, model.today)}`}
                  onClick={() => change(t)}
                >
                  Change
                </Action>
              )}
            </div>
          );
        })}
      </div>
      {talks.length > 5 && !all && (
        <Action className="start" onClick={() => showAll(true)}>
          All {talks.length}
        </Action>
      )}
    </section>
  );
}

function Pause({ model, friend }: { model: People; friend: Friend }) {
  const { item, now } = friend;
  const until = (weeks: number) => {
    const day = add(model.today, weeks * 7);
    void model.update(item, { snooze: day }, `Resting until ${longDay(day)}`);
  };
  if (now.resting)
    return (
      <Action tone="ghost" onClick={() => void model.update(item, { snooze: undefined })}>
        End the pause
      </Action>
    );
  if (now.left === undefined || now.left > 7) return null;
  return (
    <details className="disclosure">
      <summary>Not now</summary>
      <div className="line">
        {[1, 2, 4].map((n) => (
          <Action key={n} onClick={() => until(n)}>
            {n === 1 ? '1 week' : `${n} weeks`}
          </Action>
        ))}
      </div>
    </details>
  );
}

/** One person, as a letter would hold them: how it stands, what to ask, what comes, what was said. */
export function Letter({
  model,
  friend,
  editing,
  edit,
  close,
}: {
  model: People;
  friend: Friend;
  editing: boolean;
  edit: (on: boolean) => void;
  close: () => void;
}) {
  const { item, now, talks } = friend;
  const [saying, say] = useState(false);
  const p = item.payload;
  const editable = model.canEdit(item);
  if (editing && editable) return <PersonForm model={model} item={item} done={() => edit(false)} />;
  const warmth = model.on('warmth');
  const dates = coming([item], model.today, model.on('remembrance'));
  const [last] = talks;
  return (
    <>
      <Marks model={model} friend={friend} />
      <div className="warmth-band">
        <div className="stack tight">
          <p className="warmth-lead">
            {model.space.circle && last?.by
              ? toldWords(model.nameOf(last.by), last, p.title, model.today)
              : agoWords(now.since)}
            {warmth && !p.noRhythm && ` · You like to talk ${rhythmWords(p.cadenceDays)}`}
          </p>
          {warmth && !p.noRhythm && now.since !== null && (
            <>
              <FreshnessBar
                label={`Time since you last spoke with ${p.title}`}
                since={now.since}
                every={p.cadenceDays}
                words={warmthWords(now, longDay)}
              />
              <p className="quiet">{warmthWords(now, longDay)}</p>
            </>
          )}
        </div>
        {saying && (
          <div className="leaf plain">
            <SayForm
              model={model}
              friend={friend}
              save={(_, words) => {
                if (model.note(friend, words)) say(false);
              }}
            />
            <Action onClick={() => say(false)}>Cancel</Action>
          </div>
        )}
        {!saying && model.canNote(friend) && (
          <div className="line">
            <Action
              tone={now.since === 0 ? 'tonal' : 'primary'}
              disabled={now.since === 0}
              onClick={() => model.note(friend, { day: model.today })}
            >
              {now.since === 0 ? 'You spoke today' : 'Spoke today'}
            </Action>
            <Action onClick={() => say(true)}>Say how or when…</Action>
            {warmth && editable && <Pause model={model} friend={friend} />}
          </div>
        )}
      </div>
      {model.on('reach') && <Reaching model={model} friend={friend} />}
      {model.on('asks') && <Asks model={model} friend={friend} />}
      {(dates.length > 0 || p.favorites) && (
        <section className="record-block" aria-label="Dates and favourites">
          <dl className="facts">
            {dates.map((d) => (
              <Fragment key={d.id}>
                <dt>{d.label}</dt>
                <dd>
                  {longDay(d.on)}
                  {d.kind === 'quiet'
                    ? d.years
                      ? ` · ${yearsWords(d)}`
                      : ''
                    : ` · ${[inDays(d.in), yearsWords(d)].filter(Boolean).join(', ')}`}
                </dd>
              </Fragment>
            ))}
            {p.favorites && (
              <>
                <dt>Loves</dt>
                <dd>{p.favorites}</dd>
              </>
            )}
          </dl>
        </section>
      )}
      {p.body && (
        <div className="memory">
          <Prose
            body={p.body}
            onWikiLink={(title) => {
              const to = addressOf(title, p.links, model.index);
              if (to) model.jump(to);
            }}
            leads={(title) => !!addressOf(title, p.links, model.index)}
          />
        </div>
      )}
      <Talks model={model} friend={friend} />
      {model.on('gifts') && <Gifts model={model} friend={friend} />}
      {editable && (
        <TagInput
          label="Groups"
          value={p.tags}
          onChange={(tags) => void model.update(item, { tags })}
        />
      )}
      <RecordFoot model={model} item={item} plugin="people" edit={() => edit(true)} close={close} />
    </>
  );
}
