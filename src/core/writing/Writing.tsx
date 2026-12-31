import { addressOf, linkable, type Reference, resolve } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import { Prose } from '@core/ui/Prose';
import {
  Bold,
  Brackets,
  Code,
  Heading2,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Plus,
  Quote,
} from 'lucide-react';
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Tabs } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import {
  complete,
  enter,
  indent,
  insert,
  line,
  link,
  outdent,
  paste,
  tick,
  toggleLine,
  type Written,
  wrap,
} from './commands';
import { follow, goTo, moved, reveal, spotOf, type, written } from './field';
import { itemPattern } from './markdown';
import { findPieces, findRecords, type Piece, pieces, type Trigger, triggerAt } from './suggest';
import { apple, KeyboardBar, type Tool, Tools } from './Tools';

export type { Piece } from './suggest';
export type Mode = 'write' | 'split' | 'read';
const names = { write: 'Write', split: 'Split', read: 'Read' } as const;
const none: never[] = [];

export interface WritingHandle {
  focus(): void;
  /** Goes to a line of the source, in the text or in the reading view. For an outline. */
  jump(line: number): void;
  /** Puts text at the cursor, as if it had been typed. */
  insert(text: string): void;
}
export interface WritingProps {
  /** The Markdown text. Pass `row.payload.body` from `useDraft`. */
  value: string;
  onChange: (value: string) => void;
  /** What a screen reader calls the field, such as "Note body". */
  label: string;
  placeholder?: string;
  /** The longest text, in characters. A quiet notice appears from four fifths on. */
  max?: number;
  /** Drawn beside that notice, such as a button to continue in a second note. */
  nearEnd?: ReactNode;
  /** All records of this space, for `[[` and for opening links. */
  index?: SearchableItem[];
  /** The addresses stored with this text. They find a record after it was renamed. */
  links?: Reference[];
  /** The record being written, which is not offered as its own link. */
  self?: string;
  /** Told which record was picked, right after `onChange`. Store it with `linked()`. */
  onLinked?: (item: SearchableItem, label: string) => void;
  /** Called when `[[` begins, to load titles that are not here yet. Pass `survey` of the session. */
  survey?: () => void;
  /** Opens a record from the reading view. Pass `jump` of the session. */
  onOpen?: (target: Pick<SearchableItem, 'id' | 'pluginId'>) => void;
  /** Offers to make a record for a title nobody has yet, from the `[[` list. */
  onCreate?: (title: string) => void;
  createLabel?: (title: string) => string;
  /** A link in the reading view that leads nowhere yet. Without it, `onCreate` is called. */
  onMissing?: (title: string) => void;
  /** The second line of a suggestion. The name of its module by default. */
  describe?: (item: SearchableItem) => string;
  modes?: readonly Mode[];
  /** Pass both to steer the view from outside, or only `mode` for where it starts. */
  mode?: Mode;
  onMode?: (mode: Mode) => void;
  /** Only the reading view, without ticking. */
  readOnly?: boolean;
  /** More entries for the `/` menu, such as today's date or a template. */
  extra?: Piece[];
  /** Something to do with one checklist line of the reading view. */
  onLine?: (line: number, text: string) => void;
  lineLabel?: string;
  /** Receives the selected words. What it returns stands beside them, such as "Make a task". */
  children?: (selected: string) => ReactNode;
  ref?: Ref<WritingHandle>;
}
interface Option {
  id: string;
  label: string;
  hint?: string;
  choose: () => void;
}
const moduleName = (item: SearchableItem) =>
  item.pluginId.charAt(0).toUpperCase() + item.pluginId.slice(1);

