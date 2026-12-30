import { base, change, revise } from '@core/data/documents';
import { Empty, Sheet } from '@core/ui/Surface';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import {
  approve,
  createCircle,
  digestCode,
  type Grant,
  type Invite,
  issue,
  type Join,
  levels,
  type Member,
  modules,
  privateScopes,
  type Role,
  requestJoin,
  type Scopes,
  usable,
} from './model';
import { useList, useSpace } from './Spaces';

const invalid = 'This invite is unavailable or has expired.';
const attempts: number[] = [];
type Review =
  { kind: 'invite' | 'member' | 'grant'; member: Member } | { kind: 'join'; join: Join };
export default function Connections() {
  const { profile, repo, members, select } = useSpace();
  const { uid, displayName } = profile;
  const requests = useList<Join>(repo, 'connectionRequests', { creator: uid, status: 'pending' });
  const sent = useList<Join>(repo, 'connectionRequests', { uid });
  const invites = useList<Invite>(repo, 'invites', { creator: uid });
  const grants = useList<Grant>(repo, 'grants', { owner: uid });
  const [name, setName] = useState('');
  const [code, setCode] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get('invite') ?? '',
  );
  const [preview, show] = useState<Invite>();
  const [generated, share] = useState('');
  const [review, set] = useState<Review>();
  const [role, setRole] = useState<Role>('viewer');
  const [scopes, edit] = useState<Scopes>(privateScopes);
  const [max, uses] = useState(1);
  const [hours, ttl] = useState(48);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  async function run(fn: () => Promise<void>) {
    wait(true);
    fail('');
    try {
      await fn();
      set(undefined);
    } catch {
      fail(
        review
          ? 'Could not save these permissions. Check the invitation and your access.'
          : invalid,
      );
    } finally {
      wait(false);
    }
  }
  function open(r: Review) {
    const prev =
      r.kind === 'join'
        ? r.join
        : r.kind === 'member'
          ? r.member
          : r.kind === 'grant'
            ? grants.find((g) => g.viewer === r.member.uid)
            : null;
    edit(prev?.scopes ?? privateScopes);
    setRole(prev?.role ?? 'viewer');
    set(r);
    fail('');
  }
  const url = `${location.origin}/#invite=${generated}`;
  async function save() {
    if (!review) return;
    if (review.kind === 'join') {
      await approve(repo, review.join, role, scopes);
      return;
    }
    const m = review.member;
    if (review.kind === 'invite') {
      share((await issue(repo, m, role, scopes, max, hours)).code);
      return;
    }
    if (review.kind === 'member') {
      await repo.write([change('memberships', revise(m, { role, scopes }))]);
      return;
    }
    const me = members.find((x) => x.circle === m.circle);
    if (!me) return;
    const old = grants.find((g) => g.viewer === m.uid);
    const g: Grant = {
      ...(old ? revise(old, {}) : base(`${uid}_${m.uid}`)),
      name: m.name,
      circle: m.circle,
      owner: uid,
      viewer: m.uid,
      label: displayName,
      role: 'editor',
      scopes,
      ownerJoin: me.requestId,
      viewerJoin: m.requestId,
    };
    await repo.write([change('grants', g)]);
  }
  return (
    <div className="page">
      <span className="eyebrow">People you choose</span>
      <h1>Connections</h1>
      <p className="quiet">
        Personal items stay yours. Contributions to a circle stay with that circle when someone
        leaves.
      </p>
      {error && !review && <p role="alert">{error}</p>}
      <div className="split">
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await createCircle(repo, uid, displayName, name.trim());
              setName('');
            });
          }}
        >
          <h2>Start a circle</h2>
          <label className="field">
            Circle name
            <input
              required
              maxLength={60}
              placeholder="Our home"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button type="submit" className="action primary" disabled={busy || !name.trim()}>
            Create circle
          </button>
        </form>
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              if (attempts.filter((t) => Date.now() - t < 900000).length >= 5) throw Error();
              attempts.push(Date.now());
              const i = await repo.read<Invite>(`invites/${await digestCode(code)}`);
              if (!i || i.creator === uid || !usable(i)) throw Error();
              show(i);
            });
          }}
        >
          <h2>Join by invitation</h2>
          <label className="field">
            Invite code
            <input
              placeholder="XXXX-XXXX-XXXX"
              value={code}
              onChange={(e) => {
                show(undefined);
                setCode(e.target.value);
              }}
            />
          </label>
          <button className="action" type="submit" disabled={busy || !code}>
            Review invitation
          </button>
        </form>
      </div>
      {preview && (
        <Sheet title={`Join ${preview.name}`} close={() => show(undefined)}>
          <p>
            {preview.role} ·{' '}
            {modules.map((k) => `${k} ${preview.scopes[k]?.replaceAll('_', ' ')}`).join(' · ')}
          </p>
          <p className="quiet">
            The inviter will review your name and can adjust your circle access. None of your
            personal items will be shared.
          </p>
          <button
            type="button"
            className="action primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await requestJoin(repo, preview, uid, displayName);
                show(undefined);
                setCode('');
                history.replaceState(history.state, '', location.pathname);
              })
            }
          >
            Request to join
          </button>
          {error}
        </Sheet>
      )}
      {sent.map((j) => (
        <p className="quiet" key={j.id}>
          {j.name} · Request {j.status}
        </p>
      ))}
      {requests.map((join) => (
        <div className="panel" key={join.id}>
          <h2>
            {join.label} wants to join {join.name}
          </h2>
          <p className="quiet">Confirm their account ID out of band · {join.uid}</p>
          <div className="line">
            <button
              type="button"
              className="action primary"
              onClick={() => open({ kind: 'join', join })}
            >
              Review access
            </button>
            <button
              type="button"
              className="action"
              onClick={() =>
                void run(() =>
                  repo.write([change('connectionRequests', revise(join, { status: 'declined' }))]),
                )
              }
            >
              Decline
            </button>
          </div>
        </div>
      ))}
      {!members.length && (
        <Empty>Your space is private. Start a circle for two or invite a small group.</Empty>
      )}
      {members.map((member) => (
        <CircleCard
          key={member.id}
          me={member}
          open={open}
          enter={() => select(`circles/${member.circle}`)}
        />
      ))}
      {invites.map((i) => (
        <div key={i.id} className="line panel">
          <span>
            {i.name} · {i.uses} of {i.maxUses} uses ·{' '}
            {usable(i) ? `Expires ${new Date(i.expires).toLocaleString()}` : 'Closed'}
          </span>
          {usable(i) && (
            <button
              type="button"
              className="action"
              onClick={() =>
                void run(() => repo.write([change('invites', revise(i, { revoked: true }))]))
              }
            >
              Revoke invite
            </button>
          )}
        </div>
      ))}
      {review && (
        <Sheet
          title={
            review.kind === 'grant'
              ? `Personal sharing with ${review.member.label}`
              : 'Circle access'
          }
          close={() => set(undefined)}
        >
          {review.kind === 'grant' ? (
            <p>
              Only items you mark for sharing are included. Saving replaces any previous grant for
              this person.
            </p>
          ) : (
            <label className="field">
              Role
              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value as Role);
                  if (e.target.value === 'viewer') edit(privateScopes);
                }}
              >
                <option>viewer</option>
                <option>editor</option>
                {members.some(
                  (m) =>
                    m.role === 'owner' &&
                    m.circle ===
                      (review.kind === 'join' ? review.join.circle : review.member.circle),
                ) && <option>admin</option>}
              </select>
            </label>
          )}
          {modules.map((p) => (
            <label className="field capitalize" key={p}>
              {p}
              <select
                value={scopes[p]}
                onChange={(e) => edit({ ...scopes, [p]: e.target.value as Scopes[string] })}
              >
                {levels
                  .filter((_, i) => role !== 'viewer' || review.kind === 'grant' || i <= 2)
                  .map((s) => (
                    <option key={s} value={s}>
                      {s.replaceAll('_', ' ')}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          {review.kind === 'invite' && (
            <div className="line">
              <label className="field">
                Maximum uses
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={max}
                  onChange={(e) => uses(Number(e.target.value))}
                />
              </label>
              <label className="field">
                Hours
                <select value={hours} onChange={(e) => ttl(Number(e.target.value))}>
                  {[24, 48, 72, 168].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <button
            type="button"
            className="action primary"
            disabled={busy || max < 1 || max > 10}
            onClick={() => void run(save)}
          >
            {review.kind === 'invite'
              ? 'Generate code'
              : review.kind === 'join'
                ? 'Approve'
                : 'Save access'}
          </button>
        </Sheet>
      )}
      {generated && (
        <Sheet title="Your invitation" close={() => share('')}>
          <QRCodeSVG value={url} marginSize={4} className="mx-auto" size={200} />
          <strong className="text-center text-2xl">{generated}</strong>
          <p className="quiet">{url}</p>
          <button
            type="button"
            className="action primary"
            onClick={() => void navigator.clipboard.writeText(url)}
          >
            Copy invite link
          </button>
        </Sheet>
      )}
    </div>
  );
}
function CircleCard({
  me,
  open,
  enter,
}: {
  me: Member;
  open: (r: Review) => void;
  enter: () => void;
}) {
  const { repo } = useSpace();
  const group = useList<Member>(repo, 'memberships', { circle: me.circle }).filter((m) => m.active);
  return (
    <section className="panel">
      <div className="line">
        <h2 className="grow">
          {me.name} · {me.role}
        </h2>
        <button className="action" type="button" onClick={enter}>
          Open circle
        </button>
        {['admin', 'owner'].includes(me.role) && (
          <button
            className="action primary"
            type="button"
            onClick={() => open({ kind: 'invite', member: me })}
          >
            Invite someone
          </button>
        )}
      </div>
      {group.map((member) => (
        <div className="line" key={member.id}>
          <span className="grow">
            {member.label} · {member.role}
          </span>
          {member.uid !== me.uid && (
            <button
              type="button"
              className="action"
              onClick={() => open({ kind: 'grant', member })}
            >
              Personal sharing
            </button>
          )}
          {me.role === 'owner' && member.uid !== me.uid && (
            <button
              type="button"
              className="action"
              onClick={() => open({ kind: 'member', member })}
            >
              Edit permissions
            </button>
          )}
          {member.role !== 'owner' && (me.role === 'owner' || member.uid === me.uid) && (
            <button
              className="action"
              type="button"
              onClick={() =>
                void repo.write([change('memberships', revise(member, { active: false }))])
              }
            >
              {member.uid === me.uid ? 'Leave circle' : 'Disconnect'}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
