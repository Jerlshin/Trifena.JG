import type { NormalizedTimeSeries } from '@core/plugins/types';
import { cash, cashShort } from '@core/ui/cash';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { lower } from '../../design-system/Figure';
import { length } from '../../design-system/geometry';
import type { Figure, Link } from './engine';

type Measured = Pick<NormalizedTimeSeries, 'unit' | 'currency' | 'scale'>;
const number = (value: number, digits = 1) =>
  value.toLocaleString(undefined, { maximumFractionDigits: digits });
/** A value of a measure in words. Amounts in their currency, hours as hours and minutes. */
export function say(m: Measured, value: number, short = false): string {
  if (m.currency) return short ? cashShort(value, m.currency) : cash(Math.round(value), m.currency);
  const plain = m.scale ? value / 10 ** m.scale : value;
  if (/^(hours|h)$/i.test(m.unit)) return short ? number(plain) : length(plain * 60);
  if (/^(mins|min|minutes)$/i.test(m.unit)) return short ? number(plain, 0) : length(plain);
  const text = number(plain, m.scale ?? 1);
  if (short || !m.unit) return text;
  // "1 passage", not "1 passages".
  const unit = plain === 1 && /^[a-z]+[^s]s$/i.test(m.unit) ? m.unit.slice(0, -1) : m.unit;
  return `${text} ${unit}`;
}
export const sayFigure = (f: Figure) => `${say(f, f.value)}${f.avg ? ' on average' : ''}`;
/** Yes or no on every day, such as one habit. An average of those is a share of days. */
const isShare = (s: NormalizedTimeSeries) =>
  s.points.length > 0 && s.points.every((p) => p.value === 0 || p.value === 1);
const share = (value: number) => `${Math.round(value * 100)}% of days`;
export const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
export const shortDay = (day: Day) => format(day, undefined, { month: 'short', day: 'numeric' });
export const stretch = (from: Day, to: Day) => `${shortDay(from)} to ${shortDay(to)}`;

/**
 * "On days with more movement, sleep averaged 7 h 50 instead of 7 h 25." It names what goes with
 * what and never says that one brings the other about.
 */
export function sentence({ a, b, lag, more, less, split, days: n }: Link) {
  const below = split === 'below';
  const what = isShare(a)
    ? `${below ? 'without' : 'with'} ${lower(a.label)}`
    : `with ${below ? 'less' : 'more'} ${lower(a.label)}`;
  const when = lag ? `The day after days ${what}` : `On days ${what}`;
  // With mostly kept days, the days that fell short are the ones worth telling about.
  const [here, there] = below ? [less, more] : [more, less];
  const told = isShare(b)
    ? `came on ${share(here)} instead of ${share(there)}`
    : `averaged ${say(b, here)} instead of ${say(b, there)}`;
  return {
    title: `${when}, ${lower(b.label)} ${told}.`,
    detail: `${days(n)} compared. Not a cause.`,
  };
}
/**
 * The two averages behind that sentence, each with the days it stands for. The first is the one the
 * sentence begins with.
 */
export function proof({ a, b, lag, more, less, split }: Link) {
  const yes = isShare(a);
  const name = lower(a.label);
  const after = lag ? 'The day after days' : 'Days';
  const [above, under] = yes ? ['with', 'without'] : ['with more', 'with less'];
  const told = (v: number) => (isShare(b) ? share(v) : say(b, v));
  const rows = [
    { id: 'more', label: `${after} ${above} ${name}`, value: more, words: told(more) },
    { id: 'less', label: `${after} ${under} ${name}`, value: less, words: told(less) },
  ];
  return split === 'below' ? rows.reverse() : rows;
}
export function change(m: Measured, now: number, earlier: number) {
  if (now === earlier) return 'Same as the stretch before';
  if (!earlier) return 'Nothing in the stretch before';
  return `${say(m, Math.abs(now - earlier))} ${now > earlier ? 'more' : 'less'} than before`;
}
export const link = ({ low, high, strength }: Link) =>
  `A ${strength} link, between ${low.toFixed(2)} and ${high.toFixed(2)} on a scale from −1 to 1.`;
