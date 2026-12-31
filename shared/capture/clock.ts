import {
  atEnd,
  cut,
  earliest,
  type Found,
  hits,
  measured,
  numbersIn,
  plain,
  thousandths,
  weekdayWord,
} from './text.js';

/** A time of day as 'HH:MM'. */
export type Clock = `${string}:${string}`;

const time = String.raw`(\d{1,2})(?:([:.])(\d{2}))?(?:\s?([ap])\.?m\b\.?|(?:\s?(?:uhr|h)\b))?`;
const one = new RegExp(time, 'i');
const two = new RegExp(
  String.raw`${time}(?:\s*[-–—]\s*|\s+(?:to|until|till|til|bis)\s+)${time}`,
  'i',
);
const named = /noon|midday|midnight/i;

function clock(hour: string, minute = '00', half = ''): Clock | null {
  let h = Number(hour);
  const m = Number(minute);
  if (m > 59 || h > 24 || (h === 24 && (m > 0 || half))) return null;
  if (half && h <= 12) h = (h % 12) + (/p/i.test(half) ? 12 : 0);
  return `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * The first time of day. 7.30 may also be a price, a length or a version, so with a point and no am
 * or pm it needs "at" or "um" before it, or full five minutes and nothing measured after it.
 *
 * The parts of "14:00-15:30" are left to `findClocks`.
 */
export function findClock(source: string): Found<Clock> | null {
  const text = plain(source);
  const written = () => {
    for (const hit of hits(text, one)) {
      const [all, hour = '', mark, minute, half] = hit;
      if (!mark && !half) continue;
      const end = hit.index + all.length;
      const before = text.slice(0, hit.index);
      if (mark === '.' && !half && !/\b(?:at|um|from|until|till|by)\s+$/i.test(before)) {
        const other =
          /(?:\p{Sc}|\b(?:v|version|chapter|section|no|spent|paid|got|bought|[A-Z]{3}))\.?\s*$/u;
        const rest = text.slice(end);
        if (Number(minute) % 5 || other.test(before)) continue;
        if (measured(rest) || /^\s*(?:\d|[A-Z]{3}\b|kr\b|eur\b|usd\b)/.test(rest)) continue;
      }
      const value = clock(hour, minute, half);
      if (value) return cut(source, hit.index, end, value);
    }
    return null;
  };
  const spoken = () => {
    const led = new RegExp(
      String.raw`(?:^|\s)(?:at|by|until|till|til|from|around|today|tomorrow|tonight|${weekdayWord})\s+$`,
      'i',
    );
    for (const hit of hits(text, named)) {
      const end = hit.index + hit[0].length;
      if (!led.test(text.slice(0, hit.index)) && !atEnd(text, end)) continue;
      const value: Clock = /midnight/i.test(hit[0]) ? '00:00' : '12:00';
      return cut(source, hit.index, end, value);
    }
    return null;
  };
  return earliest([written(), spoken()]);
}

/** Two times: "23:10-6:40", "14:00 to 15:30", "5-6pm". The second may be on the next day. */
export function findClocks(source: string): Found<{ from: Clock; to: Clock }> | null {
  const text = plain(source);
  for (const hit of hits(text, two)) {
    const [all, h1 = '', mark1, m1, half1, h2 = '', mark2, m2, half2] = hit;
    // "3:16-18" and "9-17" could be anything. "14:00-16" is a time.
    const rounded = /^\d{2}$/.test(h1) && /^[03]0$/.test(m1 ?? '') && /^\d{2}$/.test(h2);
    if (!mark1 && !half1 && !half2) continue;
    if (!mark2 && !half2 && !half1 && !rounded) continue;
    const end = hit.index + all.length;
    if (mark1 === '.' && !half1 && !half2 && (mark2 !== '.' || measured(text.slice(end)))) continue;
    // Half a day is said once: "11-1pm" begins before noon.
    const later =
      Number(h2) % 12 > Number(h1) % 12 ||
      (Number(h2) % 12 === Number(h1) % 12 && (m2 ?? '') > (m1 ?? ''));
    const other = (half: string) => (/p/i.test(half) ? 'a' : 'p');
    const share = (half: string | undefined, from: string | undefined, hour: string) =>
      half ?? (from && Number(hour) <= 12 ? (later ? from : other(from)) : undefined);
    const from = clock(h1, m1, share(half1, half2, h1));
    const to = clock(h2, m2, share(half2, half1, h2));
    if (from && to) return cut(source, hit.index, end, { from, to });
  }
  return null;
}

const stop = String.raw`(?![\p{L}\p{N}])`;
const hour = '(?:hours?|hrs?|h)';
const minute = '(?:minutes?|mins?|m)';
const long = new RegExp(
  String.raw`(\d{1,4})\s*${hour}\s*(\d{1,2})\s*${minute}${stop}|(\d{1,4})h(\d{2})${stop}`,
  'iu',
);
const hours = new RegExp(String.raw`(\d{1,4})(?:[.,](\d{1,2}))?\s*${hour}${stop}`, 'iu');
// "25 m" is a distance, so m has to stand close.
const minutes = new RegExp(String.raw`(\d{1,4})(?:\s*(?:minutes?|mins?)|m)${stop}`, 'iu');

/**
 * A length in minutes: 25m, 1h30, 1.5h, 90 minutes. More than `max` is not taken, because "800m" is
 * a distance. With `bare` a plain number counts too, for "log reading 20".
 */
export function findSpan(
  source: string,
  { max = 480, bare = false }: { max?: number; bare?: boolean } = {},
): Found<number> | null {
  const text = plain(source);
  const first = (found: Iterable<RegExpExecArray>, read: (hit: RegExpExecArray) => number) => {
    for (const hit of found) {
      const value = read(hit);
      if (value > 0 && value <= max)
        return cut(source, hit.index, hit.index + hit[0].length, value);
    }
    return null;
  };
  const known = earliest([
    first(hits(text, long), (hit) => Number(hit[1] ?? hit[3]) * 60 + Number(hit[2] ?? hit[4])),
    first(hits(text, hours), ([, whole, part = '']) => {
      return Number(whole) * 60 + Math.round((Number(part) * 60) / 10 ** part.length);
    }),
    first(hits(text, minutes), ([, value]) => Number(value)),
  ]);
  if (known || !bare) return known;
  return first(numbersIn(text), ([value]) => (/^\d+$/.test(value) ? Number(value) : 0));
}

const metric = /(\d+(?:[.,'’]\d+)*)(\s*)(kilomet(?:er|re)s?|met(?:er|re)s?|km|m)/i;
/** A distance in whole metres: 5 km, 800 m. "40m" is 40 minutes, so a close m needs more than 480. */
export function findDistance(source: string): Found<number> | null {
  const text = plain(source);
  for (const hit of hits(text, metric)) {
    const [all, amount = '', space, unit = ''] = hit;
    const far = /^k/i.test(unit);
    const value = thousandths(amount, !far);
    if (!value) continue;
    // Thousandths of a kilometre are metres.
    const metres = far ? value : Math.round(value / 1000);
    if (/^m$/i.test(unit) && !space && metres <= 480) continue;
    return cut(source, hit.index, hit.index + all.length, metres);
  }
  return null;
}

const slept = new RegExp(
  String.raw`(\d{1,2})(?:\s*:\s*|\s*${hour}\s*)(\d{2})(?:\s*${minute})?${stop}`,
  'iu',
);
/**
 * A length in minutes where the sentence is known to be about one, as after "slept": 7:30, 7.5h, 7,5h,
 * 7h30 and plain 8. At most a day. Two times such as 23:10-6:40 are left to `findClocks`.
 */
export function findHours(source: string): Found<number> | null {
  if (findClocks(source)) return null;
  const text = plain(source);
  for (const hit of hits(text, slept)) {
    const value = Number(hit[1]) * 60 + Number(hit[2]);
    if (Number(hit[2]) < 60 && value > 0 && value <= 1440)
      return cut(source, hit.index, hit.index + hit[0].length, value);
  }
  const known = findSpan(source, { max: 1440 });
  if (known) return known;
  for (const hit of numbersIn(text)) {
    // 7.30 could be half past seven or seven and a third, so it is not guessed at.
    if (!/^(?:slept\s+)?$/i.test(text.slice(0, hit.index).trimStart())) continue;
    if (!/^\d{1,2}(?:[.,]\d)?$/.test(hit[0])) continue;
    const value = Math.round(((thousandths(hit[0], false) ?? 0) * 60) / 1000);
    if (value > 0 && value <= 1440) return cut(source, hit.index, hit.index + hit[0].length, value);
  }
  return null;
}
