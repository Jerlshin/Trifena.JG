import { useSpace } from '@core/connections/Spaces';
import { useShellStore } from '@core/state/shellStore';
import { keepVersion } from '@core/writing/versions';
import { useEffect, useRef, useState } from 'react';
import { draftKey, flushDraft, keepDraft, onlyHere, recover, type Text } from './drafts';
import type { Item } from './items';

const full = 'This device is out of space · keep this page open';

/**
 * Autosave for long text. Every keystroke is kept on the device, the server copy follows after 1.5
 * seconds of quiet, and leaving the page flushes. A competing edit becomes a conflict copy. How the
 * text was before an edit is remembered on this device, at most every ten minutes.
 */
export function useDraft<T extends Text>(
  item: Item<T>,
  path: string,
  { derive, place }: { derive?: (payload: T) => T; place: string },
) {
  const { repo, profile } = useSpace();
  const uid = profile.uid;
  const key = draftKey(uid, path, item.id);
  const [row, render] = useState(() => recover<T>(key) ?? item);
  const ref = useRef(row);
  const [status, set] = useState('Saved');
  const timer = useRef(0);
  const edited = useRef(false);
  const latest = useRef(derive);
  latest.current = derive;
  const save = useRef(async () => {});
  /** What is true when nothing is being sent. */
  const rest = () =>
    onlyHere(key)
      ? full
      : !recover(key)
        ? 'Saved'
        : navigator.onLine
          ? 'Editing…'
          : 'Draft saved on this device';
  save.current = async () => {
    clearTimeout(timer.current);
    const waiting = recover<T>(key);
    if (!waiting) return;
    if (!navigator.onLine) {
      set(rest());
      return;
    }
    // A record made a moment ago, such as the note behind a new link, was not known while typing.
    if (edited.current && latest.current) {
      const payload = latest.current(waiting.payload);
      if (JSON.stringify(payload) !== JSON.stringify(waiting.payload)) {
        ref.current = { ...waiting, payload };
        keepDraft(key, ref.current);
        render(ref.current);
      }
    }
    try {
      set('Saving…');
      const saved = await flushDraft<T>(repo, key, uid);
      if (!saved) {
        set(rest());
        return;
      }
      const copied = saved.id !== ref.current.id;
      const next = recover<T>(key) ?? saved;
      ref.current = next;
      render(next);
      set(copied ? 'Both versions preserved' : rest());
      if (copied)
        useShellStore
          .getState()
          .pushToast({ message: `Another edit arrived. Both copies are in ${place}.` });
    } catch {
      set('Draft retained · check access and retry');
    }
  };
  useEffect(() => {
    const flush = () => void save.current();
    const hide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', hide);
    if (recover(key)) flush();
    return () => {
      window.removeEventListener('online', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hide);
      flush();
    };
  }, [key]);
  useEffect(() => {
    if (item.revision > ref.current.revision && item.id === ref.current.id && !recover(key)) {
      ref.current = item;
      render(item);
    }
  }, [item, key]);
  function edit(value: Item<T>) {
    const was = ref.current;
    const next = {
      ...value,
      revision: was.revision,
      payload: latest.current ? latest.current(value.payload) : value.payload,
    };
    if (next.payload.body !== was.payload.body) keepVersion(uid, path, was.id, was.payload);
    edited.current = true;
    ref.current = next;
    render(next);
    set(keepDraft(key, next, was) ? 'Editing…' : full);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save.current(), 1500);
  }
  return {
    row,
    status,
    edit,
    patch: (value: Partial<T>) =>
      edit({ ...ref.current, payload: { ...ref.current.payload, ...value } }),
    flush: () => save.current(),
    current: () => ref.current,
    settled: () => !recover(key),
  };
}
