import { permits } from '@core/connections/model';
import { useList, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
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
          {receipts.map((r) => (
            <div className="remark memory" key={r.id}>
              <strong>{name(r.author)}</strong>
              {answers[r.author]?.body ?? 'Waiting for this answer to arrive…'}
            </div>
          ))}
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
          <p className="quiet">
            {others.length
              ? `${others.map((r) => name(r.author)).join(' and ')} already answered. Write yours to read it.`
              : 'Nobody sees an answer until they have written their own.'}
          </p>
          <textarea
            className="paper"
            aria-label="Your answer"
            maxLength={4000}
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          {error && <Problem>{error}</Problem>}
          <Action type="submit" tone="primary" disabled={!text.trim() || sending}>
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
export default function Questions() {
  const { repo, space, profile, context } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const [day, view] = useState(today);
  const mine = useList<Answer>(repo, `${space.root}/answers`, { author: profile.uid }, 50);
  const past = mine
    .filter((a) => a.prompt !== day && isValidLocalDate(a.prompt))
    .sort((a, b) => b.prompt.localeCompare(a.prompt));
  function keepsake() {
    const md = [
      `# ${space.title}: answered questions`,
      '',
      ...mine.map((a) => `## ${a.prompt} · ${a.question}\n\n${a.body}\n`),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `trifena-questions-${today}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="page showcase journal-questions">
      <Heading title="A question for us" kicker={`${space.title} · ${format(day)}`} />
      <div className="page-stock">
        <section className="leaf shared" aria-label="Question of the day">
          <Question key={day} day={day} />
        </section>
        <div className="filters">
          <Action onClick={() => view(addDays(day, -1))}>Day before</Action>
          {day < today && <Action onClick={() => view(today)}>Today</Action>}
        </div>
        {permits(context('journal').effectiveScope, 'contribute') && <Ask />}
        {past.length ? (
          <section className="chapter">
            <div className="chapter-line">
              <h2>Answered before</h2>
              <Action onClick={keepsake}>Export keepsake (.md)</Action>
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
          </section>
        ) : (
          <Empty motif="quill">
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
