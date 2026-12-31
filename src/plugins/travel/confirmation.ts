import { findDay, findMoney } from '@shared/capture';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { airportZone } from './airports';
import { asKind, type Booking, type Kind, webAddress } from './engine';

/**
 * Reads the text of a confirmation on this device: dates, times, codes, places and the price. It
 * only fills in a form. Whatever is not certain stays empty, and the person checks before saving.
 */
export interface ReadOptions {
  today: Day;
  /** The clock at home. */
  home: string;
  currency: string;
  /** A date that could be read in two ways means the one inside the trip. */
  trip: { startDate: Day; endDate: Day };
}
export type Draft = Omit<Booking, 'id'>;

const longest = 20_000;
const germanMonths: [RegExp, string][] = [
  [/\bjan(?:uar|\.)/gi, 'January'],
  [/\bfeb(?:ruar|\.)/gi, 'February'],
  [/\b(?:märz|maerz|mrz\.?)/gi, 'March'],
  [/\bapr\./gi, 'April'],
  [/\bmai\b/gi, 'May'],
  [/\bjuni\b/gi, 'June'],
  [/\bjuli\b/gi, 'July'],
  [/\baug\./gi, 'August'],
  [/\bsept?\./gi, 'September'],
  [/\b(?:oktober|okt\.?)(?![a-z])/gi, 'October'],
  [/\bnov\./gi, 'November'],
  [/\b(?:dezember|dez\.?)(?![a-z])/gi, 'December'],
];
function linesOf(source: string): string[] {
  let text = source.slice(0, longest).replace(/[\u00a0\u2007\u202f\t]/g, ' ');
  for (const [pattern, name] of germanMonths) text = text.replace(pattern, name);
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/ {2,}/g, ' ').trim())
    .filter(Boolean);
}

// ---- Days and times ----

