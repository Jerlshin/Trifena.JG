import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { Prose } from '@core/ui/Prose';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Empty, Sheet } from '@core/ui/Surface';
import { TagInput } from '@core/ui/TagInput';
import {
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import type { CustomField, CustomModuleDefinition } from '@shared/schemas/base';
import { useState } from 'react';

export interface ForgeRecordPayload {
  title: string;
  date: string;
  values: Record<string, string | number | boolean>;
  notes: string;
  areaId?: string;
  tags: string[];
  links: import('@core/links/types').Reference[];
  activity: Record<string, number>;
}

function defaultFieldValue(f: CustomField, today: string): string | number | boolean {
  if (f.kind === 'boolean') return false;
  if (f.kind === 'scale') return 3;
  if (f.kind === 'number' || f.kind === 'currency') return 0;
  if (f.kind === 'date') return today;
  if (f.kind === 'select') return f.options?.[0] ?? '';
  return '';
}

function ForgeEntryForm({
  def,
  model,
  done,
}: {
  def: CustomModuleDefinition;
  model: ReturnType<typeof useItems<ForgeRecordPayload>>;
  done: () => void;
}) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<string>(today);
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, string | number | boolean>>(() =>
    Object.fromEntries(def.fields.map((f) => [f.key, defaultFieldValue(f, today)])),
  );

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const label =
          title.trim() ||
          String(values[def.fields[0]?.key ?? ''] ?? '').trim() ||
          `${def.displayName} · ${date}`;
        const payload: ForgeRecordPayload = {
          title: label,
          date,
          values,
          notes: notes.trim(),
          areaId: def.areaId,
          tags,
          links: references(notes, model.index, [], model.space.root),
          activity: { [date]: 1 },
        };
        void model.save(makeItem(model.uid, payload, !model.mine));
        done();
      }}
    >
      <div className="split">
        <label className="field">
          Entry title
          <input
            maxLength={120}
            placeholder={`${def.displayName} entry…`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="field">
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>

      {def.fields.map((f) => (
        <div key={f.key}>
          {f.kind === 'boolean' ? (
            <label className="line cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(values[f.key])}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked }))}
              />
              {f.label}
            </label>
          ) : f.kind === 'scale' ? (
            <div className="field">
              <span>{f.label} (1–5)</span>
              <div className="chips">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`action tabular-nums ${Number(values[f.key]) === n ? 'primary' : ''}`}
                    onClick={() => setValues((v) => ({ ...v, [f.key]: n }))}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ) : f.kind === 'select' ? (
            <label className="field">
              {f.label}
              <select
                value={String(values[f.key] ?? '')}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              >
                {(f.options ?? []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          ) : f.kind === 'markdown' ? (
            <label className="field">
              {f.label}
              <textarea
                value={String(values[f.key] ?? '')}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </label>
          ) : f.kind === 'number' || f.kind === 'currency' ? (
            <label className="field">
              {f.label}
              {f.unit ? ` (${f.unit})` : ''}
              <input
                type="number"
                step="any"
                value={Number(values[f.key] ?? 0)}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: Number(e.target.value) || 0 }))}
              />
            </label>
          ) : f.kind === 'date' ? (
            <label className="field">
              {f.label}
              <input
                type="date"
                value={String(values[f.key] ?? today)}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </label>
          ) : (
            <label className="field">
              {f.label}
              <input
                required={f.required}
                maxLength={140}
                value={String(values[f.key] ?? '')}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </label>
          )}
        </div>
      ))}

      <label className="field">
        Notes (supports [[links]])
        <textarea maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <button type="submit" className="action primary">
        Save entry
      </button>
    </form>
  );
}

export function createCustomCapture(def: CustomModuleDefinition) {
  return function CustomCapture({ onComplete }: { onComplete: () => void }) {
    const model = useItems<ForgeRecordPayload>(def.id);
    return <ForgeEntryForm def={def} model={model} done={onComplete} />;
  };
}

export function createCustomWidget(def: CustomModuleDefinition) {
  return function CustomWidget() {
    const model = useItems<ForgeRecordPayload>(def.id);
    const metricField = def.fields.find((f) => f.key === def.primaryMetricField);
    const recent = [...model.items]
      .sort((a, b) => (b.payload.date ?? '').localeCompare(a.payload.date ?? ''))
      .slice(0, 3);
    const metricSum = metricField
      ? model.items.reduce((acc, i) => acc + (Number(i.payload.values?.[metricField.key]) || 0), 0)
      : model.items.length;

    return (
      <div className="widget stack">
        <div className="line">
          <span className="eyebrow grow">Forge · {def.displayName}</span>
          <span className="pill tabular-nums">
            {metricField
              ? `${Math.round(metricSum * 10) / 10} ${metricField.unit ?? ''}`
              : `${model.items.length} entries`}
          </span>
        </div>
        <h2>{def.displayName}</h2>
        {recent.length ? (
          recent.map((item) => (
            <div key={item.id} className="line rule">
              <span className="grow">
                <strong>{item.payload.title}</strong>
                <span className="block quiet tabular-nums">
                  {item.payload.date && isValidLocalDate(item.payload.date)
                    ? format(item.payload.date)
                    : (item.payload.date ?? '')}
                </span>
              </span>
              {metricField && item.payload.values?.[metricField.key] !== undefined && (
                <span className="pill accent tabular-nums">
                  {String(item.payload.values[metricField.key])}
                  {metricField.unit ? ` ${metricField.unit}` : ''}
                </span>
              )}
            </div>
          ))
        ) : (
          <p className="quiet">{def.shortDescription || 'Start logging in your custom tracker.'}</p>
        )}
        <button type="button" className="action" onClick={() => model.navigate(`/p/${def.id}`)}>
          Open {def.displayName}
        </button>
      </div>
    );
  };
}

