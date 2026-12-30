import { type Loadable, loadable } from '@core/ui/loadable';
import type { ComponentType } from 'react';
import { defaultPluginRegistry } from './catalog';

type Load = () => Promise<{ default: ComponentType<never> }>;
/** One component per view, so its code is fetched once and its state survives a redraw. */
const made = new Map<string, Loadable<never>>();
function view<P extends object>(key: string, load: Load | undefined): Loadable<P> | null {
  if (!load) return null;
  const known = made.get(key) ?? loadable<never>(load);
  made.set(key, known);
  return known as unknown as Loadable<P>;
}
const plugin = (id: string) => defaultPluginRegistry.getById(id);
type Manifest = NonNullable<ReturnType<typeof plugin>>;
type PropsOf<L> = L extends () => Promise<{ default: ComponentType<infer P> }> ? P : never;
type Capture = NonNullable<Manifest['quickCaptureAction']>['lazySheetComponent'];

export const pageView = (id: string) =>
  view<PropsOf<Manifest['routes'][number]['lazyComponent']>>(
    `page:${id}`,
    plugin(id)?.routes[0]?.lazyComponent as Load | undefined,
  );
export const widgetView = (id: string, widgetId: string) =>
  view<PropsOf<Manifest['dashboardWidgets'][number]['lazyComponent']>>(
    `widget:${id}:${widgetId}`,
    plugin(id)?.dashboardWidgets.find((w) => w.widgetId === widgetId)?.lazyComponent as
      | Load
      | undefined,
  );
export const captureView = (id: string) =>
  view<PropsOf<NonNullable<Capture>>>(
    `capture:${id}`,
    plugin(id)?.quickCaptureAction?.lazySheetComponent as Load | undefined,
  );
export const commandsView = (id: string) =>
  view<PropsOf<NonNullable<Manifest['commands']>>>(
    `commands:${id}`,
    plugin(id)?.commands as Load | undefined,
  );
