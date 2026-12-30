import {
  cleanupFirestorePersistence,
  deliverPendingWrites,
  UndeliveredChanges,
} from '@adapters/firestore/firestoreDataStore';
import { describe, expect, it, vi } from 'vitest';

describe('Sign-out Firestore persistence cleanup hardening', () => {
  it('terminates Firestore strictly BEFORE calling clearIndexedDbPersistence and resets cache', async () => {
    const order: string[] = [];
    const fakeDb = { name: 'mock-db' };

    const result = await cleanupFirestorePersistence(fakeDb, {
      terminateFn: async () => {
        order.push('terminate');
      },
      clearPersistenceFn: async () => {
        order.push('clearIndexedDbPersistence');
      },
      onResetCache: () => {
        order.push('resetCache');
      },
    });

    expect(order).toEqual(['terminate', 'clearIndexedDbPersistence', 'resetCache']);
    expect(result).toEqual({ terminated: true, cleared: true });
  });

  it('catches failed-precondition (multiple tabs open) cleanly without throwing', async () => {
    const resetSpy = vi.fn();
    const multiTabError = Object.assign(new Error('Multiple tabs open'), {
      code: 'failed-precondition',
    });

    const result = await cleanupFirestorePersistence(
      { name: 'mock-db' },
      {
        terminateFn: async () => {},
        clearPersistenceFn: async () => {
          throw multiTabError;
        },
        onResetCache: resetSpy,
      },
    );

    expect(result).toEqual({
      terminated: true,
      cleared: false,
      reason: 'failed-precondition',
    });
    expect(resetSpy).toHaveBeenCalledTimes(1);
  });

  it('bounds cleanup with timeout so sign-out never hangs indefinitely', async () => {
    const resetSpy = vi.fn();
    const neverResolves = () => new Promise<void>(() => {});

    const result = await cleanupFirestorePersistence(
      { name: 'mock-db' },
      {
        terminateFn: async () => {},
        clearPersistenceFn: neverResolves,
        onResetCache: resetSpy,
        timeoutMs: 40,
      },
    );

    expect(result.terminated).toBe(true);
    expect(result.cleared).toBe(false);
    expect(result.reason).toBe('clear-persistence-timeout');
    expect(resetSpy).toHaveBeenCalledTimes(1);
  });

  it('refuses to sign out while offline work is still waiting, and never blocks otherwise', async () => {
    await expect(deliverPendingWrites(Promise.resolve(), 20)).resolves.toBeUndefined();
    await expect(deliverPendingWrites(new Promise(() => {}), 20)).rejects.toThrow(
      UndeliveredChanges,
    );
    await expect(deliverPendingWrites(Promise.reject(new Error('gone')), 20)).rejects.toThrow(
      'Reconnect',
    );
  });
});
