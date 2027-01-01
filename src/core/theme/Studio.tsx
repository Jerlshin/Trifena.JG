import type { UserPreferences } from '@shared/schemas/base';
import { Check } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { token } from '../../design-system/contract';
import { Action } from '../../design-system/Primitives';
import { SwitchRow } from '../../design-system/Switch';

import { lights } from './useTheme';

const accents = [
  ['sage', 'Forest Sage'],
  ['clay', 'Warm Clay'],
  ['slate', 'Dusk Slate'],
  ['plum', 'Muted Plum'],
  ['ochre', 'Warm Ochre'],
  ['pine', 'Deep Pine'],
] as const;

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

/** What belongs together, with its name and one line about it. */
export function Group({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section className="setting-group" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <p className="quiet">{note}</p>
      </header>
      {children}
    </section>
  );
}
/** One question and its answers on one line. */
export function Options<T extends string | number>({
  title,
  options,
  value,
  set,
  mark,
  children,
}: {
  title: string;
  options: readonly (readonly [T, string])[];
  value: T | undefined;
  set: (value: T) => void;
  /** A small picture in front of each answer. */
  mark?: (id: T) => ReactNode;
  children?: ReactNode;
}) {
  return (
    <fieldset className="choice">
      <legend>{title}</legend>
      <div className="stack">
        <div className="filters">
          {options.map(([id, label]) => (
            <Action
              key={id}
              aria-pressed={value === id}
              onClick={() => {
                if (value !== id) set(id);
              }}
            >
              {mark?.(id)}
              {label}
            </Action>
          ))}
        </div>
        {children}
      </div>
    </fieldset>
  );
}

export default function Studio({
  preferences: p,
  zone,
  save,
  children: type,
}: {
  preferences: UserPreferences;
  zone: string;
  /** More about type, where there is room for it. */
  children?: ReactNode;
  save: (patch: Partial<UserPreferences>) => void;
}) {
  const dragging = useRef(false);
  const [preview, show] = useState<number>();
  const level = p.immersion ?? (p.richness === 'paper' ? 0 : p.richness === 'wash' ? 42 : 100);
  function apply(value: number) {
    dragging.current = false;
    show(undefined);
    save({ immersion: value, richness: value === 0 ? 'paper' : value <= 60 ? 'wash' : 'full' });
  }
  const scene = p.scenes?.find((s) => s.id === p.activeSceneId);
  return (
    <div className="studio stack">
      <Group title="The view" note="The land behind every page, and the hour it is there.">
        <fieldset className="stack">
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
          mark={(id) => <i className="sky-mark" data-sky={id} aria-hidden="true" />}
        >
          {p.themeMode === 'auto' && (
            <p className="quiet">
              Follows {zone.replaceAll('_', ' ')}. Morning at 05:00, golden hour at 16:00, evening
              at 18:00 and night at 21:00.
            </p>
          )}
        </Options>
        <Options
          title="Atmosphere"
          options={levels}
          value={level === 0 ? 'paper' : level === 42 ? 'wash' : level === 100 ? 'full' : undefined}
          set={(richness) => apply(richness === 'paper' ? 0 : richness === 'wash' ? 42 : 100)}
        >
          <label className="dimmer">
            <span>Immersion</span>
            <input
              type="range"
              min={0}
              max={100}
              aria-label="Immersion"
              value={preview ?? level}
              onPointerDown={(e) => {
                dragging.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onChange={(e) => {
                const value = e.currentTarget.valueAsNumber;
                if (!dragging.current) {
                  apply(value);
                  return;
                }
                show(value);
                const root = document.documentElement;
                root.style.setProperty('--print-opacity', String(value * 0.01));
                root.dataset.richness = value === 0 ? 'paper' : 'full';
              }}
              onLostPointerCapture={(e) => {
                if (dragging.current) apply(e.currentTarget.valueAsNumber);
              }}
            />
            <output>{preview ?? level}%</output>
          </label>
        </Options>
      </Group>
      <Group title="Ink and paper" note="The colour of your marks, and how closely they are set.">
        <fieldset className="choice">
          <legend>Accent</legend>
          <div className="filters">
            {accents.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="swatch"
                aria-label={label}
                title={label}
                aria-pressed={p.accent === id}
                style={{ backgroundColor: token(`swatch-${id}`) }}
                onClick={() => save({ accent: id })}
              >
                {p.accent === id && <Check size={17} aria-hidden="true" />}
              </button>
            ))}
            <span className="swatch-name" aria-hidden="true">
              {accents.find(([id]) => id === p.accent)?.[1]}
            </span>
          </div>
        </fieldset>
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
        >
          {scene?.density && (
            <p className="quiet">
              {scene.name} uses {scene.density} spacing. Your choice applies when you leave this
              scene.
            </p>
          )}
        </Options>
        {type}
      </Group>
      <Group
        title="Moving about"
        note="How the glass, the dock and the dial behave under your hand."
      >
        <Options
          title="Optical effects"
          options={
            [
              ['auto', 'Automatic'],
              ['full', 'Full glass'],
              ['light', 'Lighter glass'],
            ] as const
          }
          value={p.glass ?? 'auto'}
          set={(glass) => save({ glass })}
        />
        <Options
          title="Living Dock"
          options={
            [
              ['adaptive', 'Steps back while you work'],
              ['expanded', 'Always open'],
            ] as const
          }
          value={p.dock ?? 'adaptive'}
          set={(dock) => save({ dock })}
        />
        <SwitchRow
          label="Left-handed dial"
          title="Left-handed dial"
          note="Move the dial and mirror its arc."
          checked={!!p.leftHand}
          set={(leftHand) => save({ leftHand })}
        />
      </Group>
    </div>
  );
}
