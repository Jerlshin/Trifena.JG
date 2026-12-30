import { DEFAULT_AUTOMATION_RECIPES, getAutomationLog } from '@core/automations/engine';
import { useSpace } from '@core/connections/Spaces';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import type { AutomationRule, LifeArea, UserPreferences } from '@shared/schemas/base';
import { X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { SwitchRow } from '../../design-system/Switch';

type Event = AutomationRule['trigger']['event'];
const happens: Record<Event, string> = {
  'record.created': 'something new is saved',
  'record.completed': 'something is finished',
  'habit.routine_finished': 'a routine is finished',
  'goal.reached': 'a goal is reached',
  'journal.checkin_saved': 'a check-in is saved',
  'trip.phase_changed': 'a trip changes stage',
  'capsule.unlocked': 'a time capsule opens',
  'scene.changed': 'the scene changes',
  'session.first_open_today': 'Trifena is opened for the first time that day',
};
/** Events only one module can send. The others happen in any module, so the rule names one. */
const from: Partial<Record<Event, string>> = {
  'habit.routine_finished': 'habits',
  'goal.reached': 'goals',
  'journal.checkin_saved': 'journal',
  'trip.phase_changed': 'travel',
};
const offered: Event[] = [
  'record.completed',
  'record.created',
  'habit.routine_finished',
  'goal.reached',
  'journal.checkin_saved',
  'trip.phase_changed',
];
const compare = { eq: 'is', lte: 'is at most', gte: 'is at least', contains: 'contains' } as const;
const often = {
  once_per_day: 'At most once a day.',
  once_per_item: 'Once for each one.',
  always: 'Every time.',
} as const;
/** The whole rule as one sentence a person can check. */
export function sentence(rule: AutomationRule, name: (id: string) => string) {
  const { trigger, conditions, action } = rule;
  const place = trigger.pluginId && !from[trigger.event] ? ` in ${name(trigger.pluginId)}` : '';
  const when = conditions.map((c) => `, and ${c.field} ${compare[c.op]} ${c.value}`).join('');
  const then =
    action.type === 'prompt_capture'
      ? `offer to add to ${name(action.targetPlugin)}`
      : action.type === 'suggest_scene'
        ? 'offer to change the dashboard scene'
        : action.type === 'suggest_low_battery'
          ? 'offer Low-Battery Mode'
          : `show “${action.title}”`;
  return `When ${happens[trigger.event]}${place}${when}, ${then}. ${often[rule.cooldown]}`;
}

export function AutomationsPanel({
  preferences,
  onSavePreferences,
}: {
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
}) {
  const { registry, configs } = useSpace();
  const pushToast = useShellStore((s) => s.pushToast);
  const stored = preferences.automations ?? [];
  const rules: AutomationRule[] = stored.length > 0 ? stored : [...DEFAULT_AUTOMATION_RECIPES];
  const areas = resolveLifeAreas(preferences.lifeAreas);
  const modules = registry.getEnabledManifests(configs).filter((m) => m.quickCaptureAction);
  const nameOf = (id: string) => registry.getById(id)?.displayName ?? id;
  const [event, happen] = useState<Event>('record.completed');
  const [source, watch] = useState('tasks');
  const [target, offer] = useState('journal');
  const [title, name] = useState('');
  const [message, say] = useState('');
  const log = getAutomationLog();
  const pick = (id: string) => (modules.some((m) => m.id === id) ? id : (modules[0]?.id ?? ''));
  const draft: AutomationRule = {
    id: 'draft',
    name: title.trim(),
    enabled: true,
    trigger: { event, pluginId: from[event] ?? pick(source) },
    conditions: [],
    action: { type: 'prompt_capture', targetPlugin: pick(target), message: message.trim() },
    cooldown: 'once_per_day',
  };
  const save = (automations: AutomationRule[]) => void onSavePreferences({ automations });
  const saveAreas = (lifeAreas: LifeArea[]) => void onSavePreferences({ lifeAreas });
  function add(e: FormEvent) {
    e.preventDefault();
    if (!draft.name || !message.trim() || !modules.length) return;
    save([...rules, { ...draft, id: `auto-${Date.now()}` }]);
    name('');
    say('');
  }
  function addArea(label: string) {
    const id = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    if (!id || areas.some((a) => a.id === id)) {
      pushToast({ message: `${label} is already one of your areas` });
      return;
    }
    saveAreas([...areas, { id, label, tone: 'accent' }]);
  }
  return (
    <div className="stack settings-body">
      <section className="chapter">
        <h2>Gentle suggestions</h2>
        <p className="quiet">
          Each one only offers something. It runs in this browser and nothing about it is sent
          anywhere.
        </p>
        <div>
          {rules.map((rule) => (
            <SwitchRow
              key={rule.id}
              title={rule.name}
              note={sentence(rule, nameOf)}
              label={`Toggle automation ${rule.name}`}
              checked={rule.enabled}
              set={(enabled) => save(rules.map((r) => (r.id === rule.id ? { ...r, enabled } : r)))}
            >
              {rule.id.startsWith('auto-') && (
                <Action
                  tone="ghost"
                  aria-label={`Remove ${rule.name}`}
                  onClick={() => {
                    save(rules.filter((r) => r.id !== rule.id));
                    pushToast({
                      message: `${rule.name} was removed`,
                      undoLabel: 'Undo',
                      onUndo: () => save(rules),
                    });
                  }}
                >
                  Remove
                </Action>
              )}
            </SwitchRow>
          ))}
        </div>
        {log.length > 0 && (
          <details className="disclosure">
            <summary>What ran since you opened Trifena ({log.length})</summary>
            {log.slice(0, 10).map((entry) => (
              <p key={`${entry.at}-${entry.ruleId}`}>
                {new Date(entry.at).toLocaleTimeString(undefined, { timeStyle: 'short' })},{' '}
                {entry.ruleName}
              </p>
            ))}
          </details>
        )}
      </section>
      <form className="chapter" onSubmit={add}>
        <h2>Write your own</h2>
        <p className="lead" aria-live="polite">
          {modules.length
            ? sentence(draft, nameOf)
            : 'Turn on a module you can add to, and a rule can offer it.'}
        </p>
        <div className="controls">
          <label className="field">
            When
            <select value={event} onChange={(e) => happen(e.target.value as Event)}>
              {offered.map((id) => (
                <option key={id} value={id}>
                  {happens[id]}
                </option>
              ))}
            </select>
          </label>
          {!from[event] && (
            <label className="field">
              In
              <select value={pick(source)} onChange={(e) => watch(e.target.value)}>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            Offer to add to
            <select value={pick(target)} onChange={(e) => offer(e.target.value)}>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          Rule name
          <input
            maxLength={90}
            placeholder="After the big task, a note"
            value={title}
            onChange={(e) => name(e.target.value)}
          />
        </label>
        <label className="field">
          What it should say
          <input
            maxLength={160}
            placeholder="Nicely done. Anything worth remembering?"
            value={message}
            onChange={(e) => say(e.target.value)}
          />
        </label>
        <Action
          type="submit"
          tone="primary"
          className="start"
          disabled={!title.trim() || !message.trim() || !modules.length}
        >
          Add this rule
        </Action>
      </form>
      <section className="chapter">
        <h2>Life Areas</h2>
        <p className="quiet">
          The parts of life your modules, goals and The River can be grouped by. Keep at least two.
        </p>
        <div className="filters">
          {areas.map((a) =>
            areas.length > 2 ? (
              <Action
                key={a.id}
                className="tag"
                aria-label={`Remove ${a.label}`}
                onClick={() => {
                  saveAreas(areas.filter((x) => x.id !== a.id));
                  pushToast({
                    message: `${a.label} was removed`,
                    undoLabel: 'Undo',
                    onUndo: () => saveAreas(areas),
                  });
                }}
              >
                {a.label}
                <X size={14} aria-hidden="true" />
              </Action>
            ) : (
              <span key={a.id} className="pill">
                {a.label}
              </span>
            ),
          )}
        </div>
        <QuickAdd
          label="New life area"
          placeholder="Craft, community…"
          maxLength={40}
          add={addArea}
        />
      </section>
    </div>
  );
}
