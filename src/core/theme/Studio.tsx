import type { UserPreferences } from '@shared/schemas/base';
import { Check } from 'lucide-react';
import { Action } from '../../design-system/Primitives';

import { lights } from './useTheme';

const textures = [
  ['linen', 'Linen & ink'],
  ['studio', 'Smooth'],
] as const;
const levels = [
  ['paper', 'Paper'],
  ['wash', 'Soft wash'],
  ['full', 'Illustrated'],
] as const;
const densities = [
  ['compact', 'Compact'],
  ['balanced', 'Balanced'],
  ['spacious', 'Spacious'],
] as const;

function Options<T extends string>({
  title,
  options,
  value,
  set,
}: {
  title: string;
  options: readonly (readonly [T, string])[];
  value: T;
  set: (value: T) => void;
}) {
  return (
    <fieldset className="stack tight">
      <legend>{title}</legend>
      <div className="chips">
        {options.map(([id, label]) => (
          <Action
            key={id}
            aria-pressed={value === id}
            onClick={() => {
              if (value !== id) set(id);
            }}
          >
            {label}
          </Action>
        ))}
      </div>
    </fieldset>
  );
}

export default function Studio({
  preferences: p,
  zone,
  save,
}: {
  preferences: UserPreferences;
  zone: string;
  save: (patch: Partial<UserPreferences>) => void;
}) {
  const scene = p.scenes?.find((s) => s.id === p.activeSceneId);
  return (
    <div className="studio stack">
      <fieldset>
        <legend>Art world</legend>
        <div className="prints">
          {(
            [
              ['river', 'River valley'],
              ['coast', 'Open coast'],
            ] as const
          ).map(([id, label]) => {
            const chosen = (p.artWorld ?? 'river') === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={chosen}
                onClick={() => {
                  if (!chosen) save({ artWorld: id });
                }}
              >
                <span className="proof-print" data-print={id} />
                <span className="line">
                  {label}
                  {chosen && <Check size={16} aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <Options
        title="Light"
        options={lights}
        value={p.themeMode}
        set={(themeMode) => save({ themeMode })}
      />
      {p.themeMode === 'auto' && (
        <p className="quiet">
          Follows {zone.replaceAll('_', ' ')}. Morning at 05:00, golden hour at 16:00, evening at
          18:00 and night at 21:00.
        </p>
      )}
      <Options
        title="Atmosphere"
        options={levels}
        value={p.richness ?? 'full'}
        set={(richness) => save({ richness })}
      />
      <Options
        title="Surface"
        options={textures}
        value={p.surfaceStyle}
        set={(surfaceStyle) => save({ surfaceStyle })}
      />
      <Options
        title="Spacing"
        options={densities}
        value={p.density}
        set={(density) => save({ density })}
      />
      {scene?.density && (
        <p className="quiet">
          {scene.name} uses {scene.density} spacing. Your choice applies when you leave this scene.
        </p>
      )}
    </div>
  );
}
