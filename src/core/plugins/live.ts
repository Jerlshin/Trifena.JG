import { change, collect, type Documents } from '@core/data/documents';
import type { BackupPluginPayload, PluginRecord } from '@shared/schemas/base';
import { z } from 'zod';
import type { NormalizedTimeSeriesPoint, SpaceContext, TrifenaPluginManifest } from './types';
export const contentFields = {
  title: z.string(),
  tags: z.array(z.string()),
  links: z.array(z.object({ targetId: z.string(), targetPlugin: z.string(), label: z.string() })),
  activity: z.record(z.number().finite()),
};
export function rootOf(c: SpaceContext) {
  return (c.spaceType === 'circle' ? 'circles/' : 'users/') + c.spaceId;
}
export type Collections = Record<string, string>;
export function buckets(c: SpaceContext, p: string): Collections {
  const root = rootOf(c);
  return {
    items: `${root}/modules/${p}/items`,
    ...(p === 'habits' && c.spaceType === 'personal'
      ? { habitLogs: `${root}/habitLogs`, habitRollups: `${root}/habitRollups` }
      : {}),
  };
}
export function pack(
  pluginId: string,
  entityType: string,
  raw: Record<string, unknown>,
): PluginRecord {
  const {
    id,
    schemaVersion,
    createdAt,
    updatedAt,
    deletedAt,
    deletedBy,
    purgeAfter,
    revision,
    ...payload
  } = raw as PluginRecord;
  return {
    id,
    schemaVersion,
    createdAt,
    updatedAt,
    deletedAt,
    deletedBy,
    purgeAfter,
    revision,
    pluginId,
    entityType,
    payload,
  };
}
export function unpack(rec: PluginRecord) {
  const { pluginId: _, entityType: __, payload, ...meta } = rec;
  return { ...payload, ...meta };
}
function repository(c: SpaceContext): Documents {
  if (!c.repo) throw Error('Missing data store');
  return c.repo;
}
export function adapters(id: string) {
  async function transfer(
    c: SpaceContext,
    payload: BackupPluginPayload,
    mode: string,
    apply: boolean,
  ) {
    const repo = repository(c);
    let toInsert = 0,
      toUpdate = 0,
      toSkip = 0;
    for (const [kind, path] of Object.entries(buckets(c, id))) {
      const records = payload.records[kind] ?? [];
      if (!records.length) continue;
      const existing = new Map((await collect(repo, path)).map((d) => [d.id, d]));
      for (const rec of records) {
        const old = existing.get(rec.id);
        if (
          old &&
          (mode === 'skip_existing' || (mode === 'merge_newer' && old.updatedAt >= rec.updatedAt))
        ) {
          toSkip++;
          continue;
        }
        if (old) toUpdate++;
        else toInsert++;
        if (apply) {
          const doc = unpack(rec);
          if (old && kind === 'items') doc.revision = old.revision + 1;
          await repo.write([change(path, doc, old?.revision ?? 0)]);
        }
      }
    }
    return { toInsert, toUpdate, toSkip, warnings: [] };
  }
  return {
    exportAdapter: {
      async exportJson(c: SpaceContext) {
        const records: BackupPluginPayload['records'] = {};
        for (const [kind, path] of Object.entries(buckets(c, id)))
          records[kind] = (await collect(repository(c), path)).map((d) => pack(id, kind, d));
        return { pluginId: id, schemaVersion: 1, exportedAt: new Date().toISOString(), records };
      },
    },
    importAdapter: {
      dryRunImport: (c: SpaceContext, payload: BackupPluginPayload, mode: string) =>
        transfer(c, payload, mode, false),
      async commitImport(c: SpaceContext, payload: BackupPluginPayload, mode: string) {
        const r = await transfer(c, payload, mode, true);
        return { imported: r.toInsert + r.toUpdate, skipped: r.toSkip };
      },
    },
    migrationHooks: [
      {
        fromVersion: 0,
        toVersion: 1,
        migrateDocument: (_: string, d: Record<string, unknown>) => ({ ...d, schemaVersion: 1 }),
      },
    ],
  };
}
export function live(
  spec: TrifenaPluginManifest,
  views: {
    route: TrifenaPluginManifest['routes'][number]['lazyComponent'];
    widget: TrifenaPluginManifest['dashboardWidgets'][number]['lazyComponent'];
    capture: NonNullable<TrifenaPluginManifest['quickCaptureAction']>['lazySheetComponent'];
    label: string;
    dashboardQuery: TrifenaPluginManifest['dashboardQuery'];
    activity?: (
      c: SpaceContext,
      range: { startDate: string; endDate: string },
    ) => Promise<NormalizedTimeSeriesPoint[]>;
  },
): TrifenaPluginManifest {
  const { id } = spec;
  async function series(
    c: SpaceContext,
    r: { startDate: string; endDate: string },
  ): Promise<NormalizedTimeSeriesPoint[]> {
    if (c.effectiveScope === 'private' || c.effectiveScope === 'summary_only') return [];
    if (views.activity) return views.activity(c, r);
    return (c.metrics?.[id] ?? []).filter((d) => d.date >= r.startDate && d.date <= r.endDate);
  }
  return {
    ...spec,
    ...adapters(id),
    version: '0.2.0',
    dashboardQuery: views.dashboardQuery,
    routes: spec.routes.map((r) => ({ ...r, lazyComponent: views.route })),
    dashboardWidgets: spec.dashboardWidgets.map((w) => ({
      ...w,
      lazyComponent: views.widget,
      supportedSizes: ['1x1', '2x1', '2x2', '4x1'],
    })),
    quickCaptureAction: {
      actionId: id,
      label: views.label,
      icon: spec.icon,
      keywords: [id],
      minRequiredScope: 'contribute',
      lazySheetComponent: views.capture,
    },
    analyticsProvider: {
      async getTimeSeries(c, r) {
        return [
          {
            pluginId: id,
            seriesId: id,
            label: spec.displayName,
            unit: 'count',
            aggregation: 'sum',
            points: await series(c, r),
            correlatable: true,
          },
        ];
      },
      async getKPIs(c, r) {
        const value = (await series(c, r)).reduce((a, p) => a + p.value, 0);
        return [
          { id, pluginId: id, label: spec.displayName, value, formattedValue: String(value) },
        ];
      },
    },
    searchIndexer: {
      async searchLocal(c, q, limit) {
        return (c.index ?? [])
          .filter(
            (i) =>
              i.pluginId === id &&
              [i.title, i.subtitle, ...i.tags]
                .join(' ')
                .toLocaleLowerCase()
                .includes(q.toLocaleLowerCase()),
          )
          .slice(0, limit);
      },
    },
  };
}
