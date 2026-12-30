import type { NormalizedKPI, NormalizedTimeSeries } from '@core/plugins/types';

export type ByokProvider = 'gemini' | 'openai' | 'anthropic' | 'ollama';

export interface ByokConfig {
  enabled: boolean;
  provider: ByokProvider;
  model: string;
  apiKey: string;
  endpoint?: string;
}

const STORAGE_KEY = 'trifena.byok.v1';

export const DEFAULT_BYOK_MODELS: Record<ByokProvider, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  ollama: 'llama3.2',
};

export function loadByokConfig(): ByokConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { enabled: false, provider: 'gemini', model: DEFAULT_BYOK_MODELS.gemini, apiKey: '' };
    }
    const parsed = JSON.parse(raw) as Partial<ByokConfig>;
    const provider: ByokProvider =
      parsed.provider === 'openai' ||
      parsed.provider === 'anthropic' ||
      parsed.provider === 'ollama'
        ? parsed.provider
        : 'gemini';
    return {
      enabled: Boolean(parsed.enabled),
      provider,
      model: parsed.model || DEFAULT_BYOK_MODELS[provider],
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      endpoint: typeof parsed.endpoint === 'string' ? parsed.endpoint : undefined,
    };
  } catch {
    return { enabled: false, provider: 'gemini', model: DEFAULT_BYOK_MODELS.gemini, apiKey: '' };
  }
}

export function saveByokConfig(cfg: ByokConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Private browsing mode
  }
}

export function clearByokConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Strips all raw journal prose, private notes, names, and exact financial currency values by default,
 * producing an anonymized numerical summary slice safe for user review before any BYOK call.
 */
export function buildRedactedSummary(
  kpis: NormalizedKPI[],
  series: NormalizedTimeSeries[],
  includeFinanceNumbers = false,
): Record<string, unknown> {
  return {
    scope: 'redacted_aggregates_only',
    kpis: kpis
      .filter((k) => includeFinanceNumbers || k.pluginId !== 'money')
      .map((k) => ({
        module: k.pluginId,
        label: k.label,
        value: k.formattedValue,
      })),
    activeSeriesCount: series.length,
    seriesTrends: series
      .filter((s) => includeFinanceNumbers || s.pluginId !== 'money')
      .slice(0, 8)
      .map((s) => ({
        module: s.pluginId,
        label: s.label,
        unit: s.unit,
        daysTracked: s.points.length,
        recentAverage:
          s.points.length > 0
            ? Math.round((s.points.reduce((a, p) => a + p.value, 0) / s.points.length) * 10) / 10
            : 0,
      })),
  };
}

export async function runByokReflection(
  cfg: ByokConfig,
  redactedPayload: Record<string, unknown>,
  prompt: string,
): Promise<string> {
  if (!cfg.enabled) throw new Error('BYOK AI reflection is currently disabled.');
  if (cfg.provider !== 'ollama' && !cfg.apiKey.trim()) {
    throw new Error('Add your own API key first — Trifena never stores or proxies keys.');
  }

  const systemInstruction =
    'You are a calm, warm, non-judgmental reflection companion. Given anonymized personal rhythm metrics, write 3 concise, grounded observations and 1 gentle question for next week. Never guilt-trip.';
  const userMessage = `${prompt}\n\nAnonymized summary:\n${JSON.stringify(redactedPayload, null, 2)}`;

  if (cfg.provider === 'gemini') {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemInstruction}\n\n${userMessage}` }] }],
        }),
      },
    );
    if (!res.ok) throw new Error(`Gemini request failed (${res.status})`);
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return json.candidates?.[0]?.content?.parts?.[0]?.text ?? 'No reflection returned.';
  }

  if (cfg.provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userMessage },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI request failed (${res.status})`);
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content ?? 'No reflection returned.';
  }

  if (cfg.provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 512,
        system: systemInstruction,
        messages: [{ role: 'user', content: userMessage }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic request failed (${res.status})`);
    const json = (await res.json()) as { content?: Array<{ text?: string }> };
    return json.content?.[0]?.text ?? 'No reflection returned.';
  }

  const baseUrl = (cfg.endpoint || 'http://localhost:11434').replace(/\/$/, '');
  const res = await fetch(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.model,
      prompt: `${systemInstruction}\n\n${userMessage}`,
      stream: false,
    }),
  });
  if (!res.ok) throw new Error(`Local Ollama request failed (${res.status})`);
  const json = (await res.json()) as { response?: string };
  return json.response ?? 'No reflection returned.';
}
