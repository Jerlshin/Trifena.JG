import { type AuditRecord, audited } from '@core/data/audit';
import { base, change, revise } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { useShellStore } from '@core/state/shellStore';
import { QRCodeSVG } from 'qrcode.react';
import { type ReactNode, useState } from 'react';
import { Action, Heading, Problem } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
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
  offered,
  preset,
  privateScopes,
  type Role,
  requestJoin,
  type Scopes,
  usable,
} from './model';
import { useList, useSpace } from './Spaces';

const invalid = 'This invite is unavailable or has expired.';
const attempts: number[] = [];
export const words: Record<string, string> = {
  private: 'Not shared',
  summary_only: 'Totals only',
  view_only: 'Can look',
  comment: 'Can comment',
  contribute: 'Can add and edit their own',
  full_edit: 'Can edit everything',
};
const describe = (role: string, scopes: Scopes) =>
  [
    role,
    ...modules
      .filter((p) => (scopes[p] ?? 'private') !== 'private')
      .map((p) => `${p} ${scopes[p]}`),
  ].join(', ');
/** Changing someone to a viewer lowers any level a viewer cannot hold. */
function limit(scopes: Scopes, viewer: boolean): Scopes {
  return Object.fromEntries(
    modules.map((p) => {
      const allowed = offered(p, false, viewer);
      const wanted = levels.indexOf(scopes[p] ?? 'private');
      return [p, allowed.filter((l) => levels.indexOf(l) <= wanted).at(-1) ?? 'private'];
    }),
  );
}
type Review =
  { kind: 'invite' | 'member' | 'grant' | 'remove'; member: Member } | { kind: 'join'; join: Join };
