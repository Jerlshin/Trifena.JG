import type { Session } from '@core/connections/Spaces';

export interface DigestLine {
  pluginId: string;
  name: string;
  headline: string;
  highlights: string[];
}
type Asking = Pick<Session, 'configs' | 'registry' | 'context'>;
/** One line from every enabled module that has something to say about a week. */
export async function weeklyDigest(session: Asking, monday: string): Promise<DigestLine[]> {
  return (await weeklyReport(session, monday)).lines;
}
/** The same, with the modules that could not answer. Whoever shows the lines should name them. */
export async function weeklyReport({ configs, registry, context }: Asking, monday: string) {
  const missing: string[] = [];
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
          missing.push(pluginId);
          return null;
        }
      }),
  );
  return { lines: lines.filter((line) => line !== null), missing };
}
