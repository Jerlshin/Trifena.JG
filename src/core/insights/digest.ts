import type { Session } from '@core/connections/Spaces';

export interface DigestLine {
  pluginId: string;
  name: string;
  headline: string;
  highlights: string[];
}
/** One line from every enabled module that has something to say about a week. */
export async function weeklyDigest(
  { configs, registry, context }: Pick<Session, 'configs' | 'registry' | 'context'>,
  monday: string,
): Promise<DigestLine[]> {
  const lines = await Promise.all(
    configs
      .filter((c) => c.enabled)
      .map(async ({ pluginId }) => {
        const plugin = registry.getById(pluginId);
        const summarise = plugin?.analyticsProvider?.getWeeklyDigestSummary;
        if (!plugin || !summarise) return null;
        try {
          const line = await summarise(context(pluginId), monday);
          return line.headline ? { pluginId, name: plugin.displayName, ...line } : null;
        } catch {
          // One module without a connection should not hide what the others know.
          return null;
        }
      }),
  );
  return lines.filter((line) => line !== null);
}
