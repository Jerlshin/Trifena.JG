import { useHandoff } from '@core/capture/handoff';
import { permits } from '@core/connections/model';
import { change, entryId } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { addressOf, linked, references } from '@core/links/graph';
import type { Reference } from '@core/links/types';
import { useShellStore } from '@core/state/shellStore';
import { Prose } from '@core/ui/Prose';
import { RecordFoot } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import { Writing } from '@core/writing/Writing';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { X } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { type Entry, label, overlaps, type Passage, parsePassage, type Verse } from './engine';
import { Edition, Translation } from './Keep';
import type { Desk, Model } from './store';

const longest = 20_000;
/** Everything somebody wrote about a verse, for finding links in it. */
const written = (v: Verse) => [v.body, ...(v.reflections ?? []).map((r) => r.text)].join('\n\n');

export function OpenInBible({ model, passage }: { model: Desk; passage: Passage }) {
  const address = model.bible(passage);
  if (!address) return null;
  return (
    <a className="action" href={address} target="_blank" rel="noopener noreferrer">
      Open in my Bible
    </a>
  );
}

/** A chain of passages, each with why it hangs here. */
function References({
  v,
  editable,
  patch,
  open,
}: {
  v: Verse;
  editable: boolean;
  patch: (value: Partial<Verse>) => void;
  open: (p: Passage) => void;
}) {
  const [typed, type] = useState('');
  const [why, explain] = useState('');
  function add(e: FormEvent) {
    e.preventDefault();
    const passage = parsePassage(typed);
    const next = passage ? label(passage) : typed.trim();
    if (!next) return;
    patch({
      ...(v.codes.includes(next) ? {} : { codes: [...v.codes, next] }),
      ...(why.trim() ? { why: { ...v.why, [next]: why.trim() } } : {}),
    });
    type('');
    explain('');
  }
  const remove = (code: string) => {
    const { [code]: _, ...rest } = v.why ?? {};
    patch({ codes: v.codes.filter((x) => x !== code), ...(v.why ? { why: rest } : {}) });
  };
  return (
    <section className="record-block" aria-label="References">
      <h3 className="eyebrow">References</h3>
      {v.codes.length > 0 ? (
        <ul className="crossings">
          {v.codes.map((c) => {
            const passage = parsePassage(c);
            return (
              <li key={c}>
                {passage ? (
                  <button type="button" onClick={() => open(passage)}>
                    {c}
                  </button>
                ) : (
                  <span>{c}</span>
                )}
                {v.why?.[c] && <span className="quiet">{v.why[c]}</span>}
                {editable && (
                  <Action
                    tone="ghost"
                    aria-label={`Remove reference ${c}`}
                    onClick={() => remove(c)}
                  >
                    <X size={14} aria-hidden="true" />
                  </Action>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="quiet">None yet.</p>
      )}
      {editable && (
        <form className="stack tight" onSubmit={add}>
          <input
            className="input"
            aria-label="Add a reference"
            placeholder="Rom 8:28, CCC 1822, G26"
            maxLength={60}
            value={typed}
            onChange={(e) => type(e.target.value)}
          />
          {typed.trim() && (
            <span className="line one-row">
              <input
                className="input grow"
                aria-label="Why it belongs here"
                placeholder="Why it belongs here (optional)"
                maxLength={120}
                value={why}
                onChange={(e) => explain(e.target.value)}
              />
              <Action type="submit" tone="tonal">
                Add
              </Action>
            </span>
          )}
        </form>
      )}
    </section>
  );
}

function ShareCopy({ item, model }: { item: Item<Verse>; model: Model }) {
  const [reflection, include] = useState(false);
  const circles = model.members.filter(
    (m) => m.role !== 'viewer' && permits(m.scopes.scripture, 'contribute'),
  );
  if (!model.mine || !circles.length) return null;
  function send(circle: string, name: string) {
    // Only the passage goes along. Practice, topics and links belong to this person.
    const { book, chapter, verse, toChapter, toVerse, title, translation, text, codes, why } =
      item.payload;
    const copy = makeItem<Entry>(
      model.uid,
      {
        ...{ kind: 'verse', book, chapter, verse, toChapter, toVerse, title },
        ...{ translation, text, codes, ...(why ? { why } : {}) },
        body: reflection ? item.payload.body : '',
        ...(reflection && item.payload.reflections
          ? { reflections: item.payload.reflections }
          : {}),
        links: [],
        tags: [],
        activity: { [model.today]: 1 },
      },
      true,
    );
    const toast = useShellStore.getState().pushToast;
    model.repo.post([change(`circles/${circle}/modules/scripture/items`, copy)]);
    toast({ message: `Shared ${title} with ${name}` });
  }
  return (
    <section className="record-block" aria-label="Share a copy">
      <h3 className="eyebrow">Share a copy</h3>
      <label className="check-line">
        <input type="checkbox" checked={reflection} onChange={(e) => include(e.target.checked)} />
        Include my reflections
      </label>
      <div className="filters">
        {circles.map((m) => (
          <Action key={m.id} onClick={() => void send(m.circle, m.name)}>
            Share a copy with {m.name}
          </Action>
        ))}
      </div>
    </section>
  );
}

export function VersePage({
  item,
  model,
  read,
  gone,
}: {
  item: Item<Verse>;
  model: Model;
  /** It went into Trash, so nothing is open any more. */
  gone: () => void;
  /** Opens the page of a passage. */
  read: (p: Passage) => void;
}) {
  const { today, uid } = model;
  // Links that another room handed over are not in the text, so writing must not lose them.
  const loose = useRef<Reference[]>(undefined);
  loose.current ??= item.payload.links.filter(
    (l) => !references(written(item.payload), model.index, item.payload.links).includes(l),
  );
  const { row, status, edit, patch, flush, current, settled } = useDraft<Verse>(item, model.path, {
    place: 'Scripture',
    derive: (v) => {
      const found = references(written(v), model.index, v.links, model.space.root);
      const named = (l: Reference) => found.some((f) => f.targetId === l.targetId);
      return { ...v, links: [...(loose.current ?? []).filter((l) => !named(l)), ...found] };
    },
  });
  const [words, reword] = useState(!item.payload.text);
  const [changing, alter] = useState<string>();
  const hand = useHandoff('scripture');
  const v = row.payload;
  const editable = model.canEdit(item as Item<Entry>);
  const { reflections = [] } = v;
  // The entry of today stays open for writing until the day is over.
  const [start] = useState(today);
  const own = reflections.find((r) => r.day === start && r.by === uid);
  const fresh = useRef(own?.id ?? entryId());
  const earlier = reflections
    .filter((r) => r !== own && (r.text.trim() || r.id === changing))
    .toSorted((a, b) => b.day.localeCompare(a.day));
  const say = (id: string, text: string) => {
    const { reflections: all = [] } = current().payload;
    patch({
      reflections: all.some((r) => r.id === id)
        ? all.map((r) => (r.id === id ? { ...r, text } : r))
        : [...all, { id, day: start, text, by: uid }],
    });
  };
  const near = model.verses.filter(
    (other) =>
      other.id !== item.id &&
      (overlaps(other.payload, v) ||
        v.codes.some((c) => {
          const p = parsePassage(c);
          return p && overlaps(p, other.payload);
        })),
  );
  const follow = (title: string) => {
    const target = addressOf(title, v.links, model.index);
    if (target) model.jump(target);
  };
  const state = model.recall(row);
  const learnable = model.on('memory') && model.own && !!v.text.trim();
  const thoughts = [own?.text, ...earlier.map((r) => r.text), v.body].filter(Boolean).join('\n\n');
  const drafted = { title: label(v), body: thoughts, tags: v.tags };
  const outward = [
    ['Write about it in Journal', hand('journal', drafted, item)],
    ['Take it into a note', hand('notes', drafted, item)],
  ] as const;
  return (
    <article className="manuscript verse-page stack">
      <header className="verse-head">
        <h2 className="reference">
          <button type="button" onClick={() => read(v)}>
            {label(v)}
          </button>
        </h2>
        <Edition name={v.translation} />
      </header>
      <div className="verse-spread">
        <div className="stack verse-body">
          {editable && words ? (
            <div className="stack">
              <label className="field">
                Passage
                <textarea
                  className="passage"
                  maxLength={6000}
                  dir="auto"
                  placeholder="Type the words from your own Bible, or leave this empty"
                  value={v.text}
                  onChange={(e) => patch({ text: e.target.value })}
                />
              </label>
              <Translation value={v.translation} set={(translation) => patch({ translation })} />
            </div>
          ) : (
            <blockquote className="passage" dir="auto">
              {v.text || 'No words saved yet.'}
            </blockquote>
          )}
          <div className="filters">
            {editable && (
              <Action onClick={() => reword(!words)}>
                {words ? 'Done with the words' : 'Edit the words'}
              </Action>
            )}
            {learnable && (model.circle || editable) && (
              <Action
                aria-pressed={!!state}
                // In Mine it is part of what is being edited here, so there is only one writer.
                onClick={() =>
                  model.circle ? model.learn(row, !state) : patch(model.practised(v, !state))
                }
              >
                {state ? 'In practice' : 'Learn this'}
              </Action>
            )}
            <OpenInBible model={model} passage={v} />
          </div>
          {editable && (
            <Writing
              label="Reflection"
              placeholder="What is this saying to you today?"
              modes={['write', 'read']}
              max={longest}
              value={own?.text ?? ''}
              onChange={(text) => say(fresh.current, text)}
              index={model.index}
              links={v.links}
              self={item.id}
              survey={model.survey}
              onOpen={model.jump}
              onLinked={(to, name) =>
                patch({ links: linked(current().payload.links, to, name, model.space.root) })
              }
            />
          )}
          {editable && (
            <p className="quiet" role="status">
              {status}
            </p>
          )}
          {(earlier.length > 0 || v.body.trim()) && (
            <section className="thoughts" aria-label="Earlier reflections">
              {earlier.map((r) => {
                const mine = editable && r.by === uid;
                return (
                  <div key={r.id} className="thought">
                    <p className="eyebrow">
                      {format(r.day)}
                      {model.circle && ` · ${model.nameOf(r.by)}`}
                    </p>
                    {changing === r.id ? (
                      <textarea
                        className="input"
                        aria-label={`Reflection of ${format(r.day)}`}
                        maxLength={longest}
                        dir="auto"
                        value={r.text}
                        onChange={(e) => say(r.id, e.target.value)}
                      />
                    ) : (
                      <Prose body={r.text} onWikiLink={follow} />
                    )}
                    {mine && (
                      <Action
                        tone="ghost"
                        aria-label={
                          changing === r.id
                            ? 'Done with this reflection'
                            : `Edit the reflection of ${format(r.day)}`
                        }
                        onClick={() => {
                          alter(changing === r.id ? undefined : r.id);
                          if (changing !== r.id || r.text.trim()) return;
                          patch({
                            reflections: current().payload.reflections?.filter(
                              (x) => x.id !== r.id,
                            ),
                          });
                        }}
                      >
                        {changing === r.id ? 'Done' : 'Edit'}
                      </Action>
                    )}
                  </div>
                );
              })}
              {(v.body.trim() || changing === 'body') && (
                <div className="thought">
                  <p className="eyebrow">Earlier, without a date</p>
                  {changing === 'body' ? (
                    <textarea
                      className="input"
                      aria-label="Earlier reflection"
                      maxLength={longest}
                      dir="auto"
                      value={v.body}
                      onChange={(e) => patch({ body: e.target.value })}
                    />
                  ) : (
                    <Prose body={v.body} onWikiLink={follow} />
                  )}
                  {editable && (
                    <Action
                      tone="ghost"
                      aria-label={
                        changing === 'body'
                          ? 'Done with this reflection'
                          : 'Edit the earlier reflection'
                      }
                      onClick={() => alter(changing === 'body' ? undefined : 'body')}
                    >
                      {changing === 'body' ? 'Done' : 'Edit'}
                    </Action>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
        <aside className="stack verse-marginalia" aria-label="Marginal references">
          <References v={v} editable={editable} patch={patch} open={read} />
          {near.length > 0 && (
            <div className="filters">
              <span className="quiet">You also kept</span>
              {near.slice(0, 6).map((other) => (
                <Action
                  key={other.id}
                  onClick={() => model.jump({ id: other.id, pluginId: 'scripture' })}
                >
                  {label(other.payload)}
                </Action>
              ))}
            </div>
          )}
          {editable && (
            <div className="record-block">
              {v.chain && (
                <div className="chips">
                  <Action
                    className="tag"
                    aria-label={`Remove topic ${v.chain}`}
                    onClick={() => patch({ chain: undefined })}
                  >
                    {v.chain}
                    <X size={14} aria-hidden="true" />
                  </Action>
                </div>
              )}
              <TagInput
                label="Topics"
                placeholder="Add a topic (Enter)"
                value={v.tags}
                onChange={(tags) => patch({ tags })}
              />
            </div>
          )}
          {outward.some(([, go]) => go) && (
            <div className="filters">
              {outward.map(
                ([name, go]) =>
                  go && (
                    <Action key={name} onClick={go}>
                      {name}
                    </Action>
                  ),
              )}
            </div>
          )}
        </aside>
      </div>
      <ShareCopy item={row} model={model} />
      <RecordFoot
        model={{
          canEdit: () => editable,
          edit: (_, next) => {
            edit(next as Item<Verse>);
            return undefined;
          },
          space: model.space,
          trash: () =>
            void flush().then(() => {
              if (!settled() || current().id !== item.id) return;
              model.trash(current() as Item<Entry>);
              gone();
            }),
        }}
        item={row}
        plugin="scripture"
        close={() => {}}
      />
    </article>
  );
}
