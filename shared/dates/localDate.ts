/**
 * Timezone-safe plain calendar date utilities (YYYY-MM-DD + IANA timezone).
 *
 * INVARIANT (Refinement 1):
 * Daily habit logs, check-ins, and transaction dates MUST always be keyed by a
 * plain user-local calendar date string (`YYYY-MM-DD`) paired with the actor's
 * IANA timezone — NEVER UTC timestamps — so streaks and connected "Together Days"
 * heatmaps never shift across timezones or midnight boundaries.
 */

const LOCAL_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export type LocalDateString = `${number}-${string}-${string}`;

export function isValidLocalDate(value: string): value is LocalDateString {
  const match = LOCAL_DATE_REGEX.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function assertLocalDate(value: string): LocalDateString {
  if (!isValidLocalDate(value)) {
    throw new RangeError(`Invalid local calendar date (expected YYYY-MM-DD): "${value}"`);
  }
  return value;
}

export function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isValidTimezone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the plain YYYY-MM-DD calendar date in the specified IANA timezone.
 * Never uses Date#toISOString() which shifts dates to UTC.
 */
export function getTodayLocalDate(
  timeZone: string = getUserTimezone(),
  now: Date = new Date(),
): LocalDateString {
  const safeTz = isValidTimezone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error(`Unable to format local date for timezone "${safeTz}"`);
  }
  return assertLocalDate(`${year}-${month}-${day}`);
}

function toEpochDay(dateStr: LocalDateString): number {
  const match = LOCAL_DATE_REGEX.exec(assertLocalDate(dateStr));
  if (!match) throw new RangeError(`Invalid local date: "${dateStr}"`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function fromEpochDay(epochDay: number): LocalDateString {
  const date = new Date(epochDay * 86_400_000);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}` as LocalDateString;
}

/** Pure calendar-day addition (immune to DST transitions and local timezone offsets). */
export function addDaysLocalDate(dateStr: LocalDateString, deltaDays: number): LocalDateString {
  if (!Number.isInteger(deltaDays)) {
    throw new RangeError(`deltaDays must be an integer, got ${deltaDays}`);
  }
  return fromEpochDay(toEpochDay(dateStr) + deltaDays);
}

/** Returns signed whole-day difference (end - start). */
export function diffDaysLocalDate(start: LocalDateString, end: LocalDateString): number {
  return toEpochDay(end) - toEpochDay(start);
}

/** Returns YYYY-MM rollup key for a local calendar date. */
export function getMonthKey(dateStr: LocalDateString): string {
  assertLocalDate(dateStr);
  return dateStr.slice(0, 7);
}

/** Returns Monday or Sunday start-of-week local date for the given calendar date. */
export function getWeekStartLocalDate(
  dateStr: LocalDateString,
  weekStart: 'monday' | 'sunday' = 'monday',
): LocalDateString {
  const epochDay = toEpochDay(dateStr);
  // 1970-01-01 was a Thursday (day 4, where Sunday = 0)
  const dayOfWeek = (((epochDay + 4) % 7) + 7) % 7;
  const offset = weekStart === 'monday' ? (dayOfWeek === 0 ? 6 : dayOfWeek - 1) : dayOfWeek;
  return fromEpochDay(epochDay - offset);
}

/** Formats a plain YYYY-MM-DD string safely for display without timezone drift. */
export function formatLocalDate(
  dateStr: LocalDateString,
  locale?: string,
  options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' },
): string {
  const match = LOCAL_DATE_REGEX.exec(assertLocalDate(dateStr));
  if (!match) return dateStr;
  const utcMidday = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12),
  );
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(utcMidday);
}

/** Every calendar day from start to end inclusive. */
export function listDaysLocalDate(start: LocalDateString, end: LocalDateString): LocalDateString[] {
  const length = Math.max(0, diffDaysLocalDate(start, end) + 1);
  return Array.from({ length }, (_, i) => addDaysLocalDate(start, i));
}

export function daysInMonth(month: string): number {
  const first = assertLocalDate(`${month}-01`);
  return diffDaysLocalDate(first, assertLocalDate(`${addDaysLocalDate(first, 32).slice(0, 7)}-01`));
}

/** Shifts a YYYY-MM key by whole months. */
export function shiftMonth(month: string, delta: number): string {
  const [year = 0, index = 1] = month.split('-').map(Number);
  const total = year * 12 + index - 1 + delta;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/**
 * Moves by calendar months. The anchor is the day the series started on, so a rule set on the 31st
 * lands on 28 February and then returns to 31 March instead of drifting.
 */
export function addMonthsLocalDate(
  dateStr: LocalDateString,
  delta: number,
  anchor: number = Number(assertLocalDate(dateStr).slice(8)),
): LocalDateString {
  const month = shiftMonth(dateStr.slice(0, 7), delta);
  return assertLocalDate(
    `${month}-${String(Math.min(anchor, daysInMonth(month))).padStart(2, '0')}`,
  );
}

/** The instant a local calendar day begins in an IANA timezone, as epoch milliseconds. */
export function localMidnightMillis(dateStr: LocalDateString, timeZone: string): number {
  const wall = toEpochDay(dateStr) * 86_400_000;
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: isValidTimezone(timeZone) ? timeZone : 'UTC',
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const offset = (instant: number) => {
    const at = (type: string) =>
      Number(format.formatToParts(instant).find((p) => p.type === type)?.value);
    return (
      Date.UTC(at('year'), at('month') - 1, at('day'), at('hour'), at('minute'), at('second')) -
      instant
    );
  };
  return wall - offset(wall - offset(wall));
}
