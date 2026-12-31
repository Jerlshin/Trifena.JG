import { getTodayLocalDate } from '@shared/dates/localDate';
import type { AutomationRule } from '@shared/schemas/base';

export type CoreEventType = AutomationRule['trigger']['event'];

export interface CoreEventPayload {
  event: CoreEventType;
  /** The finer name, such as `book.finished`. Rules ask for it with `trigger.on`. */
  on?: string;
  pluginId?: string;
  itemId?: string;
  /** The space it happened in, such as `users/{uid}`. */
  root?: string;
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
  {
    id: 'recipe-trip-habits',
    name: 'Trip begins → a break for habits',
    enabled: true,
    trigger: { event: 'trip.phase_changed', pluginId: 'travel' },
    conditions: [{ field: 'phase', op: 'eq', value: 'Active' }],
    action: {
      type: 'show_calm_card',
      title: 'Habits can wait while you are away',
      body: 'Give the ones you cannot keep on the road a break until you are back.',
      ctaRoute: '/p/habits',
    },
    cooldown: 'once_per_item',
  },
  {
    id: 'recipe-book-journal',
    name: 'Finished a book, film or course → a line in the Journal',
    enabled: true,
    trigger: { event: 'record.completed', pluginId: 'library', on: 'book.finished' },
    conditions: [],
    action: {
      type: 'prompt_capture',
      targetPlugin: 'journal',
      message: 'What stays with you from it? One line is enough.',
    },
    cooldown: 'once_per_item',
  },
  {
    id: 'recipe-chore-cost',
    name: 'Upkeep that cost something → Money',
    enabled: true,
    trigger: { event: 'record.completed', pluginId: 'home', on: 'chore.cost' },
    conditions: [],
    action: {
      type: 'prompt_capture',
      targetPlugin: 'money',
      message: 'Add the cost to Money too? Upkeep only keeps it as a note.',
    },
    cooldown: 'always',
  },
  {
    id: 'recipe-decision-principle',
    name: 'A lesson from a decision → a principle',
    enabled: true,
    trigger: { event: 'record.completed', pluginId: 'decisions', on: 'decision.lesson' },
    conditions: [],
    action: {
      type: 'prompt_capture',
      targetPlugin: 'decisions',
      message: 'Would this lesson help next time? Keep it as a principle.',
      words: 'principle: {lessons}',
    },
    cooldown: 'once_per_item',
  },
  {
    id: 'recipe-goal-milestone',
    name: 'Goal milestone → a line in the Journal',
    enabled: true,
    trigger: { event: 'record.completed', pluginId: 'goals', on: 'goal.milestone' },
    conditions: [],
    action: {
      type: 'prompt_capture',
      targetPlugin: 'journal',
      message: 'A step is behind you. Want to note how it went?',
    },
    cooldown: 'once_per_day',
  },
  {
    id: 'recipe-contact-asks',
    name: 'After a contact → what you still wanted to ask',
    enabled: true,
    trigger: { event: 'record.completed', pluginId: 'people', on: 'contact.asks' },
    conditions: [],
    action: {
      type: 'show_calm_card',
      title: 'Some questions are still open',
      body: 'You had noted things to ask. Tick what came up, and keep the rest for next time.',
      ctaRoute: '/p/people',
    },
    cooldown: 'once_per_day',
  },
  {
    id: 'recipe-prayer-story',
    name: 'Prayer answered → its story',
    enabled: true,
    trigger: { event: 'record.completed', pluginId: 'scripture', on: 'prayer.answered' },
    conditions: [],
    action: {
      type: 'show_calm_card',
      title: 'From the first day to this one',
      body: 'Its whole story is on one page.',
      ctaRoute: '/p/scripture',
    },
    cooldown: 'once_per_item',
  },
];

/**
 * The rules of a person. Whoever has changed the list once keeps exactly what they chose: recipes
 * that came later are offered there, switched off.
 */
export function rulesFor(stored: readonly AutomationRule[] = []): AutomationRule[] {
  if (!stored.length) return [...DEFAULT_AUTOMATION_RECIPES];
  const known = new Set(stored.map((r) => r.id));
  const later = DEFAULT_AUTOMATION_RECIPES.filter((r) => !known.has(r.id));
  return [...stored, ...later.map((r) => ({ ...r, enabled: false }))];
}
/** Rules whose modules are all on. A suggestion nobody could follow is never made. */
export function rulesInReach(rules: readonly AutomationRule[], on: ReadonlySet<string>) {
  return rules.filter(({ trigger, action }) => {
    const route = action.type === 'show_calm_card' ? action.ctaRoute : undefined;
    const target =
      action.type === 'prompt_capture'
        ? action.targetPlugin
        : /^\/p\/([^/]+)/.exec(route ?? '')?.[1];
    return [trigger.pluginId, target].every((id) => !id || on.has(id));
  });
}
/** Fills `{field}` with a text of the record. Anything else is left out. */
export function fill(words: string, data: Record<string, unknown> = {}) {
  return words
    .replace(/\{(\w+)\}/g, (_, name) => {
      const value = data[name];
      return typeof value === 'string' ? value : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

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
      ? (payload.day ?? getTodayLocalDate())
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
