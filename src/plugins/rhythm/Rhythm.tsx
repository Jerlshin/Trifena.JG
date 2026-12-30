import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { Related } from '@core/links/Related';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { TagInput } from '@core/ui/TagInput';
import {
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { type ChangeEvent, useState } from 'react';

export interface RhythmEntry {
  kind: 'event' | 'countdown' | 'timeblock';
  title: string;
  date: LocalDateString;
  time?: string;
  durationMins?: number;
  repeatYearly?: boolean;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

/** Pure client-side RFC-5545 `.ics` reader & exporter (zero npm dependencies). */
export function parseIcsEvents(
  raw: string,
): Array<{ title: string; date: LocalDateString; body: string }> {
  const blocks = raw.split(/BEGIN:VEVENT/i).slice(1);
  const out: Array<{ title: string; date: LocalDateString; body: string }> = [];
  for (const b of blocks) {
    const summary = /SUMMARY[^:]*:([^\r\n]+)/i.exec(b)?.[1]?.trim();
    const dt = /DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/i.exec(b);
    const desc = /DESCRIPTION[^:]*:([^\r\n]+)/i.exec(b)?.[1]?.trim() ?? '';
    if (!summary || !dt) continue;
    const candidate = `${dt[1]}-${dt[2]}-${dt[3]}`;
    if (isValidLocalDate(candidate)) {
      out.push({ title: summary.slice(0, 120), date: candidate, body: desc.slice(0, 400) });
    }
  }
  return out.slice(0, 40);
}

export function exportIcs(items: Item<RhythmEntry>[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Trifena//Rhythm//EN',
    ...items.flatMap((item) => {
      const d = item.payload.date.replaceAll('-', '');
      return [
        'BEGIN:VEVENT',
        `UID:${item.id}@trifena.local`,
        `DTSTART;VALUE=DATE:${d}`,
        `SUMMARY:${item.payload.title.replace(/[\r\n]/g, ' ')}`,
        ...(item.payload.body
          ? [`DESCRIPTION:${item.payload.body.replace(/[\r\n]/g, ' ').slice(0, 300)}`]
          : []),
        'END:VEVENT',
      ];
    }),
    'END:VCALENDAR',
  ];
  return lines.join('\r\n');
}

function countdownText(target: LocalDateString, today: LocalDateString): string {
  const d = diff(today, target);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d > 1) return `In ${d} days`;
  if (d === -1) return 'Yesterday';
  return `${Math.abs(d)} days ago`;
}

function Form({
  model,
  done,
}: {
  model: ReturnType<typeof useItems<RhythmEntry>>;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [kind, setKind] = useState<RhythmEntry['kind']>('countdown');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<string>(today);
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState('');
  const [repeatYearly, setRepeatYearly] = useState(false);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !isValidLocalDate(date)) return;
        const entry: RhythmEntry = {
          kind,
          title: title.trim(),
          date,
          ...(time ? { time } : {}),
          ...(duration ? { durationMins: Number(duration) } : {}),
          repeatYearly,
          body: body.trim(),
          tags,
          links: [],
          activity: { [date]: 1 },
        };
        void model.save(makeItem(model.uid, entry, !model.mine));
        done();
      }}
    >
      <Tabs values={['countdown', 'event', 'timeblock'] as const} value={kind} set={setKind} />
      <label className="field">
        Title
        <input
          required
          maxLength={120}
          placeholder={kind === 'countdown' ? 'Kyoto trip, Anniversary…' : 'Dentist, Deep work…'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="split">
        <label className="field">
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {kind !== 'countdown' && (
          <label className="field">
            Time (optional)
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        )}
        {kind === 'timeblock' && (
          <label className="field">
            Minutes
            <input
              type="number"
              min={5}
              max={480}
              placeholder="45"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </label>
        )}
      </div>
      <label className="line">
        <input
          type="checkbox"
          checked={repeatYearly}
          onChange={(e) => setRepeatYearly(e.target.checked)}
        />
        Repeat yearly (anniversary / birthday)
      </label>
      <label className="field">
        Notes
        <textarea maxLength={1500} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <button
        type="submit"
        className="action primary"
        disabled={!title.trim() || !isValidLocalDate(date)}
      >
        Save {kind}
      </button>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Form model={useItems<RhythmEntry>('rhythm')} done={onComplete} />;
}

