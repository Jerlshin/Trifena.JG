import { useList } from '@core/connections/Spaces';
import { base, change, type Documents } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import { Heat } from '../../design-system/Heat';
import { Action, Problem, Skeleton } from '../../design-system/Primitives';
import { Ring } from '../../design-system/Ring';
import { days, personOn, type Standing, type Summary, scheduled, together } from './engine';
import type { Model } from './useHabits';

const page = 50;
/** The totals of each person over the last `n` days. One read for each day someone noted. */
async function lately(repo: Documents, root: string, people: string[], today: Day, n: number) {
  const all = await Promise.all(
    people.map(async (uid) => {
      const rows: Summary[] = [];
      let after = `${uid}_${add(today, -n)}`;
      for (;;) {
        const size = Math.min(page, n - rows.length);
        const found = await repo.page<Summary>(
          `${root}/summaries`,
          { actor: uid },
          after,
          size,
          300_000,
        );
        rows.push(...found);
        after = found.at(-1)?.id ?? after;
        if (found.length < size || rows.length >= n) return rows;
      }
    }),
  );
  return all.flat();
}
const words: Record<Standing, string> = {
  full: 'All of it',
  part: 'In part',
  rest: 'Resting',
  none: 'Nothing noted',
};

/** Those of a circle who can note something here. */
const taking = (people: Model['people']) =>
  people.filter(
    (m) => m.role !== 'viewer' && ['contribute', 'full_edit'].includes(m.scopes.habits ?? ''),
  );

