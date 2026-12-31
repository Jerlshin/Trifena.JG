import { linksOf } from '@core/capture/handoff';
import { reference, references } from '@core/links/graph';
import type { Reference } from '@core/links/types';
import type { HandoffDraft } from '@core/plugins/types';
import { TagInput } from '@core/ui/TagInput';
import { isValidLocalDate } from '@shared/dates/localDate';
import { useId, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { EndFields, endDraft, endFrom, Stars } from './Ending';
import {
  capital,
  type Format,
  formatFields,
  formatOf,
  formats,
  newWork,
  plainText,
  type Row,
  type Status,
  shelfNames,
  unitsOf,
  type Work,
  webAddress,
} from './engine';
import { addWork, type Shelves, tell, useShelves } from './store';

const moods = ['Reflective', 'Inspiring', 'Practical', 'Informative', 'Challenging', 'Restful'];
/** A person of this space by name. Any other name is kept as it was written. */
function personIn(name: string, model: Shelves, old?: Reference): Reference | undefined {
  const text = name.trim();
  if (!text) return undefined;
  if (old && plainText(old.label) === plainText(text)) return old;
  const known = model.index.find(
    (i) => i.pluginId === 'people' && plainText(i.title) === plainText(text),
  );
  return known
    ? reference(known, undefined, model.space.root, 'about_person')
    : { targetPlugin: '', targetId: '', label: text };
}
const same = (a: Reference, b?: Reference) =>
  !!b?.targetId && a.targetId === b.targetId && a.targetPlugin === b.targetPlugin;

/** Everything about a work that changes rarely. Where someone is in it is said on its card. */
export function WorkForm({
  model,
  item,
  draft,
  shelf = 'Want',
  done,
}: {
  model: Shelves;
  item?: Row;
  draft?: HandoffDraft;
  /** Where a new one goes, unless something else is chosen. */
  shelf?: Status;
  done: (saved?: Row) => void;
}) {
  const [opened] = useState(item);
  const old = opened?.payload;
  const { today, on, ctx } = model;
  const people = useId();
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [creator, setCreator] = useState(old?.creator ?? '');
  const [format, choose] = useState<Format>(
    old ? formatOf(old) : draft?.url && !draft.title ? 'Article' : 'Book',
  );
  const units = unitsOf(format, old && formatOf(old) === format ? old.unit : undefined);
  const [counted, count] = useState(old?.unit ?? 'pages');
  const unit = units.includes(counted) ? counted : (units[0] ?? 'pages');
  const [length, setLength] = useState(
    old?.total && old.unit !== 'percent' ? String(old.total) : '',
  );
  const [status, setStatus] = useState<Status>(shelf);
  const [end, setEnd] = useState(endDraft(undefined, today));
  const [rating, rate] = useState(0);
  const [mood, setMood] = useState(old?.mood ?? '');
  const [why, setWhy] = useState(old?.why ?? '');
  const [by, setBy] = useState(old?.by?.label ?? '');
  const [from, setFrom] = useState(old?.borrowed?.from ?? '');
  const [until, setUntil] = useState(old?.borrowed?.until ?? '');
  const [started, setStarted] = useState(old?.startedOn ?? '');
  const [link, setLink] = useState(old?.link ?? draft?.url ?? '');
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [tags, setTags] = useState(old?.tags ?? draft?.tags ?? []);

  const finished = !old && status === 'Finished';
  const said = finished ? endFrom(end, today) : {};
  const size = length.trim();
  const wrongLength = unit !== 'percent' && size !== '' && !/^[1-9]\d{0,5}$/.test(size);
  const url = link.trim() ? webAddress(link.trim()) : undefined;
  const wrongLink = !!link.trim() && !url;
  const lost = !!until && !from.trim();
  const wrong = wrongLength || wrongLink || lost || !!said.wrong;
  // Only the measures it had stay as they are. Any other keeps the share that was read.
  function reached(total: number) {
    if (!old) return 0;
    if (old.status === 'Finished') return total || old.progress;
    if (old.unit === unit) return total ? Math.min(total, old.progress) : old.progress;
    return old.total && total ? Math.round((old.progress / old.total) * total) : 0;
  }
  function submit() {
    if (!title.trim() || wrong) return;
    const total = unit === 'percent' ? 100 : Number(size) || 0;
    const text = body.trim();
    const person = personIn(by, model, old?.by);
    const prior = [...(old?.links ?? []), ...linksOf(draft)];
    const written = references(text, model.index, prior, model.space.root);
    // What someone handed over stays, also when no text mentions it. So does a person of the past.
    const others = prior.filter(
      (l) =>
        !same(l, old?.by) &&
        !written.some((w) => w.targetId === l.targetId && w.targetPlugin === l.targetPlugin),
    );
    const linked = person?.targetId && !written.some((l) => same(l, person)) ? [person] : [];
    const { season, episode, ...before } = old ?? newWork('', { status });
    const moved = old && old.unit !== unit;
    const next: Work = {
      ...before,
      ...(moved || !season ? {} : { season, episode }),
      title: title.trim(),
      creator: creator.trim(),
      ...formatFields(format),
      unit,
      total,
      progress: reached(total),
      mood: on('moods') ? mood : (old?.mood ?? ''),
      why: why.trim() || undefined,
      by: person,
      borrowed: on('borrowed')
        ? from.trim()
          ? { from: from.trim(), ...(until ? { until } : {}) }
          : undefined
        : old?.borrowed,
      link: url,
      body: text,
      tags,
      links: [...written, ...others, ...linked],
      ...(old ? { startedOn: started || undefined } : {}),
      ...(!old && status === 'In Progress' ? { startedOn: today } : {}),
    };
    if (opened) {
      const saved = { ...opened, payload: next };
      if (model.edit(opened, saved)) done(saved);
      return;
    }
    const { result, item: added } = addWork(
      ctx,
      next,
      finished ? { end: said.end, rating } : undefined,
    );
    if (tell(result)) done(added);
  }
  const more =
    !!old &&
    !!(old.why || old.by || old.borrowed || old.link || old.body || old.mood || tags.length);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="field">
        Title
        <input required maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        Author or creator
        <input maxLength={100} value={creator} onChange={(e) => setCreator(e.target.value)} />
      </label>
      <div className="controls">
        <label className="field">
          Format
          <select value={format} onChange={(e) => choose(e.target.value as Format)}>
            {formats.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Counted in
          <select value={unit} onChange={(e) => count(e.target.value)}>
            {units.map((u) => (
              <option key={u} value={u}>
                {capital(u)}
              </option>
            ))}
          </select>
        </label>
        {unit !== 'percent' && (
          <label className="field">
            How many {unit}
            <input
              inputMode="numeric"
              placeholder="If known"
              value={length}
              onChange={(e) => setLength(e.target.value)}
            />
          </label>
        )}
        {!old && (
          <label className="field">
            Shelf
            <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              {(Object.keys(shelfNames) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {shelfNames[s]}
                </option>
              ))}
            </select>
          </label>
        )}
        {finished && <EndFields value={end} set={setEnd} today={today} />}
        {old && old.status !== 'Want' && (
          <label className="field">
            Started
            <input
              type="date"
              max={today}
              value={isValidLocalDate(started) ? started : ''}
              onChange={(e) => setStarted(e.target.value)}
            />
          </label>
        )}
      </div>
      {wrongLength && <p className="quiet">Please give the length as a whole number.</p>}
      {finished && <Stars value={rating} set={rate} />}
      <details className="disclosure" open={more || !!draft?.url || !!draft?.body}>
        <summary>More about it</summary>
        <label className="field">
          Why you want it
          <input maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} />
        </label>
        <div className="controls">
          <label className="field">
            Recommended by
            <input
              list={people}
              maxLength={80}
              value={by}
              onChange={(e) => setBy(e.target.value)}
            />
          </label>
          <datalist id={people}>
            {model.index
              .filter((i) => i.pluginId === 'people')
              .slice(0, 100)
              .map((i) => (
                <option key={i.id} value={i.title} />
              ))}
          </datalist>
          {on('moods') && (
            <label className="field">
              Mood
              <select value={mood} onChange={(e) => setMood(e.target.value)}>
                <option value="">–</option>
                {[...new Set([...moods, ...(old?.mood ? [old.mood] : [])])].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {on('borrowed') && (
          <div className="controls">
            <label className="field">
              Borrowed from
              <input
                maxLength={80}
                placeholder="A person or a library"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label className="field">
              Goes back on
              <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
            </label>
          </div>
        )}
        {lost && <p className="quiet">Please say who it goes back to.</p>}
        <label className="field">
          Web address
          <input
            inputMode="url"
            maxLength={500}
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        {wrongLink && <p className="quiet">This does not look like a web address.</p>}
        <label className="field">
          Notes &amp; [[links]]
          <textarea maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <TagInput value={tags} onChange={setTags} />
      </details>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim() || wrong}>
          {old ? 'Save changes' : 'Add work'}
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <WorkForm model={useShelves()} draft={draft} done={() => onComplete()} />;
}
