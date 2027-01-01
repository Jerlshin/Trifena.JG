import type { UserPreferences } from '@shared/schemas/base';
import { Check } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { token } from '../../design-system/contract';
import { Choice, Group, Options } from '../../design-system/Setting';
import { SwitchRow } from '../../design-system/Switch';

import { firstWorld, lights } from './useTheme';
import { Worlds } from './Worlds';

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
const glasses = [
  ['auto', 'Automatic'],
  ['full', 'Full glass'],
  ['light', 'Lighter glass'],
] as const;
const docks = [
  ['adaptive', 'Steps back'],
  ['expanded', 'Always open'],
] as const;

export default function Studio({
  preferences: p,
  zone,
  save,
  sample,
  dashboard,
  reading,
  children,
}: {
  preferences: UserPreferences;
  zone: string;
  /** How a page looks with these choices, where there is room to show it. */
  sample?: ReactNode;
  dashboard?: ReactNode;
  reading?: ReactNode;
  /** More panes on the same plan. */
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
    <div className="studio">
      <div className="plan">
        <Group
          place="lead"
          title="World & Light"
          note="Choose a painting and its light. Changes apply as you go."
        >
          <Choice title="Art world">
            <Worlds value={p.artWorld ?? firstWorld} set={(artWorld) => save({ artWorld })} />
          </Choice>
          <Options
            title="Light"
            options={lights}
            value={p.themeMode}
            set={(themeMode) => save({ themeMode })}
            mark={(id) => <i className="sky-mark" data-sky={id} aria-hidden="true" />}
            note={
              p.themeMode === 'auto' &&
              `Follows ${zone.replaceAll('_', ' ')}. Morning at 05:00, golden hour at 16:00, evening at 18:00 and night at 21:00.`
            }
          />
          <Options
            title="Atmosphere"
            options={levels}
            value={
              level === 0 ? 'paper' : level === 42 ? 'wash' : level === 100 ? 'full' : undefined
            }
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
        {sample}
        {dashboard}
        <Group
          id={sample ? 'personal-surface' : undefined}
          title="Surface & Spacing"
          note="Choose the accent, texture and space between items."
        >
          <Choice title="Accent" says={accents.find(([id]) => id === p.accent)?.[1]}>
            <div className="inks">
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
            </div>
          </Choice>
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
            note={
              scene?.density &&
              `${scene.name} uses ${scene.density} spacing. Your choice applies when you leave this scene.`
            }
          />
        </Group>
        {reading}
        <Group
          id={sample ? 'personal-motion' : undefined}
          title="Motion & Navigation"
          note="How the glass, dock and dial behave."
        >
          <Options
            title="Optical effects"
            options={glasses}
            value={p.glass ?? 'auto'}
            set={(glass) => save({ glass })}
          />
          <Options
            title="Living Dock"
            options={docks}
            value={p.dock ?? 'adaptive'}
            set={(dock) => save({ dock })}
            note={
              p.dock === 'expanded'
                ? 'Stays in view on every page.'
                : 'Makes room while you read or write.'
            }
          />
          <SwitchRow
            label="Left-handed dial"
            title="Left-handed dial"
            note="Move the dial and mirror its arc."
            checked={!!p.leftHand}
            set={(leftHand) => save({ leftHand })}
          />
        </Group>
        {children}
      </div>
    </div>
  );
}
