import { download } from '@core/backup/download';
import { permits } from '@core/connections/model';
import { useList, useSpace } from '@core/connections/Spaces';
import { base, change, collect } from '@core/data/documents';
import { useRows } from '@core/data/useRows';
import { Tip } from '@core/guide/Tip';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as addDays,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import { Action, Heading, Problem } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import { type Answer, answerId, answering, type Prompt, questionFor, type Receipt } from './engine';

/** Answers stay hidden by the server, not by this page, until the reader has written their own. */
export function Question({ day }: { day: LocalDateString }) {
  const { repo, space, people, profile, context } = useSpace();
  const uid = profile.uid;
  const { root } = space;
  const receipts = useList<Receipt>(repo, `${root}/receipts`, { prompt: day }, 30);
  const custom = useList<Prompt>(repo, `${root}/prompts`, { id: day }, 1)[0];
  const [text, set] = useState('');
  const [error, fail] = useState('');
  const [sending, send] = useState(false);
  const [answers, reveal] = useState<Record<string, Answer>>({});
  const answered = receipts.some((r) => r.author === uid);
  const writers = receipts
    .map((r) => r.author)
    .sort()
    .join(' ');
  const question = receipts[0]?.question ?? custom?.question ?? questionFor(root, day);
  const name = (id: string) =>
    id === uid ? 'You' : (people.find((p) => p.uid === id)?.label ?? 'Former member');
  useEffect(() => {
    if (!answered) return;
    let live = true;
    void Promise.all(
      writers
        .split(' ')
        .map((id) => repo.read<Answer>(`${root}/answers/${answerId(day, id)}`).catch(() => null)),
    ).then((rows) => {
      if (live)
        reveal(Object.fromEntries(rows.filter((r) => r !== null).map((r) => [r.author, r])));
    });
    return () => {
      live = false;
    };
  }, [answered, writers, repo, root, day]);
  const others = receipts.filter((r) => r.author !== uid);
  const can = permits(context('journal').effectiveScope, 'contribute');
  return (
    <div className="stack question">
      <h2>{question}</h2>
      {custom && <p className="quiet">Asked by {name(custom.author)}</p>}
      {answered ? (
        <>
          <div className="voices">
            {receipts.map((r) => (
              <div className="voice" key={r.id} data-here={!!answers[r.author]}>
                <strong>{name(r.author)}</strong>
                <p className="pre" dir="auto">
                  {answers[r.author]?.body ?? 'Waiting for this answer to arrive…'}
                </p>
              </div>
            ))}
          </div>
          {others.length === 0 && (
            <p className="quiet">
              Your answer is in. The others see it once they have written theirs.
            </p>
          )}
        </>
      ) : can ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            fail('');
            send(true);
            // The others’ answers open only once the server has this one, so this waits for it.
            void repo
              .write(answering(root, uid, day, question, text.trim()))
              .catch(() => {
                fail('Your answer could not be saved. Check your connection and try again.');
              })
              .finally(() => send(false));
          }}
        >
          <div className="folded-line">
            {others.length > 0 && (
              <div className="folded-answers" aria-hidden="true">
                {others.map((r) => (
                  <i key={r.id} />
                ))}
              </div>
            )}
            <p className="quiet">
              {others.length
                ? `${others.map((r) => name(r.author)).join(' and ')} already answered. Write yours to read it.`
                : 'Nobody sees an answer until they have written their own.'}
            </p>
          </div>
          <textarea
            className="paper"
            aria-label="Your answer"
            maxLength={4000}
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          {error && <Problem>{error}</Problem>}
          <Action type="submit" tone="primary" className="start" disabled={!text.trim() || sending}>
            {sending ? 'Sending…' : 'Answer'}
          </Action>
        </form>
      ) : (
        <p className="quiet">Answering needs contribute access to this circle’s questions.</p>
      )}
    </div>
  );
}
function Ask() {
  const { repo, space, profile } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const [text, set] = useState('');
  const [day, on] = useState<string>(addDays(today, 1));
  const [message, say] = useState('');
  async function submit() {
    if (!isValidLocalDate(day)) return;
    const prompt: Prompt = { ...base(day), author: profile.uid, question: text.trim() };
    try {
      if (await repo.read(`${space.root}/prompts/${day}`)) {
        say('That day already has a question. Choose another day.');
        return;
      }
      await repo.write([change(`${space.root}/prompts`, prompt)]);
      set('');
      say(`Your question will open on ${format(day)}.`);
    } catch {
      say('Your question could not be saved. Check your connection and try again.');
    }
  }
  return (
    <details className="disclosure">
      <summary>Ask your own question</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          Question
          <input maxLength={240} value={text} onChange={(e) => set(e.target.value)} />
        </label>
        <label className="field">
          For
          <input
            type="date"
            min={addDays(today, 1)}
            max={addDays(today, 60)}
            value={day}
            onChange={(e) => on(e.target.value)}
          />
        </label>
        <Action
          type="submit"
          tone="tonal"
          disabled={!text.trim() || !isValidLocalDate(day) || day <= today}
        >
          Save question
        </Action>
        <p className="quiet" role="status">
          {message}
        </p>
      </form>
    </details>
  );
}
const span = 50;
/**
 * One's own answers, newest first. The store sorts by day from the oldest on, so they are asked for
 * in stretches of fifty days, backwards. One question a day means a stretch is never cut off.
 */
