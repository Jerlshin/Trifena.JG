import { useSpace } from '@core/connections/Spaces';
import {
  addDaysLocalDate as add,
  getTodayLocalDate,
  listDaysLocalDate as listDays,
} from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { Crest } from '../../design-system/Crest';
import { Stat } from '../../design-system/Figures';
import { Gauge } from '../../design-system/Gauge';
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
  const full = (usualOf(days, today, (d) => d.ml)?.high ?? 2000) * 1.15;
  const vessel = thirst && (
    <button
      type="button"
      className="vessel"
      aria-label={`Add ${water(cup, prefs)} of water`}
      onClick={() => drink(cup)}
    >
      <span className="vessel-glass" aria-hidden="true">
        <i style={{ transform: `translateY(${100 - Math.min(1, (ml ?? 0) / full) * 100}%)` }}>
          <svg viewBox="0 0 240 24" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 12Q15 2 30 12T60 12T90 12T120 12T150 12T180 12T210 12T240 12V24H0Z" />
          </svg>
        </i>
      </span>
      <span className="vessel-words">
        {ml !== null && (
          <strong className={size === '1x1' ? 'vital-now' : undefined}>{drunk}</strong>
        )}
        <small>+{water(cup, prefs)}</small>
      </span>
    </button>
  );
  const last =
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
      <p className="slept-line">
        <strong className="vital-now">{night}</strong>
        <span className="quiet">{slept === null ? 'How did you sleep?' : nightWords(noted)}</span>
      </p>
    );
  return (
    <div className="widget stack">
      <Crest kicker="Body" title={head} door="Open body" go={() => navigate('/p/body')} />
      {wide ? (
        <Nights {...week} note={false} />
      ) : size === '1x1' && thirst ? (
        vessel
      ) : (
        <div className="night-and-glass">
          <div className="stack tight">
            {size === '2x1' && sleep ? (
              last
            ) : (
              <div className="stats">
                {sleep && <Stat label="Sleep" value={night} />}
                <Stat label="Movement" value={active} />
              </div>
            )}
          </div>
          {vessel}
        </div>
      )}
    </div>
  );
}
