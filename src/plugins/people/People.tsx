import { download } from '@core/backup/download';
import { makeItem } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { Tick } from '../../design-system/Tick';
import { useMedia } from '../../design-system/useMedia';
import { Bring } from './Bring';
import { Dates } from './Dates';
import {
  agoWords,
  cardOf,
  coming,
  dateTitle,
  groupsOf,
  inDays,
  inGroup,
  initials,
  letterOf,
  longDay,
  newPerson,
  relationships,
  searched,
  warmthWords,
} from './engine';
import { PersonForm, SayForm } from './Forms';
import { Letter } from './Letter';
import { Rings } from './Rings';
import { byName, type Friend, type People as Model, usePeople } from './store';

export { warmthRatio } from './engine';

const holdFor = 450;
/** A tap notes that you spoke today. Holding it asks how, which the page of the person does as well. */
function HoldTick({
  friend,
  model,
  say,
}: {
  friend: Friend;
  model: Model;
  say: (friend: Friend) => void;
}) {
  const timer = useRef(0);
  const held = useRef(false);
  const { title } = friend.item.payload;
  const today = friend.now.since === 0;
  const stop = () => window.clearTimeout(timer.current);
  const start = (e: PointerEvent) => {
    held.current = false;
    if (e.button) return;
    stop();
    timer.current = window.setTimeout(() => {
      held.current = true;
      say(friend);
    }, holdFor);
  };
  useEffect(() => stop, []);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: holding is a shortcut for a named button on the page
    <span
      className="hold"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => held.current && e.preventDefault()}
      onClickCapture={(e) => {
        if (!held.current) return;
        held.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <Tick
        label={`Spoke with ${title} today`}
        on={today}
        set={(on) => {
          if (on) return void model.note(friend, { day: model.today });
          const own = friend.counts.find(
            (t) => t.day === model.today && model.canCorrect(friend, t),
          );
          if (own) model.forget(friend, own);
        }}
      />
    </span>
  );
}

function Portrait({ friend, large = false }: { friend: Friend; large?: boolean }) {
  const { title, relationship } = friend.item.payload;
  const { since } = friend.now;
  return (
    <span
      className="portrait"
      data-large={large}
      data-group={relationships.indexOf(relationship)}
      data-recent={since !== null && since <= 7}
      aria-hidden="true"
    >
      {initials(title)}
    </span>
  );
}

