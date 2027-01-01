import { defaultPluginRegistry } from '@core/plugins/catalog';
import { STARTER_PRESETS } from '@core/plugins/registry';
import type { BentoWidgetPlacement } from '@shared/schemas/base';

const daily = ['habits', 'tasks', 'journal', 'body'];
function rank({ pluginId }: BentoWidgetPlacement) {
  const index = daily.indexOf(pluginId);
  if (index >= 0) return index;
  return pluginId === 'analytics' ? daily.length + 1 : daily.length;
}

/** A display order for untouched starter layouts. A Scene or an arranged page belongs to its
 * author. Check the original preset and catalog sequence before filtering disabled or quiet rooms.
 * The first edit starts from the same order the person saw, without writing on a visit. */
export function homeOrder(list: BentoWidgetPlacement[], presetId: string | null) {
  if (!list.every((p, i) => p.order === i && p.instanceId.endsWith(':starter') && !p.config))
    return list;
  const preset = STARTER_PRESETS.find((p) => p.id === presetId)?.pluginIds ?? [];
  const catalog = defaultPluginRegistry.getAll().map((m) => m.id);
  const original = [...preset, ...catalog.filter((id) => !preset.includes(id))];
  let previous = -1;
  for (const p of list) {
    const next = original.indexOf(p.pluginId);
    if (next <= previous) return list;
    previous = next;
  }
  return [...list].sort((a, b) => rank(a) - rank(b)).map((p, order) => ({ ...p, order }));
}
