import { MemoryDocuments } from '@adapters/memory/documents';
import {
  approve,
  createCircle,
  digestCode,
  effective,
  inviteCode,
  issue,
  levels,
  permits,
  privateScopes,
  requestJoin,
  usable,
} from '@core/connections/model';
import { expect, it } from 'vitest';

it('normalizes twelve independent Crockford symbols for SHA-256', async () => {
  const code = inviteCode();
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
  expect(await digestCode(code)).toBe(await digestCode(code.toLowerCase().replaceAll('-', '')));
  expect(await digestCode(code)).toHaveLength(64);
  await expect(digestCode('abc')).rejects.toThrow();
});
it('expires, accounts for max uses and rejects stale approvals', async () => {
  const repo = new MemoryDocuments();
  const m = await createCircle(repo, 'a', 'A', 'Home');
  const { invite } = await issue(repo, m, 'editor', privateScopes, 1);
  expect(usable(invite, invite.expires)).toBe(false);
  const j = await requestJoin(repo, invite, 'b', 'B');
  await approve(repo, j, 'editor', privateScopes);
  await expect(approve(repo, j, 'editor', privateScopes)).rejects.toThrow();
});
it('restricts all role, item and module combinations', () => {
  for (const [i, scope] of levels.entries())
    for (const [k, cap] of levels.entries()) {
      expect(effective('viewer', scope, cap)).toBe(levels[Math.min(i, k, 2)]);
      expect(effective('editor', scope, cap)).toBe(levels[Math.min(i, k)]);
      expect(permits(scope, cap)).toBe(i >= k);
    }
});
