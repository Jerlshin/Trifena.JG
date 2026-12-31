import {
  escapeText,
  type Line,
  readLines,
  splitText,
  unescapeText,
  writeLines,
} from './calendar/lines.js';
import { isValidLocalDate } from './dates/localDate.js';

/** A day that comes back every year. The year is often not known. */
export interface YearDay {
  m: number;
  d: number;
  y?: number;
}
export interface Contact {
  /** The id the other program gave it. */
  uid?: string;
  name: string;
  born?: YearDay;
  anniversary?: YearDay;
  phones: string[];
  emails: string[];
  /** One line each: street, place, country. */
  addresses: string[];
  note?: string;
}

/** Reads 1985-04-12, 19850412, --0412 and --04-12. Anything without a month and day is left out. */
function readDay(line: Line): YearDay | undefined {
  const parts = /^(\d{4}|--)-?(\d{2})-?(\d{2})(?:$|T|\s)/i.exec(line.value.trim());
  if (!parts) return undefined;
  const [, year = '', m, d] = parts;
  // Apple writes a made-up year and says so.
  const known = year !== '--' && line.params.get('X-APPLE-OMIT-YEAR') !== year;
  if (!isValidLocalDate(`${known ? year : '2000'}-${m}-${d}`)) return undefined;
  return { m: Number(m), d: Number(d), ...(known ? { y: Number(year) } : {}) };
}

/** Old files write other letters as =C3=BC, in the character set they name. */
function decoded(line: Line): string {
  const encoding = `${line.params.get('ENCODING') ?? ''},${line.params.get('TYPE') ?? ''}`;
  if (!/quoted-printable/i.test(encoding)) return line.value;
  const bytes: number[] = [];
  const plain = new TextEncoder();
  for (const part of line.value.match(/=[0-9a-f]{2}|[\s\S]/giu) ?? [])
    if (/^=[0-9a-f]{2}$/i.test(part)) bytes.push(Number.parseInt(part.slice(1), 16));
    else bytes.push(...plain.encode(part));
  const read = (set: string) => new TextDecoder(set).decode(new Uint8Array(bytes));
  try {
    return read(line.params.get('CHARSET') ?? 'utf-8');
  } catch {
    return read('utf-8');
  }
}

const unique = (values: string[]) => [...new Set(values.map((v) => v.trim()).filter(Boolean))];

function readCard(lines: Line[]): Contact | null {
  const all = (name: string) => lines.filter((line) => line.name === name);
  const text = (name: string) => {
    const [line] = all(name);
    return line ? unescapeText(decoded(line)).trim() : '';
  };
  /** The parts of N, ORG and ADR, which are divided by semicolons. */
  const parts = (line: Line | undefined) =>
    line ? splitText(decoded(line), ';').map((part) => unescapeText(part).trim()) : [];
  const [family = '', given = '', middle = '', prefix = '', suffix = ''] = parts(all('N')[0]);
  const phones = unique(all('TEL').map((l) => unescapeText(decoded(l)).replace(/^tel:/i, '')));
  const emails = unique(all('EMAIL').map((l) => unescapeText(decoded(l)).replace(/^mailto:/i, '')));
  const name =
    text('FN') ||
    [prefix, given, middle, family, suffix].filter(Boolean).join(' ') ||
    text('NICKNAME') ||
    parts(all('ORG')[0]).filter(Boolean).join(', ') ||
    emails[0];
  if (!name) return null;

  const addresses = all('ADR').map((line) => {
    const [box, extra, street, city, region, code, country] = parts(line);
    const place = [code, city].filter(Boolean).join(' ');
    return [box, street, extra, place, region, country]
      .filter(Boolean)
      .join(', ')
      .replace(/\s*\n\s*/g, ', ');
  });
  // Apple keeps other dates in a pair of lines: item1.X-ABDATE and item1.X-ABLabel.
  const labelled = all('X-ABDATE').filter((date) =>
    all('X-ABLABEL').some((l) => l.group === date.group && /anniversary/i.test(l.value)),
  );
  const days = [...all('ANNIVERSARY'), ...all('X-ANNIVERSARY'), ...labelled];
  const [born] = all('BDAY').flatMap((line) => readDay(line) ?? []);
  const [anniversary] = days.flatMap((line) => readDay(line) ?? []);
  const uid = text('UID');
  const note = text('NOTE');
  return {
    ...(uid ? { uid } : {}),
    name,
    ...(born ? { born } : {}),
    ...(anniversary ? { anniversary } : {}),
    phones,
    emails,
    addresses: unique(addresses),
    ...(note ? { note } : {}),
  };
}

/** Reads a contact file (vCard 3.0 and 4.0, and the older 2.1). Cards without any name are left out. */
export function parseContacts(vcf: string): Contact[] {
  const contacts: Contact[] = [];
  let card: Line[] | null = null;
  for (const line of readLines(vcf)) {
    const vcard = /^vcard$/i.test(line.value.trim());
    if (line.name === 'BEGIN' && vcard) card = [];
    else if (line.name === 'END' && vcard) {
      const contact = card && readCard(card);
      if (contact) contacts.push(contact);
      card = null;
    } else card?.push(line);
  }
  return contacts;
}

/** Writes a contact file in version 4.0, the first one that knows birthdays without a year. */
export function buildContacts(list: readonly Contact[]): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = ({ m, d, y }: YearDay) =>
    `${y ? String(y).padStart(4, '0') : '--'}${two(m)}${two(d)}`;
  return writeLines(
    list.flatMap(({ uid, name, born, anniversary, phones, emails, addresses, note }) => [
      'BEGIN:VCARD',
      'VERSION:4.0',
      ...(uid ? [`UID:${escapeText(uid)}`] : []),
      `FN:${escapeText(name)}`,
      ...(born ? [`BDAY:${day(born)}`] : []),
      ...(anniversary ? [`ANNIVERSARY:${day(anniversary)}`] : []),
      ...phones.map((value) => `TEL;VALUE=text:${escapeText(value)}`),
      ...emails.map((value) => `EMAIL:${escapeText(value)}`),
      ...addresses.map((value) => `ADR:;;${escapeText(value)};;;;`),
      ...(note ? [`NOTE:${escapeText(note)}`] : []),
      'END:VCARD',
    ]),
  );
}
