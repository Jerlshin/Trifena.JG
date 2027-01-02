import { permits } from '@core/connections/model';
import { useList, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import type { TimelineEvent } from '@core/plugins/types';
import { Story } from '@core/river/Story';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate,
  formatLocalDate as format,
  getMonthKey,
  getTodayLocalDate,
  isValidLocalDate,
  localMidnightMillis,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { Mail, Printer } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Action, Heading, Problem, Skeleton } from '../../design-system/Primitives';
import { Empty, Tabs } from '../../design-system/Surface';

export interface JarReceipt extends BaseDocument {
  author: string;
  authorLabel: string;
  unlockAt: number;
  unlockDate: string;
}

export interface JarNote extends JarReceipt {
  body: string;
}

interface SyncAnswer extends BaseDocument {
  author: string;
  question: string;
  prompt: string;
  body: string;
}

interface SyncReceipt extends BaseDocument {
  author: string;
  question: string;
  prompt: string;
}

const STATE_OF_US_QUESTION = 'Monthly State of Us — Joyful, Heavy & One Wish';

const rituals = ['Appreciation Jar', 'State of Us', 'Together Chapter'] as const;
/** The three parts of one answer, with the words each is saved under. */
const parts = [
  {
    key: 'Joyful',
    ask: 'What felt joyful or grounding between us this month?',
    hint: 'Moments you want to remember…',
  },
  { key: 'Heavy', ask: 'What felt heavy or stretched?', hint: 'Honest and gentle…' },
  {
    key: 'Wish for next month',
    ask: 'One small wish for next month',
    hint: 'A walk, a date night, a calmer week…',
  },
] as const;
export function readParts(body: string) {
  const found: { key: string; text: string }[] = [];
  for (const block of body.split('\n\n')) {
    const part = parts.find((p) => block.startsWith(`${p.key}: `));
    const last = found.at(-1);
    if (part) found.push({ key: part.key, text: block.slice(part.key.length + 2) });
    else if (last) last.text += `\n\n${block}`;
    else found.push({ key: '', text: block });
  }
  return found;
}
function useNames() {
  const { people, profile } = useSpace();
  return (id: string, label = 'Former member') =>
    id === profile.uid ? 'You' : (people.find((p) => p.uid === id)?.label ?? label);
}

