import { defaultPluginRegistry } from '@core/plugins/catalog';
import { STARTER_PRESETS } from '@core/plugins/registry';
import { lights, preview, useThemeSync } from '@core/theme/useTheme';
import { PluginIcon } from '@core/ui/Icon';
import { ISO_4217_CURRENCIES, PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import type { UserPreferences, UserProfile } from '@shared/schemas/base';
import { ArrowLeft, ArrowRight, Check, Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Brand } from '../../design-system/Brand';
import { token } from '../../design-system/contract';
import { Action, Problem } from '../../design-system/Primitives';
import { accents } from '../../design-system/tokens';

interface OnboardingFlowProps {
  profile: UserProfile;
  preferences: UserPreferences;
  onComplete: (payload: {
    displayName: string;
    displayCurrency: string;
    themeMode: UserPreferences['themeMode'];
    artWorld: UserPreferences['artWorld'];
    accent: UserPreferences['accent'];
    presetId: string;
    enabledPluginIds: string[];
  }) => Promise<unknown>;
}

export function OnboardingFlow({ profile, preferences, onComplete }: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [displayCurrency, setDisplayCurrency] = useState(profile.displayCurrency);
  const [themeMode, setThemeMode] = useState<UserPreferences['themeMode']>(
    preview.themeMode ?? preferences.themeMode,
  );
  const [artWorld, setArtWorld] = useState<UserPreferences['artWorld']>(
    preview.artWorld ?? preferences.artWorld ?? 'river',
  );
  const [accent, setAccent] = useState<UserPreferences['accent']>(preferences.accent);
  const [presetId, setPresetId] = useState<string>('daily');
  const [selectedPlugins, setSelectedPlugins] = useState<string[]>(['habits', 'tasks', 'notes']);
  const [submitting, setSubmitting] = useState(false);

  const allManifests = defaultPluginRegistry.getAll();

  useThemeSync(
    themeMode,
    accent,
    preferences.surfaceStyle,
    preferences.density,
    preferences.fontScale,
    preferences.serifHeadings,
    { artWorld },
    profile.timezone,
  );
  const handleThemeChange = (
    nextMode: UserPreferences['themeMode'],
    nextAccent: UserPreferences['accent'],
  ) => {
    setThemeMode(nextMode);
    setAccent(nextAccent);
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
        artWorld,
        accent,
        presetId,
        enabledPluginIds: selectedPlugins,
      });
    } catch {
      setError(true);
    } finally {
      setSubmitting(false);
    }
  };
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);
  const titles = [
    'Make Trifena feel like yours.',
    'Assemble your starting space.',
    'Ready for your private sanctuary?',
  ];
  return (
    <main className="setup">
      <div className="setup-art">
        <Brand />
      </div>
      <div className="setup-content stack" key={step}>
        <p className="eyebrow">Step 0{step}　/　03</p>
        <h1 tabIndex={-1} ref={heading}>
          {titles[step - 1]}
        </h1>
        {step === 1 && (
          <>
            <label className="field">
              Display name
              <input
                value={displayName}
                autoComplete="name"
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </label>
            <fieldset className="stack">
              <legend className="field">Display currency</legend>
              <div className="line">
                {PRIMARY_DEFAULT_CURRENCIES.map((code) => (
                  <Action
                    key={code}
                    onClick={() => setDisplayCurrency(code)}
                    aria-pressed={code === displayCurrency}
                  >
                    {code}
                  </Action>
                ))}
                <select
                  aria-label="All ISO-4217 currencies"
                  className="input"
                  value={displayCurrency}
                  onChange={(e) => setDisplayCurrency(e.target.value)}
                >
                  {Object.values(ISO_4217_CURRENCIES).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </fieldset>
            <fieldset>
              <legend className="field">Art world</legend>
              <div className="line">
                {(
                  [
                    ['river', 'River valley'],
                    ['coast', 'Open coast'],
                  ] as const
                ).map(([world, label]) => (
                  <Action
                    key={world}
                    aria-pressed={artWorld === world}
                    onClick={() => setArtWorld(world)}
                  >
                    {label}
                  </Action>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="field">Appearance</legend>
              <div className="line">
                {lights.map(([mode, label]) => (
                  <Action
                    key={mode}
                    aria-pressed={themeMode === mode}
                    onClick={() => handleThemeChange(mode, accent)}
                  >
                    {label}
                  </Action>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="field">Accent</legend>
              <div className="line">
                {accents.map((id) => (
                  <button
                    type="button"
                    className="swatch"
                    key={id}
                    aria-label={id}
                    title={id}
                    aria-pressed={accent === id}
                    onClick={() => handleThemeChange(themeMode, id)}
                    style={{ backgroundColor: token(`swatch-${id}`) }}
                  >
                    {accent === id && <Check size={18} />}
                  </button>
                ))}
              </div>
            </fieldset>
            <Action tone="primary" disabled={!displayName.trim()} onClick={() => setStep(2)}>
              Choose modules <ArrowRight size={17} />
            </Action>
          </>
        )}
        {step === 2 && (
          <>
            <p>Pick a starting point, then adjust it. You can change everything later.</p>
            <div className="presets">
              {STARTER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={presetId === p.id}
                  onClick={() => handlePresetPick(p.id)}
                >
                  <strong>{p.name}</strong>
                  <span>{p.tagline}</span>
                </button>
              ))}
            </div>
            <details>
              <summary>Choose individually · {selectedPlugins.length} selected</summary>
              <div className="chips">
                {allManifests.map((m) => (
                  <Action
                    key={m.id}
                    aria-pressed={selectedPlugins.includes(m.id)}
                    onClick={() => togglePluginSelection(m.id)}
                  >
                    <PluginIcon name={m.icon} />
                    {m.displayName}
                  </Action>
                ))}
              </div>
            </details>
          </>
        )}
        {step === 3 && (
          <>
            <p className="line">
              <Lock size={18} /> Only you can see this space.
            </p>
            <div className="stack rule">
              <strong>{displayName}</strong>
              <p>
                {profile.timezone} · {displayCurrency} ·{' '}
                {lights.find(([id]) => id === themeMode)?.[1]}
              </p>
            </div>
            <div className="stack">
              {selectedPlugins.length === 0
                ? 'Start with an empty dashboard.'
                : allManifests
                    .filter((m) => selectedPlugins.includes(m.id))
                    .map((m) => (
                      <p className="line" key={m.id}>
                        <PluginIcon name={m.icon} />
                        {m.displayName}
                      </p>
                    ))}
            </div>
            {error && (
              <Problem>
                We couldn’t save your setup. Your choices are still here. Try again.
              </Problem>
            )}
          </>
        )}
        {step !== 1 && (
          <div className="line">
            <Action disabled={submitting} onClick={() => setStep(step === 2 ? 1 : 2)}>
              <ArrowLeft size={16} />
              Back
            </Action>
            <Action
              tone="primary"
              className="grow"
              disabled={submitting}
              onClick={() => (step === 2 ? setStep(3) : void handleFinish())}
            >
              {step === 2 ? 'Review & launch' : submitting ? 'Opening…' : 'Open my dashboard'}
              <ArrowRight size={16} />
            </Action>
          </div>
        )}
      </div>
    </main>
  );
}