/** Days a circle kept together. Whoever rests is drawn resting, and does not hold the day back. */
export function Together({ model }: { model: Model }) {
  const { repo, space, people, today, active } = model;
  const [n, reach] = useState(14);
  const [found, store] = useState<{ n: number; rows: Summary[] }>();
  const [failed, fail] = useState(false);
  const [tries, again] = useState(0);
  const actors = taking(people);
  const names = actors.map((a) => a.uid).join();
  const { root } = space;
  useEffect(() => {
    let live = true;
    fail(false);
    void lately(repo, root, names ? names.split(',') : [], today, n).then(
      (rows) => live && store({ n, rows }),
      () => live && fail(true),
    );
    return () => {
      live = false;
    };
    // `tries` asks once more after a failure.
  }, [repo, root, names, today, n, tries]);
  if (failed)
    return (
      <Problem retry={() => again(tries + 1)}>
        Shared history could not be read. What you noted yourself is safe.
      </Problem>
    );
  if (!found) return <Skeleton label="Opening shared history…" shape="widget" />;
  const { rows } = found;
  const uids = actors.map((a) => a.uid);
  const range = days(today, found.n);
  /** No habit of the circle was planned, so nobody could keep one. */
  const quiet = (d: Day) => !active.some((h) => scheduled(h.payload, d));
  const values = range.map((d) => {
    const noted = uids.some((uid) => personOn(rows, uid, d) !== 'none');
    return quiet(d) && !noted ? null : together(rows, uids, d);
  });
  const full = values.filter((v) => v === 1).length;
  const recent = range.slice(-14);
  const finding = full
    ? `${full} ${full === 1 ? 'day' : 'days'} together in the last ${found.n}.`
    : `No full day together in the last ${found.n} yet.`;
  return (
    <section className="chapter" aria-label="Together Days">
      <Tip about="habits.together" name="Together Days">
        <h2>Together Days</h2>
      </Tip>
      <p className="quiet">
        A day is full when everyone with something planned did it. Whoever rests is not waited for.
      </p>
      <p>{finding}</p>
      <div className="matrix-scroll">
        <table className="habit-people">
          <caption className="sr-only">Each person on each of the last fourteen days</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Person</span>
              </th>
              {recent.map((d) => (
                <th scope="col" key={d}>
                  <span className="sr-only">{format(d)}</span>
                  <span aria-hidden="true">{Number(d.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {actors.map((a) => (
              <tr key={a.uid}>
                <th scope="row">{a.uid === model.uid ? 'You' : a.label}</th>
                {recent.map((d) => {
                  const state = personOn(rows, a.uid, d);
                  const s = rows.find((r) => r.actor === a.uid && r.day === d);
                  const says = s?.total ? `${s.done} of ${s.total}` : words[state];
                  return (
                    <td key={d} title={`${format(d)}: ${says}`}>
                      <i aria-hidden="true" data-state={state} />
                      <span className="sr-only">{says}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="habit-us">
              <th scope="row">Together</th>
              {recent.map((d, i) => {
                const v = values[range.length - recent.length + i] ?? null;
                const says =
                  v === null
                    ? 'Resting'
                    : v === 1
                      ? 'Full day'
                      : v
                        ? 'Not all of us'
                        : 'Nothing noted';
                return (
                  <td key={d} title={`${format(d)}: ${says}`}>
                    <i
                      aria-hidden="true"
                      data-state={v === null ? 'rest' : v === 1 ? 'full' : v ? 'part' : 'none'}
                    />
                    <span className="sr-only">{says}</span>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      <ul className="habit-legend" aria-hidden="true">
        {(Object.keys(words) as Standing[]).map((state) => (
          <li key={state}>
            <i data-state={state} />
            {words[state]}
          </li>
        ))}
      </ul>
      {found.n > 14 && (
        <Heat
          group
          label="Together Days in a year"
          finding={finding}
          layout="weeks"
          range={range}
          values={values}
          say={(_, v) =>
            v === null ? 'Resting' : v === 1 ? 'Full day' : `${Math.round(v * 100)}% of us`
          }
        />
      )}
      {space.role === 'owner' && n === 14 && (
        <Action className="start" onClick={() => reach(365)}>
          Show a whole year
        </Action>
      )}
      {n !== found.n && (
        <p role="status" className="quiet">
          Reading the year…
        </p>
      )}
    </section>
  );
}

/** Today in someone's shared totals, with one cheer a day for them. */
export function Pulse({ model, root, title }: { model: Model; root: string; title: string }) {
  const { repo, today, uid } = model;
  const summaries = useList<Summary>(repo, `${root}/summaries`, { day: today }, 10);
  const cheers = useList<Summary>(repo, `${root}/cheers`, { day: today }, 10);
  const done = summaries.reduce((n, v) => n + v.done, 0);
  const total = summaries.reduce((n, v) => n + v.total, 0);
  const resting = !total && summaries.length > 0;
  const sent = cheers.some((c) => c.actor === uid);
  const got = cheers.filter((c) => c.actor !== uid).length;
  const circle = root.startsWith('circles/');
  const everyone = circle ? taking(model.people) : [];
  return (
    <div className="scope habit-pulse">
      {everyone.length > 0 ? (
        <ul>
          {everyone.map((a) => {
            const s = summaries.find((v) => v.actor === a.uid);
            return (
              <li key={a.uid}>
                <Ring size={52} value={s?.total ? s.done / s.total : 0} />
                <strong>{a.uid === uid ? 'You' : a.label}</strong>
                <small>{s?.total ? `${s.done} of ${s.total}` : s ? 'Resting' : 'Not yet'}</small>
              </li>
            );
          })}
        </ul>
      ) : (
        <Ring value={total ? done / total : 0} />
      )}
      <span className="grow">
        {title} · {total ? `${done} of ${total}` : resting ? 'Resting today' : 'Nothing noted yet'}
        {circle && got > 0 && ` · ${got} ${got === 1 ? 'cheer' : 'cheers'} today`}
      </span>
      <Action
        disabled={sent}
        onClick={() => {
          const cheer = { ...base(`${uid}_${today}`), day: today, actor: uid };
          void repo.post([change(`${root}/cheers`, cheer)]);
        }}
      >
        {sent ? 'Cheered' : 'Cheer'}
      </Action>
    </div>
  );
}
/** Cheers other people sent to this space today. */
export function Cheers({ model }: { model: Model }) {
  const { repo, space, today, uid } = model;
  const cheers = useList<Summary>(repo, `${space.root}/cheers`, { day: today }, 5);
  const got = cheers.filter((c) => c.actor !== uid).length;
  if (!got) return null;
  return (
    <p className="quiet">
      {got === 1 ? 'Someone cheered for you today.' : `${got} people cheered for you today.`}
    </p>
  );
}
