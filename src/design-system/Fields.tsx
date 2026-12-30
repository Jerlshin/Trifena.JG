import { type InputHTMLAttributes, useEffect, useRef, useState } from 'react';
import { Action } from './Primitives';

/**
 * Holds typing on the page and hands over one value after a pause, on leaving the field, or when
 * the view closes. Records are saved whole, so a write per keystroke would waste the daily quota.
 */
function useSettled(value: string, commit: (value: string) => void) {
  const [text, show] = useState(value);
  const held = useRef({ text: value, waiting: false, timer: 0 });
  const latest = useRef(commit);
  latest.current = commit;
  const [flush] = useState(() => () => {
    const { current: h } = held;
    window.clearTimeout(h.timer);
    if (!h.waiting) return;
    h.waiting = false;
    latest.current(h.text);
  });
  useEffect(() => {
    if (held.current.waiting) return;
    held.current.text = value;
    show(value);
  }, [value]);
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);
  function type(next: string) {
    const { current: h } = held;
    h.text = next;
    h.waiting = true;
    show(next);
    window.clearTimeout(h.timer);
    h.timer = window.setTimeout(flush, 1500);
  }
  return { text, type, flush };
}
type Settled = { value: string; commit: (value: string) => void };

export function SettledInput({
  value,
  commit,
  ...props
}: Settled & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>) {
  const { text, type, flush } = useSettled(value, commit);
  return (
    <input
      {...props}
      value={text}
      onChange={(e) => type(e.target.value)}
      onBlur={flush}
      // Enter submits the form around it, which has to see the finished value.
      onKeyDown={(e) => e.key === 'Enter' && flush()}
    />
  );
}

/** One line, one button. It empties itself and keeps the cursor for the next entry. */
export function QuickAdd({
  label,
  placeholder,
  action = 'Add',
  maxLength = 120,
  add,
}: {
  label: string;
  placeholder?: string;
  action?: string;
  maxLength?: number;
  add: (value: string) => void;
}) {
  const [text, show] = useState('');
  return (
    <form
      className="quick-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        add(text.trim());
        show('');
      }}
    >
      <input
        className="input"
        aria-label={label}
        placeholder={placeholder}
        maxLength={maxLength}
        value={text}
        onChange={(e) => show(e.target.value)}
      />
      <Action type="submit" tone="tonal" disabled={!text.trim()}>
        {action}
      </Action>
    </form>
  );
}
