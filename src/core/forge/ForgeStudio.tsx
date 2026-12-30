import { useSpace } from '@core/connections/Spaces';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { PluginIcon } from '@core/ui/Icon';
import { Empty } from '@core/ui/Surface';
import type { CustomField, CustomModuleDefinition, UserPreferences } from '@shared/schemas/base';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FORGE_TEMPLATES, type ForgeTemplate, sanitizeForgeId } from './runtime';

interface ForgeStudioProps {
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
  onEnableCustomModule: (def: CustomModuleDefinition) => Promise<void>;
  onNavigate: (to: string) => void;
}

const FIELD_KINDS: CustomField['kind'][] = [
  'text',
  'number',
  'scale',
  'boolean',
  'select',
  'date',
  'markdown',
  'currency',
];

const ICONS = [
  'layers',
  'sparkles',
  'flame',
  'activity',
  'home',
  'utensils',
  'target',
  'book-open',
  'plane',
] as const;

export default function ForgeStudio({
  preferences,
  onSavePreferences,
  onEnableCustomModule,
  onNavigate,
}: ForgeStudioProps) {
  const { registry } = useSpace();
  const pushToast = useShellStore((s) => s.pushToast);
  const existing = preferences.customModules ?? [];
  const areas = resolveLifeAreas(preferences.lifeAreas);

  const [displayName, setDisplayName] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [icon, setIcon] = useState<string>('layers');
  const [areaId, setAreaId] = useState<string>(areas[0]?.id ?? 'growth');
  const [cadence, setCadence] = useState<CustomModuleDefinition['cadence']>('daily_log');
  const [sharingTier, setSharingTier] =
    useState<CustomModuleDefinition['sharingTier']>('personal_only');
  const [fields, setFields] = useState<CustomField[]>([
    { key: 'title_detail', label: 'Summary', kind: 'text', required: true },
    { key: 'score', label: 'Rating', kind: 'scale' },
  ]);

  async function installTemplate(tpl: ForgeTemplate) {
    const already = existing.find((m) => m.id === tpl.id);
    if (already) {
      onNavigate(`/p/${already.id}`);
      return;
    }
    const now = new Date().toISOString();
    const def: CustomModuleDefinition = {
      id: tpl.id,
      displayName: tpl.displayName,
      shortDescription: tpl.shortDescription,
      icon: tpl.icon,
      areaId: tpl.areaId,
      cadence: tpl.cadence,
      widgetStyle: tpl.widgetStyle,
      primaryMetricField: tpl.primaryMetricField,
      fields: tpl.fields,
      sharingTier: tpl.sharingTier,
      createdAt: now,
      updatedAt: now,
    };
    await onSavePreferences({ customModules: [...existing, def] });
    await onEnableCustomModule(def);
    pushToast({ message: `Created "${def.displayName}" — ready to log!`, tone: 'positive' });
    onNavigate(`/p/${def.id}`);
  }

  async function createCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim() || fields.length === 0) return;
    let id = sanitizeForgeId(displayName);
    if (existing.some((m) => m.id === id) || registry.getById(id)) {
      id = `${id.slice(0, 18)}_${Math.random().toString(36).slice(2, 5)}`;
    }
    const numeric = fields.find((f) => f.kind === 'number' || f.kind === 'scale');
    const now = new Date().toISOString();
    const def: CustomModuleDefinition = {
      id,
      displayName: displayName.trim(),
      shortDescription: shortDescription.trim(),
      icon,
      areaId,
      cadence,
      widgetStyle: numeric ? 'sparkline' : 'counter',
      primaryMetricField: numeric?.key,
      fields: fields.map((f, idx) => ({
        ...f,
        key:
          f.key
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '_')
            .replace(/^[^a-z]+/, 'f_')
            .slice(0, 22) || `field_${idx + 1}`,
      })),
      sharingTier,
      createdAt: now,
      updatedAt: now,
    };
    await onSavePreferences({ customModules: [...existing, def] });
    await onEnableCustomModule(def);
    pushToast({ message: `Forged "${def.displayName}" module`, tone: 'positive' });
    setDisplayName('');
    setShortDescription('');
    onNavigate(`/p/${def.id}`);
  }

  async function removeCustom(id: string) {
    await onSavePreferences({ customModules: existing.filter((m) => m.id !== id) });
    pushToast({ message: 'Removed custom module definition (stored entries remain in backups)' });
  }

  return (
    <div className="page">
      <span className="eyebrow">Trifena Forge · No-Code Micro-Module Studio</span>
      <div className="line">
        <h1 className="grow">Craft your own modules</h1>
        <button type="button" className="action" onClick={() => onNavigate('/plugins')}>
          Back to Plugins
        </button>
      </div>
      <p className="quiet">
        Every custom module speaks the exact same Trifena platform contract — automatic Bento
        widgets, Insights correlations, Goals metrics, The River timeline, [[links]], Backups, and
        Spark-safe RBAC.
      </p>

      {/* Active Custom Modules */}
      <section className="stack">
        <h2>Your Forged Modules ({existing.length})</h2>
        {existing.length ? (
          <div className="split">
            {existing.map((mod) => (
              <div key={mod.id} className="panel stack tight">
                <div className="line">
                  <PluginIcon
                    name={
                      (ICONS.includes(mod.icon as (typeof ICONS)[number])
                        ? mod.icon
                        : 'layers') as 'layers'
                    }
                    className="h-4 w-4"
                  />
                  <strong className="grow">{mod.displayName}</strong>
                  <span className="pill">{mod.fields.length} fields</span>
                </div>
                {mod.shortDescription && <p className="quiet">{mod.shortDescription}</p>}
                <div className="line">
                  <button
                    type="button"
                    className="action tonal"
                    onClick={() => onNavigate(`/p/${mod.id}`)}
                  >
                    Open module
                  </button>
                  <button
                    type="button"
                    className="action ghost"
                    onClick={() => void removeCustom(mod.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty>Pick a 1-tap blueprint below or design a custom tracker from scratch.</Empty>
        )}
      </section>

      {/* 1-Tap Blueprints */}
      <section className="stack">
        <h2>Curated 1-Tap Blueprints</h2>
        <div className="split">
          {FORGE_TEMPLATES.map((tpl) => {
            const installed = existing.some((m) => m.id === tpl.id);
            return (
              <div key={tpl.id} className="panel stack tight">
                <div className="line">
                  <PluginIcon name={tpl.icon} className="h-4 w-4" />
                  <strong className="grow">{tpl.displayName}</strong>
                  <span className="pill">{tpl.fields.length} fields</span>
                </div>
                <p className="quiet">{tpl.shortDescription}</p>
                <button
                  type="button"
                  className={`action ${installed ? 'tonal' : 'primary'}`}
                  onClick={() => void installTemplate(tpl)}
                >
                  {installed ? 'Open module' : 'Install blueprint'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Custom Builder */}
      <form className="panel stack" onSubmit={(e) => void createCustom(e)}>
        <h2>Design from Scratch</h2>
        <div className="split">
          <label className="field">
            Module name
            <input
              required
              maxLength={48}
              placeholder="e.g., Sourdough Bakes, Guitar Practice, Allergy Log"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </label>
          <label className="field">
            Icon
            <select value={icon} onChange={(e) => setIcon(e.target.value)}>
              {ICONS.map((ic) => (
                <option key={ic} value={ic}>
                  {ic}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          Short description
          <input
            maxLength={160}
            placeholder="What does this tracker help you notice or care for?"
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
          />
        </label>

        <div className="split">
          <label className="field">
            Life Area
            <select value={areaId} onChange={(e) => setAreaId(e.target.value)}>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Cadence
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as CustomModuleDefinition['cadence'])}
            >
              <option value="daily_log">Daily log (timeline &amp; correlations)</option>
              <option value="collection">Structured collection</option>
            </select>
          </label>
          <label className="field">
            Privacy boundary
            <select
              value={sharingTier}
              onChange={(e) =>
                setSharingTier(e.target.value as CustomModuleDefinition['sharingTier'])
              }
            >
              <option value="personal_only">Personal only (private wall)</option>
              <option value="circle_and_grant">Circle shareable</option>
            </select>
          </label>
        </div>

        <div className="stack tight">
          <div className="line">
            <span className="eyebrow grow">Fields ({fields.length}/12)</span>
            {fields.length < 12 && (
              <button
                type="button"
                className="action tonal"
                onClick={() =>
                  setFields((prev) => [
                    ...prev,
                    {
                      key: `field_${prev.length + 1}`,
                      label: `Field ${prev.length + 1}`,
                      kind: 'number',
                    },
                  ])
                }
              >
                <Plus size={14} aria-hidden="true" /> Add field
              </button>
            )}
          </div>
          {fields.map((f, idx) => (
            <div key={idx} className="line rule">
              <input
                aria-label={`Field ${idx + 1} label`}
                className="grow"
                value={f.label}
                onChange={(e) => {
                  const nextLabel = e.target.value;
                  const nextKey =
                    nextLabel
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '_')
                      .replace(/^[^a-z]+/, 'f_')
                      .slice(0, 22) || `field_${idx + 1}`;
                  setFields((prev) =>
                    prev.map((row, i) =>
                      i === idx ? { ...row, label: nextLabel, key: nextKey } : row,
                    ),
                  );
                }}
              />
              <select
                aria-label={`Field ${idx + 1} type`}
                value={f.kind}
                onChange={(e) =>
                  setFields((prev) =>
                    prev.map((row, i) =>
                      i === idx
                        ? {
                            ...row,
                            kind: e.target.value as CustomField['kind'],
                            ...(e.target.value === 'select' && !row.options
                              ? { options: ['Option A', 'Option B'] }
                              : {}),
                          }
                        : row,
                    ),
                  )
                }
              >
                {FIELD_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              {f.kind === 'number' && (
                <input
                  aria-label={`Field ${idx + 1} unit`}
                  className="w-20"
                  placeholder="unit"
                  value={f.unit ?? ''}
                  onChange={(e) =>
                    setFields((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row)),
                    )
                  }
                />
              )}
              {fields.length > 1 && (
                <button
                  type="button"
                  className="action ghost"
                  aria-label={`Remove field ${idx + 1}`}
                  onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>

        <button type="submit" className="action primary" disabled={!displayName.trim()}>
          Forge &amp; open module
        </button>
      </form>
    </div>
  );
}