function useEarlier(today: LocalDateString) {
  const { repo, space, profile } = useSpace();
  const path = `${space.root}/answers`;
  const { uid } = profile;
  const near = addDays(today, -span);
  const mine = { author: uid };
  const { rows: latest = [], settled } = useRows<Answer>(repo, path, mine, span, near);
  const [from, reachTo] = useState(near);
  const [older, add] = useState<Answer[]>([]);
  const [first, found] = useState<string>();
  const [busy, work] = useState(false);
  useEffect(() => {
    let live = true;
    void repo.page<Answer>(path, { author: uid }, undefined, 1).then(
      ([oldest]) => live && found(oldest?.prompt ?? ''),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [repo, path, uid]);
  async function back() {
    work(true);
    try {
      let to = from;
      for (;;) {
        const start = addDays(to, -span);
        const rows = await repo.page<Answer>(path, mine, start, span);
        const news = rows.filter((r) => r.prompt < to);
        to = start;
        if (news.length) add((known) => [...known, ...news]);
        if (news.length || !first || first >= to) break;
      }
      reachTo(to);
    } catch {
      useShellStore.getState().pushToast({
        message: 'Earlier answers need a connection.',
        tone: 'warning',
      });
    } finally {
      work(false);
    }
  }
  const all = new Map([...older, ...latest].map((a) => [a.id, a]));
  const earlier = [...all.values()].sort((a, b) => b.prompt.localeCompare(a.prompt));
  return { earlier, more: !!first && first < from && settled, reach: { busy, back } };
}
export default function Questions() {
  const { repo, space, profile, context } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const [day, view] = useState(today);
  const { earlier, more, reach } = useEarlier(today);
  const past = earlier.filter((a) => a.prompt !== day && isValidLocalDate(a.prompt));
  /** Every answer there is, also those further back than the list shows. */
  async function keepsake() {
    const all = await collect<Answer>(repo, `${space.root}/answers`, { author: profile.uid }).catch(
      () => undefined,
    );
    if (!all) {
      useShellStore.getState().pushToast({
        message: 'Connect once to gather all your answers.',
        tone: 'warning',
      });
      return;
    }
    const md = [
      `# ${space.title}: answered questions`,
      '',
      ...all.map((a) => `## ${a.prompt} · ${a.question}\n\n${a.body}\n`),
    ].join('\n');
    download(`trifena-questions-${today}.md`, md, 'text/markdown;charset=utf-8');
  }
  return (
    <div className="page showcase journal-questions">
      <Heading
        room="journal"
        title="A question for us"
        kicker={`${space.title} · ${format(day)}`}
        tip={<Tip about="journal.question" name="the question for us" />}
      />
      <div className="page-stock">
        <section className="leaf shared" aria-label="Question of the day">
          <Question key={day} day={day} />
        </section>
        <div className="filters">
          <Action onClick={() => view(addDays(day, -1))}>Day before</Action>
          {day < today && <Action onClick={() => view(today)}>Today</Action>}
        </div>
        {permits(context('journal').effectiveScope, 'contribute') && <Ask />}
        {past.length || more ? (
          <section className="chapter">
            <div className="chapter-line">
              <h2>Answered before</h2>
              <Action onClick={() => void keepsake()}>Export keepsake (.md)</Action>
            </div>
            <div className="entries">
              {past.map((a) => (
                <div className="entry" key={a.id}>
                  <button
                    type="button"
                    className="entry-name"
                    onClick={() => {
                      if (isValidLocalDate(a.prompt)) view(a.prompt);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    <strong>{a.question}</strong>
                    <small>{isValidLocalDate(a.prompt) && format(a.prompt)}</small>
                  </button>
                </div>
              ))}
            </div>
            {more && (
              <Action disabled={reach.busy} onClick={() => void reach.back()}>
                {reach.busy ? 'Looking further back…' : 'Load earlier'}
              </Action>
            )}
          </section>
        ) : (
          <Empty motif="lantern">
            <h2>One shared question each day.</h2>
            <p>
              Each answer stays closed until the reader has written their own, so both voices arrive
              together.
            </p>
          </Empty>
        )}
      </div>
    </div>
  );
}
