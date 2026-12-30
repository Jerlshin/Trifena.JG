import { permits } from '@core/connections/model';
import { useList, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { Empty } from '@core/ui/Surface';
import {
  addDaysLocalDate as addDays,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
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
    <div className="stack">
      <h2>{question}</h2>
      {custom && <span className="quiet">Asked by {name(custom.author)}</span>}
      {answered ? (
        <>
          {receipts.map((r) => (
            <div className="scope" key={r.id}>
              <span className="quiet">{name(r.author)}</span>
              <p className="whitespace-pre-wrap">
                {answers[r.author]?.body ?? 'Waiting for this answer to arrive…'}
              </p>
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
            void repo.write(answering(root, uid, day, question, text.trim())).catch(() => {
              fail('Your answer could not be saved. Check your connection and try again.');
            });
          }}
        >
          <p className="quiet">
            {others.length
              ? `${others.map((r) => name(r.author)).join(' and ')} already answered. Write yours to read it.`
              : 'Nobody sees an answer until they have written their own.'}
          </p>
          <textarea
            className="input"
            aria-label="Your answer"
            maxLength={4000}
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="action primary" disabled={!text.trim()}>
            Answer
          </button>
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
    <details>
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
        <button
          type="submit"
          className="action"
          disabled={!text.trim() || !isValidLocalDate(day) || day <= today}
        >
          Save question
        </button>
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
  return (
    <div className="page">
      <span className="eyebrow">
        {space.title} · {format(day)}
      </span>
      <h1>A question for us</h1>
      <section className="panel">
        <Question key={day} day={day} />
      </section>
      <div className="line">
        <button type="button" className="action" onClick={() => view(addDays(day, -1))}>
          Day before
        </button>
        {day < today && (
          <button type="button" className="action" onClick={() => view(today)}>
            Today
          </button>
        )}
      </div>
      {permits(context('journal').effectiveScope, 'contribute') && (
        <section className="panel">
          <Ask />
        </section>
      )}
      {past.length ? (
        <section className="panel">
          <div className="line">
            <h2 className="grow">Answered before</h2>
            <button
              type="button"
              className="action tonal"
              onClick={() => {
                const md = [
                  `# ${space.title} — Answered Questions Keepsake`,
                  '',
                  ...mine.map((a) => `## ${a.prompt} · ${a.question}\n\n${a.body}\n`),
                ].join('\n');
                const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `trifena-questions-${today}.md`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              Export keepsake (.md)
            </button>
          </div>
          {past.map((a) => (
            <button
              type="button"
              className="list-button rule"
              key={a.id}
              onClick={() => {
                if (isValidLocalDate(a.prompt)) view(a.prompt);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <span className="grow">{a.question}</span>
              <span className="quiet">
                {isValidLocalDate(a.prompt) &&
                  format(a.prompt, undefined, { month: 'short', day: 'numeric' })}
              </span>
            </button>
          ))}
        </section>
      ) : (
        <Empty>
          One question a day, for everyone here. Each answer stays closed until the reader has
          written their own.
        </Empty>
      )}
    </div>
  );
}
