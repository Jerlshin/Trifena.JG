import { buildContacts, type Contact, parseContacts } from '@shared/contacts';
import { describe, expect, it } from 'vitest';

const cards = (...lines: string[]) => parseContacts(lines.join('\r\n'));
const card = (...lines: string[]) => cards('BEGIN:VCARD', 'VERSION:3.0', ...lines, 'END:VCARD')[0];
const none = { phones: [], emails: [], addresses: [] };

describe('contact files', () => {
  it('reads version 3.0 as Apple writes it', () => {
    expect(
      card(
        'N:Müller;Ana;Maria;Dr.;',
        'FN:Dr. Ana Maria Müller',
        'EMAIL;type=INTERNET;type=HOME;type=pref:ana@example.com',
        'EMAIL;type=INTERNET;type=WORK:ana@example.com',
        'TEL;type=CELL;type=VOICE:+49 170 1234567',
        'item1.TEL:030 123',
        'item2.ADR;type=HOME:;;Hauptstraße 5\\, 2. OG;Berlin;;10115;Germany',
        'item2.X-ABADR:de',
        'BDAY;X-APPLE-OMIT-YEAR=1604:1604-02-29',
        'item3.X-ABDATE;type=pref:2015-06-20',
        'item3.X-ABLabel:_$!<Anniversary>!$_',
        'NOTE:Met in Lisbon\\nlikes tea\\, not co',
        ' ffee',
        'UID:A-1',
      ),
    ).toEqual({
      uid: 'A-1',
      name: 'Dr. Ana Maria Müller',
      born: { m: 2, d: 29 },
      anniversary: { y: 2015, m: 6, d: 20 },
      phones: ['+49 170 1234567', '030 123'],
      emails: ['ana@example.com'],
      addresses: ['Hauptstraße 5, 2. OG, 10115 Berlin, Germany'],
      note: 'Met in Lisbon\nlikes tea, not coffee',
    });
  });

  it('reads version 4.0', () => {
    expect(
      cards(
        ...['BEGIN:VCARD', 'VERSION:4.0', 'FN:Sam', 'BDAY:--0229', 'ANNIVERSARY:20090808'],
        ...['TEL;VALUE=uri;TYPE="voice,home":tel:+1-555-555-5555', 'EMAIL:sam@example.com'],
        ...[
          'END:VCARD',
          'BEGIN:VCARD',
          'VERSION:4.0',
          'FN:Jo',
          'BDAY:19850412T000000Z',
          'END:VCARD',
        ],
      ),
    ).toEqual([
      {
        ...none,
        name: 'Sam',
        born: { m: 2, d: 29 },
        anniversary: { y: 2009, m: 8, d: 8 },
        phones: ['+1-555-555-5555'],
        emails: ['sam@example.com'],
      },
      { ...none, name: 'Jo', born: { y: 1985, m: 4, d: 12 } },
    ]);
  });

  it('decodes old names, also over several lines', () => {
    expect(
      card('N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=B6=', 'rg;;;', 'TEL;CELL:1'),
    ).toEqual({ ...none, name: 'Jörg Müller', phones: ['1'] });
    expect(card('FN;ENCODING=QUOTED-PRINTABLE;CHARSET=ISO-8859-1:J=F6rg')?.name).toBe('Jörg');
    expect(card('FN;QUOTED-PRINTABLE;CHARSET=nonsense:J=C3=B6rg')?.name).toBe('Jörg');
  });

  it.each([
    ['BDAY:1985-04-12', { y: 1985, m: 4, d: 12 }],
    ['BDAY:--04-12', { m: 4, d: 12 }],
    ['BDAY:1985-02-29', undefined],
    ['BDAY:1985', undefined],
    ['BDAY;VALUE=text:circa 1800', undefined],
    ['BDAY:', undefined],
  ])('%s', (line, born) => expect(card('FN:X', line)?.born).toEqual(born));

  it('finds a name where there is one, and leaves out cards without', () => {
    expect(card('N:Doe;Jane;;;')?.name).toBe('Jane Doe');
    expect(card('ORG:Bakery;Counter')?.name).toBe('Bakery, Counter');
    expect(card('EMAIL:x@example.com')?.name).toBe('x@example.com');
    expect(card('TEL:123')).toBeUndefined();
    expect(parseContacts('hello')).toEqual([]);
  });

  it('writes what it can read again', () => {
    const list: Contact[] = [
      {
        uid: 'p1',
        name: 'Ana; the "first", \\ 数学',
        born: { m: 2, d: 29 },
        anniversary: { y: 2015, m: 6, d: 20 },
        phones: ['+49 170 1;2', '030 123'],
        emails: ['ana@example.com'],
        addresses: ['Hauptstraße 5; Hinterhaus, 10115 Berlin'],
        note: `Two\nlines, and one that is long enough to be folded ${'ü'.repeat(60)}`,
      },
      { ...none, name: 'Sam', born: { y: 1985, m: 4, d: 12 } },
    ];
    const text = buildContacts(list);
    expect(parseContacts(text)).toEqual(list);
    expect(text).toContain('BDAY:--0229\r\n');
    const size = (line: string) => new TextEncoder().encode(line).length;
    expect(Math.max(...text.split('\r\n').map(size))).toBeLessThanOrEqual(75);
  });
});
