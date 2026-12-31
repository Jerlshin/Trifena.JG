import { sentence } from '@core/automations/AutomationsPanel';
import {
  DEFAULT_AUTOMATION_RECIPES,
  evaluateAutomations,
  fill,
  rulesFor,
  rulesInReach,
} from '@core/automations/engine';
import { draftOf, linksOf } from '@core/capture/handoff';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { BUILTIN_SCENE_TEMPLATES, buildSceneFromTemplate } from '@core/scenes/scenes';
import { useShellStore } from '@core/state/shellStore';
import { AutomationRuleSchema } from '@shared/schemas/base';
import { beforeEach, expect, it } from 'vitest';

const registry = createDefaultPluginRegistry();
const everything = registry.getAll().map((m) => m.id);
beforeEach(() => {
  localStorage.clear();
  useShellStore.setState({ automationBanner: null, automationQueue: [] });
});

it('every recipe is stored without loss, and names modules and scenes that exist', () => {
  for (const rule of DEFAULT_AUTOMATION_RECIPES) {
    expect(AutomationRuleSchema.parse(rule)).toEqual(rule);
    if (rule.trigger.pluginId) expect(everything).toContain(rule.trigger.pluginId);
    if (rule.action.type === 'prompt_capture')
      expect(everything).toContain(rule.action.targetPlugin);
    if (rule.action.type === 'suggest_scene') {
      const { sceneId } = rule.action;
      expect(BUILTIN_SCENE_TEMPLATES.some((t) => t.id === sceneId)).toBe(true);
    }
  }
  expect(new Set(DEFAULT_AUTOMATION_RECIPES.map((r) => r.id)).size).toBe(
    DEFAULT_AUTOMATION_RECIPES.length,
  );
});
it('someone who chose their rules keeps them, and later recipes wait there switched off', () => {
  const [first] = DEFAULT_AUTOMATION_RECIPES;
  if (!first) throw Error('No recipes');
  const mine = [{ ...first, enabled: true }];
  const rules = rulesFor(mine);
  expect(rules[0]).toEqual(mine[0]);
  expect(rules).toHaveLength(DEFAULT_AUTOMATION_RECIPES.length);
  expect(rules.slice(1).some((r) => r.enabled)).toBe(false);
  expect(rulesFor([])).toEqual(DEFAULT_AUTOMATION_RECIPES);
});
it('suggests nothing that needs a module which is off', () => {
  const event = { event: 'record.completed', pluginId: 'home', on: 'chore.cost' } as const;
  const fired = (on: string[]) =>
    evaluateAutomations(rulesInReach(rulesFor(), new Set(on)), event).map((r) => r.id);
  expect(fired(['home', 'money'])).toEqual(['recipe-chore-cost']);
  expect(fired(['home'])).toEqual([]);
  expect(fired(['money'])).toEqual([]);
});
it('puts the text of a record into the capture line, and nothing that is not text', () => {
  const lesson = 'An empty evening\nneeds protecting too.';
  expect(fill('principle: {lessons}', { lessons: lesson })).toBe(
    'principle: An empty evening needs protecting too.',
  );
  expect(fill('principle: {lessons}', { lessons: 4 })).toBe('principle:');
});
it('hands over the way back to the record, and nothing without one', () => {
  const event = {
    event: 'record.completed',
    pluginId: 'home',
    itemId: 'boiler',
    root: 'users/me',
    data: { title: 'Boiler service' },
  } as const;
  expect(linksOf(draftOf(event))).toEqual([
    {
      targetPlugin: 'home',
      targetId: 'boiler',
      label: 'Boiler service',
      uri: 'trifena://users/me/home/items/boiler',
      relation: 'references',
    },
  ]);
  expect(draftOf({ event: 'goal.reached' })).toEqual({});
});
it('a suggestion about a cost brings the amount along', () => {
  const event = { event: 'record.completed', on: 'chore.cost', pluginId: 'home' } as const;
  const about = (cost: unknown) =>
    draftOf({ ...event, itemId: 'boiler', root: 'users/me', data: { title: 'Service', cost } });
  const cost = { minor: 8900, currency: 'EUR', day: '2026-06-10', tags: ['boiler'] };
  expect(about(cost)).toMatchObject({
    title: 'Service',
    minorUnits: 8900,
    currency: 'EUR',
    day: '2026-06-10',
    tags: ['boiler'],
    from: { targetId: 'boiler' },
  });
  for (const other of [undefined, 'high', { minor: 1.5, currency: 'EUR' }, { minor: 5 }])
    expect(Object.keys(about(other))).toEqual(['from']);
});
it('asks one thing at a time and forgets none', () => {
  const { setAutomationBanner: show } = useShellStore.getState();
  const banner = (id: string) => ({ id, title: id, body: '', ctaLabel: 'Open', onAction() {} });
  const shown = () => useShellStore.getState().automationBanner?.id;
  show(banner('a'));
  show(banner('b'));
  show(banner('b'));
  expect(shown()).toBe('a');
  show(null);
  expect(shown()).toBe('b');
  show(null);
  expect(shown()).toBeUndefined();
});
it('says each finer event in words', () => {
  const said = rulesFor().map((r) => sentence(r, (id) => id));
  expect(said).toContain(
    'When upkeep is done and cost something, offer to add to money. Every time.',
  );
  const finer = rulesFor().filter((r) => r.trigger.on);
  for (const rule of finer) expect(sentence(rule, (id) => id)).not.toMatch(/something is finished/);
});
it('builds every Scene with the sizes it names, from modules that are on', () => {
  for (const template of BUILTIN_SCENE_TEMPLATES) {
    for (const { plugin } of template.widgets) expect(everything).toContain(plugin);
    const scene = buildSceneFromTemplate(template, registry, everything);
    expect(scene.layouts.desktop.map((w) => w.pluginId)).toEqual(
      template.widgets.map((w) => w.plugin),
    );
    for (const list of [scene.layouts.tablet, scene.layouts.mobile])
      expect(list.some((w) => w.size.startsWith('4'))).toBe(false);
  }
  const [morning] = BUILTIN_SCENE_TEMPLATES;
  if (!morning) throw Error('No scenes');
  const few = buildSceneFromTemplate(morning, registry, ['habits', 'tasks']);
  expect(few.layouts.desktop.map((w) => w.pluginId)).toEqual(['habits']);
});
