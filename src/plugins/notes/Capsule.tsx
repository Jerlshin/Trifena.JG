import { useSpace } from '@core/connections/Spaces';
import { base, change, revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useShellStore } from '@core/state/shellStore';
import { Prose } from '@core/ui/Prose';
import { dropVersions } from '@core/writing/versions';
import {
  addDaysLocalDate as addDays,
  addMonthsLocalDate as addMonths,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  localMidnightMillis,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useEffect, useState } from 'react';
import { type Note, sealedWords } from './engine';

/** The hidden text of one note. Written once when sealing and never changed. */
interface Capsule extends BaseDocument {
  author: string;
  unlockAt: number;
  body: string;
  links: Note['links'];
}
/** The letter sealed a moment ago. Only that one closes before the eyes of whoever sealed it. */
let justSealed = '';
const longDate = { day: 'numeric', month: 'long', year: 'numeric' } as const;

/** Moves the text out of the note in one write, so there is never a moment with two copies. */
export function SealForm({ prepare }: { prepare: () => Promise<Item<Note> | null> }) {
  const { repo, space, profile } = useSpace();
  const path = `${space.root}/modules/notes/items`;
  const today = getTodayLocalDate(profile.timezone);
  const [date, set] = useState<string>(addMonths(today, 12));
  const [error, fail] = useState('');
  const ready = isValidLocalDate(date) && date > today;
  const presets = [
    ['In a month', addMonths(today, 1)],
    ['In a year', addMonths(today, 12)],
    ['In five years', addMonths(today, 60)],
  ] as const;
  async function seal() {
    if (!ready || !isValidLocalDate(date)) return;
    fail('');
    const note = await prepare();
    if (!note) {
      fail('Save this note first, then seal it.');
      return;
    }
    const unlockAt = localMidnightMillis(date, profile.timezone);
    // Each sealing has its own identifier. A note opened once can be sealed again later.
    const capsule: Capsule = {
      ...base(`${note.id}_${unlockAt}`),
      author: profile.uid,
      unlockAt,
      body: note.payload.body,
      links: note.payload.links,
    };
    const next = revise(note, {
      payload: {
        ...note.payload,
        body: '',
        links: [],
        capsule: { unlockDate: date, unlockAt, timezone: profile.timezone, opened: false },
        // This save goes past the usual one, which would work the day out.
        soon: date,
      },
    });
    justSealed = note.id;
    try {
      await repo.write([
        change(`${space.root}/capsules`, capsule),
        change(path, next, note.revision),
      ]);
      // How the words were before is still on this device. A sealed letter leaves none of it behind.
      void dropVersions(profile.uid, path, note.id);
      useShellStore.getState().pushToast({ message: sealedWords(date, !!space.circle) });
    } catch {
      justSealed = '';
      fail('This note could not be sealed. Reconnect and try again.');
    }
  }
  return (
    <details className="letter">
      <summary>
        <WaxMark />
        Seal as a time capsule
      </summary>
      <div className="letter-desk">
        <Envelope state="open" />
        <Tip about="notes.capsule" name="time capsules">
          <p className="letter-date" role="status">
            {ready && isValidLocalDate(date)
              ? `To be opened on ${format(date, undefined, longDate)}`
              : 'Choose a day after today.'}
          </p>
        </Tip>
        <p className="quiet">
          {space.circle
            ? 'The words are put away until midnight at the start of the day you choose. Until then the server opens them for nobody else.'
            : 'The words are hidden until midnight at the start of the day you choose. This is a promise to yourself, not a lock: a full backup still contains them.'}{' '}
          The title stays visible, so you know it is there.
        </p>
        <div className="chips">
          {presets.map(([label, day]) => (
            <button
              type="button"
              className="action"
              key={label}
              aria-pressed={date === day}
              onClick={() => set(day)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="field">
          Opens on
          <input
            type="date"
            min={addDays(today, 1)}
            value={date}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          className="action primary"
          disabled={!ready}
          onClick={() => void seal()}
        >
          Seal this note
        </button>
      </div>
    </details>
  );
}
export function Sealed({
  item,
  model,
  close,
}: {
  item: Item<Note>;
  /** Back to the list, once the letter is in Trash. */
  close: () => void;
  model: {
    canEdit: (item: Item<Note>) => boolean;
    update: (item: Item<Note>, patch: Partial<Note>) => Promise<void> | undefined;
    trash: (item: Item<Note>) => void;
  };
}) {
  const { repo, space, profile, mine } = useSpace();
  const { capsule, title } = item.payload;
  const [now, tick] = useState(Date.now);
  const [content, reveal] = useState<Capsule>();
  const [error, fail] = useState('');
  const [fresh] = useState(() => justSealed === item.id);
  useEffect(() => {
    justSealed = '';
  }, []);
  const unlockAt = capsule?.unlockAt ?? 0;
  const ready = now >= unlockAt;
  useEffect(() => {
    if (ready) return;
    const timer = setInterval(() => tick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [ready]);
  if (!capsule) return null;
  const days = diff(getTodayLocalDate(profile.timezone), capsule.unlockDate);
  async function open() {
    fail('');
    try {
      const found = await repo.read<Capsule>(`${space.root}/capsules/${item.id}_${unlockAt}`);
      if (!found) throw Error('Missing');
      reveal(found);
    } catch {
      fail('This letter could not be opened. Check your connection and the date on this device.');
    }
  }
  return (
    <section className="manuscript capsule-page stack" aria-label={title || 'Untitled'}>
      {content ? (
        <div className="unsealed stack">
          <Envelope state="open" />
          <span className="eyebrow">
            Written {format(day(content.createdAt), undefined, longDate)}
          </span>
          <h2>{title}</h2>
          <Prose body={content.body} />
          {model.canEdit(item) && capsule && (
            <button
              type="button"
              className="action primary"
              onClick={() =>
                void model.update(item, {
                  body: content.body,
                  links: content.links,
                  capsule: { ...capsule, opened: true },
                })
              }
            >
              Return it to my notes
            </button>
          )}
        </div>
      ) : (
        <div className="seal" data-ready={ready} data-fresh={fresh}>
          <Envelope state={ready ? 'ready' : 'sealed'} />
          <h2>{title}</h2>
          <p>
            {ready
              ? 'The day has come.'
              : `Opens ${format(capsule.unlockDate, undefined, longDate)}, ${days === 1 ? 'tomorrow' : `in ${days} days`}`}
          </p>
          {ready ? (
            mine || space.circle ? (
              <button type="button" className="action primary" onClick={() => void open()}>
                Open the letter
              </button>
            ) : (
              <p className="quiet">Only its owner can open it.</p>
            )
          ) : (
            <p className="quiet">
              {sealedWords(capsule.unlockDate, !!space.circle)}. Search does not find its words.
            </p>
          )}
        </div>
      )}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {model.canEdit(item) && (
        <button
          type="button"
          className="action ghost capsule-away"
          onClick={() => {
            model.trash(item);
            close();
          }}
        >
          Move to Trash
        </button>
      )}
    </section>
  );
}
function day(iso: string) {
  return getTodayLocalDate(undefined, new Date(iso));
}
/** The back of an envelope. The flap and the wax are parts of their own, so they can move. */
function Envelope({ state }: { state: 'open' | 'sealed' | 'ready' }) {
  return (
    <svg aria-hidden="true" className="capsule-envelope" data-state={state} viewBox="0 0 240 200">
      <path className="envelope-back" d="M12 72H228V182Q228 192 218 192H22Q12 192 12 182Z" />
      {state === 'open' && (
        <>
          <path className="envelope-flap" d="M12 72L112 8Q120 3 128 8L228 72Z" />
          <path className="envelope-letter" d="M30 44H210V150H30Z" />
          <path className="envelope-lines" d="M48 64H164M48 80H186M48 96H142" />
        </>
      )}
      <path
        className="envelope-front"
        d="M12 72L104 132Q120 142 136 132L228 72V182Q228 192 218 192H22Q12 192 12 182Z"
      />
      <path className="envelope-lines" d="M16 189L98 129M224 189L142 129" />
      {state !== 'open' && (
        <>
          <path className="envelope-flap" d="M12 72H228L130 146Q120 153 110 146Z" />
          <g className="envelope-wax">
            <path d="M120 118C132 116 144 124 145 136C147 149 137 162 123 162C108 164 96 153 95 141C94 128 106 118 120 118Z" />
            <circle className="envelope-press" cx="120" cy="140" r="16.5" />
            <path
              className="envelope-press"
              d="M120 151V130M120 143C113 143 110 139 110 134C116 134 120 137 120 143ZM120 138C127 138 130 134 130 129C124 129 120 132 120 138Z"
            />
          </g>
        </>
      )}
    </svg>
  );
}
function WaxMark() {
  return (
    <svg aria-hidden="true" className="wax-mark" viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="9" />
      <circle className="envelope-press" cx="10" cy="10" r="5.5" />
    </svg>
  );
}
