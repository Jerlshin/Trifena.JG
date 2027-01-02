import { getAutomationLog, rulesFor } from '@core/automations/engine';
import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import type { AutomationRule, LifeArea, UserPreferences } from '@shared/schemas/base';
import { X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { Group } from '../../design-system/Setting';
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
/** Finer events, and the module that sends each. A rule asks for one with `trigger.on`. */
const finer: Record<string, { module: string; says: string }> = {
  'book.finished': { module: 'library', says: 'a book, film or course is finished' },
  'chore.cost': { module: 'home', says: 'upkeep is done and cost something' },
  'decision.lesson': { module: 'decisions', says: 'a review of a decision holds a lesson' },
  'habit.logged': { module: 'habits', says: 'a habit is checked in' },
  'goal.milestone': { module: 'goals', says: 'a milestone of a goal is reached' },
  'contact.asks': { module: 'people', says: 'a contact is noted and questions are still open' },
  'prayer.answered': { module: 'scripture', says: 'a prayer is answered' },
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
  const named = trigger.on ? finer[trigger.on]?.says : undefined;
  const place =
    trigger.pluginId && !named && !from[trigger.event] ? ` in ${name(trigger.pluginId)}` : '';
  const when = conditions.map((c) => `, and ${c.field} ${compare[c.op]} ${c.value}`).join('');
  const then =
    action.type === 'prompt_capture'
      ? `offer to add to ${name(action.targetPlugin)}`
      : action.type === 'suggest_scene'
        ? 'offer to change the dashboard scene'
        : action.type === 'suggest_low_battery'
          ? 'offer Low-Battery Mode'
          : `show “${action.title}”`;
  return `When ${named ?? happens[trigger.event]}${place}${when}, ${then}. ${often[rule.cooldown]}`;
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
  const rules = rulesFor(preferences.automations);
  const areas = resolveLifeAreas(preferences.lifeAreas);
  const modules = registry.getEnabledManifests(configs).filter((m) => m.quickCaptureAction);
  const nameOf = (id: string) => registry.getById(id)?.displayName ?? id;
  const [chosen, happen] = useState<string>('record.completed');
  const [source, watch] = useState('tasks');
  const [target, offer] = useState('journal');
  const [title, name] = useState('');
  const [message, say] = useState('');
  const log = getAutomationLog();
  const detail = finer[chosen];
  const event = detail ? 'record.completed' : (chosen as Event);
  const on = new Set(registry.getEnabledManifests(configs).map((m) => m.id));
  const pick = (id: string) => (modules.some((m) => m.id === id) ? id : (modules[0]?.id ?? ''));
  const draft: AutomationRule = {
    id: 'draft',
    name: title.trim(),
    enabled: true,
    trigger: detail
      ? { event, pluginId: detail.module, on: chosen }
      : { event, pluginId: from[event] ?? pick(source) },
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
    <div className="settings-body">
      <Group
        title="Gentle suggestions"
        tip={<Tip about="settings.suggestions" name="gentle suggestions" />}
        note="Each one only offers something. It runs in this browser and nothing about it is sent anywhere."
      >
        <div className="suggestions">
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
      </Group>
      <Group title="Write your own" note="Choose when it speaks, and what it offers.">
        <form className="setting-form" onSubmit={add}>
          <p className="lead" aria-live="polite">
            {modules.length
              ? sentence(draft, nameOf)
              : 'Turn on a module you can add to, and a rule can offer it.'}
          </p>
          <div className="controls">
            <label className="field">
              When
              <select value={chosen} onChange={(e) => happen(e.target.value)}>
                {offered.map((id) => (
                  <option key={id} value={id}>
                    {happens[id]}
                  </option>
                ))}
                {Object.entries(finer)
                  .filter(([, { module }]) => on.has(module))
                  .map(([id, { says }]) => (
                    <option key={id} value={id}>
                      {says}
                    </option>
                  ))}
              </select>
            </label>
            {!detail && !from[event] && (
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
          <div className="controls">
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
          </div>
          <Action
            type="submit"
            tone="primary"
            className="start"
            disabled={!title.trim() || !message.trim() || !modules.length}
          >
            Add this rule
          </Action>
        </form>
      </Group>
      <Group
        title="Life Areas"
        tip={<Tip about="settings.areas" name="Life Areas" />}
        note="The parts of life your modules, goals and The River can be grouped by. Keep at least two."
      >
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
      </Group>
    </div>
  );
}