interface At<T> {
  value: T;
  index: number;
}
const built = (y: string, m: string, d: string): Day | undefined => {
  const day = `${y.length === 2 ? `20${y}` : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isValidLocalDate(day) ? day : undefined;
};
/** Every day a line names in full, by number or by month. "Friday" alone is not one. */
function daysIn(line: string, { today, trip }: ReadOptions): At<Day>[] {
  const found: At<Day>[] = [];
  let rest = line;
  for (const hit of line.matchAll(/(?<![\d.])(\d{1,2})([./])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/g)) {
    const [all, a = '', mark, b = '', y = ''] = hit;
    const dayFirst = built(y, b, a);
    const monthFirst = mark === '/' ? built(y, a, b) : undefined;
    const near = (day?: Day) =>
      !!day && day >= add(trip.startDate, -2) && day <= add(trip.endDate, 2);
    const value = near(monthFirst) && !near(dayFirst) ? monthFirst : (dayFirst ?? monthFirst);
    if (value) found.push({ value, index: hit.index });
    rest = rest.replace(all, ' '.repeat(all.length));
  }
  for (let from = 0; from < rest.length; ) {
    const hit = findDay(rest.slice(from), today);
    if (!hit) break;
    // Without its year a date may already be over at the earliest three months ago.
    if (/\d/.test(hit.text)) found.push({ value: hit.value, index: from + hit.start });
    from += Math.max(hit.end, 1);
  }
  return found.sort((a, b) => a.index - b.index);
}
interface Time {
  at: string;
  /** Behind a landing: the days after the departure. */
  plus: number;
}
const clock =
  /(?<![\d.:/-])(\d{1,2})(?:[:h](\d{2})|\.(\d{2})(?=\s*Uhr))?\s*([ap])?\.?(?:m\b\.?)?(?:\s*Uhr)?(?:\s*\(?\+\s?(\d)(?:\s*days?)?\)?)?/gi;
function timesIn(line: string): At<Time>[] {
  return [...line.matchAll(clock)].flatMap((hit) => {
    const [all, hour = '', m1, m2, half, plus] = hit;
    const minute = m1 ?? m2;
    // A number alone is a time only with am or pm.
    if (!minute && !(half && /[ap]\.?m/i.test(all))) return [];
    let h = Number(hour);
    if (half && /[ap]\.?m/i.test(all)) {
      if (h > 12) return [];
      h = (h % 12) + (/p/i.test(half) ? 12 : 0);
    }
    if (h > 23 || Number(minute ?? 0) > 59) return [];
    const at = `${String(h).padStart(2, '0')}:${minute ?? '00'}`;
    return [{ value: { at, plus: Number(plus ?? 0) }, index: hit.index }];
  });
}

// ---- Single pieces ----

const codeWords = String.raw`(?:booking|reservation|confirmation|order|ticket)?\s*(?:reference|ref\.?|code|number|no\.?|nr\.?|id)|pnr|record locator|locator|confirmation|buchungs(?:code|nummer|nr\.?)|reservierungs(?:code|nummer|nr\.?)|auftrags(?:nummer|nr\.?)|bestätigungs(?:code|nummer|nr\.?)`;
const codeLine = new RegExp(
  String.raw`(?:^|[^\p{L}])(?:${codeWords})(?:\s*\([^)]*\))?\s*(?:is|lautet|:|#|-|–)?\s*[:#]?\s*`,
  'giu',
);
const codeShape = /^#?([A-Z0-9](?:[A-Z0-9]|[-.](?=[A-Z0-9])){3,23})(?![\p{L}\p{N}])/u;
/** Something that looks like a code: capitals or digits, and no year or phone number. */
function codeAfter(text: string): string | undefined {
  const [, code = ''] = codeShape.exec(text.trimStart()) ?? [];
  if (!code || /^(?:19|20)\d{2}$/.test(code)) return undefined;
  return /\d/.test(code) || /^[A-Z]{5,8}$/.test(code) ? code : undefined;
}
function codeIn(lines: string[]): string {
  // The flight number and the customer number stand beside words of their own.
  const strict = (line: string) =>
    !/\b(?:flight|flug|customer|kunden|phone|tel|invoice|rechnungs|vat|member|frequent)\b/i.test(
      line,
    );
  for (const [i, line] of lines.entries()) {
    if (!strict(line)) continue;
    for (const hit of line.matchAll(codeLine)) {
      const rest = line.slice(hit.index + hit[0].length);
      const code = codeAfter(rest) ?? (rest.trim() ? undefined : codeAfter(lines[i + 1] ?? ''));
      if (code) return code;
    }
  }
  return '';
}
function labelled(lines: string[], label: RegExp): string {
  for (const [i, line] of lines.entries()) {
    const hit = label.exec(line);
    if (!hit) continue;
    const value = line.slice(hit.index + hit[0].length).replace(/^[\s:–-]+/, '');
    if (value) return value.trim();
    const next = lines[i + 1] ?? '';
    if (next && !/:$/.test(next)) return next;
  }
  return '';
}
function priceIn(lines: string[], currency: string) {
  const priced = /\b(?:total|grand total|price|amount|fare|gesamt\p{L}*|preis|betrag|summe)\b/iu;
  const sums = lines.flatMap((line, i) => {
    if (!priced.test(line)) return [];
    const money = findMoney(line, currency) ?? findMoney(lines[i + 1] ?? '', currency);
    return money ? [{ total: /\b(?:total|gesamt|summe)/i.test(line), ...money.value }] : [];
  });
  const sum = sums.findLast((s) => s.total) ?? sums.at(-1);
  return sum && { minor: sum.minorUnits, currency: sum.currency };
}
function seatIn(text: string): string | undefined {
  const [, coach] =
    /\b(?:coach|carriage|wagen)\s*(?:no\.?|nr\.?)?:?\s*(\d{1,3})\b/i.exec(text) ?? [];
  const [, seat] =
    /\b(?:seats?|sitz(?:platz|plätze)?|platz)\s*(?:no\.?|number|nr\.?)?:?\s*(\d{1,3}\s?[A-L]?(?:\s*(?:,|and|&|und)\s*\d{1,3}\s?[A-L]?)*)\b/i.exec(
      text,
    ) ?? [];
  if (coach) return `Coach ${coach}${seat ? `, seat ${seat.trim()}` : ''}`;
  return seat?.trim();
}
function linkIn(text: string): string | undefined {
  const [raw] = /https?:\/\/[^\s<>"')\]]+/i.exec(text) ?? [];
  return raw && webAddress(raw.replace(/[.,;]+$/, ''));
}

const signs: [Kind, RegExp, number][] = [
  ['Flight', /\b(?:flight|flug|boarding|airline|airport|terminal|departs?\b.*\([A-Z]{3}\))/i, 3],
  ['Stay', /\b(?:check[ -]?in|check[ -]?out|anreise|abreise)\b/i, 2],
  [
    'Stay',
    /\b(?:hotel|hostel|guest ?house|apartment|nights?|nächte|übernachtung|room|zimmer)\b/i,
    2,
  ],
  ['Car', /\b(?:car (?:rental|hire)|rental car|mietwagen|pick-?up location|drop-?off)\b/i, 5],
  [
    'Transit',
    /\b(?:train|zug|ICE|IC|TGV|eurostar|railway|bahn|coach|bus|ferry|fähre|gleis|platform)\b/i,
    3,
  ],
  [
    'Restaurant',
    /\b(?:table for|restaurant|tisch für|party of|your table|dinner reservation)\b/i,
    4,
  ],
  ['Activity', /\b(?:admission|entry|ticket for|tour|museum|concert|eintritt|visit)\b/i, 2],
];
function kindIn(text: string, flights: boolean): Kind {
  const points = new Map<Kind, number>(flights ? [['Flight', 4]] : []);
  for (const [kind, pattern, n] of signs)
    if (pattern.test(text)) points.set(kind, (points.get(kind) ?? 0) + n);
  return [...points].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Activity';
}

// ---- Journeys ----

const flightNumber =
  /(?<![\p{L}\p{N}-])([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})(?![\p{L}\p{N}:.-])/gu;
interface Leg {
  number: string;
  day?: Day;
  endDay?: Day;
  at?: string;
  endAt?: string;
  plus: number;
  places: string[];
}
/** Airports in the order they are named. Three capitals count only when a known airport has them. */
const airportsIn = (line: string) =>
  [...line.matchAll(/\(([A-Z]{3})\)|(?<![\p{L}\p{N}])([A-Z]{3})(?![\p{L}\p{N}])/gu)].flatMap(
    ([, sure, maybe]) => (sure ? [sure] : maybe && airportZone(maybe) ? [maybe] : []),
  );
function legsIn(lines: string[], options: ReadOptions): Leg[] {
  const legs: Leg[] = [];
  let day: Day | undefined;
  let leg: Leg | undefined;
  /** What stands above a flight number belongs to it when nothing below does. */
  let above: { places: string[]; times: Time[] } = { places: [], times: [] };
  const full = (l: Leg) => l.places.length > 1 && !!l.endAt;
  for (const line of lines) {
    const dates = daysIn(line, options);
    // One digit is a flight only beside the word or two airports. "ZU 2" is not.
    const sure = /\b(?:flight|flug)\b/i.test(line) || airportsIn(line).length > 1;
    const numbers = [...line.matchAll(flightNumber)].filter(
      ([, airline = '', n = '']) =>
        sure || (n.length > 1 && !/^(?:EU|NO|ID|TO|ZU|AM|PM|IN|AT|ON)$/.test(airline)),
    );
    const [number] = numbers;
    if (number && !legs.some((l) => l.number === `${number[1]}${number[2]}`)) {
      leg = {
        number: `${number[1]}${number[2]}`,
        day: dates[0]?.value ?? day,
        plus: 0,
        places: above.places.slice(-2),
        at: above.places.length > 1 ? above.times.at(-2)?.at : undefined,
        endAt: above.places.length > 1 ? above.times.at(-1)?.at : undefined,
      };
      if (!full(leg)) Object.assign(leg, { places: [], at: undefined, endAt: undefined });
      legs.push(leg);
      above = { places: [], times: [] };
    } else if (leg && dates[0] && leg.at && !leg.endAt) leg.endDay = dates[0].value;
    else if (leg && dates[0] && !leg.at && !leg.day) leg.day = dates[0].value;
    if (dates[0]) day = dates[0].value;
    const places = airportsIn(line);
    const times = timesIn(line).map((t) => t.value);
    if (!leg || full(leg)) {
      above.places.push(...places);
      above.times.push(...times);
      continue;
    }
    if (/\b(?:boarding|gate closes|check-?in)\b/i.test(line)) continue;
    for (const place of places)
      if (leg.places.length < 2 && !leg.places.includes(place)) leg.places.push(place);
    for (const { at, plus } of times) {
      if (!leg.at) leg.at = at;
      else if (!leg.endAt) {
        leg.endAt = at;
        leg.plus = plus;
      }
    }
  }
  return legs.filter((l) => l.day);
}
function flightOf(leg: Leg, home: string): Draft | undefined {
  const { day, at, endAt, plus } = leg;
  if (!day) return undefined;
  const [from, to] = leg.places;
  const [tz, endTz] = [from, to].map((p) => (p ? airportZone(p) : undefined));
  const last = leg.endDay ?? (plus ? add(day, plus) : undefined);
  const early = !last && at && endAt && endAt < at && (!tz || !endTz || tz === endTz);
  const endDate = last ?? (early ? add(day, 1) : undefined);
  return {
    kind: 'Flight',
    title: [leg.number, from && to ? `${from} → ${to}` : ''].filter(Boolean).join(' '),
    code: '',
    date: day,
    ...(at ? { at } : {}),
    ...(endAt ? { endAt } : {}),
    ...(endDate && endDate !== day ? { endDate } : {}),
    ...(tz && tz !== home ? { tz } : {}),
    ...(endTz && endTz !== (tz ?? home) ? { endTz } : tz && tz !== home && endTz ? { endTz } : {}),
  };
}

// ---- One booking ----

/** The day and time beside one of these words, or on the line below it. */
function edgeOf(lines: string[], label: RegExp, options: ReadOptions) {
  let day: Day | undefined;
  let at: string | undefined;
  for (const [i, line] of lines.entries()) {
    const hit = label.exec(line);
    if (!hit) continue;
    const own = line.slice(hit.index + hit[0].length);
    const near = [own, ...(daysIn(own, options).length ? [] : lines.slice(i + 1, i + 3))];
    for (const text of near) {
      // Another label ends what belongs to this one.
      if (
        text !== own &&
        /\b(?:check[ -]?(?:in|out)|anreise|abreise|drop-?off|return)\b/i.test(text)
      )
        break;
      day ??= daysIn(text, options)[0]?.value;
      at ??= timesIn(text)[0]?.value.at;
    }
    if (day) break;
  }
  return { day, at };
}
const greeting = /^(?:dear|hello|hi|hallo|liebe|guten|thank|vielen|danke|we |your |ihre? )/i;
const heading =
  /\b(?:confirmation|confirmed|bestätig\p{L}*|booking|buchung|reservation|reservierung|reference|details|e-?ticket|itinerary|order)\b/iu;
function nameIn(lines: string[], kind: Kind): string {
  const text = lines.join('\n');
  const label = {
    Stay: /^(?:hotel|property|accommodation|unterkunft|guest ?house)\s*:\s*/i,
    Car: /^(?:car|vehicle|fahrzeug|supplier|company)\s*:\s*/i,
    Restaurant: /^(?:restaurant|venue)\s*:\s*/i,
    Transit: /^(?:train|zug|service|connection|verbindung|route|ferry)\s*:\s*/i,
    Activity: /^(?:event|tour|activity|ticket|venue)\s*:\s*/i,
    Flight: /^flight\s*:\s*/i,
  }[kind];
  const said = labelled(lines, label);
  if (said) return said;
  const [, at] =
    /\b(?:booking|reservation|stay|table|reservierung|buchung|tisch)[^.\n]{0,40}?\b(?:at|in|im|bei)\s+((?:the\s+)?\p{Lu}[^.,!\n]{2,60}?)(?=\s+(?:is|has|on|for|am|ist|wurde|from)\b|[.,!\n]|$)/u.exec(
      text,
    ) ?? [];
  if (at) return at.trim();
  if (kind === 'Stay') {
    const house =
      /\b(?:hotel|hostel|guest ?house|inn|residence|apartments?|b&b|pension|lodge|suites)\b/i;
    const line = lines.find((l) => l.length < 70 && house.test(l) && !/[:?]/.test(l));
    if (line) return line;
  }
  if (kind === 'Transit') {
    const train = /\b(?:ICE|IC|EC|TGV|RE|RB|NJ|AVE|Eurostar|FlixBus)\s?\d{0,5}\b/.exec(text)?.[0];
    const way =
      /^\p{Lu}[\p{L}\s.()'-]{2,40}?\s*(?:→|->|–|—| to | nach )\s*\p{Lu}[\p{L}\s.()'-]{2,40}$/mu
        .exec(text)?.[0]
        ?.replace(/\s*(?:→|->|–|—| to | nach )\s*/, ' → ');
    const name = [train?.trim(), way?.trim()].filter(Boolean).join(' ');
    if (name) return name;
  }
  return (
    lines.find(
      (l) =>
        l.length < 70 &&
        /\p{L}{3}/u.test(l) &&
        !greeting.test(l) &&
        !heading.test(l) &&
        !/[:@]/.test(l),
    ) ?? ''
  );
}
function single(lines: string[], kind: Kind, options: ReadOptions): Draft | undefined {
  const text = lines.join('\n');
  const edges: Partial<Record<Kind, [RegExp, RegExp]>> = {
    Stay: [/\b(?:check[ -]?in|anreise|arrival)\b/i, /\b(?:check[ -]?out|abreise|departure)\b/i],
    Car: [
      /\b(?:pick[ -]?up|abholung)\b(?! location)/i,
      /\b(?:drop[ -]?off|return|rückgabe)\b(?! location)/i,
    ],
    Transit: [
      /\b(?:departs?|departure|dep\.?|abfahrt|ab)\b/i,
      /\b(?:arrives?|arrival|arr\.?|ankunft|an)\b/i,
    ],
  };
  const named = edges[kind];
  let [start, end] = named
    ? [edgeOf(lines, named[0], options), edgeOf(lines, named[1], options)]
    : [
        { day: undefined, at: undefined },
        { day: undefined, at: undefined },
      ];
  const days = lines.flatMap((l) => daysIn(l, options).map((d) => d.value));
  if (!start.day) {
    // The day the confirmation was sent is not the day of the journey.
    const sent = lines.flatMap((l) =>
      /^(?:(?:date|datum)\s*:|(?:sent|gesendet|booked on|gebucht am|order date)\b)/i.test(l)
        ? daysIn(l, options).map((d) => d.value)
        : [],
    );
    const [first, second] = days.filter((d) => !sent.includes(d));
    start = { ...start, day: first };
    if (!end.day && kind === 'Stay' && second && first && second > first)
      end = { ...end, day: second };
  }
  const { day } = start;
  if (!day) return undefined;
  if (!start.at && !named) {
    const line = lines.find((l) => daysIn(l, options).some((d) => d.value === day)) ?? '';
    const [one, two] = [...timesIn(line), ...lines.filter((l) => l !== line).flatMap(timesIn)];
    start = { ...start, at: one?.value.at };
    const together = one && two && timesIn(line).length > 1;
    if (together) end = { ...end, at: two.value.at };
  }
  const overnight = !end.day && start.at && end.at && end.at < start.at;
  const endDate = overnight ? add(day, 1) : end.day;
  const room =
    kind === 'Stay' && labelled(lines, /^(?:room(?: type)?|zimmer(?:typ|kategorie)?)\s*:\s*/i);
  const address =
    labelled(
      lines,
      /^(?:address|adresse|anschrift|location|pick-?up location|abholort|where|venue address)\s*:?\s*(?=:|\s|$)/i,
    ) || undefined;
  const seat = room || (kind === 'Transit' || kind === 'Activity' ? seatIn(text) : undefined);
  return {
    ...asKind(kind),
    title: nameIn(lines, kind).slice(0, 120),
    code: '',
    date: day,
    ...(start.at ? { at: start.at } : {}),
    ...(endDate && endDate > day && diff(day, endDate) < 366 ? { endDate } : {}),
    ...(end.at ? { endAt: end.at } : {}),
    ...(address && address.length < 160 ? { address } : {}),
    ...(seat ? { seat: seat.slice(0, 80) } : {}),
  };
}

/** The bookings a text confirms, each ready to be checked. Several flights stay in their order. */
export function readConfirmation(source: string, options: ReadOptions): Draft[] {
  const lines = linesOf(source);
  if (!lines.length) return [];
  const text = lines.join('\n');
  const legs = legsIn(lines, options);
  const places = legs.some((l) => l.places.length > 1);
  const kind = kindIn(text, places);
  const drafts =
    kind === 'Flight' && legs.length
      ? legs.flatMap((l) => flightOf(l, options.home) ?? [])
      : [single(lines, kind, options)].flatMap((d) => d ?? []);
  const code = codeIn(lines);
  const price = priceIn(lines, options.currency);
  const url = linkIn(source);
  const seat = kind === 'Flight' && drafts.length === 1 ? seatIn(text) : undefined;
  return drafts.slice(0, 12).map((d, i) => {
    const { sort, ...rest } = d;
    return {
      ...rest,
      ...(sort ? { sort } : {}),
      code,
      ...(url ? { url } : {}),
      ...(seat ? { seat } : {}),
      // One price for the whole journey stands on its first part only, so it counts once.
      ...(price && !i ? price : {}),
    };
  });
}
