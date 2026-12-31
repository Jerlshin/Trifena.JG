import type { DashboardWidgetDefinition, TrifenaPluginManifest } from '@core/plugins/types';
import type { BaseDocument, BentoWidgetPlacement } from '@shared/schemas/base';

export interface Known {
  loaded: Record<string, boolean>;
  records: Record<string, readonly BaseDocument[]>;
  broken: Record<string, readonly BaseDocument[]>;
  index: readonly { pluginId: string }[];
}
export type Standing =
  /** Has something to show, or something to do without it. */
  | 'open'
  /** On, and nothing in it wants to be seen today. It waits with the seeds. */
  | 'quiet'
  /** This device does not know yet. */
  | 'unknown';

const alive = (rows: readonly BaseDocument[] = []) => rows.some((r) => !r.deletedAt);

/**
 * Where a widget belongs today. It only looks at what the dashboard has loaded anyway, so an empty
 * room costs nothing, and a room blooms the moment its first record is there.
 */
export function standingOf(
  { pluginId, widgetId }: Pick<BentoWidgetPlacement, 'pluginId' | 'widgetId'>,
  manifest: Pick<TrifenaPluginManifest, 'derived'> & {
    dashboardWidgets: Pick<DashboardWidgetDefinition, 'widgetId' | 'instrument'>[];
  },
  { loaded, records, broken, index }: Known,
): Standing {
  if (manifest.dashboardWidgets.find((w) => w.widgetId === widgetId)?.instrument) return 'open';
  const titled = (id?: string) => index.some((i) => !id || i.pluginId === id);
  // A module that only looks at others has something to say once they do.
  if (manifest.derived)
    return titled() || Object.values(records).some(alive) || Object.values(broken).some(alive)
      ? 'open'
      : 'quiet';
  // The first page of a room may be empty while the list of titles knows older ones.
  if (alive(records[pluginId]) || alive(broken[pluginId]) || titled(pluginId)) return 'open';
  if (loaded[pluginId]) return 'quiet';
  // It keeps its totals elsewhere, or loads nothing before someone opens it.
  return pluginId in loaded ? 'unknown' : 'open';
}
