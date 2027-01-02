import { type Item, makeItem, useItems } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { references } from '@core/links/graph';
import { Prose } from '@core/ui/Prose';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import { TagInput } from '@core/ui/TagInput';
import {
  addDaysLocalDate as addDays,
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  listDaysLocalDate as listDays,
} from '@shared/dates/localDate';
import type { CustomField, CustomModuleDefinition } from '@shared/schemas/base';
import { type FormEvent, useId, useState } from 'react';
import { Columns, Trend } from '../../design-system/Charts';
import { Crest } from '../../design-system/Crest';
import { Dated } from '../../design-system/Dated';
import { Action, Heading, Problem } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import {
  currencyOf,
  gather,
  gatherByDay,
  labelOf,
  measured,
  settled,
  shown,
  type Values,
  written,
} from './values';

export interface ForgeRecordPayload {
  title: string;
  date: string;
  values: Values;
  notes: string;
  areaId?: string;
  tags: string[];
  links: import('@core/links/types').Reference[];
  activity: Record<string, number>;
}
type Entry = Item<ForgeRecordPayload>;
type Model = ReturnType<typeof useItems<ForgeRecordPayload>>;

/** The inputs for a definition, in its own order. The builder shows the same ones as a live sample. */
export function EntryFields({
  fields,
  values,
  set,
  currency,
}: {
  fields: CustomField[];
  values: Values;
  set: (next: Values) => void;
  currency: string;
}) {
  const id = useId();
  const put = (key: string, value: Values[string]) => set({ ...values, [key]: value });
  return fields.map((f) => {
    const label = labelOf(f);
    const text = String(values[f.key] ?? '');
    if (f.kind === 'boolean')
      return (
        <label key={f.key} className="check-line">
          <input
            type="checkbox"
            checked={values[f.key] === true}
            onChange={(e) => put(f.key, e.target.checked)}
          />
          {label}
        </label>
      );
    if (f.kind === 'scale')
      return (
        <fieldset key={f.key} className="field">
          <legend>{label}, from 1 to 5</legend>
          <div className="filters">
            {[1, 2, 3, 4, 5].map((n) => (
              <Action
                key={n}
                aria-pressed={values[f.key] === n}
                onClick={() => put(f.key, values[f.key] === n ? '' : n)}
              >
                {n}
              </Action>
            ))}
          </div>
        </fieldset>
      );
    const money = f.kind === 'currency';
    const unit = money ? currencyOf(f, currency) : f.unit;
    const at = `${id}-${f.key}`;
    const caption = unit ? `${label} (${unit})` : label;
    return (
      <div key={f.key} className="field">
        <label htmlFor={at}>{caption}</label>
        {f.kind === 'select' ? (
          <select
            id={at}
            required={f.required}
            value={text}
            onChange={(e) => put(f.key, e.target.value)}
          >
            <option value="">Not set</option>
            {(f.options ?? []).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : f.kind === 'markdown' ? (
          <textarea
            id={at}
            required={f.required}
            rows={3}
            maxLength={4000}
            value={text}
            onChange={(e) => put(f.key, e.target.value)}
          />
        ) : f.kind === 'number' ? (
          <input
            id={at}
            type="number"
            step="any"
            required={f.required}
            value={text}
            onChange={(e) => put(f.key, e.target.value === '' ? '' : Number(e.target.value))}
          />
        ) : (
          <input
            id={at}
            type={f.kind === 'date' ? 'date' : 'text'}
            required={f.required}
            {...(money
              ? {
                  inputMode: 'decimal' as const,
                  maxLength: 40,
                  placeholder: '0.00',
                }
              : { maxLength: 140 })}
            value={money ? written(f, values[f.key], currency) : text}
            onChange={(e) => put(f.key, e.target.value)}
          />
        )}
      </div>
    );
  });
}

function EntryForm({
  def,
  model,
  item,
  done,
}: {
  def: CustomModuleDefinition;
  model: Model;
  item?: Entry;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [opened] = useState(item);
  const old = opened?.payload;
  const [title, name] = useState(old?.title ?? '');
  const [date, on] = useState<string>(old?.date ?? today);
  const [notes, write] = useState(old?.notes ?? '');
  const [tags, tag] = useState<string[]>(old?.tags ?? []);
  const [values, set] = useState<Values>(() => old?.values ?? {});
  const [error, fail] = useState('');
  function save(e: FormEvent) {
    e.preventDefault();
    if (!isValidLocalDate(date)) return;
    const first = def.fields[0];
    // Only what was entered is kept, so a skipped field never turns into a zero in a total.
    const { displayCurrency } = model.profile;
    const typed = { ...values };
    for (const f of def.fields) {
      const text = typed[f.key];
      if (f.kind !== 'currency' || typeof text !== 'string' || !text.trim()) continue;
      const exact = settled(f, text, displayCurrency);
      if (exact === null) return fail(`${labelOf(f)}: “${text}” does not read as an amount.`);
      typed[f.key] = exact;
    }
    const kept = Object.fromEntries(
      Object.entries(typed)
        .map(([key, v]) => [key, typeof v === 'string' ? v.trim() : v] as const)
        .filter(([, v]) => v !== ''),
    );
    const patch = {
      title:
        title.trim() ||
        (first && shown(first, kept[first.key], displayCurrency)) ||
        def.displayName,
      date,
      values: kept,
      notes: notes.trim(),
      tags,
      links: references(notes, model.index, old?.links ?? [], model.space.root),
    };
    if (opened && old) {
      const { [old.date]: count = 1, ...others } = old.activity ?? {};
      const activity = old.date === date ? old.activity : { ...others, [date]: count };
      if (!model.edit(opened, { ...opened, payload: { ...old, ...patch, activity } })) return;
    } else
      void model.save(
        makeItem(model.uid, { ...patch, areaId: def.areaId, activity: { [date]: 1 } }, !model.mine),
      );
    done();
  }
  return (
    <form className="stack" onSubmit={save}>
      <div className="controls">
        <label className="field">
          Entry title
          <input
            maxLength={120}
            placeholder="Optional"
            value={title}
            onChange={(e) => name(e.target.value)}
          />
        </label>
        <label className="field">
          Date
          <input type="date" required value={date} onChange={(e) => on(e.target.value)} />
        </label>
      </div>
      <EntryFields
        fields={def.fields}
        values={values}
        set={set}
        currency={model.profile.displayCurrency}
      />
      <label className="field">
        Notes
        <textarea
          rows={3}
          maxLength={2000}
          placeholder="Use [[double brackets]] to link something"
          value={notes}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <TagInput value={tags} onChange={tag} />
      {error && <Problem>{error}</Problem>}
      <div className="sheet-actions">
        <Action type="submit" tone="primary">
          Save entry
        </Action>
      </div>
    </form>
  );
}

const dayOf = (item: Entry): Day => {
  const day = item.payload.date || item.createdAt.slice(0, 10);
  return isValidLocalDate(day) ? day : (item.createdAt.slice(0, 10) as Day);
};
const newest = (items: Entry[]) =>
  items.toSorted(
    (a, b) => dayOf(b).localeCompare(dayOf(a)) || b.createdAt.localeCompare(a.createdAt),
  );
const gist = (def: CustomModuleDefinition, item: Entry, currency: string) =>
  def.fields
    .flatMap((f) => {
      const value = shown(f, item.payload.values?.[f.key], currency);
      return value && value !== item.payload.title ? `${labelOf(f)}: ${value}` : [];
    })
    .slice(0, 3)
    .join(' · ');

export function createCustomCapture(def: CustomModuleDefinition) {
  return function CustomCapture({ onComplete }: { onComplete: () => void }) {
    const model = useItems<ForgeRecordPayload>(def.id);
    return <EntryForm def={def} model={model} done={onComplete} />;
  };
}

export function createCustomWidget(def: CustomModuleDefinition) {
  return function CustomWidget() {
    const model = useItems<ForgeRecordPayload>(def.id);
    // The dashboard loads only the latest few entries, so this never claims to be a total.
    const recent = newest(model.items).slice(0, 3);
    return (
      <div className="widget stack">
        <Crest
          kicker={def.displayName}
          title={recent.length ? 'Latest entries' : 'Nothing logged yet'}
          door={`Open ${def.displayName}`}
          go={() => model.navigate(`/p/${def.id}`)}
        />
        {recent.length ? (
          <div className="entries">
            {recent.map((item) => (
              <div key={item.id} className="entry">
                <div className="entry-name">
                  <strong>{item.payload.title}</strong>
                  <small>
                    {[format(dayOf(item)), gist(def, item, model.profile.displayCurrency)]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          def.shortDescription && <p className="quiet">{def.shortDescription}</p>
        )}
      </div>
    );
  };
}

function Measure({
  def,
  items,
  today,
}: {
  def: CustomModuleDefinition;
  items: Entry[];
  today: Day;
}) {
  const field = measured(def);
  const latest = newest(items)[0];
  const days = listDays(addDays(today, -29), today);
  const byDay = field ? gatherByDay(field, items) : undefined;
  const values = days.map((d) => byDay?.get(d) ?? null);
  const Chart = field?.kind === 'scale' ? Trend : Columns;
  const all =
    field &&
    gather(
      field,
      items.map((i) => i.payload.values?.[field.key]),
    );
  const say = (n: number) => `${n}${field?.unit ? ` ${field.unit}` : ''}`;
  return (
    <aside className="leaf custom-measure">
      <dl className="facts">
        <dt>Entries</dt>
        <dd>{items.length}</dd>
        {latest && (
          <>
            <dt>Latest</dt>
            <dd>{format(dayOf(latest))}</dd>
          </>
        )}
        {field && all !== null && all !== undefined && (
          <>
            <dt>
              {field.kind === 'scale' ? 'Average' : 'Total'} {labelOf(field).toLowerCase()}
            </dt>
            <dd>{field.kind === 'scale' ? `${all} of 5` : say(all)}</dd>
          </>
        )}
      </dl>
      {field && values.filter((v) => v !== null).length > 1 && (
        <Chart
          label={`${labelOf(field)}, last 30 days`}
          labels={days.map((d) => format(d, undefined, { day: 'numeric', month: 'short' }))}
          series={[{ id: field.key, label: labelOf(field), values, slot: 1 }]}
          format={say}
          axis={String}
          height={132}
        />
      )}
    </aside>
  );
}

export function createCustomRoute(def: CustomModuleDefinition) {
  return function CustomRoute() {
    const model = useItems<ForgeRecordPayload>(def.id);
    const today = getTodayLocalDate(model.profile.timezone);
    const currency = model.profile.displayCurrency;
    const { active, open } = useOpenRecord(model, def.id);
    const [adding, add] = useState(false);
    const [editing, edit] = useState(false);
    const items = newest(model.items);
    const days = [...new Set(items.map(dayOf))];

    useRoomVerbs([
      model.canAdd && ['Log entry', () => add(true)],
      model.mine && ['Forge', () => model.navigate('/forge')],
    ]);
    const close = () => {
      open(undefined);
      edit(false);
    };
    const row = (item: Entry) => (
      <div key={item.id} className="entry">
        <button type="button" className="entry-name" onClick={() => open(item.id)}>
          <strong>{item.payload.title}</strong>
          <small>
            {gist(def, item, currency) || item.payload.notes.slice(0, 80) || 'No details'}
          </small>
        </button>
      </div>
    );
    return (
      <div className="page broad custom-page showcase">
        <Heading
          room="forge"
          title={def.displayName}
          kicker={`${model.space.title} · Made in the Forge`}
          tip={<Tip about="forge.module" name="your own module" of={def.id} />}
        >
          {model.mine && (
            <Action tone="ghost" onClick={() => model.navigate('/forge')}>
              Forge
            </Action>
          )}
          {model.canAdd && (
            <Action tone="primary" onClick={() => add(true)}>
              Log entry
            </Action>
          )}
        </Heading>
        <div className="page-stock">
          {def.shortDescription && <p className="quiet">{def.shortDescription}</p>}
          {items.length ? (
            <div className="spread">
              <div className="custom-days">
                {def.cadence === 'collection' ? (
                  <div className="entries">
                    {items
                      .toSorted((a, b) => a.payload.title.localeCompare(b.payload.title))
                      .map(row)}
                  </div>
                ) : (
                  days.map((day) => (
                    <Dated key={day} day={day} today={today}>
                      {items.filter((i) => dayOf(i) === day).map(row)}
                    </Dated>
                  ))
                )}
              </div>
              <Measure def={def} items={items} today={today} />
            </div>
          ) : (
            <Empty motif="sprouts">
              <h2>Ready for your first entry.</h2>
              <p>
                Log the first one. Entries also appear in The River, Insights, Goals and your
                backups.
              </p>
              {model.canAdd && (
                <Action tone="tonal" onClick={() => add(true)}>
                  Log your first entry
                </Action>
              )}
            </Empty>
          )}
        </div>
        {adding && (
          <Sheet stowable title={`Log ${def.displayName}`} close={() => add(false)}>
            <EntryForm def={def} model={model} done={() => add(false)} />
          </Sheet>
        )}
        {active && (
          <Sheet stowable title={active.payload.title} close={close}>
            {editing ? (
              <EntryForm def={def} model={model} item={active} done={() => edit(false)} />
            ) : (
              <>
                <dl className="facts">
                  <dt>Date</dt>
                  <dd>{format(dayOf(active))}</dd>
                  {def.fields.map((f) => (
                    <div key={f.key} className="contents">
                      <dt>{labelOf(f)}</dt>
                      <dd className="record-text">
                        {shown(f, active.payload.values?.[f.key], currency) ?? (
                          <span className="quiet">Not entered</span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                {active.payload.notes && <Prose body={active.payload.notes} />}
                {active.payload.tags.length > 0 && (
                  <p className="quiet">{active.payload.tags.map((t) => `#${t}`).join(' ')}</p>
                )}
                <RecordFoot
                  model={model}
                  item={active}
                  plugin={def.id}
                  sharing={def.sharingTier === 'circle_and_grant'}
                  edit={() => edit(true)}
                  close={close}
                />
              </>
            )}
          </Sheet>
        )}
      </div>
    );
  };
}
