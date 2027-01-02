import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import { addDaysLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import { useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import { Group } from '../../design-system/Setting';
import { SwitchRow } from '../../design-system/Switch';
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
    <Group
      title="Reflection with your own AI key"
      tip={<Tip about="settings.ai" name="reflection with your own key" />}
      note="Optional. Your key stays in this browser, is never synced, and is wiped when you sign out."
    >
      <SwitchRow
        title="Use it on this device"
        note="Off unless you turn it on."
        label="Reflection with your own key"
        checked={cfg.enabled}
        set={(enabled) => update({ enabled })}
      />
      {cfg.enabled && (
        <>
          <div className="controls pairs">
            <label className="field">
              Provider
              <select
                value={cfg.provider}
                onChange={(e) => {
                  const provider = e.target.value as ByokProvider;
                  update({ provider, model: DEFAULT_BYOK_MODELS[provider] });
                }}
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="ollama">Ollama, on this computer</option>
              </select>
            </label>
            <label className="field">
              Model
              <input value={cfg.model} onChange={(e) => update({ model: e.target.value })} />
            </label>
            {cfg.provider === 'ollama' ? (
              <label className="field">
                Local address
                <input
                  value={cfg.endpoint ?? 'http://localhost:11434'}
                  onChange={(e) => update({ endpoint: e.target.value })}
                />
              </label>
            ) : (
              <label className="field">
                API key, kept in this browser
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
              What to ask
              <input value={prompt} onChange={(e) => setPrompt(e.target.value)} />
            </label>
          </div>
          <p className="quiet">
            Look at exactly what would be sent before you send it. It holds counts and averages from
            the last 14 days, with no writing and no amounts of money.
          </p>
          {previewJson && (
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs keyboard focus
            <section className="payload" tabIndex={0} aria-label="What would be sent">
              <pre>{JSON.stringify(previewJson, null, 2)}</pre>
            </section>
          )}
          <div className="filters">
            <Action tone={previewJson ? '' : 'primary'} onClick={() => void generatePreview()}>
              {previewJson ? 'Refresh the preview' : 'Show what would be sent'}
            </Action>
            {previewJson && (
              <Action tone="primary" disabled={busy} onClick={() => void runReflection()}>
                {busy ? 'Waiting for an answer…' : 'Send it'}
              </Action>
            )}
            <Action
              tone="ghost"
              onClick={() => {
                clearByokConfig();
                setCfg(loadByokConfig());
                setPreviewJson(null);
                setOutput('');
              }}
            >
              Clear local key
            </Action>
          </div>
          {error && <Problem>{error}</Problem>}
          {output && <p className="leaf record-text memory">{output}</p>}
        </>
      )}
    </Group>
  );
}
