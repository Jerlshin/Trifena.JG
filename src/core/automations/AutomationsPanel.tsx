import { DEFAULT_AUTOMATION_RECIPES, getAutomationLog } from '@core/automations/engine';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import * as Switch from '@radix-ui/react-switch';
import type { AutomationRule, LifeArea, UserPreferences } from '@shared/schemas/base';
import { useState } from 'react';

export function AutomationsPanel({
  preferences,
  onSavePreferences,
}: {
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
}) {
  const stored = preferences.automations ?? [];
  const rules: AutomationRule[] = stored.length > 0 ? stored : [...DEFAULT_AUTOMATION_RECIPES];
  const areas = resolveLifeAreas(preferences.lifeAreas);
  const [newArea, setNewArea] = useState('');
  const [customName, setCustomName] = useState('');
  const [customEvent, setCustomEvent] =
    useState<AutomationRule['trigger']['event']>('record.completed');
  const [customPlugin, setCustomPlugin] = useState('habits');
  const [customTarget, setCustomTarget] = useState('journal');
  const [customMessage, setCustomMessage] = useState('');
  const log = getAutomationLog();

  function saveRules(next: AutomationRule[]) {
    void onSavePreferences({ automations: next });
  }

  function addCustomRule() {
    if (!customName.trim() || !customMessage.trim()) return;
    const rule: AutomationRule = {
      id: `auto-${Date.now()}`,
      name: customName.trim(),
      enabled: true,
      trigger: { event: customEvent, pluginId: customPlugin || undefined },
      conditions: [],
      action: {
        type: 'prompt_capture',
        targetPlugin: customTarget,
        message: customMessage.trim(),
      },
      cooldown: 'once_per_day',
    };
    saveRules([...rules, rule]);
    setCustomName('');
    setCustomMessage('');
  }

  function addArea() {
    const label = newArea.trim();
    if (!label) return;
    const id = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    if (!id || areas.some((a) => a.id === id)) return;
    const next: LifeArea[] = [...areas, { id, label, tone: 'accent' }];
    void onSavePreferences({ lifeAreas: next });
    setNewArea('');
  }

  return (
    <div className="stack">
      <section className="stack">
        <h2>Rhythms &amp; Triggers (Local Automations)</h2>
        <p className="quiet">
          Runs 100% locally in your browser with loop guards and daily cooldowns — zero cloud
          servers, zero data leaves your device.
        </p>
        {rules.map((rule) => (
          <div key={rule.id} className="line rule">
            <div className="grow min-w-0">
              <strong>{rule.name}</strong>
              <span className="block quiet">
                When {rule.trigger.event.replaceAll('.', ' ')}
                {rule.trigger.pluginId ? ` (${rule.trigger.pluginId})` : ''} · {rule.cooldown}
              </span>
            </div>
            <Switch.Root
              checked={rule.enabled}
              aria-label={`Toggle automation ${rule.name}`}
              onCheckedChange={(checked) =>
                saveRules(rules.map((r) => (r.id === rule.id ? { ...r, enabled: checked } : r)))
              }
              className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors"
              style={{
                backgroundColor: rule.enabled ? 'var(--accent)' : 'var(--border-strong)',
              }}
            >
              <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
            </Switch.Root>
          </div>
        ))}

        <details>
          <summary>Create a custom local rule</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              addCustomRule();
            }}
          >
            <label className="field">
              Rule name
              <input
                maxLength={90}
                placeholder="After workout → log hydration"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </label>
            <div className="split">
              <label className="field">
                Trigger event
                <select
                  value={customEvent}
                  onChange={(e) =>
                    setCustomEvent(e.target.value as AutomationRule['trigger']['event'])
                  }
                >
                  <option value="record.created">Record created</option>
                  <option value="record.completed">Record completed</option>
                  <option value="habit.routine_finished">Routine finished</option>
                  <option value="goal.reached">Goal reached</option>
                  <option value="journal.checkin_saved">Journal check-in saved</option>
                  <option value="trip.phase_changed">Trip phase changed</option>
                </select>
              </label>
              <label className="field">
                Source module
                <input
                  value={customPlugin}
                  placeholder="habits, tasks, body…"
                  onChange={(e) => setCustomPlugin(e.target.value.trim().toLowerCase())}
                />
              </label>
              <label className="field">
                Prompt module
                <input
                  value={customTarget}
                  placeholder="journal, notes, money…"
                  onChange={(e) => setCustomTarget(e.target.value.trim().toLowerCase())}
                />
              </label>
            </div>
            <label className="field">
              Calm prompt message
              <input
                maxLength={160}
                placeholder="Nice work! Want to jot a quick note?"
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="action primary"
              disabled={!customName.trim() || !customMessage.trim()}
            >
              Add local rule
            </button>
          </form>
        </details>

        {log.length > 0 && (
          <details>
            <summary>Recent local runs ({log.length})</summary>
            <div className="stack tight">
              {log.slice(0, 10).map((entry) => (
                <p key={`${entry.at}-${entry.ruleId}`} className="quiet">
                  {new Date(entry.at).toLocaleTimeString()} · {entry.ruleName} ({entry.outcome})
                </p>
              ))}
            </div>
          </details>
        )}
      </section>

      <hr />

      <section className="stack">
        <h2>Life Areas</h2>
        <p className="quiet">
          Cross-cutting life pillars shared across The River, Insights Balance Radar, Habits, Goals,
          and Tier 2 modules.
        </p>
        <div className="chips">
          {areas.map((a) => (
            <button
              key={a.id}
              type="button"
              className="action"
              onClick={() => {
                if (areas.length <= 2) return;
                void onSavePreferences({ lifeAreas: areas.filter((x) => x.id !== a.id) });
              }}
              title="Remove area"
            >
              {a.label} {areas.length > 2 ? '×' : ''}
            </button>
          ))}
        </div>
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            addArea();
          }}
        >
          <input
            className="input grow"
            aria-label="New life area"
            placeholder="Creative craft, Community…"
            value={newArea}
            onChange={(e) => setNewArea(e.target.value)}
          />
          <button type="submit" className="action primary" disabled={!newArea.trim()}>
            Add area
          </button>
        </form>
      </section>
    </div>
  );
}