export function createCustomRoute(def: CustomModuleDefinition) {
  return function CustomRoute() {
    const model = useItems<ForgeRecordPayload>(def.id);
    const [adding, setAdding] = useState(false);
    const [active, setActive] = useState<Item<ForgeRecordPayload>>();

    const sorted = [...model.items].sort((a, b) =>
      (b.payload.date ?? b.createdAt).localeCompare(a.payload.date ?? a.createdAt),
    );
    const metricField = def.fields.find((f) => f.key === def.primaryMetricField);
    const metricTotal = metricField
      ? sorted.reduce((acc, i) => acc + (Number(i.payload.values?.[metricField.key]) || 0), 0)
      : 0;

    return (
      <div className="page">
        <span className="eyebrow">Trifena Forge · Custom Module</span>
        <div className="line">
          <h1 className="grow">{def.displayName}</h1>
          <button type="button" className="action ghost" onClick={() => model.navigate('/forge')}>
            Edit schema
          </button>
          {model.canAdd && (
            <button type="button" className="action primary" onClick={() => setAdding(true)}>
              Log entry
            </button>
          )}
        </div>
        {def.shortDescription && <p className="quiet">{def.shortDescription}</p>}

        <div className="stats">
          <div className="stat">
            <span>Total entries</span>
            <strong>{sorted.length}</strong>
          </div>
          {metricField && (
            <div className="stat">
              <span>{metricField.label}</span>
              <strong>
                {Math.round(metricTotal * 10) / 10}
                {metricField.unit ? ` ${metricField.unit}` : ''}
              </strong>
            </div>
          )}
        </div>

        {sorted.length ? (
          <div className="panel">
            {sorted.map((item) => (
              <button
                key={item.id}
                type="button"
                className="list-button rule"
                onClick={() => setActive(item)}
              >
                <span className="grow">
                  <strong>{item.payload.title}</strong>
                  <span className="block quiet tabular-nums">
                    {item.payload.date && isValidLocalDate(item.payload.date)
                      ? format(item.payload.date)
                      : (item.payload.date ?? '')}
                    {' · '}
                    {def.fields
                      .slice(0, 3)
                      .map((f) => {
                        const v = item.payload.values?.[f.key];
                        if (v === undefined || v === '') return null;
                        return `${f.label}: ${typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v}${f.unit ? ` ${f.unit}` : ''}`;
                      })
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <Empty>
            Log your first entry — it automatically syncs to Insights, Goals, and Backups.
          </Empty>
        )}

        <LoadMoreBar pluginId={def.id} />

        {adding && (
          <Sheet title={`Log ${def.displayName}`} close={() => setAdding(false)}>
            <ForgeEntryForm def={def} model={model} done={() => setAdding(false)} />
          </Sheet>
        )}

        {active && (
          <Sheet title={active.payload.title} close={() => setActive(undefined)}>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              {def.fields.map((f) => (
                <div key={f.key} className="panel stack tight">
                  <dt className="eyebrow">{f.label}</dt>
                  <dd className="tabular-nums font-medium">
                    {typeof active.payload.values?.[f.key] === 'boolean'
                      ? active.payload.values[f.key]
                        ? 'Yes'
                        : 'No'
                      : `${String(active.payload.values?.[f.key] ?? '—')}${f.unit ? ` ${f.unit}` : ''}`}
                  </dd>
                </div>
              ))}
            </dl>
            {active.payload.notes && <Prose body={active.payload.notes} />}
            <Related id={active.id} pluginId={def.id} />
            {model.canEdit(active) && (
              <>
                {def.sharingTier === 'circle_and_grant' && (
                  <Sharing
                    item={active}
                    edit={(next) => {
                      setActive(next);
                      void model.save(next);
                    }}
                  />
                )}
                <button
                  type="button"
                  className="action ghost"
                  onClick={() => {
                    model.trash(active);
                    setActive(undefined);
                  }}
                >
                  Move to Trash
                </button>
              </>
            )}
            {(model.space.circle || active.shared) && <Comments item={active} plugin={def.id} />}
          </Sheet>
        )}
      </div>
    );
  };
}
