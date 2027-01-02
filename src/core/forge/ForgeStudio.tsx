import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import type { PluginIconName } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { PluginIcon } from '@core/ui/Icon';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import type { CustomField, CustomModuleDefinition, UserPreferences } from '@shared/schemas/base';
import { Plus, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { SettledInput } from '../../design-system/Fields';
import { Action, Heading, Problem } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { EntryFields } from './CustomModuleView';
import { FORGE_TEMPLATES, type ForgeTemplate, sanitizeForgeId } from './runtime';
import { keyed, type Values } from './values';

interface ForgeStudioProps {
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
  onEnableCustomModule: (def: CustomModuleDefinition) => Promise<void>;
  onNavigate: (to: string) => void;
}
const kinds: Record<CustomField['kind'], string> = {
  text: 'A few words',
  markdown: 'Longer writing',
  number: 'Number',
  scale: 'From 1 to 5',
  boolean: 'Yes or no',
  select: 'One of a list',
  date: 'Date',
  currency: 'Amount of money',
};
const icons: [PluginIconName, string][] = [
  ['layers', 'Layers'],
  ['sparkles', 'Sparkles'],
  ['flame', 'Flame'],
  ['activity', 'Pulse'],
  ['home', 'House'],
  ['utensils', 'Cutlery'],
  ['target', 'Target'],
  ['book-open', 'Book'],
  ['plane', 'Plane'],
];
const start: CustomField[] = [
  { key: 'summary', label: 'Summary', kind: 'text', required: true },
  { key: 'rating', label: 'Rating', kind: 'scale' },
];

export default function ForgeStudio({
  preferences,
  onSavePreferences,
  onEnableCustomModule,
  onNavigate,
}: ForgeStudioProps) {
  const { registry, profile } = useSpace();
  const pushToast = useShellStore((s) => s.pushToast);
  const existing = preferences.customModules ?? [];
  const areas = resolveLifeAreas(preferences.lifeAreas);
  const [name, rename] = useState('');
  const [about, describe] = useState('');
  const [icon, draw] = useState<PluginIconName>('layers');
  const [areaId, place] = useState<string>(areas[0]?.id ?? 'growth');
  const [cadence, pace] = useState<CustomModuleDefinition['cadence']>('daily_log');
  const [sharingTier, allow] = useState<CustomModuleDefinition['sharingTier']>('personal_only');
  const [fields, setFields] = useState<CustomField[]>(start);
  const [sample, tryOut] = useState<Values>({});
  const [leaving, leave] = useState<CustomModuleDefinition>();
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const change = (at: number, patch: Partial<CustomField>) =>
    setFields(fields.map((f, i) => (i === at ? { ...f, ...patch } : f)));
  const built = keyed(fields);

  async function install(def: CustomModuleDefinition) {
    wait(true);
    fail('');
    try {
      await onSavePreferences({ customModules: [...existing, def] });
      await onEnableCustomModule(def);
      pushToast({ message: `${def.displayName} is ready`, tone: 'positive' });
      onNavigate(`/p/${def.id}`);
    } catch {
      fail('This module could not be saved. Check your connection and try again.');
    } finally {
      wait(false);
    }
  }
  function fromTemplate({ id, ...tpl }: ForgeTemplate) {
    const now = new Date().toISOString();
    return install({
      id,
      ...tpl,
      fields: tpl.fields.map((f) =>
        f.kind === 'currency' ? { ...f, unit: profile.displayCurrency } : f,
      ),
      createdAt: now,
      updatedAt: now,
    });
  }
  function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !fields.length) return;
    let id = sanitizeForgeId(name);
    if (existing.some((m) => m.id === id) || registry.getById(id))
      id = `${id.slice(0, 18)}_${Math.random().toString(36).slice(2, 5)}`;
    const numeric = built.find((f) => f.kind === 'number' || f.kind === 'scale');
    const now = new Date().toISOString();
    void install({
      id,
      displayName: name.trim(),
      shortDescription: about.trim(),
      icon,
      areaId,
      cadence,
      widgetStyle: numeric ? 'sparkline' : 'counter',
      primaryMetricField: numeric?.key,
      fields: built.map((f) => ({ ...f, label: f.label.trim() || 'Untitled field' })),
      sharingTier,
      createdAt: now,
      updatedAt: now,
    });
  }
  async function remove(def: CustomModuleDefinition) {
    leave(undefined);
    try {
      await onSavePreferences({ customModules: existing.filter((m) => m.id !== def.id) });
      pushToast({
        message: `${def.displayName} was removed. Its entries are still stored.`,
        undoLabel: 'Bring it back',
        onUndo: () => void onSavePreferences({ customModules: existing }),
      });
    } catch {
      fail(`${def.displayName} could not be removed. Check your connection and try again.`);
    }
  }

  useRoomVerbs([
    ['Build', () => document.querySelector<HTMLInputElement>('.forge-builder input')?.focus()],
    [
      'Blueprints',
      () =>
        document
          .querySelector<HTMLElement>('[aria-label^="Install blueprint"],.chapter article button')
          ?.focus(),
    ],
    ['Modules', () => onNavigate('/plugins')],
  ]);
  return (
    <div className="page broad showcase">
      <Heading
        room="forge"
        title="Craft your own modules"
        kicker="The Forge"
        tip={<Tip about="forge.room" name="the Forge" />}
      >
        <Action onClick={() => onNavigate('/plugins')}>Manage modules</Action>
      </Heading>
      <div className="page-stock">
        {error && <Problem>{error}</Problem>}
        <section className="chapter">
          <h2>{existing.length ? 'Yours' : 'Nothing forged yet'}</h2>
          {existing.length ? (
            <div className="entries forge-list">
              {existing.map((mod) => (
                <div key={mod.id} className="entry">
                  <PluginIcon name={mod.icon as PluginIconName} />
                  <div className="entry-name">
                    <strong>{mod.displayName}</strong>
                    <small>{mod.shortDescription || `${mod.fields.length} fields`}</small>
                  </div>
                  <Action
                    tone="tonal"
                    aria-label={`Open module ${mod.displayName}`}
                    onClick={() => onNavigate(`/p/${mod.id}`)}
                  >
                    Open module
                  </Action>
                  <Action
                    tone="ghost"
                    aria-label={`Remove ${mod.displayName}`}
                    onClick={() => leave(mod)}
                  >
                    Remove
                  </Action>
                </div>
              ))}
            </div>
          ) : (
            <Empty motif="sprouts">
              <h2>Shape a tracker for anything you care about.</h2>
              <p>
                Start from a blueprint or build your own below. It gets a page, a dashboard widget
                and a place in The River, Insights, Goals and your backups.
              </p>
            </Empty>
          )}
        </section>
        <section className="chapter">
          <h2>Blueprints</h2>
          <div className="blueprints">
            {FORGE_TEMPLATES.map((tpl) => {
              const installed = existing.some((m) => m.id === tpl.id);
              return (
                <article key={tpl.id}>
                  <h3>
                    <PluginIcon name={tpl.icon} />
                    {tpl.displayName}
                  </h3>
                  <p className="quiet">{tpl.shortDescription}</p>
                  <ul>
                    {tpl.fields.map((f) => (
                      <li key={f.key}>{f.label.replace(/ \(1-5\)$/, '')}</li>
                    ))}
                  </ul>
                  <Action
                    tone={installed ? '' : 'tonal'}
                    className="start"
                    disabled={busy}
                    aria-label={`${installed ? 'Open module' : 'Install blueprint'} ${tpl.displayName}`}
                    onClick={() =>
                      installed ? onNavigate(`/p/${tpl.id}`) : void fromTemplate(tpl)
                    }
                  >
                    {installed ? 'Open module' : 'Install blueprint'}
                  </Action>
                </article>
              );
            })}
          </div>
        </section>
        <section className="chapter">
          <h2>Build your own</h2>
          <div className="spread">
            <form className="stack forge-builder" onSubmit={create}>
              <label className="field">
                Module name
                <input
                  required
                  maxLength={48}
                  placeholder="Sourdough, guitar practice, allergies…"
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label className="field">
                Short description
                <input
                  maxLength={160}
                  placeholder="What would you like to notice?"
                  value={about}
                  onChange={(e) => describe(e.target.value)}
                />
              </label>
              <fieldset className="field">
                <legend>Icon</legend>
                <div className="filters">
                  {icons.map(([id, label]) => (
                    <Action
                      key={id}
                      aria-label={label}
                      aria-pressed={icon === id}
                      onClick={() => draw(id)}
                    >
                      <PluginIcon name={id} />
                    </Action>
                  ))}
                </div>
              </fieldset>
              <div className="controls">
                <label className="field">
                  Shown as
                  <select
                    value={cadence}
                    onChange={(e) => pace(e.target.value as CustomModuleDefinition['cadence'])}
                  >
                    <option value="daily_log">A log by day</option>
                    <option value="collection">A collection by name</option>
                  </select>
                </label>
                <label className="field">
                  Life Area
                  <select value={areaId} onChange={(e) => place(e.target.value)}>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Who it is for
                  <select
                    value={sharingTier}
                    onChange={(e) => allow(e.target.value as CustomModuleDefinition['sharingTier'])}
                  >
                    <option value="personal_only">Only me, always</option>
                    <option value="circle_and_grant">Me, and circles I choose</option>
                  </select>
                </label>
              </div>
              <Tip about="forge.build" name="fields">
                <h3 className="eyebrow">Fields, {fields.length} of 12</h3>
              </Tip>
              {fields.map((f, i) => (
                <div key={f.key} className="field-row">
                  <label className="field">
                    Name
                    <input
                      required
                      maxLength={40}
                      aria-label={`Field ${i + 1} name`}
                      value={f.label}
                      onChange={(e) => change(i, { label: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    Kind
                    <select
                      aria-label={`Field ${i + 1} kind`}
                      value={f.kind}
                      onChange={(e) => {
                        const kind = e.target.value as CustomField['kind'];
                        change(i, {
                          kind,
                          unit: kind === 'currency' ? profile.displayCurrency : undefined,
                          options: kind === 'select' ? ['First', 'Second'] : undefined,
                        });
                      }}
                    >
                      {Object.entries(kinds).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {f.kind === 'number' && (
                    <label className="field">
                      Unit
                      <input
                        maxLength={16}
                        placeholder="km, min…"
                        aria-label={`Field ${i + 1} unit`}
                        value={f.unit ?? ''}
                        onChange={(e) => change(i, { unit: e.target.value || undefined })}
                      />
                    </label>
                  )}
                  {f.kind === 'currency' && (
                    <label className="field">
                      Currency
                      <select
                        aria-label={`Field ${i + 1} currency`}
                        value={f.unit ?? profile.displayCurrency}
                        onChange={(e) => change(i, { unit: e.target.value })}
                      >
                        {Object.keys(ISO_4217_CURRENCIES).map((code) => (
                          <option key={code}>{code}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {f.kind === 'select' && (
                    <label className="field">
                      Choices, separated by commas
                      <SettledInput
                        maxLength={400}
                        value={(f.options ?? []).join(', ')}
                        commit={(text) =>
                          change(i, {
                            options: [
                              ...new Set(
                                text
                                  .split(',')
                                  .map((o) => o.trim().slice(0, 32))
                                  .filter(Boolean),
                              ),
                            ].slice(0, 16),
                          })
                        }
                      />
                    </label>
                  )}
                  {fields.length > 1 && (
                    <Action
                      tone="ghost"
                      aria-label={`Remove field ${i + 1}`}
                      onClick={() => setFields(fields.filter((_, at) => at !== i))}
                    >
                      <X size={16} aria-hidden="true" />
                    </Action>
                  )}
                </div>
              ))}
              {fields.length < 12 && (
                <Action
                  className="start"
                  onClick={() =>
                    setFields([
                      ...fields,
                      { key: `new_${crypto.randomUUID().slice(0, 8)}`, label: '', kind: 'number' },
                    ])
                  }
                >
                  <Plus size={16} aria-hidden="true" /> Add field
                </Action>
              )}
              <div className="sheet-actions">
                <Action type="submit" tone="primary" disabled={busy || !name.trim()}>
                  Forge and open
                </Action>
              </div>
            </form>
            <aside className="leaf live-sample" aria-label="Live sample">
              <p className="eyebrow">Try it here first</p>
              <h3>
                <PluginIcon name={icon} />
                {name.trim() || 'Your module'}
              </h3>
              {about.trim() && <p className="quiet">{about}</p>}
              <EntryFields
                fields={built.map((f) => ({ ...f, label: f.label || 'Untitled field' }))}
                values={sample}
                set={tryOut}
                currency={profile.displayCurrency}
              />
              <p className="quiet">Nothing typed here is saved.</p>
            </aside>
          </div>
        </section>
      </div>
      {leaving && (
        <Sheet title={`Remove ${leaving.displayName}?`} close={() => leave(undefined)}>
          <p>
            Its page, widget and numbers disappear. The entries stay stored but hidden, and new
            backups leave them out, so export one first if you may want them.
          </p>
          {sanitizeForgeId(leaving.displayName) === leaving.id ||
          FORGE_TEMPLATES.some((t) => t.id === leaving.id) ? (
            <p className="quiet">
              Making a module called {leaving.displayName} again brings the entries back.
            </p>
          ) : null}
          <div className="sheet-actions">
            <Action tone="danger" onClick={() => void remove(leaving)}>
              Remove module
            </Action>
            <Action onClick={() => leave(undefined)}>Keep it</Action>
          </div>
        </Sheet>
      )}
    </div>
  );
}
