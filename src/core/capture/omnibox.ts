import type { CaptureCandidate, TrifenaPluginManifest } from '@core/plugins/types';
import type { LocalDateString } from '@shared/dates/localDate';

export interface OmniboxContext {
  today: LocalDateString;
  currency: string;
  spaceType: 'personal' | 'circle';
}

export interface ScoredCandidate extends CaptureCandidate {
  pluginName: string;
}

/**
 * Pure synchronous intent router (< 2 ms). Scores natural human text against every enabled
 * module that declares a lightweight `captureMatcher`. Zero network calls, zero listener fan-out.
 */
export function scoreOmnibox(
  raw: string,
  manifests: readonly TrifenaPluginManifest[],
  ctx: OmniboxContext,
): ScoredCandidate[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const results: ScoredCandidate[] = [];
  for (const m of manifests) {
    const candidate = m.captureMatcher?.scoreInput(trimmed, ctx);
    if (candidate && candidate.confidence > 0) {
      results.push({ ...candidate, pluginName: m.displayName });
    }
  }
  return results.sort((a, b) => b.confidence - a.confidence);
}
