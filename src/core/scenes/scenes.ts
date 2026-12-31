import type { PluginRegistry } from '@core/plugins/registry';
import type {
  BentoWidgetPlacement,
  SceneDefinition,
  UserPreferences,
  ViewportLayouts,
  WidgetSize,
} from '@shared/schemas/base';

export interface ScenePresetTemplate {
  id: string;
  name: string;
  description: string;
  /** What the Scene suggests, first thing first. A module that is off is left out. */
  widgets: readonly { plugin: string; size: WidgetSize }[];
  density?: SceneDefinition['density'];
  lowBattery?: boolean;
}

export const BUILTIN_SCENE_TEMPLATES: readonly ScenePresetTemplate[] = [
  {
    id: 'morning',
    name: 'Morning Sanctuary',
    description: 'Last night, today’s reading, your next habits and the next event.',
    widgets: [
      { plugin: 'body', size: '2x1' },
      { plugin: 'scripture', size: '2x1' },
      { plugin: 'habits', size: '2x1' },
      { plugin: 'rhythm', size: '1x1' },
    ],
    density: 'spacious',
  },
  {
    id: 'focus',
    name: 'Deep Work',
    description: 'Today’s tasks, the nearest goal and your pinned note.',
    widgets: [
      { plugin: 'tasks', size: '2x2' },
      { plugin: 'goals', size: '1x1' },
      { plugin: 'notes', size: '2x1' },
    ],
    density: 'compact',
  },
  {
    id: 'travel',
    name: 'Travel Mode',
    description: 'The trip you are on, the next three days and what you spent.',
    widgets: [
      { plugin: 'travel', size: '2x2' },
      { plugin: 'rhythm', size: '2x2' },
      { plugin: 'money', size: '2x1' },
    ],
    density: 'balanced',
  },
  {
    id: 'evening',
    name: 'Evening Wind-Down',
    description: 'A check-in with yourself, evening habits and tonight’s dinner.',
    widgets: [
      { plugin: 'journal', size: '2x2' },
      { plugin: 'habits', size: '2x1' },
      { plugin: 'hearth', size: '2x2' },
    ],
    density: 'spacious',
  },
  {
    id: 'sunday',
    name: 'Sunday Review',
    description: 'The last seven days, money until payday, the next hello and the week of meals.',
    widgets: [
      { plugin: 'analytics', size: '4x1' },
      { plugin: 'money', size: '1x1' },
      { plugin: 'people', size: '2x1' },
      { plugin: 'hearth', size: '4x1' },
    ],
    density: 'balanced',
  },
  {
    id: 'couple',
    name: 'Couple Night',
    description: 'Groceries, habits you keep together, the next days and open questions.',
    widgets: [
      { plugin: 'hearth', size: '2x1' },
      { plugin: 'habits', size: '2x2' },
      { plugin: 'rhythm', size: '2x2' },
      { plugin: 'decisions', size: '2x2' },
    ],
    density: 'spacious',
  },
];

const narrower: Partial<Record<WidgetSize, WidgetSize>> = { '4x1': '2x1', '4x2': '2x2' };
/** A Scene chooses widgets and never permissions. */
export function buildSceneFromTemplate(
  { id, name, description, widgets, density, lowBattery }: ScenePresetTemplate,
  registry: PluginRegistry,
  enabledPluginIds: readonly string[],
): SceneDefinition {
  const chosen = widgets.filter((w) => enabledPluginIds.includes(w.plugin));
  const used = chosen.length ? chosen.map((w) => w.plugin) : enabledPluginIds.slice(0, 4);
  const starter = registry.buildStarterBentoLayouts(used);
  const sized = (list: BentoWidgetPlacement[], narrow: boolean) =>
    list.map((placed) => {
      const wanted = chosen.find((w) => w.plugin === placed.pluginId)?.size;
      const widget = registry
        .getById(placed.pluginId)
        ?.dashboardWidgets.find((w) => w.widgetId === placed.widgetId);
      if (!wanted || !widget?.supportedSizes.includes(wanted)) return placed;
      const size = (narrow && narrower[wanted]) || wanted;
      return widget.supportedSizes.includes(size) ? { ...placed, size } : placed;
    });
  return {
    id,
    name,
    description,
    density,
    lowBattery,
    quickCaptureDefault: used[0],
    layouts: {
      desktop: sized(starter.desktop, false),
      tablet: sized(starter.tablet, true),
      mobile: sized(starter.mobile, true),
    },
  };
}

export function resolveActiveLayouts(
  preferences: UserPreferences,
  activeSceneId: string,
): { scene: SceneDefinition | null; layouts: ViewportLayouts } {
  if (!activeSceneId || activeSceneId === 'default') {
    return { scene: null, layouts: preferences.bentoLayouts };
  }
  const found = (preferences.scenes ?? []).find((s) => s.id === activeSceneId) ?? null;
  return { scene: found, layouts: found ? found.layouts : preferences.bentoLayouts };
}
