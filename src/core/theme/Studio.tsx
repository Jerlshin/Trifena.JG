import { Tip } from '@core/guide/Tip';
import * as Tabs from '@radix-ui/react-tabs';
import type { ArtLayer, LightHours, UserPreferences } from '@shared/schemas/base';
import {
  Check,
  Image,
  type LucideIcon,
  MonitorSmartphone,
  Mountain,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  SunMoon,
} from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { token } from '../../design-system/contract';
import { Action } from '../../design-system/Primitives';
import { Choice, Options } from '../../design-system/Setting';
import { SwitchRow } from '../../design-system/Switch';

import { Stage } from './Stage';
import {
  type ArtStyle,
  firstHours,
  firstStyle,
  firstWorld,
  lights,
  pigments,
  styles,
} from './useTheme';
import { Styles, Worlds } from './Worlds';

const accents = [
  ['sage', 'Forest Sage'],
  ['clay', 'Warm Clay'],
  ['slate', 'Dusk Slate'],
  ['plum', 'Muted Plum'],
  ['ochre', 'Warm Ochre'],
  ['pine', 'Deep Pine'],
] as const;
const levels = [
  ['paper', 'Paper'],
  ['wash', 'Soft wash'],
  ['full', 'Illustrated'],
] as const;
const paces = [
  ['flowing', 'Flowing'],
  ['slow', 'Slower'],
  ['still', 'Still'],
] as const;
/** Every part of the scenery, from the sky down. Each can be left out without the others. */
const layers: readonly (readonly [ArtLayer, string, string])[] = [
  ['mist', 'Mist', 'Soft banks that drift over the hills on Home.'],
  ['birds', 'Birds', 'A small flock that crosses the sky on a larger screen.'],
  ['petals', 'Petals & fireflies', 'Petals fall by day. Small lights wake after dark.'],
  ['ripples', 'Ripples', 'Fine lines where the water moves.'],
  ['middle', 'Middle landscape', 'The land behind your widgets, from the sky down to the water.'],
  ['shore', 'Closing scene', 'The close view of the water at the foot of a page.'],
  ['borders', 'Plants in the margins', 'Reeds, wisteria or surf beside your widgets.'],
  ['ornaments', 'Drawings between widgets', 'They fill gaps on a tablet or desktop.'],
  ['drawings', 'Drawings in rooms', 'The ink drawings beside titles and on empty pages.'],
  ['depth', 'Depth', 'The picture leans a little towards your pointer.'],
];
const begins: readonly (readonly [keyof LightHours, string, number, number])[] = [
  ['morning', 'Morning', 3, 11],
  ['golden', 'Golden hour', 12, 21],
  ['evening', 'Evening', 13, 22],
  ['night', 'Night', 14, 23],
];
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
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
const textures: Record<ArtStyle, string> = {
  natural: 'Washi',
  artistic: 'Waves',
  painting: 'Canvas',
};
const frames: Record<ArtStyle, string> = {
  natural: 'Glass',
  artistic: 'Gold line',
  painting: 'Brushed',
};

/** What one tab is about, in one line, and the way back to how it began. */
function Panel({
  id,
  title,
  tip,
  note,
  reset,
  children,
}: {
  id: string;
  title: string;
  tip?: ReactNode;
  note: string;
  /** Left out when there is nothing to take back. */
  reset?: { label: string; run?: () => void };
  children: ReactNode;
}) {
  return (
    <Tabs.Content value={id} className="studio-panel">
      <header>
        <div>
          <div className="lit">
            <h2>{title}</h2>
            {tip}
          </div>
          <p className="quiet">{note}</p>
        </div>
        {reset && (
          <Action tone="ghost" disabled={!reset.run} onClick={reset.run}>
            <RotateCcw size={15} aria-hidden="true" />
            {reset.label}
          </Action>
        )}
      </header>
      <div className="studio-rows">{children}</div>
    </Tabs.Content>
  );
}

export interface StudioTab {
  id: string;
  title: string;
  note: string;
  Icon: LucideIcon;
  content: ReactNode;
}

