import { base, change, type Documents, revise } from '@core/data/documents';
import type { PermissionScope } from '@core/plugins/types';
import type { BaseDocument } from '@shared/schemas/base';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function inviteCode() {
  const chars = Array.from(
    crypto.getRandomValues(new Uint8Array(12)),
    (v) => alphabet[v & 31],
  ).join('');
  return chars.match(/.{4}/g)?.join('-') ?? '';
}
export async function digestCode(value: string) {
  const text = value.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (text.length !== 12 || [...text].some((c) => !alphabet.includes(c)))
    throw Error('Invalid code');
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('');
}
export const levels: PermissionScope[] = [
  'private',
  'summary_only',
  'view_only',
  'comment',
  'contribute',
  'full_edit',
];
/** Modules a circle can share. Memberships written before 2.0 lack new keys, which read as private. */
export const modules = [
  'habits',
  'tasks',
  'notes',
  'money',
  'goals',
  'scripture',
  'journal',
  'rhythm',
  'people',
  'travel',
  'home',
  'library',
  'decisions',
  'hearth',
] as const;
/** Modules that keep a yearly log beside their records. The rules hold the same list. */
export const logged: readonly string[] = [
  'goals',
  'scripture',
  'decisions',
  'library',
  'people',
  'home',
  'hearth',
];
/**
 * Personal ledgers, journals, body/health logs, and personal decisions can never be opened
 * to another person, not even by a grant.
 */
export const grantable: readonly string[] = [
  'habits',
  'tasks',
  'notes',
  'goals',
  'scripture',
  'rhythm',
  'people',
  'travel',
  'home',
  'library',
  'hearth',
];
/** Modules that publish separate number-only summary documents. */
export const summarized: readonly string[] = [
  'habits',
  'tasks',
  'notes',
  'goals',
  'rhythm',
  'people',
  'travel',
  'home',
  'library',
];
export type Scopes = Record<string, PermissionScope>;
function every(scope: PermissionScope): Scopes {
  return Object.fromEntries(modules.map((id) => [id, scope]));
}
export const privateScopes: Scopes = every('private');
export const fullScopes: Scopes = every('full_edit');
/** The levels that mean something for a module, given who is receiving them. */
export function offered(module: string, personal: boolean, viewer = false) {
  if (personal && !grantable.includes(module)) return levels.slice(0, 1);
  return levels.filter(
    (level, i) =>
      (level !== 'summary_only' || summarized.includes(module)) && (!viewer || personal || i <= 2),
  );
}
export function preset(scope: PermissionScope, personal: boolean, viewer = false): Scopes {
  return Object.fromEntries(
    modules.map((id) => {
      const allowed = offered(id, personal, viewer);
      return [id, allowed.includes(scope) ? scope : (allowed.at(viewer ? -1 : 0) ?? 'private')];
    }),
  );
}
export type Role = 'viewer' | 'editor' | 'admin' | 'owner';
export function permits(scope: PermissionScope | undefined, required: PermissionScope) {
  return levels.indexOf(scope ?? 'private') >= levels.indexOf(required);
}
export function effective(
  role: Role,
  scope: PermissionScope = 'private',
  cap: PermissionScope = 'full_edit',
): PermissionScope {
  if (role === 'owner') return 'full_edit';
  return (
    levels[Math.min(role === 'viewer' ? 2 : 5, levels.indexOf(scope), levels.indexOf(cap))] ??
    'private'
  );
}
export interface Circle extends BaseDocument {
  owner: string;
  name: string;
}
interface Access extends BaseDocument {
  circle: string;
  name: string;
  role: Role;
  scopes: Scopes;
}
export interface Member extends Access {
  uid: string;
  label: string;
  active: boolean;
  requestId: string;
}
export interface Grant extends Access {
  owner: string;
  viewer: string;
  label: string;
  ownerJoin: string;
  viewerJoin: string;
}
export interface Invite extends Access {
  creator: string;
  expires: number;
  maxUses: number;
  uses: number;
  revoked: boolean;
  lastRequest: string;
}
export interface Join extends Access {
  creator: string;
  hash: string;
  uid: string;
  label: string;
  status: 'pending' | 'approved' | 'declined';
}
export function usable(invite: Invite, now = Date.now()) {
  return !invite.revoked && invite.uses < invite.maxUses && invite.expires > now;
}
export async function createCircle(repo: Documents, uid: string, label: string, name: string) {
  const circle: Circle = { ...base(), owner: uid, name };
  const member: Member = {
    ...base(`${circle.id}_${uid}`),
    uid,
    label,
    role: 'owner',
    name,
    circle: circle.id,
    scopes: fullScopes,
    requestId: 'founder',
    active: true,
  };
  await repo.write([change('circles', circle), change('memberships', member)]);
  return member;
}
export async function issue(
  repo: Documents,
  member: Member,
  role: Role,
  scopes: Scopes,
  maxUses: number,
  hours = 48,
) {
  const code = inviteCode();
  const invite: Invite = {
    ...base(await digestCode(code)),
    circle: member.circle,
    name: member.name,
    creator: member.uid,
    role,
    scopes,
    maxUses,
    uses: 0,
    expires: Date.now() + hours * 3600000,
    revoked: false,
    lastRequest: '',
  };
  await repo.write([change('invites', invite)]);
  return { code, invite };
}
export async function requestJoin(repo: Documents, i: Invite, uid: string, label: string) {
  if (!usable(i) || i.creator === uid) throw Error('Unavailable');
  const join: Join = {
    ...base(),
    circle: i.circle,
    name: i.name,
    creator: i.creator,
    hash: i.id,
    uid,
    label,
    role: i.role,
    scopes: i.scopes,
    status: 'pending',
  };
  await repo.write([change('connectionRequests', join)]);
  return join;
}
export async function approve(repo: Documents, j: Join, role: Role, scopes: Scopes) {
  const i = await repo.read<Invite>(`invites/${j.hash}`);
  if (!i || !usable(i) || j.status !== 'pending') throw Error('Unavailable');
  const member: Member = {
    ...base(`${j.circle}_${j.uid}`),
    uid: j.uid,
    label: j.label,
    active: true,
    name: j.name,
    role,
    scopes,
    circle: j.circle,
    requestId: j.id,
  };
  await repo.write([
    change('connectionRequests', revise(j, { status: 'approved' }), j.revision),
    change('invites', revise(i, { uses: i.uses + 1, lastRequest: j.id }), i.revision),
    change('memberships', member),
  ]);
  return member;
}
