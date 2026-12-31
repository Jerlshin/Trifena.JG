import type { CoreEventPayload } from '@core/automations/engine';
import { useSpace } from '@core/connections/Spaces';
import { entityUri, type Reference } from '@core/links/types';
import type { HandoffDraft } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';

/**
 * Starts a record in another module with what is known here. Its capture sheet opens filled in, and
 * nothing is written until the person confirms. Undefined when that module is off, cannot be written
 * to here or has no use for any of it, so the button can be left out.
 */
export function useHandoff(from: string) {
  const { configs, registry, context, space } = useSpace();
  return (
    to: string,
    draft: HandoffDraft,
    source?: { id: string; payload: { title: string } },
  ): (() => void) | undefined => {
    const manifest = configs.some((c) => c.pluginId === to && c.enabled)
      ? registry.getById(to)
      : undefined;
    if (!manifest?.quickCaptureAction || context(to).readOnly) return undefined;
    const taken = Object.entries(draft).filter(
      ([name, value]) =>
        value !== undefined && manifest.accepts?.includes(name as keyof HandoffDraft),
    );
    if (!taken.length) return undefined;
    const link: Reference | undefined = source && {
      targetPlugin: from,
      targetId: source.id,
      label: source.payload.title,
      uri: entityUri(space.root, from, 'items', source.id),
      relation: 'references',
    };
    return () =>
      useShellStore
        .getState()
        .setQuickCaptureOpen(true, to, { ...Object.fromEntries(taken), from: link });
  };
}
/** A cost that was just noted on a record: `cost: { minor, currency, day?, tags? }`. */
function costOf(data: CoreEventPayload['data'], title: string): HandoffDraft {
  const { minor, currency, day, tags } = (data?.cost ?? {}) as Record<string, unknown>;
  if (!Number.isSafeInteger(minor) || typeof currency !== 'string') return {};
  return {
    title,
    minorUnits: minor as number,
    currency,
    ...(typeof day === 'string' ? { day } : {}),
    ...(Array.isArray(tags) ? { tags: tags.map(String) } : {}),
  };
}
/** What a suggestion hands over: the way back to the record it is about, and what that just cost. */
export function draftOf({ root, pluginId, itemId, data }: CoreEventPayload): HandoffDraft {
  if (!root || !pluginId || !itemId) return {};
  const label = typeof data?.title === 'string' ? data.title : '';
  const uri = entityUri(root, pluginId, 'items', itemId);
  return {
    ...costOf(data, label),
    from: { targetPlugin: pluginId, targetId: itemId, label, uri, relation: 'references' },
  };
}
/** The links a new record starts with: those handed over, and the way back. */
export function linksOf(draft?: HandoffDraft): Reference[] {
  return [...(draft?.links ?? []), ...(draft?.from ? [draft.from] : [])];
}