export default function Studio({
  preferences: p,
  zone,
  save,
  more = [],
}: {
  preferences: UserPreferences;
  zone: string;
  /** What Settings adds to the same desk. */
  more?: readonly StudioTab[];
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
  const world = p.artWorld ?? firstWorld;
  const style = p.artStyle ?? firstStyle;
  const hours = p.lightHours ?? firstHours;
  const hidden = p.artHidden ?? [];
  const scene = p.scenes?.find((s) => s.id === p.activeSceneId);
  const smooth = p.surfaceStyle === 'studio';
  const own =
    smooth || [p.artColour, p.artTexture, p.artFrame].some((mine) => mine && mine !== 'match');
  const hand = styles.find(([id]) => id === style)?.[1] ?? '';
  const tabs = [
    ['art', 'Art', Image],
    ['light', 'Light', Sun],
    ['feel', 'Feel', Palette],
    ['scenery', 'Scenery', Mountain],
    ['controls', 'Controls', SlidersHorizontal],
    ...more.map(({ id, title, Icon }) => [id, title, Icon] as const),
  ] as const;
  const mark = (kind: 'tone' | 'texture' | 'frame', id: string) => (
    <i
      className="feel-mark"
      data-kind={kind}
      data-hand={id === 'match' ? style : id}
      aria-hidden="true"
    />
  );
  return (
    <div className="studio">
      <Tabs.Root className="studio-plan" defaultValue="art">
        <Stage preferences={p} />
        <div className="studio-desk">
          <Tabs.List className="studio-tabs" aria-label="What to change">
            {tabs.map(([id, label, Icon]) => (
              <Tabs.Trigger key={id} value={id}>
                <Icon size={17} aria-hidden="true" />
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Panel
            id="art"
            title="Art"
            tip={<Tip about="studio.art" name="art" />}
            note="One hand paints everything: the sky, the closing scene, the drawings and the sheets."
            reset={{
              label: 'Reset art',
              run:
                style !== firstStyle || world !== firstWorld || level !== 100
                  ? () =>
                      save({
                        artStyle: firstStyle,
                        artWorld: firstWorld,
                        immersion: 100,
                        richness: 'full',
                      })
                  : undefined,
            }}
          >
            <Choice title="Art style" wide>
              <Styles value={style} world={world} set={(artStyle) => save({ artStyle })} />
            </Choice>
            <Choice title="Art world" wide>
              <Worlds
                value={world}
                set={(artWorld) =>
                  // The accent was only a suggestion, and goes along until someone picks their own.
                  save({
                    artWorld,
                    ...(p.accent === pigments[world] ? { accent: pigments[artWorld] } : {}),
                  })
                }
              />
            </Choice>
            <Options
              title="Atmosphere"
              note="How strong the pictures are."
              options={levels}
              value={
                level === 0 ? 'paper' : level === 42 ? 'wash' : level === 100 ? 'full' : undefined
              }
              set={(richness) => apply(richness === 'paper' ? 0 : richness === 'wash' ? 42 : 100)}
            >
              <label className="dimmer">
                <span className="sr-only">Immersion</span>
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
          </Panel>
          <Panel
            id="light"
            title="Light"
            tip={<Tip about="studio.light" name="light" />}
            note="Keep one light, or let it move through the day."
            reset={{
              label: 'Reset light',
              run:
                p.themeMode !== 'auto' || begins.some(([id]) => hours[id] !== firstHours[id])
                  ? () => save({ themeMode: 'auto', lightHours: firstHours })
                  : undefined,
            }}
          >
            <Choice title="Light" wide>
              <div className="prints hours">
                {lights.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={p.themeMode === id}
                    onClick={() => {
                      if (p.themeMode !== id) save({ themeMode: id });
                    }}
                  >
                    <span className="proof-print" data-print={world} data-hour={id}>
                      {id === 'auto' && <SunMoon size={26} aria-hidden="true" />}
                      {id === 'system' && <MonitorSmartphone size={26} aria-hidden="true" />}
                      {p.themeMode === id && (
                        <Check className="chosen" size={16} aria-hidden="true" />
                      )}
                    </span>
                    <span className="line">{label}</span>
                  </button>
                ))}
              </div>
              <p className="quiet">
                {p.themeMode === 'auto'
                  ? `Follows ${zone.replaceAll('_', ' ')}. Morning at ${clock(hours.morning)}, golden hour at ${clock(hours.golden)}, evening at ${clock(hours.evening)} and night at ${clock(hours.night)}.`
                  : p.themeMode === 'system'
                    ? 'Morning or Night, as your device is set to light or dark.'
                    : 'Stays like this until you choose another. Auto follows the clock.'}
              </p>
            </Choice>
            {p.themeMode === 'auto' && (
              <Choice title="Your day" note="When each light begins.">
                <div className="light-hours">
                  {begins.map(([id, label, from, to], i) => {
                    // Every light keeps at least an hour between its neighbours.
                    const before = begins[i - 1]?.[0];
                    const after = begins[i + 1]?.[0];
                    const first = Math.max(from, before ? hours[before] + 1 : from);
                    const last = Math.min(to, after ? hours[after] - 1 : to);
                    return (
                      <label key={id}>
                        <span>{label}</span>
                        <select
                          className="input"
                          aria-label={`${label} begins`}
                          value={hours[id]}
                          onChange={(e) =>
                            save({ lightHours: { ...hours, [id]: Number(e.target.value) } })
                          }
                        >
                          {Array.from({ length: last - first + 1 }, (_, n) => (
                            <option key={first + n} value={first + n}>
                              {clock(first + n)}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
                </div>
              </Choice>
            )}
          </Panel>
          <Panel
            id="feel"
            title="Feel"
            tip={<Tip about="studio.feel" name="feel" />}
            note={`Everything goes with ${hand} until you mix your own.`}
            reset={{
              label: 'Match art',
              run: own
                ? () =>
                    save({
                      artColour: 'match',
                      artTexture: 'match',
                      artFrame: 'match',
                      surfaceStyle: 'linen',
                    })
                : undefined,
            }}
          >
            <Options
              title="Colours"
              options={[['match', 'Match art'], ...styles.map(([id, name]) => [id, name] as const)]}
              value={p.artColour ?? 'match'}
              set={(artColour) => save({ artColour })}
              mark={(id) => mark('tone', id)}
            />
            <Options
              title="Texture"
              options={[
                ['match', 'Match art'],
                ...styles.map(([id]) => [id, textures[id]] as const),
                ['smooth', 'Smooth'],
              ]}
              value={smooth ? 'smooth' : (p.artTexture ?? 'match')}
              set={(id) =>
                save(
                  id === 'smooth'
                    ? { surfaceStyle: 'studio' }
                    : { surfaceStyle: 'linen', artTexture: id },
                )
              }
              mark={(id) => mark('texture', id)}
            />
            <Options
              title="Frames"
              options={[['match', 'Match art'], ...styles.map(([id]) => [id, frames[id]] as const)]}
              value={p.artFrame ?? 'match'}
              set={(artFrame) => save({ artFrame })}
              mark={(id) => mark('frame', id)}
            />
            <Choice title="Accent" note={accents.find(([id]) => id === p.accent)?.[1]}>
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
              title="Headings"
              options={[
                ['serif', 'Serif'],
                ['sans', 'Sans'],
              ]}
              value={(p.serifHeadings ?? true) ? 'serif' : 'sans'}
              set={(face) => save({ serifHeadings: face === 'serif' })}
            />
            <Options
              title="Text size"
              options={[
                [95, '95%'],
                [100, '100%'],
                [108, '108%'],
              ]}
              value={p.fontScale ?? 100}
              set={(fontScale) => save({ fontScale })}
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
          </Panel>
          <Panel
            id="scenery"
            title="Scenery"
            tip={<Tip about="studio.scenery" name="scenery" />}
            note="Keep what you enjoy and leave out the rest."
            reset={{
              label: 'Restore scenery',
              run:
                hidden.length || (p.artMotion ?? 'flowing') !== 'flowing'
                  ? () => save({ artHidden: [], artMotion: 'flowing' })
                  : undefined,
            }}
          >
            <Options
              title="Movement"
              options={paces}
              value={p.artMotion ?? 'flowing'}
              set={(artMotion) => save({ artMotion })}
              note="Rests with reduced motion and Low-Battery Mode."
            />
            {level === 0 && (
              <p className="quiet">
                The pictures are off. Choose Soft wash or Illustrated under Art to see these.
              </p>
            )}
            {layers.map(([id, title, note]) => (
              <SwitchRow
                key={id}
                label={title}
                title={title}
                note={note}
                checked={!hidden.includes(id)}
                disabled={level === 0}
                set={(shown) =>
                  save({
                    artHidden: shown ? hidden.filter((name) => name !== id) : [...hidden, id],
                  })
                }
              />
            ))}
          </Panel>
          <Panel
            id="controls"
            title="Controls"
            tip={<Tip about="studio.controls" name="controls" />}
            note="The tips, the glass, the dock and the dial."
          >
            <SwitchRow
              label="Tips"
              title="Tips"
              note="A small lantern stands beside what can be explained. Nothing opens until you ask."
              checked={p.tips !== false}
              set={(tips) => save({ tips })}
            />
            <Options
              title="Optical effects"
              options={glasses}
              value={p.glass ?? 'auto'}
              set={(glass) => save({ glass })}
              note="Lighter glass leaves out what follows a pointer."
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
              label="Pin Horizon Bar"
              title="Pin Horizon Bar"
              note="Keep the top bar in view while scrolling."
              checked={!!p.horizonPinned}
              set={(horizonPinned) => save({ horizonPinned })}
            />
            <SwitchRow
              label="Left-handed dial"
              title="Left-handed dial"
              tip={<Tip about="shell.dial" name="the dial" />}
              note="Move the dial and mirror its arc."
              checked={!!p.leftHand}
              set={(leftHand) => save({ leftHand })}
            />
          </Panel>
          {more.map(({ id, title, note, content }) => (
            <Panel key={id} id={id} title={title} note={note}>
              {content}
            </Panel>
          ))}
        </div>
      </Tabs.Root>
    </div>
  );
}
