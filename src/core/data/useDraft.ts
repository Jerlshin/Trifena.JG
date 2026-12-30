import { useSpace } from '@core/connections/Spaces';
import { useShellStore } from '@core/state/shellStore';
import { useEffect, useRef, useState } from 'react';
import { draftKey, flushDraft, keepDraft, recover, type Text } from './drafts';
import type { Item } from './items';

/**
 * Autosave for long text. Every keystroke is kept on the device, the server copy follows after 1.5
 * seconds of quiet, and leaving the page flushes. A competing edit becomes a conflict copy.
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
  const save = useRef(async () => {});
  save.current = async () => {
    clearTimeout(timer.current);
    if (!recover(key)) return;
    if (!navigator.onLine) {
      set('Draft saved on this device');
      return;
    }
    try {
      set('Saving…');
      const saved = await flushDraft<T>(repo, key, uid);
      if (!saved) return;
      const next = recover<T>(key) ?? saved;
      ref.current = next;
      render(next);
      set(saved.id !== item.id ? 'Both versions preserved' : 'Saved');
      if (saved.id !== item.id)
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
    const next = {
      ...value,
      revision: ref.current.revision,
      payload: derive ? derive(value.payload) : value.payload,
    };
    ref.current = next;
    render(next);
    set(keepDraft(key, next) ? 'Editing…' : 'This device is out of space · keep this page open');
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
