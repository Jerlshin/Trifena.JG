import { defaultPluginRegistry } from '@core/plugins/catalog';
import { STARTER_PRESETS } from '@core/plugins/registry';
import { applyThemeTokens } from '@core/theme/useTheme';
import { PluginIcon } from '@core/ui/Icon';
import { ISO_4217_CURRENCIES, PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import type { UserPreferences, UserProfile } from '@shared/schemas/base';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import { useState } from 'react';

interface OnboardingFlowProps {
  profile: UserProfile;
  preferences: UserPreferences;
  onComplete: (payload: {
    displayName: string;
    displayCurrency: string;
    themeMode: UserPreferences['themeMode'];
    accent: UserPreferences['accent'];
    presetId: string;
    enabledPluginIds: string[];
  }) => Promise<unknown>;
}

const ACCENT_OPTIONS: Array<{ id: UserPreferences['accent']; label: string; swatch: string }> = [
  { id: 'sage', label: 'Forest Sage', swatch: '#2f6f4e' },
  { id: 'clay', label: 'Warm Clay', swatch: '#a64d33' },
  { id: 'slate', label: 'Dusk Slate', swatch: '#3d5786' },
  { id: 'plum', label: 'Muted Plum', swatch: '#6e4567' },
];

export function OnboardingFlow({ profile, preferences, onComplete }: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [displayCurrency, setDisplayCurrency] = useState(profile.displayCurrency);
  const [themeMode, setThemeMode] = useState<UserPreferences['themeMode']>(preferences.themeMode);
  const [accent, setAccent] = useState<UserPreferences['accent']>(preferences.accent);
  const [presetId, setPresetId] = useState<string>('connected-pair');
  const [selectedPlugins, setSelectedPlugins] = useState<string[]>([
    'habits',
    'money',
    'tasks',
    'scripture',
    'notes',
  ]);
  const [submitting, setSubmitting] = useState(false);

  const allManifests = defaultPluginRegistry.getAll();

  const handleThemeChange = (
    nextMode: UserPreferences['themeMode'],
    nextAccent: UserPreferences['accent'],
  ) => {
    setThemeMode(nextMode);
    setAccent(nextAccent);
    applyThemeTokens(nextMode, nextAccent);
  };

  const handlePresetPick = (id: string) => {
    setPresetId(id);
    const preset = STARTER_PRESETS.find((p) => p.id === id);
    if (preset) {
      setSelectedPlugins([...preset.pluginIds]);
    }
  };

  const togglePluginSelection = (pluginId: string) => {
    setPresetId('custom');
    setSelectedPlugins((prev) =>
      prev.includes(pluginId) ? prev.filter((id) => id !== pluginId) : [...prev, pluginId],
    );
  };

  const handleFinish = async () => {
    setSubmitting(true);
    try {
      await onComplete({
        displayName,
        displayCurrency,
        themeMode,
        accent,
        presetId,
        enabledPluginIds: selectedPlugins,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-4 py-10 sm:px-6">
      <div className="surface-card p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Step {step} of 3 · Under 60 seconds
          </span>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {[1, 2, 3].map((idx) => (
              <span
                key={idx}
                className="h-1.5 w-7 rounded-full transition-colors"
                style={{
                  backgroundColor: idx <= step ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              />
            ))}
          </div>
        </div>

        {step === 1 && (
          <section className="mt-6 space-y-6" aria-labelledby="onboard-step1-title">
            <div>
              <h1 id="onboard-step1-title" className="text-2xl font-medium sm:text-3xl">
                Make Trifena feel like yours.
              </h1>
              <p className="mt-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
                Set your name, primary display currency, and calm palette. Everything stays editable
                anytime.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="onboard-name"
                  className="block text-xs font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Display name
                </label>
                <input
                  id="onboard-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded-[var(--radius-md)] border px-3.5 text-sm"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="onboard-currency"
                  className="block text-xs font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Primary display currency
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {PRIMARY_DEFAULT_CURRENCIES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setDisplayCurrency(code)}
                      className="min-h-10 cursor-pointer rounded-full border px-3.5 text-xs font-semibold tabular-nums transition-colors"
                      style={{
                        backgroundColor:
                          displayCurrency === code ? 'var(--accent)' : 'var(--bg-surface-subtle)',
                        borderColor:
                          displayCurrency === code ? 'var(--accent)' : 'var(--border-subtle)',
                        color:
                          displayCurrency === code
                            ? 'var(--text-on-accent)'
                            : 'var(--text-primary)',
                      }}
                    >
                      {code}
                    </button>
                  ))}
                  <select
                    id="onboard-currency"
                    aria-label="All ISO-4217 currencies"
                    value={displayCurrency}
                    onChange={(e) => setDisplayCurrency(e.target.value)}
                    className="min-h-10 rounded-full border px-3 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {Object.values(ISO_4217_CURRENCIES).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name} ({c.exponent}dp)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <span
                    className="block text-xs font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Surface mode
                  </span>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {(['light', 'dark', 'system'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => handleThemeChange(mode, accent)}
                        className="min-h-11 cursor-pointer rounded-[var(--radius-md)] border text-xs font-medium capitalize"
                        style={{
                          backgroundColor:
                            themeMode === mode ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                          borderColor:
                            themeMode === mode ? 'var(--accent)' : 'var(--border-subtle)',
                          color: themeMode === mode ? 'var(--accent)' : 'var(--text-primary)',
                        }}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span
                    className="block text-xs font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Subtle accent
                  </span>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ACCENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleThemeChange(themeMode, opt.id)}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 text-xs font-medium"
                        style={{
                          backgroundColor:
                            accent === opt.id ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                          borderColor: accent === opt.id ? 'var(--accent)' : 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: opt.swatch }}
                          aria-hidden="true"
                        />
                        {opt.label.split(' ')[1]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-5 text-sm font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                Choose modules
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="mt-6 space-y-5" aria-labelledby="onboard-step2-title">
            <div>
              <h1 id="onboard-step2-title" className="text-2xl font-medium sm:text-3xl">
                Assemble your starting space.
              </h1>
              <p className="mt-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
                Pick a starter preset or toggle individual modules. Disabled modules stay hidden
                without ever deleting history.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {STARTER_PRESETS.map((preset) => {
                const active = presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetPick(preset.id)}
                    className="cursor-pointer rounded-[var(--radius-md)] border p-3.5 text-left transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {preset.name}
                      </span>
                      {active && (
                        <Check
                          className="h-4 w-4"
                          style={{ color: 'var(--accent)' }}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {preset.tagline}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="pt-2">
              <p
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Fine-tune enabled plugins ({selectedPlugins.length} selected)
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {allManifests.map((manifest) => {
                  const checked = selectedPlugins.includes(manifest.id);
                  return (
                    <button
                      key={manifest.id}
                      type="button"
                      onClick={() => togglePluginSelection(manifest.id)}
                      aria-pressed={checked}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-xs font-medium transition-colors"
                      style={{
                        backgroundColor: checked ? 'var(--accent)' : 'var(--bg-surface-subtle)',
                        borderColor: checked ? 'var(--accent)' : 'var(--border-subtle)',
                        color: checked ? 'var(--text-on-accent)' : 'var(--text-primary)',
                      }}
                    >
                      <PluginIcon name={manifest.icon} className="h-3.5 w-3.5" />
                      {manifest.displayName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border px-4 text-sm font-medium"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-5 text-sm font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                Review &amp; launch
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="mt-6 space-y-5" aria-labelledby="onboard-step3-title">
            <div>
              <h1 id="onboard-step3-title" className="text-2xl font-medium sm:text-3xl">
                Ready for your private sanctuary.
              </h1>
              <p className="mt-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
                Your space starts strictly private. You can rearrange widgets, toggle plugins, or
                export a portable JSON backup anytime.
              </p>
            </div>

            <dl
              className="grid gap-3 rounded-[var(--radius-md)] border p-4 text-sm sm:grid-cols-2"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div>
                <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Name &amp; Timezone
                </dt>
                <dd className="mt-0.5 font-medium">
                  {displayName || profile.displayName} · {profile.timezone}
                </dd>
              </div>
              <div>
                <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Display Currency &amp; Theme
                </dt>
                <dd className="mt-0.5 font-medium capitalize tabular-nums">
                  {displayCurrency} · {themeMode} ({accent})
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Enabled Modules ({selectedPlugins.length})
                </dt>
                <dd className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedPlugins.length === 0 ? (
                    <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Quiet blank canvas — enable modules whenever you’re ready.
                    </span>
                  ) : (
                    selectedPlugins.map((id) => {
                      const m = defaultPluginRegistry.getById(id);
                      return (
                        <span
                          key={id}
                          className="rounded-full px-2.5 py-1 text-xs font-medium"
                          style={{
                            backgroundColor: 'var(--bg-surface-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {m?.displayName ?? id}
                        </span>
                      );
                    })
                  )}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border px-4 text-sm font-medium"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinish}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-6 text-sm font-semibold disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
              >
                {submitting ? 'Setting up…' : 'Open my dashboard'}
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
