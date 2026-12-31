import { useSpace } from '@core/connections/Spaces';
import { localIndex } from '@core/index/localIndex';
import type { SearchableItem } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { related } from './graph';

export function Related({ id, pluginId }: { id: string; pluginId?: string }) {
  const { index, jump, space, configs, registry, survey, unseen } = useSpace();
  const setInspectorItem = useShellStore((s) => s.setInspectorItem);
  const [looking, look] = useState(false);
  const enabled = new Set(configs.filter((c) => c.enabled).map((c) => c.pluginId));
  const current = index.find((i) => i.id === id && (!pluginId || i.pluginId === pluginId));

  const seen = new Map<
    string,
    { item: SearchableItem; direction: 'out' | 'in'; snippet?: string }
  >();
  if (current) {
    for (const other of related(current, index)) {
      const isOut = current.links?.some(
        (l) => l.targetPlugin === other.pluginId && l.targetId === other.id,
      );
      const matchedLink = isOut
        ? current.links?.find((l) => l.targetId === other.id)
        : other.links?.find((l) => l.targetId === current.id);
      seen.set(`${other.pluginId}:${other.id}`, {
        item: other,
        direction: isOut ? 'out' : 'in',
        snippet: matchedLink?.snippet,
      });
    }
  }
  if (pluginId || current?.pluginId) {
    const p = pluginId ?? current?.pluginId ?? '';
    for (const row of localIndex.backlinks(space.root, p, id, enabled)) {
      const key = `${row.pluginId}:${row.id}`;
      if (seen.has(key)) continue;
      const edge = row.links?.find((l) => l.targetPlugin === p && l.targetId === id);
      seen.set(key, {
        item: {
          id: row.id,
          pluginId: row.pluginId,
          entityType: row.entityType,
          title: row.title,
          subtitle: row.subtitle,
          tags: row.tags,
          areaId: row.areaId,
          links: row.links,
          routePath: row.routePath,
          updatedAt: row.updatedAt,
        },
        direction: 'in',
        snippet: edge?.snippet ?? row.snippet,
      });
    }
  }

  // A link keeps its own words, so it can be followed before its target has arrived here.
  for (const l of current?.links ?? []) {
    const key = `${l.targetPlugin}:${l.targetId}`;
    const elsewhere = l.uri && !l.uri.startsWith(`trifena://${space.root}/`);
    if (seen.has(key) || elsewhere || !unseen.includes(l.targetPlugin)) continue;
    const manifest = registry.getById(l.targetPlugin);
    seen.set(key, {
      item: {
        id: l.targetId,
        pluginId: l.targetPlugin,
        entityType: 'item',
        title: l.label,
        tags: [],
        routePath: manifest?.routes[0]?.path ?? '/',
        updatedAt: '',
      },
      direction: 'out',
      snippet: l.snippet,
    });
  }

  const links = [...seen.values()];
  const more = unseen.filter((p) => p !== (pluginId ?? current?.pluginId));
  const rooms = more.length === 1 ? 'one more module' : `${more.length} more modules`;
  // Reading every module can cost thousands of reads on a new device, so a person asks for it.
  const further =
    more.length > 0 &&
    (looking ? (
      <p className="quiet" role="status">
        Looking through {rooms}…
      </p>
    ) : (
      <Action
        tone="ghost"
        onClick={() => {
          look(true);
          survey();
        }}
      >
        Look for links in {rooms}
      </Action>
    ));
  if (!links.length) return further || null;

  return (
    <section className="record-block" aria-label="Connected records">
      <h3 className="eyebrow">Connected ({links.length})</h3>
      <ul className="entries">
        {links.map(({ item, direction, snippet }) => {
          const manifest = registry.getById(item.pluginId);
          const name = manifest?.displayName ?? item.pluginId;
          return (
            <li key={`${item.pluginId}:${item.id}`} className="entry">
              {manifest && <PluginIcon name={manifest.icon} className="module-icon" />}
              <button
                type="button"
                className="entry-name"
                onClick={() => (item.updatedAt ? setInspectorItem(item) : jump(item))}
              >
                <strong>{item.title}</strong>
                <small>
                  {direction === 'in' ? `Linked from ${name}` : `Links to ${name}`}
                  {snippet && ` · ${snippet}`}
                </small>
              </button>
              <Action
                tone="ghost"
                aria-label={`Open ${item.title} in ${name}`}
                onClick={() => jump(item)}
              >
                <ArrowUpRight size={16} aria-hidden="true" />
              </Action>
            </li>
          );
        })}
      </ul>
      {further}
    </section>
  );
}
