import { useSpace } from '@core/connections/Spaces';
import { localIndex } from '@core/index/localIndex';
import type { SearchableItem } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { related } from './graph';

export function Related({ id, pluginId }: { id: string; pluginId?: string }) {
  const { index, jump, space, configs, registry } = useSpace();
  const setInspectorItem = useShellStore((s) => s.setInspectorItem);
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

  const links = [...seen.values()];
  if (!links.length) return null;

  return (
    <div className="stack tight">
      <span className="eyebrow">Connected ({links.length})</span>
      <div className="chips">
        {links.map(({ item, direction, snippet }) => {
          const manifest = registry.getById(item.pluginId);
          return (
            <button
              key={`${item.pluginId}:${item.id}`}
              type="button"
              className="action tonal"
              title={snippet ?? item.subtitle}
              onClick={() => setInspectorItem(item)}
              onDoubleClick={() => jump(item)}
            >
              {manifest && <PluginIcon name={manifest.icon} className="h-3.5 w-3.5" />}
              <span>
                {direction === 'in' ? '← ' : '→ '}
                {item.title}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
