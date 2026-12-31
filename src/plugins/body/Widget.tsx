import { useSpace } from '@core/connections/Spaces';
import {
  addDaysLocalDate as add,
  getTodayLocalDate,
  listDaysLocalDate as listDays,
} from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { Stat } from '../../design-system/Figures';
import { Gauge } from '../../design-system/Gauge';
import { Action } from '../../design-system/Primitives';
import { reach, usualOf } from './engine';
import { Nights } from './Nights';
import { useBody, usePrefs } from './useBody';
import { besideUsual, length, nightWords, water } from './words';

/**
 * One question for each size: water, last night, the day, the week of sleep. It asks for the days it
 * draws and uses what this device remembers of the weeks before for what is usual.
 */
export function Widget({ size = '2x1' }: { size?: WidgetSize }) {
  const { profile, navigate } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const { prefs, feature } = usePrefs();
  const { days, noted, drink, mine } = useBody(today, { span: reach, need: 6 });
  if (!mine) return <p className="quiet widget">Body &amp; health records are strictly private.</p>;
  const sleep = feature('sleep');
  const thirst = feature('hydration');
  const { slept, ml, moved, moves, rest } = noted;
  const [cup = 250] = prefs.cups;
  const pour = thirst && (
    <Action
      tone="tonal"
      aria-label={`Add ${water(cup, prefs)} of water`}
      onClick={() => drink(cup)}
    >
      +{water(cup, prefs)}
    </Action>
  );
  const drunk = ml === null ? 'Not noted' : water(ml, prefs);
  const active = moved ? length(moved) : rest ? 'Rest day' : moves.length ? 'Noted' : 'Not noted';
  const night = slept === null ? 'Not noted' : length(slept);
  const usual = usualOf(days, today, (d) => d.slept);
  const week = { days, range: listDays(add(today, -6), today), today };
  const wide = size[0] === '4' && sleep;
  const head = wide
    ? 'A week of sleep'
    : size === '1x1' && thirst
      ? 'Water today'
      : size === '2x1' && sleep
        ? 'Last night'
        : 'Today';
  return (
    <div className="widget stack">
      <span className="eyebrow">Body</span>
      <h2>{head}</h2>
      {wide ? (
        <Nights {...week} note={false} />
      ) : size === '1x1' && thirst ? (
        <strong className="vital-now">{drunk}</strong>
      ) : size === '2x1' && sleep ? (
        slept !== null && usual ? (
          <Gauge
            label="Last night beside your usual"
            finding={`${night}. ${besideUsual(slept, usual)}`}
            value={slept}
            low={usual.low}
            high={usual.high}
            format={length}
            valueLabel="Slept"
            table={false}
          />
        ) : (
          <p className="night-line">
            <strong className="vital-now">{night}</strong>
            <span className="quiet">
              {slept === null ? 'How did you sleep?' : nightWords(noted)}
            </span>
          </p>
        )
      ) : (
        <div className="stats">
          {sleep && <Stat label="Sleep" value={night} />}
          <Stat label="Movement" value={active} />
          {thirst && <Stat label="Water" value={drunk} />}
        </div>
      )}
      <div className="line">
        {!wide && !(size === '2x1' && sleep) && pour}
        <Action className="grow" onClick={() => navigate('/p/body')}>
          Open body
        </Action>
      </div>
    </div>
  );
}
