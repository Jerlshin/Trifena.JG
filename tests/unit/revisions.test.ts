import { MemoryDocuments } from '@adapters/memory/documents';
import { change, rebase, revise, tidy } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { describe, expect, it } from 'vitest';

const path = 'users/me/modules/home/items';
describe('items move one revision at a time, as the live rules require', () => {
  it('refuses an edit that kept its old revision, like the server does', async () => {
    const repo = new MemoryDocuments();
    const first = makeItem('me', { title: 'Descale the kettle' });
    await repo.write([change(path, first)]);
    await expect(repo.write([change(path, { ...first, shared: true })])).rejects.toThrow(/advance/);
    await repo.write([change(path, revise(first, { shared: true }))]);
    expect((await repo.read(`${path}/${first.id}`))?.revision).toBe(2);
  });
  it('puts an edit on top of what someone else saved meanwhile', () => {
    const activity: Record<string, number> = { a: 1 };
    const opened = makeItem('me', { title: 'Tea', due: '2026-01-01', activity });
    const theirs = revise(revise(opened, {}), {
      payload: { ...opened.payload, due: '2026-02-02', activity: { a: 1, b: 1 } },
    });
    const draft = { ...opened, shared: true, payload: { ...opened.payload, title: 'Green tea' } };
    const { next, clashes } = rebase(opened, draft, theirs);
    expect(clashes).toEqual([]);
    expect(next).toMatchObject({
      revision: 4,
      shared: true,
      payload: { title: 'Green tea', due: '2026-02-02', activity: { a: 1, b: 1 } },
    });
  });
  it('names a field two people changed, unless it is worked out or they agree', () => {
    const opened = makeItem('me', { title: 'Tea', tags: ['a'], links: [''], activity: { a: 1 } });
    const as = (payload: Partial<typeof opened.payload>) => ({
      ...opened,
      payload: { ...opened.payload, ...payload },
    });
    const theirs = revise(as({ title: 'Mint', links: ['x'], activity: { a: 2 } }), {});
    expect(rebase(opened, as({ title: 'Green' }), theirs).clashes).toEqual(['title']);
    expect(rebase(opened, as({ title: 'Mint' }), theirs).clashes).toEqual([]);
    expect(rebase(opened, as({ links: ['y'], activity: { a: 3 } }), theirs).clashes).toEqual([]);
    expect(rebase(opened, as({ tags: ['b'] }), theirs).next.payload).toMatchObject({
      title: 'Mint',
      tags: ['b'],
    });
  });
  it('lets a cleared field go and never moves a revision backwards', () => {
    const opened = makeItem<{ title: string; time?: string }>('me', { title: 'Tea', time: '9' });
    const { next } = rebase(opened, { ...opened, payload: { title: 'Tea' } }, revise(opened, {}));
    expect(next.payload).toEqual({ title: 'Tea' });
    expect(next.revision).toBe(3);
  });
  it('drops what Firestore cannot store', () => {
    expect(tidy({ a: undefined, b: [{ c: undefined, d: null }] })).toEqual({ b: [{ d: null }] });
  });
  it('leaves merged monthly marks and other collections to their own rules', async () => {
    const repo = new MemoryDocuments();
    const doc = makeItem('me', { title: 'A month' });
    await repo.write([change('users/me/moduleConfigs', doc)]);
    await repo.write([change('users/me/moduleConfigs', doc)]);
    expect((await repo.read(`users/me/moduleConfigs/${doc.id}`))?.revision).toBe(1);
  });
});