/** Three names are enough to begin with. */
function Start({ model, bring }: { model: Model; bring: () => void }) {
  const [names, set] = useState(['', '', '']);
  const given = names.map((n) => n.trim()).filter(Boolean);
  if (!model.canAdd)
    return (
      <Empty motif="cups">
        <h2>Nobody here yet.</h2>
      </Empty>
    );
  return (
    <Empty motif="cups">
      <h2>Who would you like to stay close to?</h2>
      <form
        className="stack start-names"
        onSubmit={(e) => {
          e.preventDefault();
          for (const name of new Set(given))
            model.save(makeItem(model.uid, newPerson(name, model.today), !model.mine));
        }}
      >
        {names.map((name, i) => (
          <input
            key={i}
            className="input"
            aria-label={`Name ${i + 1}`}
            maxLength={80}
            value={name}
            onChange={(e) => set(names.map((n, k) => (k === i ? e.target.value : n)))}
          />
        ))}
        <Action type="submit" tone="primary" disabled={!given.length}>
          {given.length > 1 ? `Add ${given.length} people` : 'Add'}
        </Action>
      </form>
      <Action tone="ghost" onClick={bring}>
        Bring in contacts from a file
      </Action>
    </Empty>
  );
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

const views = ['People', 'Dates', 'Rings'] as const;
type View = (typeof views)[number];
const firstFew = 5;

export default function People() {
  const model = usePeople();
  const { today, friends, due, on } = model;
  const wide = useMedia('(min-width: 768px)');
  const roomy = useMedia('(min-width: 1024px)');
  const [view, setView] = useState<View>('People');
  const [sheet, show] = useState<'add' | 'bring' | 'say'>();
  const [saying, setSaying] = useState<Friend>();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [allDue, showAll] = useState(false);
  const [editing, edit] = useState(false);
  const { active, open, missing } = useOpenRecord(model, 'people');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The person beside the list stays put while the list is searched or sorts itself again.
  const beside = useRef<string>(undefined);

  const groups = groupsOf(friends.map((f) => f.item));
  const filter = groups.includes(group) ? group : '';
  const wanted = query.trim();
  const fits = (f: Friend) =>
    (!filter || inGroup(f.item.payload, filter)) && (!wanted || searched(f.item.payload, wanted));
  const waiting = wanted ? [] : due.filter(fits);
  const first = allDue ? waiting : waiting.slice(0, firstFew);
  const rest = friends.filter((f) => fits(f) && !first.includes(f)).sort(byName);
  const letters = [...new Set(rest.map((f) => letterOf(f.item.payload.title)))].sort((a, b) =>
    a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b),
  );
  const order = [
    ...first,
    ...letters.flatMap((l) => rest.filter((f) => letterOf(f.item.payload.title) === l)),
  ];
  const find = (id?: string) => friends.find((f) => f.item.id === id);
  // Beside the list there is always someone to read about. On a phone a name opens a sheet.
  const friend =
    find(active?.id) ??
    (wide && view === 'People' && !missing ? (find(beside.current) ?? order[0]) : undefined);
  if (friend) beside.current = friend.item.id;
  const here = friend?.item.id;
  const choose = (id?: string) => {
    edit(false);
    open(id);
  };
  const visit = (id: string) => {
    if (wide) setView('People');
    choose(id);
  };
  const soonest = coming(
    friends.map((f) => f.item),
    today,
    false,
  ).filter((c) => c.kind !== 'quiet' && c.in <= 14);

  const press = (key: string) => {
    if (key === '/') {
      search.current?.focus();
      return !!search.current;
    }
    if (key === 'j' || key === 'k') {
      const at = order.findIndex((f) => f.item.id === here);
      const next = order[at < 0 ? 0 : at + (key === 'j' ? 1 : -1)];
      if (!next || view !== 'People') return false;
      if (wide) choose(next.item.id);
      list.current
        ?.querySelector<HTMLElement>(`[data-person="${next.item.id}"] .entry-name`)
        ?.focus();
      if (!wide) beside.current = next.item.id;
      return true;
    }
    if (!friend || !wide) return false;
    if (key === 'x' && model.canNote(friend) && friend.now.since !== 0)
      return model.note(friend, { day: today });
    if (key === 'e' && model.canEdit(friend.item)) {
      edit(true);
      return true;
    }
    if (key === 'Escape' && editing) {
      edit(false);
      return true;
    }
    return false;
  };
  const pressed = useRef(press);
  pressed.current = press;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (typing(e.target) || document.querySelector('[role="dialog"]')) return;
      if (pressed.current(e.key)) e.preventDefault();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  async function saveCards() {
    const { buildContacts } = await import('@shared/contacts');
    download('people.vcf', buildContacts(friends.map((f) => cardOf(f.item))), 'text/vcard');
  }
  useRoomVerbs([
    friends.some(model.canNote) && ['Log contact', () => show('say')],
    model.canAdd && ['Add person', () => show('add')],
    friends.length > 0 && ['Coming dates', () => setView('Dates')],
    model.canAdd && ['Bring in contacts', () => show('bring')],
  ]);

  const row = (f: Friend, asked = false) => {
    const { id, payload } = f.item;
    const current = wide && id === here;
    return (
      <div key={id} className="entry" data-current={current} data-person={id}>
        {model.canNote(f) && (
          <HoldTick
            friend={f}
            model={model}
            say={(who) => {
              setSaying(who);
              show('say');
            }}
          />
        )}
        <Portrait friend={f} />
        <button
          type="button"
          className="entry-name"
          aria-current={current ? 'true' : undefined}
          onClick={() => choose(id)}
        >
          <strong>{payload.title}</strong>
          <small>
            {asked
              ? f.now.since === null
                ? 'would enjoy a first hello'
                : warmthWords(f.now, longDay)
              : agoWords(f.now.since)}
          </small>
        </button>
      </div>
    );
  };
  const shown = view === 'Rings' && (!roomy || !on('warmth')) ? 'People' : view;
  return (
    <div className="page broad showcase">
      <Heading
        room="people"
        title="People"
        kicker={`${model.space.title} · ${format(today)}`}
        tip={<Tip about="people.room" name="People" />}
      >
        <ModuleMenu pluginId="people" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => show('add')}>
            Add person
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {missing && <p className="quiet">This person is not here any more.</p>}
        {!friends.length ? (
          model.ready && <Start model={model} bring={() => show('bring')} />
        ) : (
          <>
            <Tabs
              values={roomy && on('warmth') ? views : views.slice(0, 2)}
              value={shown}
              set={setView}
            />
            {shown === 'Dates' && <Dates model={model} open={visit} />}
            {shown === 'Rings' && <Rings friends={friends.filter(fits)} open={visit} />}
            {shown === 'People' && (
              <div className="spread people">
                <div className="stack" ref={list}>
                  {soonest.length > 0 && !wanted && !filter && (
                    <p className="lead birthday-note">
                      {soonest
                        .slice(0, 3)
                        .map((c) => `${dateTitle(c, c.person.payload.title)} is ${inDays(c.in)}.`)
                        .join(' ')}
                    </p>
                  )}
                  {friends.length > 3 && (
                    <input
                      ref={search}
                      className="input"
                      type="search"
                      aria-label="Search people"
                      placeholder="Search by name or group"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  )}
                  {groups.length > 1 && (
                    <fieldset className="filters">
                      <legend className="sr-only">Groups</legend>
                      {groups.map((g) => (
                        <Action
                          key={g}
                          className="tag"
                          aria-pressed={filter === g}
                          onClick={() => setGroup(filter === g ? '' : g)}
                        >
                          {g}
                        </Action>
                      ))}
                    </fieldset>
                  )}
                  {first.length > 0 && (
                    <section className="stack tight due-folio" aria-label="Due a hello">
                      <Tip about="people.hello" name="saying hello">
                        <h2 className="eyebrow">Due a hello</h2>
                      </Tip>
                      <div className="entries">{first.map((f) => row(f, true))}</div>
                      {waiting.length > firstFew && (
                        <Action onClick={() => showAll(!allDue)}>
                          {allDue ? 'Show fewer' : `${waiting.length - firstFew} more`}
                        </Action>
                      )}
                    </section>
                  )}
                  {letters.length > 4 && (
                    <nav className="letters" aria-label="Letters">
                      {letters.map((l) => (
                        <button
                          key={l}
                          type="button"
                          aria-label={l === '#' ? 'Other names' : `Names with ${l}`}
                          onClick={() =>
                            list.current
                              ?.querySelector(`[data-letter="${CSS.escape(l)}"]`)
                              ?.scrollIntoView({ block: 'start' })
                          }
                        >
                          {l}
                        </button>
                      ))}
                    </nav>
                  )}
                  {letters.map((l) => (
                    <section
                      key={l}
                      className="letter-group"
                      data-letter={l}
                      aria-label={l === '#' ? 'Other names' : l}
                    >
                      <h2>{l}</h2>
                      <div className="entries">
                        {rest
                          .filter((f) => letterOf(f.item.payload.title) === l)
                          .map((f) => row(f))}
                      </div>
                    </section>
                  ))}
                  {!order.length && (
                    <div className="line">
                      <p className="quiet grow">
                        {wanted ? 'Nobody here by that name.' : 'Nobody in this group.'}
                      </p>
                      <Action
                        onClick={() => {
                          setQuery('');
                          setGroup('');
                        }}
                      >
                        Show everyone
                      </Action>
                    </div>
                  )}
                  <details className="disclosure">
                    <summary>Contact files</summary>
                    <div className="line">
                      {model.canAdd && (
                        <Action onClick={() => show('bring')}>Bring in contacts</Action>
                      )}
                      <Action onClick={() => void saveCards()}>Save as contact file</Action>
                    </div>
                  </details>
                </div>
                {wide && friend && (
                  <section
                    className="leaf plain person-folio"
                    aria-label={friend.item.payload.title}
                  >
                    <div className="line one-row person-head">
                      <Portrait friend={friend} large />
                      <div className="grow person-title">
                        <h2 className="person-name">{friend.item.payload.title}</h2>
                        <div className="person-meta">
                          <span className="pill">{friend.item.payload.relationship}</span>
                          {on('warmth') &&
                            model.space.circle &&
                            friend.item.payload.oneIsEnough && (
                              <span className="pill shared">Shared rhythm</span>
                            )}
                          {on('warmth') && friend.now.resting && (
                            <span className="pill">Resting</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <Letter
                      key={friend.item.id}
                      model={model}
                      friend={friend}
                      editing={editing}
                      edit={edit}
                      close={() => choose(undefined)}
                    />
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {sheet === 'add' && (
        <Sheet stowable title="Add someone" close={() => show(undefined)}>
          <PersonForm
            model={model}
            done={(saved) => {
              show(undefined);
              if (saved && wide) visit(saved.id);
            }}
          />
        </Sheet>
      )}
      {sheet === 'bring' && (
        <Sheet title="Bring in contacts" close={() => show(undefined)}>
          <Bring model={model} done={() => show(undefined)} />
        </Sheet>
      )}
      {sheet === 'say' && (
        <Sheet
          stowable
          title={saying ? `You and ${saying.item.payload.title}` : 'Note a contact'}
          close={() => {
            show(undefined);
            setSaying(undefined);
          }}
        >
          <SayForm
            model={model}
            friend={saying}
            save={(who, words) => {
              if (!model.note(who, words)) return;
              show(undefined);
              setSaying(undefined);
            }}
          />
        </Sheet>
      )}
      {active && friend && (!wide || shown !== 'People') && (
        <Sheet stowable title={friend.item.payload.title} close={() => choose(undefined)}>
          <Letter
            key={friend.item.id}
            model={model}
            friend={friend}
            editing={editing}
            edit={edit}
            close={() => choose(undefined)}
          />
        </Sheet>
      )}
    </div>
  );
}
