import type { AutomationRule } from '@shared/schemas/base';

export type CoreEventType = AutomationRule['trigger']['event'];

export interface CoreEventPayload {
  event: CoreEventType;
  /** The finer name, such as `book.finished`. Rules ask for it with `trigger.on`. */
  on?: string;
  pluginId?: string;
  itemId?: string;
  day?: string;
  data?: Record<string, unknown>;
}

export interface AutomationExecution {
  at: string;
  ruleId: string;
  ruleName: string;
  event: CoreEventType;
  outcome: string;
}

export const DEFAULT_AUTOMATION_RECIPES: readonly AutomationRule[] = [
  {
    id: 'recipe-morning-checkin',
    name: 'Morning routine complete → 10s check-in',
    enabled: false,
    trigger: { event: 'habit.routine_finished', pluginId: 'habits' },
    conditions: [],
    action: {
      type: 'prompt_capture',
      targetPlugin: 'journal',
      message: 'Routine complete. Want to log a 10-second mood check-in?',
    },
    cooldown: 'once_per_day',
  },
  {
    id: 'recipe-low-energy-battery',
    name: 'Low energy check-in → suggest Low-Battery Mode',
    enabled: true,
    trigger: { event: 'journal.checkin_saved', pluginId: 'journal' },
    conditions: [{ field: 'energy', op: 'lte', value: 2 }],
    action: {
      type: 'suggest_low_battery',
      message: 'Energy looks gentle today. Switch to Low-Battery Mode for minimum-viable habits?',
    },
    cooldown: 'once_per_day',
  },
  {
    id: 'recipe-goal-memory',
    name: 'Goal reached → capture a Memory Note',
    enabled: true,
    trigger: { event: 'goal.reached', pluginId: 'goals' },
    conditions: [],
    action: {
      type: 'show_calm_card',
      title: 'Goal reached — keep the memory',
      body: 'Jot a short note or seal a Time Capsule celebrating what brought you here.',
      ctaRoute: '/p/notes',
    },
    cooldown: 'once_per_item',
  },
  {
    id: 'recipe-trip-travel-mode',
    name: 'Active trip → switch to Travel Mode scene',
    enabled: true,
    trigger: { event: 'trip.phase_changed', pluginId: 'travel' },
    conditions: [{ field: 'phase', op: 'eq', value: 'Active' }],
    action: {
      type: 'suggest_scene',
      sceneId: 'travel',
      message: 'Your trip is active. Switch dashboard to Travel Mode?',
    },
    cooldown: 'once_per_item',
  },
  {
    id: 'recipe-book-takeaway',
    name: 'Book finished → capture 3-line takeaway note',
    enabled: false,
    trigger: { event: 'record.completed', pluginId: 'library' },
    conditions: [],
    action: {
      type: 'prompt_capture',
      targetPlugin: 'notes',
      message: 'Finished reading! Want to jot 3 lines worth remembering?',
    },
    cooldown: 'once_per_item',
  },
];

type EventListener = (payload: CoreEventPayload) => void;
const listeners = new Set<EventListener>();
const executionLog: AutomationExecution[] = [];
let cascadeDepth = 0;

export function subscribeCoreEvents(fn: EventListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitCoreEvent(payload: CoreEventPayload): void {
  if (cascadeDepth >= 2) return;
  cascadeDepth += 1;
  try {
    for (const fn of listeners) {
      try {
        fn(payload);
      } catch {
        // Individual automation listeners never break core mutations.
      }
    }
  } finally {
    cascadeDepth -= 1;
  }
}

function matchesCondition(
  cond: AutomationRule['conditions'][number],
  data: Record<string, unknown>,
): boolean {
  const actual = data[cond.field];
  switch (cond.op) {
    case 'eq':
      return actual === cond.value;
    case 'lte':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual <= cond.value;
    case 'gte':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual >= cond.value;
    case 'contains':
      return String(actual ?? '')
        .toLowerCase()
        .includes(String(cond.value).toLowerCase());
  }
}

function cooldownKey(rule: AutomationRule, payload: CoreEventPayload): string | null {
  if (rule.cooldown === 'always') return null;
  const stamp =
    rule.cooldown === 'once_per_day'
      ? (payload.day ?? new Date().toISOString().slice(0, 10))
      : (payload.itemId ?? 'global');
  return `trifena.auto.${rule.id}.${stamp}`;
}

export function evaluateAutomations(
  rules: readonly AutomationRule[],
  payload: CoreEventPayload,
): AutomationRule[] {
  const fired: AutomationRule[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    // An app from before `on` existed drops it and hears the broader event. That was its behaviour.
    if (rule.trigger.on ? rule.trigger.on !== payload.on : payload.on) continue;
    if (rule.trigger.event !== payload.event) continue;
    if (rule.trigger.pluginId && rule.trigger.pluginId !== payload.pluginId) continue;
    const data = payload.data ?? {};
    if (!rule.conditions.every((c) => matchesCondition(c, data))) continue;

    const key = cooldownKey(rule, payload);
    if (key && typeof localStorage !== 'undefined' && localStorage.getItem(key)) continue;
    if (key && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(key, new Date().toISOString());
      } catch {
        // Ignore storage pressure
      }
    }
    fired.push(rule);
    executionLog.unshift({
      at: new Date().toISOString(),
      ruleId: rule.id,
      ruleName: rule.name,
      event: payload.event,
      outcome: rule.action.type,
    });
    if (executionLog.length > 40) executionLog.length = 40;
  }
  return fired;
}

export function getAutomationLog(): readonly AutomationExecution[] {
  return executionLog;
}
