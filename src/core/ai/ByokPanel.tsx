import { useSpace } from '@core/connections/Spaces';
import { addDaysLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  type ByokConfig,
  type ByokProvider,
  buildRedactedSummary,
  clearByokConfig,
  DEFAULT_BYOK_MODELS,
  loadByokConfig,
  runByokReflection,
  saveByokConfig,
} from './byok';

export default function ByokPanel() {
  const { registry, configs, context, profile } = useSpace();
  const [cfg, setCfg] = useState<ByokConfig>(() => loadByokConfig());
  const [prompt, setPrompt] = useState('Reflect gently on my last 14 days of rhythm and balance.');
  const [previewJson, setPreviewJson] = useState<Record<string, unknown> | null>(null);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function update(patch: Partial<ByokConfig>) {
    setCfg((prev) => {
      const next = { ...prev, ...patch };
      saveByokConfig(next);
      return next;
    });
  }

  async function generatePreview() {
    setError('');
    const today = getTodayLocalDate(profile.timezone);
    const range = { startDate: addDaysLocalDate(today, -13), endDate: today };
    const enabled = registry.getEnabledManifests(configs);
    const kpiLists = await Promise.all(
      enabled.map((m) => m.analyticsProvider?.getKPIs(context(m.id), range).catch(() => []) ?? []),
    );
    const seriesLists = await Promise.all(
      enabled.map(
        (m) => m.analyticsProvider?.getTimeSeries(context(m.id), range).catch(() => []) ?? [],
      ),
    );
    setPreviewJson(buildRedactedSummary(kpiLists.flat(), seriesLists.flat(), false));
  }

  async function runReflection() {
    if (!previewJson) return;
    setBusy(true);
    setError('');
    try {
      setOutput(await runByokReflection(cfg, previewJson, prompt));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel stack tight">
      <div className="line">
        <Sparkles size={16} aria-hidden="true" />
        <h3 className="grow font-sans text-sm font-semibold">
          Optional Private AI Reflection (BYOK — Off by Default)
        </h3>
        <button
          type="button"
          className={`action ${cfg.enabled ? 'tonal' : 'ghost'}`}
          aria-pressed={cfg.enabled}
          onClick={() => update({ enabled: !cfg.enabled })}
        >
          {cfg.enabled ? 'Enabled locally' : 'Disabled'}
        </button>
      </div>
      <p className="quiet">
        Trifena stays 100% free and AI-free by default. If you ever want an optional seasonal
        reflection using your own API key (or local Ollama), your key stays solely in this browser’s
        localStorage — never written to Firestore — and is wiped on sign-out.
      </p>

      {cfg.enabled && (
        <div className="stack tight">
          <div className="split">
            <label className="field">
              Provider
              <select
                value={cfg.provider}
                onChange={(e) => {
                  const provider = e.target.value as ByokProvider;
                  update({ provider, model: DEFAULT_BYOK_MODELS[provider] });
                }}
              >
                <option value="gemini">Google Gemini (BYOK)</option>
                <option value="openai">OpenAI (BYOK)</option>
                <option value="anthropic">Anthropic Claude (BYOK)</option>
                <option value="ollama">Local Ollama (100% offline)</option>
              </select>
            </label>
            <label className="field">
              Model
              <input value={cfg.model} onChange={(e) => update({ model: e.target.value })} />
            </label>
          </div>

          {cfg.provider === 'ollama' ? (
            <label className="field">
              Local endpoint
              <input
                value={cfg.endpoint ?? 'http://localhost:11434'}
                onChange={(e) => update({ endpoint: e.target.value })}
              />
            </label>
          ) : (
            <label className="field">
              API key (browser localStorage only)
              <input
                type="password"
                autoComplete="off"
                placeholder="Paste your key…"
                value={cfg.apiKey}
                onChange={(e) => update({ apiKey: e.target.value })}
              />
            </label>
          )}

          <label className="field">
            Reflection question
            <input value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          </label>

          <div className="line">
            <button type="button" className="action tonal" onClick={() => void generatePreview()}>
              1. Inspect redacted payload
            </button>
            <button
              type="button"
              className="action primary"
              disabled={!previewJson || busy}
              onClick={() => void runReflection()}
            >
              {busy ? 'Reflecting…' : '2. Run reflection'}
            </button>
            <button
              type="button"
              className="action ghost"
              onClick={() => {
                clearByokConfig();
                setCfg(loadByokConfig());
                setPreviewJson(null);
                setOutput('');
              }}
            >
              Clear local key
            </button>
          </div>

          {previewJson && (
            <details open>
              <summary className="text-xs font-semibold">
                Exact anonymized payload (zero diary text, zero currency amounts)
              </summary>
              <pre
                className="mt-2 max-h-40 overflow-auto rounded-[var(--radius-sm)] p-2 text-[11px]"
                style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
              >
                {JSON.stringify(previewJson, null, 2)}
              </pre>
            </details>
          )}

          {error && (
            <p role="alert" className="text-xs" style={{ color: 'var(--status-danger)' }}>
              {error}
            </p>
          )}
          {output && (
            <article
              className="rounded-[var(--radius-md)] border p-3 text-sm whitespace-pre-wrap"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {output}
            </article>
          )}
        </div>
      )}
    </section>
  );
}