function Jar({ root }: { root: string }) {
  const { repo, profile } = useSpace();
  const { uid } = profile;
  const pushToast = useShellStore((s) => s.pushToast);
  const nameOf = useNames();
  const today = getTodayLocalDate(profile.timezone);
  const [body, write] = useState('');
  const [day, choose] = useState<string>(() => {
    const end = `${today.slice(0, 4)}-12-31`;
    return end > today ? end : `${Number(today.slice(0, 4)) + 1}-12-31`;
  });
  const [error, fail] = useState('');
  const [earlier, more] = useState<JarReceipt[]>([]);
  const [opened, open] = useState<Record<string, JarNote>>({});
  // A receipt says who and when, never what, so everyone can count the sealed notes.
  const latest = useList<JarReceipt>(repo, `${root}/jarReceipts`);
  const receipts = [...latest, ...earlier.filter((e) => !latest.some((l) => l.id === e.id))];
  const now = Date.now();
  const readable = receipts
    .filter((r) => (r.author === uid || r.unlockAt <= now) && !opened[r.id])
    .map((r) => r.id)
    .join(' ');
  // The server refuses the rest until their day comes, whatever this page asks for.
  useEffect(() => {
    if (!readable) return;
    let live = true;
    void Promise.all(
      readable
        .split(' ')
        .map((id) => repo.read<JarNote>(`${root}/jarNotes/${id}`).catch(() => null)),
    ).then((rows) => {
      if (live)
        open((o) => ({
          ...o,
          ...Object.fromEntries(rows.filter((r) => r !== null).map((r) => [r.id, r])),
        }));
    });
    return () => {
      live = false;
    };
    // `latest` changes when the server confirms a note, which is when it can first be read.
  }, [readable, latest, repo, root]);
  const [unsealed, sealed] = [
    receipts.filter((r) => r.unlockAt <= now).sort((a, b) => b.unlockAt - a.unlockAt),
    receipts.filter((r) => r.unlockAt > now).sort((a, b) => a.unlockAt - b.unlockAt),
  ];
  const ready = isValidLocalDate(day) && day > today;
  async function drop(e: FormEvent) {
    e.preventDefault();
    if (!body.trim() || !isValidLocalDate(day) || day <= today) return;
    fail('');
    const receipt: JarReceipt = {
      ...base(),
      author: uid,
      authorLabel: profile.displayName,
      unlockAt: localMidnightMillis(day, profile.timezone),
      unlockDate: day,
    };
    const note: JarNote = { ...receipt, body: body.trim() };
    try {
      await repo.write([change(`${root}/jarReceipts`, receipt), change(`${root}/jarNotes`, note)]);
      write('');
      pushToast({ message: `Sealed until ${format(day)}`, tone: 'positive' });
    } catch {
      fail('Your note is still here, but it could not be sealed. Check your connection.');
    }
  }
  const when = (r: JarReceipt) =>
    isValidLocalDate(r.unlockDate) ? format(r.unlockDate) : r.unlockDate;
  return (
    <div className="spread">
      <div className="stack">
        {unsealed.length > 0 && (
          <section className="chapter">
            <h2>Opened</h2>
            {unsealed.map((r) => (
              <blockquote key={r.id} className="keepsake">
                <p>{opened[r.id]?.body ?? 'Opening…'}</p>
                <footer>
                  {nameOf(r.author, r.authorLabel)}, opened {when(r)}
                </footer>
              </blockquote>
            ))}
          </section>
        )}
        <section className="chapter">
          <h2>{sealed.length ? `${sealed.length} still sealed` : 'Nothing sealed yet'}</h2>
          {sealed.length ? (
            <div className="entries">
              {sealed.map((r) => (
                <div key={r.id} className="entry">
                  <Mail size={24} className="sealed-mark" aria-hidden="true" />
                  <div className="entry-name">
                    <strong>
                      {r.author === uid
                        ? (opened[r.id]?.body ?? 'Your note')
                        : `From ${nameOf(r.author, r.authorLabel)}`}
                    </strong>
                    <small>
                      {r.author === uid ? 'From you, opens' : 'Opens'} {when(r)}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="quiet">
              A few words now, read together on a day you choose. New Year’s Eve is a good one.
            </p>
          )}
        </section>
        {receipts.length > 0 && receipts.length % 50 === 0 && (
          <Action
            className="start"
            onClick={() =>
              void repo
                .page<JarReceipt>(
                  `${root}/jarReceipts`,
                  {},
                  receipts
                    .map((r) => r.id)
                    .sort()
                    .at(-1),
                  50,
                )
                .then((next) => more([...earlier, ...next]))
                .catch(() => fail('The rest of the jar could not be loaded.'))
            }
          >
            Show more of the jar
          </Action>
        )}
      </div>
      <form className="envelope" onSubmit={(e) => void drop(e)}>
        <Tip about="rituals.jar" name="the Appreciation Jar">
          <h2>Seal a note</h2>
        </Tip>
        <label className="field">
          One thing you appreciated today
          <textarea
            required
            rows={4}
            maxLength={500}
            placeholder="Thank you for making tea before the morning commute…"
            value={body}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <label className="field">
          Opening day
          <input
            type="date"
            min={addDaysLocalDate(today, 1)}
            value={day}
            onChange={(e) => choose(e.target.value)}
          />
        </label>
        {!ready && <p className="quiet">Choose a day after today.</p>}
        <p className="quiet">Nobody else can read it before then, and it cannot be changed.</p>
        {error && <Problem>{error}</Problem>}
        <Action type="submit" tone="primary" disabled={!body.trim() || !ready}>
          Drop in jar
        </Action>
      </form>
    </div>
  );
}

function StateOfUs({ root }: { root: string }) {
  const { repo, profile, people, context } = useSpace();
  const { uid } = profile;
  const nameOf = useNames();
  const today = getTodayLocalDate(profile.timezone);
  const month = `m_${getMonthKey(today)}`;
  const receipts = useList<SyncReceipt>(repo, `${root}/receipts`, { prompt: month });
  const [draft, write] = useState<Record<string, string>>({});
  const [answers, reveal] = useState<Record<string, SyncAnswer>>({});
  const [error, fail] = useState('');
  const answered = receipts.some((r) => r.author === uid);
  const ids = receipts
    .filter((r) => !answers[r.author])
    .map((r) => r.id)
    .sort()
    .join(' ');
  // Asked for only after this person has written their own. The server insists on the same order.
  useEffect(() => {
    if (!answered || !ids) return;
    let live = true;
    void Promise.all(
      ids.split(' ').map((id) => repo.read<SyncAnswer>(`${root}/answers/${id}`).catch(() => null)),
    ).then((rows) => {
      if (live)
        reveal((old) => ({
          ...old,
          ...Object.fromEntries(rows.filter((r) => r !== null).map((r) => [r.author, r])),
        }));
    });
    return () => {
      live = false;
    };
    // Their answer opens once the server has this one, and a new set of receipts says that it has.
  }, [answered, ids, receipts, repo, root]);
  const missing = people.filter((p) => p.active && !receipts.some((r) => r.author === p.uid));
  const others = receipts.filter((r) => r.author !== uid);
  const list = (names: string[]) => new Intl.ListFormat(undefined).format(names);
  const title = format(today, undefined, { month: 'long', year: 'numeric' });
  if (answered)
    return (
      <div className="stack">
        <Tip about="rituals.state" name="the State of Us">
          <h2 className="lead">{title}</h2>
        </Tip>
        <div className="answers">
          {receipts.map((r) => (
            <article key={r.id} className="leaf plain letter-folio">
              <h3 className="eyebrow">{nameOf(r.author)}</h3>
              {answers[r.author] ? (
                readParts(answers[r.author]?.body ?? '').map((p) => (
                  <div key={p.key}>
                    {p.key && <h4 className="quiet">{p.key}</h4>}
                    <p className="memory record-text">{p.text}</p>
                  </div>
                ))
              ) : (
                <p className="quiet">Waiting for this answer to arrive…</p>
              )}
            </article>
          ))}
        </div>
        {missing.length > 0 && (
          <p className="quiet" role="status">
            Your answer is in. Still to write: {list(missing.map((p) => nameOf(p.uid)))}. They read
            yours once they have written theirs.
          </p>
        )}
      </div>
    );
  if (!permits(context('journal').effectiveScope, 'contribute'))
    return (
      <Empty motif="swans">
        <h2>Read-only circle access.</h2>
        <p>
          Your access to this circle lets you look, so this month’s questions are not open to you.
        </p>
      </Empty>
    );
  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = parts
      .filter((p) => draft[p.key]?.trim())
      .map((p) => `${p.key}: ${draft[p.key]?.trim()}`)
      .join('\n\n');
    if (!body) return;
    fail('');
    const receipt: SyncReceipt = {
      ...base(`${month}_${uid}`),
      author: uid,
      question: STATE_OF_US_QUESTION,
      prompt: month,
    };
    try {
      await repo.write([
        change(`${root}/receipts`, receipt),
        change(`${root}/answers`, { ...receipt, body }),
      ]);
    } catch {
      fail('Your words are still here, but they could not be saved. Check your connection.');
    }
  }
  return (
    <form className="stack" onSubmit={(e) => void submit(e)}>
      <Tip about="rituals.state" name="the State of Us">
        <h2 className="lead">{title}</h2>
      </Tip>
      <p className="quiet">
        {others.length
          ? `${list(others.map((r) => nameOf(r.author)))} already answered. Write yours to read it.`
          : 'Everyone writes on their own first. Answers open once you have written yours.'}
      </p>
      <ol className="prompts">
        {parts.map((p, i) => (
          <li key={p.key}>
            <span aria-hidden="true">{i + 1}</span>
            <label>
              {p.ask}
              <textarea
                rows={3}
                maxLength={1200}
                placeholder={p.hint}
                value={draft[p.key] ?? ''}
                onChange={(e) => write({ ...draft, [p.key]: e.target.value })}
              />
            </label>
          </li>
        ))}
      </ol>
      {error && <Problem>{error}</Problem>}
      <Action
        type="submit"
        tone="primary"
        className="start"
        disabled={!parts.some((p) => draft[p.key]?.trim())}
      >
        Seal mine and read the rest
      </Action>
    </form>
  );
}

function Together() {
  const { space, profile, registry, configs, context } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const from = addDaysLocalDate(today, -30);
  const [events, set] = useState<TimelineEvent[]>();
  useEffect(() => {
    let live = true;
    void Promise.all(
      registry
        .getEnabledManifests(configs)
        .map(
          (m) =>
            m.timelineProvider
              ?.projectTimeline(context(m.id), { startDate: from, endDate: today })
              .catch(() => []) ?? [],
        ),
    ).then((groups) => {
      if (live) set(groups.flat());
    });
    return () => {
      live = false;
    };
  }, [from, today, registry, configs, context]);
  if (!events) return <Skeleton label="Gathering the month…" shape="reading" />;
  if (!events.length)
    return (
      <Empty motif="swans">
        <h2>A chapter waiting to be written.</h2>
        <p>What you share in this circle gathers here, thirty days at a time.</p>
      </Empty>
    );
  return (
    <Story title={`Thirty days in ${space.title}`} from={from} to={today} events={events}>
      <Action tone="tonal" onClick={() => window.print()}>
        <Printer size={15} aria-hidden="true" /> Print chapter
      </Action>
      <Tip about="rituals.chapter" name="this chapter" />
    </Story>
  );
}

export default function Rituals() {
  const { space, members, select } = useSpace();
  const [tab, view] = useState<(typeof rituals)[number]>('Appreciation Jar');

  useRoomVerbs(
    space.circle
      ? [
          ['Give thanks', () => view('Appreciation Jar')],
          ['State of Us', () => view('State of Us')],
          ['Our chapter', () => view('Together Chapter')],
        ]
      : [],
  );
  if (!space.circle)
    return (
      <div className="page broad showcase">
        <Heading
          room="rituals"
          title="Shared Rituals"
          kicker="For the people you share a circle with"
          tip={<Tip about="rituals.room" name="Shared Rituals" />}
        />
        <div className="page-stock">
          <p className="lead">
            A jar of sealed thanks, a monthly check-in where nobody goes first, and a chapter of
            your days together.
          </p>
          {members.length ? (
            <div className="entries">
              {members.map((m) => (
                <div key={m.id} className="entry">
                  <div className="entry-name">
                    <strong>{m.name}</strong>
                    <small>{m.role}</small>
                  </div>
                  <Action tone="primary" onClick={() => select(`circles/${m.circle}`)}>
                    Enter {m.name}
                  </Action>
                </div>
              ))}
            </div>
          ) : (
            <Empty motif="swans">
              <h2>Rituals open inside a circle.</h2>
              <p>Start or join a circle in Connections, and its rituals open here.</p>
            </Empty>
          )}
        </div>
      </div>
    );
  return (
    <div className="page broad showcase rituals-page">
      <Heading
        room="rituals"
        title="Shared Rituals"
        kicker={space.title}
        tip={<Tip about="rituals.room" name="Shared Rituals" />}
      />
      <div className="page-stock">
        <Tabs values={rituals} value={tab} set={view} />
        {tab === 'Appreciation Jar' ? (
          <Jar key={space.root} root={space.root} />
        ) : tab === 'State of Us' ? (
          <StateOfUs key={space.root} root={space.root} />
        ) : (
          <Together key={space.root} />
        )}
      </div>
    </div>
  );
}
