import { permits } from '@core/connections/model';
import { base, change } from '@core/data/documents';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { Gift, Lock, Sparkles } from 'lucide-react';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import {
  type Claim,
  claimLabel,
  type Row,
  recipientOf,
  revealTime,
  soonestReveal,
  standing,
  suggestedReveal,
} from './engine';
import type { Model } from './model';
import { Outside } from './Recipe';

export type StoredClaim = Claim & BaseDocument;
/** `undefined` while nobody has asked, `null` when it is free as far as this person may know. */
type Answers = Record<string, StoredClaim | null>;
const long = (day: Day) => format(day, undefined, { dateStyle: 'long' });

/**
 * Who takes care of what, for those who may know. It is asked once for each wish and kept while the
 * room is open. The server refuses the question for a wish without a claim, so a refusal means free.
 */
export function useClaims({ repo, space, uid, profile, today }: Model) {
  const [known, tell] = useState<Answers>({});
  const asked = useRef(new Set<string>());
  const { circle } = space;
  const path = `circles/${circle}/wishlistClaims`;
  const read = useCallback(
    (id: string, maxAge?: number) =>
      repo.read<StoredClaim>(`${path}/${id}`, maxAge).catch(() => null),
    [repo, path],
  );
  const ask = useCallback(
    (wishes: readonly Row[]) => {
      if (!circle) return;
      for (const wish of wishes) {
        const key = `${circle} ${wish.id}`;
        if (asked.current.has(key) || standing(wish, uid, today) === 'secret') continue;
        asked.current.add(key);
        const own = recipientOf(wish) === uid;
        void read(wish.id).then((claim) => {
          // The server keeps this back until its day. A copy on this device has to wait as well.
          const early = own && !!claim && claim.revealAt > Date.now();
          tell((all) => ({ ...all, [wish.id]: early ? null : claim }));
        });
      }
    },
    [circle, uid, today, read],
  );
  return {
    known,
    ask,
    /** Answers with what the server says afterwards, which is the only thing that counts. */
    async take(wish: Row, day: Day): Promise<'yours' | 'taken' | 'waiting' | 'refused'> {
      const claim: StoredClaim = {
        ...base(wish.id),
        itemId: wish.id,
        recipientUid: recipientOf(wish),
        author: uid,
        claimerLabel: claimLabel(profile.displayName),
        revealAt: revealTime(day, profile.timezone, Date.now()),
      };
      const from = performance.now();
      try {
        await repo.write([change(path, claim)]);
      } catch {
        const there = await read(wish.id, 0);
        tell((all) => ({ ...all, [wish.id]: there }));
        return there ? (there.author === uid ? 'yours' : 'taken') : 'refused';
      }
      // A slow connection lets go of the page after eight seconds without having heard anything.
      if (!navigator.onLine || performance.now() - from > 7500) return 'waiting';
      tell((all) => ({ ...all, [wish.id]: claim }));
      return 'yours';
    },
    async release(wish: Row) {
      try {
        await repo.remove([`${path}/${wish.id}`]);
        tell((all) => ({ ...all, [wish.id]: null }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
export type Claims = ReturnType<typeof useClaims>;

const away = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
const whomOf = (wish: Row) => wish.payload.for ?? recipientOf(wish);
export function Wishes({
  model,
  claims,
  open,
}: {
  model: Model;
  claims: Claims;
  open: (id: string) => void;
}) {
  const { wishes, uid, people, today } = model;
  const { circle } = model.space;
  if (!wishes.length)
    return (
      <Empty motif="wheat">
        <h2>What would bring some joy?</h2>
        <p>
          Keep wishes for yourself, for a child or for the house. In a circle others can take care
          of one in secret.
        </p>
      </Empty>
    );
  const names = [...new Set(wishes.map((w) => whomOf(w)))].sort(
    (a, b) => Number(b === uid) - Number(a === uid) || a.localeCompare(b),
  );
  const title = (who: string) => {
    if (who === uid) return 'Your wishes';
    const member = people.find((p) => p.uid === who)?.label;
    const free = wishes.some((w) => w.payload.for === who);
    return `For ${free ? who : (member ?? 'a former member')}`;
  };
  return (
    <div className="room-list wish-groups">
      {!circle && (
        <p className="quiet">Share a wish in a circle, and others can take care of it in secret.</p>
      )}
      {names.map((who) => (
        <section key={who} className="dated room">
          <h2 dir="auto">{title(who)}</h2>
          <div className="dated-body">
            {wishes
              .filter((w) => whomOf(w) === who)
              .sort(
                (a, b) =>
                  (a.payload.revealAt || '9').localeCompare(b.payload.revealAt || '9') ||
                  a.payload.title.localeCompare(b.payload.title),
              )
              .map((wish) => {
                const p = wish.payload;
                const day = p.revealAt && isValidLocalDate(p.revealAt) ? p.revealAt : undefined;
                const near = day ? diff(today, day) : -1;
                return (
                  <div key={wish.id} className="entry">
                    <button type="button" className="entry-name" onClick={() => open(wish.id)}>
                      <strong dir="auto">{p.title}</strong>
                      <small>
                        {[
                          p.priceHint,
                          p.size,
                          day &&
                            (near < 0 || near > 60 ? long(day) : `${format(day)}, ${away(near)}`),
                          p.body,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </button>
                    {circle && standing(wish, uid, today) === 'giver' && claims.known[wish.id] && (
                      <span className="wish-badge" data-own={claims.known[wish.id]?.author === uid}>
                        {claims.known[wish.id]?.author === uid ? (
                          <Gift size={14} aria-hidden="true" />
                        ) : (
                          <Lock size={14} aria-hidden="true" />
                        )}
                        {claims.known[wish.id]?.author === uid
                          ? 'You take care of this'
                          : 'Someone is taking care of this'}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function WishView({
  model,
  claims,
  wish,
  children,
}: {
  model: Model;
  claims: Claims;
  wish: Row;
  children: ReactNode;
}) {
  const p = wish.payload;
  const day = p.revealAt && isValidLocalDate(p.revealAt) ? p.revealAt : undefined;
  const person = recipientOf(wish);
  const whom = p.for ?? model.people.find((m) => m.uid === person)?.label;
  return (
    <>
      <dl className="facts">
        {whom && (
          <>
            <dt>For</dt>
            <dd dir="auto">{person === model.uid && !p.for ? 'You' : whom}</dd>
          </>
        )}
        {p.priceHint && (
          <>
            <dt>Price</dt>
            <dd>{p.priceHint}</dd>
          </>
        )}
        {p.size && (
          <>
            <dt>Size or colour</dt>
            <dd dir="auto">{p.size}</dd>
          </>
        )}
        {day && (
          <>
            <dt>Its day</dt>
            <dd>{long(day)}</dd>
          </>
        )}
      </dl>
      {p.body && (
        <p className="record-text" dir="auto">
          {p.body}
        </p>
      )}
      <Outside url={p.url} />
      {model.space.circle && <Secret model={model} claims={claims} wish={wish} />}
      {children}
    </>
  );
}
/** What this person may know, and what they may do about it. */
function Secret({ model, claims, wish }: { model: Model; claims: Claims; wish: Row }) {
  const { uid, today, people, scope } = model;
  const stand = standing(wish, uid, today);
  const online = useShellStore((s) => s.isOnline);
  const [choosing, choose] = useState(false);
  const [busy, wait] = useState(false);
  const [problem, fail] = useState('');
  const claim = claims.known[wish.id];
  const may = permits(scope, 'contribute');
  if (stand === 'secret')
    return (
      <section className="wish-envelope" data-seal="secret" aria-label="Secret wish">
        <div className="wish-envelope-head">
          <span className="wax-seal" aria-hidden="true">
            <Lock size={18} />
          </span>
          <p className="quiet grow">
            Others in this circle can take care of a wish in secret. Whether they do is not shown to
            you here.
          </p>
        </div>
      </section>
    );
  if (stand === 'opens')
    return (
      <section
        className="wish-envelope"
        data-seal={claim ? 'opened' : 'opens'}
        aria-label="Secret wish"
      >
        <div className="wish-envelope-head">
          <span className="wax-seal" aria-hidden="true">
            {claim ? <Sparkles size={18} /> : <Lock size={18} />}
          </span>
          <p className={claim ? 'grow' : 'quiet grow'}>
            {claim
              ? `${claim.claimerLabel} took care of this.`
              : 'If someone took care of this, their name appears here on the day they chose.'}
          </p>
        </div>
      </section>
    );
  const own = claim?.author === uid;
  const gone = claim && !people.some((m) => m.uid === claim.author);
  const resting = !online
    ? 'This needs a connection, so that two people never buy the same thing. It works again as soon as you are online.'
    : '';
  async function release() {
    wait(true);
    fail('');
    const done = await claims.release(wish);
    wait(false);
    if (!done) fail('This was not taken back. Please try again in a moment.');
  }
  const seal = claim === undefined ? 'secret' : claim ? (own ? 'yours' : 'taken') : 'free';
  if (claim === null && !may && !resting && !problem) return null;
  return (
    <section className="wish-envelope" data-seal={seal} aria-label="Taking care of it">
      {claim === undefined ? (
        <div className="wish-envelope-head">
          <span className="wax-seal" aria-hidden="true">
            <Lock size={18} />
          </span>
          <p className="quiet grow">Looking whether someone takes care of this…</p>
        </div>
      ) : claim ? (
        <div className="wish-envelope-head">
          <span className="wax-seal" aria-hidden="true">
            {own ? <Gift size={18} /> : <Lock size={18} />}
          </span>
          <p className="grow">
            {own
              ? `You are taking care of this. It stays secret until ${format(dayOf(claim.revealAt, model), undefined, { dateStyle: 'long' })}.`
              : gone
                ? 'Someone who has left this circle was taking care of this.'
                : `${claim.claimerLabel} is taking care of this.`}
          </p>
          {may && (own || gone) && (
            <Action disabled={busy || !online} onClick={() => void release()}>
              {busy ? 'Asking the server…' : own ? 'Take it back' : 'Set it free'}
            </Action>
          )}
        </div>
      ) : (
        may && (
          <div className="wish-envelope-head">
            <span className="wax-seal" aria-hidden="true">
              <Gift size={18} />
            </span>
            <Action
              tone="tonal"
              className="start"
              disabled={!online}
              aria-describedby={resting ? 'claim-resting' : undefined}
              onClick={() => choose(true)}
            >
              Take care of this
            </Action>
          </div>
        )
      )}
      {resting && (
        <p className="quiet" id="claim-resting">
          {resting}
        </p>
      )}
      {problem && <Problem>{problem}</Problem>}
      {choosing && (
        <ClaimSheet
          model={model}
          claims={claims}
          wish={wish}
          close={(why) => {
            choose(false);
            fail(why ?? '');
          }}
        />
      )}
    </section>
  );
}
const dayOf = (ms: number, { profile }: Model) => {
  const text = new Intl.DateTimeFormat('en-CA', {
    timeZone: profile.timezone,
    dateStyle: 'short',
  }).format(new Date(ms));
  return isValidLocalDate(text) ? text : ('1970-01-01' as const);
};
function ClaimSheet({
  model,
  claims,
  wish,
  close,
}: {
  model: Model;
  claims: Claims;
  wish: Row;
  close: (problem?: string) => void;
}) {
  const { today } = model;
  const [day, set] = useState<string>(suggestedReveal(wish, today));
  const [busy, wait] = useState(false);
  const soonest = soonestReveal(today);
  const ok = isValidLocalDate(day) && day >= soonest && day <= add(today, 3650);
  async function take() {
    if (!isValidLocalDate(day) || !ok) return;
    wait(true);
    const answer = await claims.take(wish, day);
    wait(false);
    if (answer === 'yours') {
      useShellStore.getState().pushToast({
        message: `You take care of “${wish.payload.title}”. It stays secret until ${long(day)}.`,
        tone: 'positive',
      });
      return close();
    }
    close(
      {
        taken: 'Someone else was a moment faster and takes care of this.',
        waiting: 'The server has not answered yet. Please look here again before you buy anything.',
        refused: 'This was not saved. Please try again in a moment.',
      }[answer],
    );
  }
  return (
    <Sheet title="Take care of this" close={() => close()}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void take();
        }}
      >
        <p>
          The others will see that someone takes care of it. The person it is for will not, until
          the day you choose.
        </p>
        <label className="field">
          Secret until
          <input
            type="date"
            required
            min={soonest}
            max={add(today, 3650)}
            value={day}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {!ok && <Problem>Choose a day from {long(soonest)} on.</Problem>}
        <div className="sheet-actions">
          <Action type="submit" tone="primary" disabled={busy || !ok}>
            {busy ? 'Asking the server…' : 'I take care of it'}
          </Action>
        </div>
      </form>
    </Sheet>
  );
}
