import { type Session, useSpace } from '@core/connections/Spaces';
import type { DateRange, NormalizedKPI, NormalizedTimeSeries } from '@core/plugins/types';
import { useEffect, useState } from 'react';
import { before } from './engine';

export interface Report {
  series: NormalizedTimeSeries[];
  earlier: NormalizedTimeSeries[];
  numbers: NormalizedKPI[];
  /** Modules that could not be read just now, by name and by id. */
  missing: string[];
  absent: string[];
}
export function providers({ configs, registry }: Pick<Session, 'configs' | 'registry'>) {
  return configs
    .filter((c) => c.enabled && c.pluginId !== 'analytics')
    .map((c) => registry.getById(c.pluginId))
    .filter((p) => p !== undefined)
    .filter((p) => p.analyticsProvider);
}
export const asked =
  (context: Session['context'], all: boolean): Session['context'] =>
  (plugin) =>
    all ? { ...context(plugin), thrifty: false } : context(plugin);
/** `all` reads lists this device does not have yet. On a dashboard only a person may ask for that. */
export async function gather(session: Session, range: DateRange, compare: boolean, all = false) {
  const report: Report = { series: [], earlier: [], numbers: [], missing: [], absent: [] };
  await Promise.all(
    providers(session).map(async (p) => {
      const source = p.analyticsProvider;
      const c = asked(session.context, all)(p.id);
      if (!source) return;
      try {
        const [series, numbers, earlier] = await Promise.all([
          source.getTimeSeries(c, range),
          source.getKPIs(c, range),
          compare ? source.getTimeSeries(c, before(range)) : [],
        ]);
        report.series.push(...series);
        report.numbers.push(...numbers);
        report.earlier.push(...earlier);
      } catch {
        report.missing.push(p.displayName);
        report.absent.push(p.id);
      }
    }),
  );
  const order = providers(session).map((p) => p.id);
  const sort = <T extends { pluginId: string }>(rows: T[]) =>
    rows.sort((a, b) => order.indexOf(a.pluginId) - order.indexOf(b.pluginId));
  sort(report.series);
  sort(report.numbers);
  return report;
}
/** The last report for each question, so coming back to a page starts from it. */
const answered = new Map<string, Report>();
export function useReport(range: DateRange) {
  const session = useSpace();
  const [found, set] = useState<{ key: string; report: Report }>();
  const enabled = providers(session).map((p) => p.id);
  const key = [
    session.profile.uid,
    session.space.root,
    range.startDate,
    range.endDate,
    ...enabled,
  ].join();
  // The key names everything a report is made from. The session itself changes on every render.
  useEffect(() => {
    if (!session.ready) return;
    let live = true;
    void gather(session, range, true).then((report) => {
      if (!live) return;
      if (answered.size > 12) answered.clear();
      answered.set(key, report);
      set({ key, report });
    });
    return () => {
      live = false;
    };
  }, [key, session.ready, session.settled]);
  return found?.key === key ? found.report : (answered.get(key) ?? null);
}