export function Writing({
  value,
  onChange,
  label,
  placeholder = 'Write here. Type / for blocks or [[ to link.',
  max = 40_000,
  nearEnd,
  index = none,
  links,
  self,
  onLinked,
  survey,
  onOpen,
  onCreate,
  createLabel = (title) => `New: ${title}`,
  onMissing = onCreate,
  describe = moduleName,
  modes = ['write', 'split', 'read'],
  mode: asked,
  onMode,
  readOnly = false,
  extra = none,
  onLine,
  lineLabel,
  children,
  ref,
}: WritingProps) {
  const id = useId();
  const phone = useMedia('(max-width: 767px)');
  const input = useRef<HTMLTextAreaElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  /** The field as it was last set up. A new `turn` is a new field, with nothing to undo. */
  const [field, renew] = useState({ turn: 0, text: value, start: 0, end: 0 });
  const [own, setOwn] = useState<Mode>(asked ?? modes[0] ?? 'write');
  const [trigger, setTrigger] = useState<Trigger>();
  const [active, setActive] = useState(0);
  const [note, setNote] = useState('');
  const [typing, setTyping] = useState(false);
  const [selected, select] = useState('');
  const [listed, setListed] = useState(false);
  /** Lets the last lines scroll up from under the keyboard. */
  const [room, makeRoom] = useState(0);
  const composing = useRef(false);
  const following = useRef(false);
  /** A list someone closed stays closed until they start another. */
  const closed = useRef(-1);
  /** After Escape, the next Tab leaves the field also inside a list. */
  const leaving = useRef(false);

  // Two columns on a phone would be one long one.
  const offered = modes.filter((m) => m !== 'split' || !phone);
  const wanted = (onMode && asked) || own;
  const mode = readOnly ? 'read' : offered.includes(wanted) ? wanted : (offered[0] ?? 'write');
  const writes = mode !== 'read';

  // The field keeps its own text, so the browser's undo works and the cursor stays where it is. Only
  // what changed elsewhere is written into it. Steps from before such a change no longer fit the text,
  // and some browsers would still take them back. So a field nobody is in starts over.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el || composing.current || el.value === value) return;
    if (document.activeElement !== el) {
      renew(({ turn }) => ({ ...moved(written(el), value), turn: turn + 1 }));
      return;
    }
    following.current = true;
    follow(el, value);
    following.current = false;
  }, [value, readOnly]);
  useLayoutEffect(() => {
    if (field.turn) input.current?.setSelectionRange(field.start, field.end);
  }, [field]);

  /** The browser keeps the cursor above the keyboard, but it does not know about the bar on top. */
  function clear() {
    const el = input.current;
    const keys = root.current?.querySelector<HTMLElement>('.writing-keys[data-keyboard=true]');
    if (el && keys && document.activeElement === el)
      reveal(el, el.selectionEnd, keys.getBoundingClientRect().top);
  }
  useEffect(() => {
    if (typing || !room) return;
    // Taken away at once, it would move a button from under the finger that is pressing it.
    const timer = window.setTimeout(() => makeRoom(0), 400);
    return () => clearTimeout(timer);
  }, [typing, room]);
  const cleared = useRef(clear);
  cleared.current = clear;
  useLayoutEffect(() => {
    if (room) cleared.current();
  }, [room]);
  function look() {
    const el = input.current;
    if (!el) return;
    if (phone) clear();
    leaving.current = false;
    const caret = el.selectionStart === el.selectionEnd && document.activeElement === el;
    const found = caret ? triggerAt(el.value, el.selectionStart) : undefined;
    if (found?.from !== closed.current) closed.current = -1;
    const next = closed.current >= 0 ? undefined : found;
    if (next?.query !== trigger?.query || next?.from !== trigger?.from) setActive(0);
    if (next || trigger) setTrigger(next);
    const from = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1;
    setListed(itemPattern.test(el.value.slice(from, from + 80)));
  }
  function close() {
    closed.current = trigger?.from ?? -1;
    setTrigger(undefined);
  }
  function apply(next: Written) {
    const el = input.current;
    if (!el) return;
    if (next.text.length > max && next.text.length > el.value.length) {
      setNote('There is no room left for that.');
      return;
    }
    type(el, next);
    look();
  }
  const use = (command: (s: Written) => Written) => () => {
    if (input.current) apply(command(written(input.current)));
  };
  /** Begins a `/` or `[[` for people who would rather press a button. */
  const begin = (sign: '/' | '[[') =>
    use((s) => {
      const words = s.text.slice(s.start, s.end);
      const about = sign === '[[' && !/[[\]|\n]/.test(words);
      const at = about ? s : { ...s, start: s.end };
      const gap = at.start && /\S/.test(s.text[at.start - 1] ?? '') ? ' ' : '';
      return insert(at, gap + sign + (about ? words : ''));
    });

  let options: Option[] = [];
  if (trigger?.kind === 'block')
    options = findPieces([...pieces, ...extra], trigger.query).map((piece) => ({
      id: piece.id,
      label: piece.label,
      choose: use(({ text, end }) =>
        piece.run({
          text: text.slice(0, trigger.from) + text.slice(end),
          start: trigger.from,
          end: trigger.from,
        }),
      ),
    }));
  else if (trigger) {
    options = findRecords(index, trigger.query, self).map((item) => ({
      id: `${item.pluginId}:${item.id}`,
      label: item.title,
      hint: describe(item),
      choose: () => {
        const title = linkable(item.title);
        use((s) => complete(s, trigger.from, title))();
        onLinked?.(item, title);
      },
    }));
    const title = linkable(trigger.query);
    if (title && onCreate && !resolve(title, none, index))
      options.push({
        id: 'new',
        label: createLabel(title),
        choose: () => {
          use((s) => complete(s, trigger.from, title))();
          onCreate(title);
        },
      });
  }
  const linking = trigger?.kind === 'link';
  const ask = useRef(survey);
  ask.current = survey;
  useEffect(() => {
    if (linking) ask.current?.();
  }, [linking]);
  const open = options.length > 0;
  const at = Math.min(active, options.length - 1);
  const optionId = (i: number) => `${id}-option-${i}`;
  const shut = useRef(close);
  shut.current = close;

  useEffect(() => {
    if (!open) return;
    // Heard before a sheet around this field hears it, which would close with everything in it.
    const keys = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      shut.current();
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [open]);
  useLayoutEffect(() => {
    const [el, list] = [input.current, menu.current];
    if (!open || !el || !list || !trigger) return;
    const spot = spotOf(el, trigger.from);
    const vv = window.visualViewport;
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const keys = root.current?.querySelector<HTMLElement>('.writing-keys')?.offsetHeight ?? 0;
    const below = bottom - keys - spot.screen;
    const above = spot.screen - spot.height - (vv?.offsetTop ?? 0);
    const up = below < list.offsetHeight && above > below;
    list.style.top = `${up ? spot.top - list.offsetHeight : spot.top + spot.height}px`;
    const room = (list.parentElement?.clientWidth ?? 0) - list.offsetWidth;
    list.style.left = `${Math.max(0, Math.min(spot.left, room))}px`;
    list.querySelector('[aria-selected=true]')?.scrollIntoView?.({ block: 'nearest' });
  });

  const listens = !!children;
  useEffect(() => {
    if (!listens) return;
    const heard = () => {
      const el = input.current;
      const words = getSelection();
      if (el && document.activeElement === el)
        select(el.value.slice(el.selectionStart, el.selectionEnd).trim());
      else if (words && !words.isCollapsed && reader.current?.contains(words.anchorNode))
        select(reader.current.contains(words.focusNode) ? words.toString().trim() : '');
      // On the way from the words to a button beside them, they are still what is meant.
      else if (!root.current?.contains(document.activeElement)) select('');
    };
    document.addEventListener('selectionchange', heard);
    return () => document.removeEventListener('selectionchange', heard);
  }, [listens]);

  useImperativeHandle(ref, () => ({
    focus: () => input.current?.focus(),
    insert: (text) => use((s) => insert(s, text))(),
    jump(number) {
      const el = input.current;
      if (el && writes) {
        goTo(el, el.value.split('\n').slice(0, number).join('\n').length + (number ? 1 : 0));
        return;
      }
      const target = reader.current?.querySelector<HTMLElement>(`[data-line="${number}"]`);
      target?.scrollIntoView({ block: 'start' });
      target?.focus({ preventScroll: true });
    },
  }));

  function press(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (note) setNote('');
    const command = apple ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    const bare = !e.metaKey && !e.ctrlKey && !e.altKey;
    // Rooms have shortcuts of one letter. None of them may hear what is being written.
    if (bare && e.key.length === 1) e.stopPropagation();
    if (open && bare && !e.shiftKey) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) setActive((at + step + options.length) % options.length);
      else if (e.key === 'Enter' || e.key === 'Tab') options[at]?.choose();
      if (step || e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        return;
      }
    }
    if (e.key === 'Escape') {
      leaving.current = true;
      return;
    }
    const s = written(e.currentTarget);
    let next = s;
    if (command && !e.altKey && !e.shiftKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') next = wrap(s, '**');
      else if (key === 'i') next = wrap(s, '*');
      // With nothing selected the same keys open the palette, as everywhere else.
      else if (key === 'k' && s.start !== s.end) next = link(s);
      else if (key === 'enter') next = tick(s);
    } else if (bare && e.key === 'Enter' && !e.shiftKey) next = enter(s);
    else if (bare && e.key === 'Tab' && !leaving.current) next = (e.shiftKey ? outdent : indent)(s);
    if (next === s) return;
    e.preventDefault();
    e.stopPropagation();
    apply(next);
  }
  function pasted(e: ClipboardEvent<HTMLTextAreaElement>) {
    const clip = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    const s = written(e.currentTarget);
    const next = paste(s, clip);
    if (next !== s) {
      e.preventDefault();
      apply(next);
      return;
    }
    const over = s.text.length - (s.end - s.start) + clip.length - max;
    if (over > 0)
      setNote(`The last ${over.toLocaleString()} characters did not fit and were left out.`);
  }

  /** Beside the text a tick is an edit like any other, so undo takes it back too. */
  function ticked(number: number) {
    const el = input.current;
    const next = toggleLine(value, number);
    if (!el || !writes) {
      onChange(next);
      return;
    }
    const box = document.activeElement;
    type(el, { ...written(el), text: next });
    if (box instanceof HTMLElement) box.focus({ preventScroll: true });
  }

  const bold = { id: 'bold', label: 'Bold', icon: Bold, run: use((s) => wrap(s, '**')), key: 'b' };
  const list = { id: 'list', label: 'Bullet list', icon: List, run: use((s) => line(s, 'bullet')) };
  const check: Tool = {
    id: 'check',
    label: 'Checklist',
    icon: ListChecks,
    run: use((s) => line(s, 'check')),
  };
  const heading: Tool = {
    id: 'heading',
    label: 'Heading',
    icon: Heading2,
    run: use((s) => line(s, 'heading')),
    apart: true,
  };
  const record: Tool = {
    id: 'record',
    label: 'Link to a record',
    icon: Brackets,
    run: begin('[['),
    apart: true,
  };
  const more: Tool = { id: 'more', label: 'Insert', icon: Plus, run: begin('/') };
  const tools: Tool[] = [
    bold,
    { id: 'italic', label: 'Italic', icon: Italic, run: use((s) => wrap(s, '*')), key: 'i' },
    { id: 'mark', label: 'Highlight', icon: Highlighter, run: use((s) => wrap(s, '==')) },
    { id: 'code', label: 'Code', icon: Code, run: use((s) => wrap(s, '`')) },
    { id: 'link', label: 'Link', icon: Link, run: use(link), key: 'k' },
    heading,
    list,
    {
      id: 'number',
      label: 'Numbered list',
      icon: ListOrdered,
      run: use((s) => line(s, 'number')),
    },
    check,
    { id: 'quote', label: 'Quote', icon: Quote, run: use((s) => line(s, 'quote')) },
    record,
    more,
  ];
  // A phone has no Tab key, so inside a list two of the six change the level.
  const six: Tool[] = [
    check,
    bold,
    record,
    ...(listed
      ? [
          { id: 'out', label: 'One level up', icon: IndentDecrease, run: use(outdent) },
          { id: 'in', label: 'One level deeper', icon: IndentIncrease, run: use(indent) },
        ]
      : [list, heading]),
    more,
  ];

  const left = Math.max(0, max - value.length);
  const near = !readOnly && value.length >= max * 0.8;
  const follows = onOpen || onMissing;
  const handoff = selected && children?.(selected);
  const beside = handoff && (
    // Pressing a button here must not let go of the words it is about.
    // biome-ignore lint/a11y/noStaticElementInteractions: it only keeps the selection
    <div className="writing-handoff line" onMouseDown={(e) => e.preventDefault()}>
      <span className="quiet">With the selection</span>
      {handoff}
    </div>
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only notices where the focus is
    <div
      ref={root}
      className="writing"
      data-mode={mode}
      onFocus={(e) => {
        const at = e.target as HTMLElement;
        setTyping(at === input.current || !!at.closest('.writing-keys'));
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setTyping(false);
      }}
    >
      {!readOnly && offered.length > 1 && (
        <Tabs
          values={offered.map((m) => names[m])}
          value={names[mode]}
          set={(name) => {
            const next = offered.find((m) => names[m] === name) ?? 'write';
            setOwn(next);
            onMode?.(next);
          }}
        />
      )}
      {writes && !phone && <Tools tools={tools} />}
      <div className="writing-pages">
        {!readOnly && (
          // It only steps aside while reading, so undo and the cursor are still there afterwards.
          <div className="writing-page" hidden={!writes}>
            <textarea
              key={field.turn}
              ref={input}
              className="paper"
              aria-label={label}
              aria-describedby={`${id}-keys`}
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-controls={open ? `${id}-options` : undefined}
              aria-activedescendant={open ? optionId(at) : undefined}
              maxLength={max}
              placeholder={placeholder}
              defaultValue={field.text}
              onChange={(e) => {
                if (following.current) return;
                onChange(e.target.value);
                look();
              }}
              onSelect={look}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={() => {
                composing.current = false;
              }}
              onBlur={() => {
                leaving.current = false;
                setTrigger(undefined);
              }}
              onKeyDown={press}
              onPaste={pasted}
            />
            {open && (
              <div
                ref={menu}
                id={`${id}-options`}
                role="listbox"
                aria-label={trigger?.kind === 'link' ? 'Link to a record' : 'Insert'}
                className="writing-menu"
              >
                {options.map((option, i) => (
                  <button
                    key={option.id}
                    id={optionId(i)}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={i === at}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={option.choose}
                  >
                    <span>{option.label}</span>
                    {option.hint && <small>{option.hint}</small>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {mode !== 'write' && (
          <div ref={reader} className="writing-read">
            <Prose
              body={value}
              toggle={readOnly ? undefined : ticked}
              onWikiLink={
                follows &&
                ((title) => {
                  const target = addressOf(title, links, index);
                  if (target) onOpen?.(target);
                  else onMissing?.(title);
                })
              }
              leads={(title) => !!addressOf(title, links, index)}
              onLine={onLine}
              lineLabel={lineLabel}
            />
          </div>
        )}
      </div>
      {!(phone && typing) && beside}
      {(note || near) && (
        <div className="writing-limit line">
          <p className="quiet">{note || `${left.toLocaleString()} characters left`}</p>
          {near && nearEnd}
        </div>
      )}
      {!readOnly && (
        <>
          <p id={`${id}-keys`} className="sr-only">
            In a list, Tab and Shift Tab change the level. Press Escape first to leave with Tab.
          </p>
          <p className="sr-only" role="status">
            {open
              ? `${options.length} suggestions. Up and down to choose, Enter to take one.`
              : note || (near ? (left ? 'This page is nearly full.' : 'This page is full.') : '')}
          </p>
        </>
      )}
      {room > 0 && <div style={{ height: room }} />}
      {phone && typing && writes && (
        <KeyboardBar tools={six} placed={makeRoom}>
          {beside}
        </KeyboardBar>
      )}
    </div>
  );
}