export function Widget() {
  const model = useItems<RhythmEntry>('rhythm');
  const today = getTodayLocalDate(model.profile.timezone);
  const upcoming = [...model.items]
    .filter((i) => i.payload.date >= today)
    .sort((a, b) => a.payload.date.localeCompare(b.payload.date))
    .slice(0, 4);
  return (
    <div className="widget stack">
      <span className="eyebrow">Rhythm &amp; Countdowns</span>
      <h2>Coming Up</h2>
      {upcoming.length ? (
        upcoming.map((item) => (
          <div key={item.id} className="line rule">
            <span className="grow min-w-0">
              <strong>{item.payload.title}</strong>
              <span className="block quiet">
                {format(item.payload.date)}
                {item.payload.time ? ` · ${item.payload.time}` : ''}
              </span>
            </span>
            <span className="pill accent tabular-nums">
              {countdownText(item.payload.date, today)}
            </span>
          </div>
        ))
      ) : (
        <p className="quiet">Add a countdown or gentle time-block to anchor what’s ahead.</p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/rhythm')}>
        Open rhythm
      </button>
    </div>
  );
}

export default function Rhythm() {
  const model = useItems<RhythmEntry>('rhythm');
  const ctx = model.context('rhythm');
  const showCountdowns = featureEnabled(ctx.settings, 'countdowns', true);
  const showIcs = featureEnabled(ctx.settings, 'ics', true);
  const today = getTodayLocalDate(model.profile.timezone);
  const [tab, setTab] = useState<'Agenda' | 'Countdowns'>('Agenda');
  const [adding, setAdding] = useState(false);
  const [active, setActive] = useState<Item<RhythmEntry>>();

  const sorted = [...model.items].sort((a, b) => a.payload.date.localeCompare(b.payload.date));
  const countdowns = sorted.filter((i) => i.payload.kind === 'countdown');
  const agenda = sorted.filter((i) => i.payload.kind !== 'countdown');

  async function importIcs(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const parsed = parseIcsEvents(await file.text());
    for (const ev of parsed) {
      await model.save(
        makeItem(
          model.uid,
          {
            kind: 'event',
            title: ev.title,
            date: ev.date,
            body: ev.body,
            tags: ['imported'],
            links: [],
            activity: { [ev.date]: 1 },
          },
          !model.mine,
        ),
      );
    }
    useShellStore
      .getState()
      .pushToast({ message: `Imported ${parsed.length} calendar events`, tone: 'positive' });
  }

  return (
    <div className="page">
      <span className="eyebrow">
        {model.space.title} · {format(today)}
      </span>
      <div className="line">
        <h1 className="grow">Time, Rhythm &amp; Countdowns</h1>
        <ModuleMenu pluginId="rhythm" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => setAdding(true)}>
            Add event
          </button>
        )}
      </div>

      {showCountdowns && (
        <Tabs values={['Agenda', 'Countdowns'] as const} value={tab} set={setTab} />
      )}

      {tab === 'Countdowns' && showCountdowns ? (
        countdowns.length ? (
          <div className="split">
            {countdowns.map((item) => (
              <section key={item.id} className="panel stack tight">
                <span className="eyebrow">{format(item.payload.date)}</span>
                <strong className="hero">{countdownText(item.payload.date, today)}</strong>
                <h2>{item.payload.title}</h2>
                {item.payload.body && <p className="quiet">{item.payload.body}</p>}
                <div className="line">
                  <button type="button" className="action ghost" onClick={() => setActive(item)}>
                    Details
                  </button>
                  {model.canEdit(item) && (
                    <button
                      type="button"
                      className="action ghost"
                      onClick={() => model.trash(item)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <Empty>Name a trip, anniversary, or milestone to count down toward calmly.</Empty>
        )
      ) : agenda.length ? (
        <div className="panel">
          {agenda.map((item) => (
            <button
              key={item.id}
              type="button"
              className="list-button rule"
              onClick={() => setActive(item)}
            >
              <span className="grow">
                <strong>{item.payload.title}</strong>
                <span className="block quiet">
                  {format(item.payload.date)}
                  {item.payload.time ? ` · ${item.payload.time}` : ''}
                  {item.payload.durationMins ? ` · ${item.payload.durationMins}m` : ''}
                </span>
              </span>
              <span className="pill tabular-nums">{countdownText(item.payload.date, today)}</span>
            </button>
          ))}
        </div>
      ) : (
        <Empty>A calm agenda with zero red notification pressure.</Empty>
      )}

      {showIcs && (
        <section className="panel line">
          <span className="grow quiet">
            Portable `.ics` calendar import &amp; export (100% local)
          </span>
          {model.canAdd && (
            <label className="action">
              Import .ics
              <input
                type="file"
                accept=".ics,text/calendar"
                className="sr-only"
                onChange={(e) => void importIcs(e)}
              />
            </label>
          )}
          {model.items.length > 0 && (
            <button
              type="button"
              className="action tonal"
              onClick={() => {
                const blob = new Blob([exportIcs(model.items)], { type: 'text/calendar' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `trifena-rhythm-${today}.ics`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              Export .ics
            </button>
          )}
        </section>
      )}

      <LoadMoreBar pluginId="rhythm" />

      {adding && (
        <Sheet title="New event or countdown" close={() => setAdding(false)}>
          <Form model={model} done={() => setAdding(false)} />
        </Sheet>
      )}

      {active && (
        <Sheet title={active.payload.title} close={() => setActive(undefined)}>
          <p className="quiet">
            {format(active.payload.date, undefined, { dateStyle: 'full' })}
            {active.payload.time ? ` · ${active.payload.time}` : ''}
          </p>
          {active.payload.body && <p className="whitespace-pre-wrap">{active.payload.body}</p>}
          <Related id={active.id} pluginId="rhythm" />
          {model.canEdit(active) && (
            <Sharing
              item={active}
              edit={(next) => {
                setActive(next);
                void model.save(next);
              }}
            />
          )}
          {(model.space.circle || active.shared) && <Comments item={active} plugin="rhythm" />}
        </Sheet>
      )}
    </div>
  );
}