const recipes: [string, Scopes][] = [
  [
    'Partner / Spouse',
    {
      habits: 'contribute',
      tasks: 'full_edit',
      notes: 'full_edit',
      money: 'contribute',
      goals: 'full_edit',
      scripture: 'contribute',
      journal: 'contribute',
      rhythm: 'full_edit',
      travel: 'full_edit',
      home: 'full_edit',
      hearth: 'full_edit',
      decisions: 'contribute',
    },
  ],
  ['Accountability Buddy', { habits: 'summary_only', goals: 'view_only', journal: 'contribute' }],
  [
    'Travel Group',
    {
      money: 'contribute',
      tasks: 'contribute',
      notes: 'contribute',
      travel: 'full_edit',
      rhythm: 'contribute',
    },
  ],
];
const until = (at: number) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function Allowed({ scopes, name }: { scopes: Scopes; name: (id: string) => string }) {
  const open = modules.filter((id) => (scopes[id] ?? 'private') !== 'private');
  if (!open.length) return <p className="quiet">Nothing is shared yet.</p>;
  return (
    <dl className="facts">
      {open.map((id) => (
        <div key={id} className="contents">
          <dt>{name(id)}</dt>
          <dd>{words[scopes[id] ?? 'private']}</dd>
        </div>
      ))}
    </dl>
  );
}
function Person({ label, note, children }: { label: string; note: string; children?: ReactNode }) {
  return (
    <div className="entry">
      <span className="portrait" aria-hidden="true">
        {[...label][0]?.toUpperCase()}
      </span>
      <div className="entry-name">
        <strong>{label}</strong>
        <small>{note}</small>
      </div>
      {children}
    </div>
  );
}
export default function Connections() {
  const { profile, repo, members, select, registry } = useSpace();
  const nameOf = (id: string) =>
    id === 'journal' ? 'Shared questions' : (registry.getById(id)?.displayName ?? id);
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
  const [generated, share] = useState<{ code: string; invite: Invite }>();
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
  const personal = review?.kind === 'grant';
  const url = `${location.origin}/#invite=${generated?.code}`;
  const pushToast = useShellStore((x) => x.pushToast);
  async function save() {
    if (!review) return;
    if (review.kind === 'join') {
      await approve(repo, review.join, role, scopes);
      await repo
        .write([
          audited(
            `circles/${review.join.circle}`,
            uid,
            'access.approve',
            review.join.uid,
            `${review.join.label} · ${describe(role, scopes)}`,
          ),
        ])
        .catch(() => {});
      return;
    }
    const m = review.member;
    if (review.kind === 'invite') {
      share(await issue(repo, m, role, scopes, max, hours));
      return;
    }
    if (review.kind === 'remove') {
      await repo.write([
        change('memberships', revise(m, { active: false })),
        // Someone who leaves loses access in this same commit, so only an owner records it.
        ...(m.uid === uid
          ? []
          : [audited(`circles/${m.circle}`, uid, 'access.remove', m.uid, m.label)]),
      ]);
      return;
    }
    if (review.kind === 'member') {
      await repo.write([
        change('memberships', revise(m, { role, scopes })),
        audited(
          `circles/${m.circle}`,
          uid,
          'access.change',
          m.uid,
          `${m.label} · ${describe(role, scopes)}`,
        ),
      ]);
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
    await repo.write([
      change('grants', g),
      audited(
        `users/${uid}`,
        uid,
        'sharing.change',
        m.uid,
        `${m.label} · ${describe('personal', scopes)}`,
      ),
    ]);
  }
  const waiting = sent.filter((j) => j.status === 'pending');
  const recent = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const declined = sent.filter(
    (j) =>
      j.status === 'declined' &&
      j.updatedAt > recent &&
      ![...members, ...waiting].some((x) => x.circle === j.circle),
  );

  useRoomVerbs([
    ['New circle', () => document.querySelector<HTMLInputElement>('.connect-card input')?.focus()],
    [
      'Join circle',
      () => document.querySelectorAll<HTMLInputElement>('.connect-card input')[1]?.focus(),
    ],
  ]);
  const [live, closed] = [invites.filter((i) => usable(i)), invites.filter((i) => !usable(i))];
  return (
    <div className="page broad showcase">
      <Heading
        room="connections"
        title="Connections"
        kicker="People you choose"
        tip={<Tip about="sharing.circles" name="Connections" />}
      />
      <div className="page-stock">
        {error && !review && !preview && <Problem>{error}</Problem>}
        {requests.map((join) => (
          <section className="leaf shared" key={join.id}>
            <h2>
              {join.label} wants to join {join.name}
            </h2>
            <p className="quiet">
              Check with them, in person or by phone, that this is their account ID: {join.uid}
            </p>
            <div className="filters">
              <Action tone="primary" onClick={() => open({ kind: 'join', join })}>
                Review access
              </Action>
              <Action
                onClick={() =>
                  void run(() =>
                    repo.write([
                      change('connectionRequests', revise(join, { status: 'declined' })),
                    ]),
                  )
                }
              >
                Decline
              </Action>
            </div>
          </section>
        ))}
        {waiting.map((j) => (
          <p className="leaf plain" key={j.id}>
            Your request to join {j.name} is waiting for their approval.
          </p>
        ))}
        {declined.map((j) => (
          <p className="leaf plain" key={j.id}>
            Your request to join {j.name} was declined. You can ask them for a new invitation.
          </p>
        ))}
        {members.map((member) => (
          <CircleSection
            key={member.id}
            me={member}
            name={nameOf}
            open={open}
            enter={() => select(`circles/${member.circle}`)}
          />
        ))}
        {!members.length && (
          <Empty motif="lovebirds">
            <h2>Your space is private</h2>
            <p>Start a circle for two, or invite a small group.</p>
          </Empty>
        )}
        {invites.length > 0 && (
          <section className="chapter">
            <Tip about="sharing.invites" name="invitations">
              <h2>Invitations</h2>
            </Tip>
            {live.length > 0 && (
              <div className="entries">
                {live.map((i) => (
                  <div key={i.id} className="entry">
                    <div className="entry-name">
                      <strong>{i.name}</strong>
                      <small>
                        Used {i.uses} of {i.maxUses} · open until {until(i.expires)}
                      </small>
                    </div>
                    <Action
                      aria-label={`Revoke invite to ${i.name}`}
                      onClick={() =>
                        void run(() =>
                          repo.write([change('invites', revise(i, { revoked: true }))]),
                        )
                      }
                    >
                      Revoke invite
                    </Action>
                  </div>
                ))}
              </div>
            )}
            {closed.length > 0 && (
              <details className="disclosure">
                <summary>Closed invitations ({closed.length})</summary>
                {closed.map((i) => (
                  <p key={i.id}>
                    {i.name}, used {i.uses} of {i.maxUses},{' '}
                    {i.revoked ? 'revoked' : i.uses >= i.maxUses ? 'fully used' : 'expired'}
                  </p>
                ))}
              </details>
            )}
          </section>
        )}
        <section className="chapter">
          <div className="pair">
            <form
              className="stack connect-card"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await createCircle(repo, uid, displayName, name.trim());
                  setName('');
                });
              }}
            >
              <h2>Start a circle</h2>
              <p className="quiet">You decide who joins and what each person can see.</p>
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
              <Action
                type="submit"
                tone={members.length ? 'tonal' : 'primary'}
                className="start"
                disabled={busy || !name.trim()}
              >
                Create circle
              </Action>
            </form>
            <form
              className="stack connect-card"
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
              <Tip about="sharing.invites" name="joining a circle">
                <h2>Join by invitation</h2>
              </Tip>
              <p className="quiet">You see what it offers before you ask to join.</p>
              <label className="field">
                Invite code
                <input
                  placeholder="XXXX-XXXX-XXXX"
                  autoComplete="off"
                  value={code}
                  onChange={(e) => {
                    show(undefined);
                    setCode(e.target.value);
                  }}
                />
              </label>
              <Action type="submit" tone="tonal" className="start" disabled={busy || !code}>
                Review invitation
              </Action>
            </form>
          </div>
          <p className="quiet">
            Your personal items stay yours. What you add to a circle stays with the circle if you
            leave it.
          </p>
        </section>
      </div>
      {preview && (
        <Sheet title={`Join ${preview.name}`} close={() => show(undefined)}>
          <p>You would join as {preview.role}, with this access.</p>
          <Allowed scopes={preview.scopes} name={nameOf} />
          <p className="quiet">
            The person who invited you sees your name and can adjust this access. None of your
            personal items will be shared.
          </p>
          {error && <Problem>{error}</Problem>}
          <div className="sheet-actions">
            <Action
              tone="primary"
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
            </Action>
            <Action onClick={() => show(undefined)}>Not now</Action>
          </div>
        </Sheet>
      )}
      {review?.kind === 'remove' && (
        <Sheet
          title={
            review.member.uid === uid
              ? `Leave ${review.member.name}?`
              : `Disconnect ${review.member.label}?`
          }
          close={() => set(undefined)}
        >
          <p>
            {review.member.uid === uid
              ? 'You lose access straight away. What you added stays with the circle, and coming back needs a new invitation.'
              : `${review.member.label} loses access to ${review.member.name} straight away. What they added stays with the circle, and coming back needs a new invitation.`}
          </p>
          {error && <Problem>{error}</Problem>}
          <div className="sheet-actions">
            <Action tone="danger" disabled={busy} onClick={() => void run(save)}>
              {review.member.uid === uid ? 'Leave circle' : 'Disconnect'}
            </Action>
            <Action onClick={() => set(undefined)}>Cancel</Action>
          </div>
        </Sheet>
      )}
      {review && review.kind !== 'remove' && (
        <Sheet
          title={
            review.kind === 'grant'
              ? `Personal sharing with ${review.member.label}`
              : 'Circle access'
          }
          close={() => set(undefined)}
        >
          <Tip about={personal ? 'sharing.personal' : 'sharing.levels'} name="levels of access">
            <p className="quiet">
              {review.kind === 'grant'
                ? 'This is about your own space. Only items you mark for sharing are included, and saving replaces what this person had before.'
                : review.kind === 'join'
                  ? `What ${review.join.label} can do in ${review.join.name}.`
                  : review.kind === 'member'
                    ? `What ${review.member.label} can do in ${review.member.name}.`
                    : `What whoever uses this code can do in ${review.member.name}. You approve each person first.`}
            </p>
          </Tip>
          {!personal && (
            <label className="field">
              Role
              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value as Role);
                  if (e.target.value === 'viewer') edit(limit(scopes, true));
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
          <fieldset className="stack">
            <legend className="eyebrow spaced">Start from</legend>
            <div className="filters">
              {(
                [
                  ['Nothing yet', 'private'],
                  ['Totals only', 'summary_only'],
                  ['Look', 'view_only'],
                  ['Take part', 'contribute'],
                ] as const
              )
                .filter(([, level]) => personal || role !== 'viewer' || level !== 'contribute')
                .map(([label, level]) => (
                  <Action
                    key={level}
                    onClick={() => edit(preset(level, personal, role === 'viewer'))}
                  >
                    {label}
                  </Action>
                ))}
              {!personal &&
                role !== 'viewer' &&
                recipes.map(([label, given]) => (
                  <Action
                    key={label}
                    tone="tonal"
                    onClick={() => edit({ ...privateScopes, ...given })}
                  >
                    {label}
                  </Action>
                ))}
            </div>
          </fieldset>
          <div className="access-list">
            {modules
              .filter((p) => offered(p, personal).length > 1)
              .map((p) => (
                <label key={p} data-open={(scopes[p] ?? 'private') !== 'private'}>
                  <span>{nameOf(p)}</span>
                  <select
                    value={scopes[p] ?? 'private'}
                    onChange={(e) => edit({ ...scopes, [p]: e.target.value as Scopes[string] })}
                  >
                    {offered(p, personal, role === 'viewer').map((s) => (
                      <option key={s} value={s}>
                        {words[s]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
          </div>
          {personal && (
            <p className="quiet">
              Your personal money, journal, body and health logs, and decisions are not listed,
              because they can never be shared.
            </p>
          )}
          {review.kind === 'invite' && (
            <div className="controls">
              <label className="field">
                Maximum uses
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={max || ''}
                  onChange={(e) => uses(Math.floor(Number(e.target.value)))}
                />
              </label>
              <label className="field">
                Open for
                <select value={hours} onChange={(e) => ttl(Number(e.target.value))}>
                  {[24, 48, 72, 168].map((t) => (
                    <option key={t} value={t}>
                      {t < 168 ? `${t} hours` : '7 days'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {error && <Problem>{error}</Problem>}
          <div className="sheet-actions">
            <Action
              tone="primary"
              disabled={busy || max < 1 || max > 10}
              onClick={() => void run(save)}
            >
              {review.kind === 'invite'
                ? 'Generate code'
                : review.kind === 'join'
                  ? 'Approve'
                  : 'Save access'}
            </Action>
            <Action onClick={() => set(undefined)}>Cancel</Action>
          </div>
        </Sheet>
      )}
      {generated && (
        <Sheet title="Your invitation" close={() => share(undefined)}>
          <div className="invitation">
            <span className="qr">
              <QRCodeSVG value={url} marginSize={4} size={200} title="Invitation QR code" />
            </span>
            <strong>{generated.code}</strong>
            <p className="quiet">{url}</p>
            <p>
              Works {generated.invite.maxUses === 1 ? 'once' : `${generated.invite.maxUses} times`},
              until {until(generated.invite.expires)}. This code is shown only now, and you approve
              each person before they get in.
            </p>
          </div>
          <div className="sheet-actions">
            <Action
              tone="primary"
              onClick={() =>
                void navigator.clipboard.writeText(url).then(
                  () => pushToast({ message: 'Invite link copied', tone: 'positive' }),
                  () => pushToast({ message: 'Copying was blocked. Select the link to copy it.' }),
                )
              }
            >
              Copy invite link
            </Action>
            <Action onClick={() => share(undefined)}>Done</Action>
          </div>
        </Sheet>
      )}
    </div>
  );
}
function CircleSection({
  me,
  name,
  open,
  enter,
}: {
  me: Member;
  name: (id: string) => string;
  open: (r: Review) => void;
  enter: () => void;
}) {
  const { repo, navigate } = useSpace();
  const group = useList<Member>(repo, 'memberships', { circle: me.circle }).filter((m) => m.active);
  const manages = ['admin', 'owner'].includes(me.role);
  return (
    <section className="chapter circle-folio">
      <div className="chapter-line">
        <h2 className="circle-name">{me.name}</h2>
        <div className="filters">
          <Action tone="tonal" onClick={enter}>
            Open circle
          </Action>
          <Action
            onClick={() => {
              enter();
              navigate('/rituals');
            }}
          >
            Rituals
          </Action>
          {manages && (
            <Action tone="primary" onClick={() => open({ kind: 'invite', member: me })}>
              Invite someone
            </Action>
          )}
        </div>
      </div>
      <div className="spread">
        <div className="entries">
          {group.map((member) => (
            <Person
              key={member.id}
              label={member.label}
              note={member.uid === me.uid ? `You, ${member.role}` : member.role}
            >
              <div className="filters">
                {member.uid !== me.uid && (
                  <Action
                    aria-label={`Personal sharing with ${member.label}`}
                    onClick={() => open({ kind: 'grant', member })}
                  >
                    Sharing
                  </Action>
                )}
                {me.role === 'owner' && member.uid !== me.uid && (
                  <Action
                    aria-label={`Edit permissions for ${member.label}`}
                    onClick={() => open({ kind: 'member', member })}
                  >
                    Permissions
                  </Action>
                )}
                {member.role !== 'owner' && (me.role === 'owner' || member.uid === me.uid) && (
                  <Action tone="ghost" onClick={() => open({ kind: 'remove', member })}>
                    {member.uid === me.uid ? 'Leave circle' : 'Disconnect'}
                  </Action>
                )}
              </div>
            </Person>
          ))}
        </div>
        <aside className="leaf shared">
          <Tip about="sharing.ways" name="belonging to a circle">
            <h3 className="eyebrow">What you can do here</h3>
          </Tip>
          {me.role === 'owner' ? (
            <p>
              You started this circle, so you can edit everything in it and decide what others see.
            </p>
          ) : (
            <Allowed scopes={me.scopes} name={name} />
          )}
        </aside>
      </div>
      {manages && <History circle={me.circle} people={group} />}
    </section>
  );
}
const actions: Record<string, string> = {
  'access.approve': 'approved',
  'access.change': 'changed access for',
  'access.remove': 'removed',
  'ledger.undo': 'undid a money entry,',
};
/** Loads only when opened. The latest twenty changes come first. */
function History({ circle, people }: { circle: string; people: Member[] }) {
  const { repo } = useSpace();
  const [rows, set] = useState<AuditRecord[]>();
  return (
    <details
      className="disclosure"
      onToggle={(e) => {
        if (e.currentTarget.open)
          void repo
            .page<AuditRecord>(`circles/${circle}/auditLogs`, {}, undefined, 20)
            .then(set, () => set([]));
      }}
    >
      <summary>Access history</summary>
      {rows?.length === 0 && <p>No changes recorded yet.</p>}
      {rows?.map((r) => (
        <p key={r.id}>
          {until(Date.parse(r.createdAt))} ·{' '}
          {people.find((p) => p.uid === r.actor)?.label ?? 'Former member'}{' '}
          {actions[r.action] ?? r.action} {r.detail}
        </p>
      ))}
    </details>
  );
}
