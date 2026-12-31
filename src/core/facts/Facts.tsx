import { useSpace } from '@core/connections/Spaces';
import { useNoted } from '@core/data/useRows';
import { parseEntityUri } from '@core/links/types';
import type { Aim, Fact, FactSubject } from '@core/plugins/types';
import { PluginIcon } from '@core/ui/Icon';
import { useEffect, useState } from 'react';

/**
 * What other modules know about a tag, a record or a day. Whoever is off or cannot answer stays
 * quiet, and without any answer nothing is drawn. `only` names the one module whose answer matters,
 * so the lists of all others are left alone.
 */
export function useFacts(about: FactSubject, except?: string, only?: string) {
  const { configs, registry, context, index, repo } = useSpace();
  const noted = useNoted(repo);
  const [facts, set] = useState<Fact[]>([]);
  const asked = JSON.stringify(about);
  const on = configs
    .flatMap((c) => (c.enabled && (!only || c.pluginId === only) ? [c.pluginId] : []))
    .join();
  useEffect(() => {
    let live = true;
    const query = { about: JSON.parse(asked) as FactSubject };
    const sources = on.split(',').flatMap((id) => {
      const source = id === except ? undefined : registry.getById(id)?.factsProvider;
      return source ? [source.facts(context(id), query).catch(() => [] as Fact[])] : [];
    });
    void Promise.all(sources).then((groups) => {
      if (live) set(groups.flat());
    });
    return () => {
      live = false;
    };
  }, [asked, on, except, index, noted]);
  return facts;
}
/** What this person wants to reach with one of the asking module's own measures. */
export function useAims(plugin: string, id: string) {
  const { configs, registry, context, index } = useSpace();
  const [aims, set] = useState<Aim[]>([]);
  const on = configs.flatMap((c) => (c.enabled ? [c.pluginId] : [])).join();
  useEffect(() => {
    let live = true;
    const asked = on.split(',').map((name) => {
      const answer = registry.getById(name)?.factsProvider?.aims?.(context(name), { plugin, id });
      return (answer ?? Promise.resolve([])).catch(() => [] as Aim[]);
    });
    void Promise.all(asked).then((all) => live && set(all.flat()));
    return () => {
      live = false;
    };
  }, [on, plugin, id, index]);
  return aims;
}
export function Facts({
  about,
  except,
  title = 'From your other rooms',
}: {
  about: FactSubject;
  /** The module that asks. It knows its own records already. */
  except?: string;
  title?: string;
}) {
  const { registry, jump } = useSpace();
  const facts = useFacts(about, except);
  if (!facts.length) return null;
  return (
    <section className="record-block" aria-label={title}>
      <h3 className="eyebrow">{title}</h3>
      <ul className="entries">
        {facts.map((fact) => {
          const manifest = registry.getById(fact.pluginId);
          const target = fact.uri ? parseEntityUri(fact.uri) : null;
          const words = (
            <>
              <strong>{fact.label}</strong>
              <small>{manifest?.displayName}</small>
            </>
          );
          return (
            <li key={`${fact.pluginId}:${fact.id}`} className="entry">
              {manifest && <PluginIcon name={manifest.icon} className="module-icon" />}
              {target ? (
                <button type="button" className="entry-name" onClick={() => jump(target)}>
                  {words}
                </button>
              ) : (
                <span className="entry-name">{words}</span>
              )}
              <span className="amount">{fact.formatted}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
