import { airportZone } from '@plugins/travel/airports';
import { type ReadOptions, readConfirmation } from '@plugins/travel/confirmation';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { expect, it } from 'vitest';

const day = (text: string) => text as Day;
const options: ReadOptions = {
  today: day('2027-02-01'),
  home: 'Europe/Berlin',
  currency: 'EUR',
  trip: { startDate: day('2027-05-12'), endDate: day('2027-05-18') },
};
const read = (text: string, patch: Partial<ReadOptions> = {}) =>
  readConfirmation(text, { ...options, ...patch });

it('reads two flights with their own clocks, one code and one price', () => {
  expect(
    read(`Dear Ms Example,
Thank you for booking with us. Your booking is confirmed.

Booking reference: K7TQ2P
Customer number: 99887766

Wed, 12 May 2027
LH1166   Frankfurt (FRA) 10:05  –  Lisbon (LIS) 12:10
Terminal 1

Tue, 18 May 2027
LH1169   Lisbon (LIS) 17:55  –  Frankfurt (FRA) 21:55

Total price: EUR 312.40
Manage your booking: https://example.com/trip/K7TQ2P.`),
  ).toEqual([
    {
      kind: 'Flight',
      title: 'LH1166 FRA → LIS',
      code: 'K7TQ2P',
      date: '2027-05-12',
      at: '10:05',
      endAt: '12:10',
      endTz: 'Europe/Lisbon',
      url: 'https://example.com/trip/K7TQ2P',
      minor: 31240,
      currency: 'EUR',
    },
    {
      kind: 'Flight',
      title: 'LH1169 LIS → FRA',
      code: 'K7TQ2P',
      date: '2027-05-18',
      at: '17:55',
      endAt: '21:55',
      tz: 'Europe/Lisbon',
      endTz: 'Europe/Berlin',
      url: 'https://example.com/trip/K7TQ2P',
    },
  ]);
});

it('reads a flight over midnight, and leaves a landing on the day before to its two clocks', () => {
  expect(
    read(`E-ticket receipt
Record locator
AB12CD
Flight AI 120 on 11 June 2027
Departure Frankfurt (FRA) 20:35
Arrival Delhi (DEL) 08:05 +1
Seat 31C`),
  ).toEqual([
    {
      kind: 'Flight',
      title: 'AI120 FRA → DEL',
      code: 'AB12CD',
      date: '2027-06-11',
      at: '20:35',
      endAt: '08:05',
      endDate: '2027-06-12',
      endTz: 'Asia/Kolkata',
      seat: '31C',
    },
  ]);
  const [back] = read(
    'Flight NZ 6 AKL - HNL\nDeparts 14 June 2027 23:55\nArrives 14 June 2027 09:40\nBooking code: QWERTY',
  );
  expect(back).toMatchObject({
    title: 'NZ6 AKL → HNL',
    date: '2027-06-14',
    at: '23:55',
    endAt: '09:40',
    tz: 'Pacific/Auckland',
    endTz: 'Pacific/Honolulu',
  });
  expect(back?.endDate).toBeUndefined();
});

it('reads a room with both days, the address and the kind of room', () => {
  expect(
    read(`Your reservation at Casa das Flores is confirmed

Confirmation number: 4821.337.905
PIN code: 7741

Check-in: Wednesday, May 12, 2027 (from 3:00 PM)
Check-out: Tuesday, May 18, 2027 (until 11:00 AM)
Room type: Double room with balcony
Address: Rua do Exemplo 14, 1100-240 Lisboa
Total: € 684,00`),
  ).toEqual([
    {
      kind: 'Stay',
      title: 'Casa das Flores',
      code: '4821.337.905',
      date: '2027-05-12',
      at: '15:00',
      endDate: '2027-05-18',
      endAt: '11:00',
      address: 'Rua do Exemplo 14, 1100-240 Lisboa',
      seat: 'Double room with balcony',
      minor: 68400,
      currency: 'EUR',
    },
  ]);
});

it('reads German words, days with points and a train', () => {
  expect(
    read(`Ihre Buchungsbestätigung
Auftragsnummer: 582913746
Hamburg Hbf → München Hbf
ICE 789
Abfahrt: 14.05.2027 um 06:01 Uhr
Ankunft: 14.05.2027 um 11:43 Uhr
Wagen 12, Sitzplatz 45
Gesamtpreis: 59,90 €`),
  ).toEqual([
    {
      kind: 'Transit',
      title: 'ICE 789 Hamburg Hbf → München Hbf',
      code: '582913746',
      date: '2027-05-14',
      at: '06:01',
      endAt: '11:43',
      seat: 'Coach 12, seat 45',
      minor: 5990,
      currency: 'EUR',
    },
  ]);
  expect(
    read(
      'Hotel Beispiel\nAnreise: 12. Mai 2027\nAbreise: 15. Mai 2027\nBuchungsnummer: HB-20931',
    )[0],
  ).toMatchObject({
    kind: 'Stay',
    title: 'Hotel Beispiel',
    code: 'HB-20931',
    date: '2027-05-12',
    endDate: '2027-05-15',
  });
});

it('reads a table and a car, in kinds an older app still knows', () => {
  expect(
    read(`Your table at Taberna Exemplo is booked
Table for 2, Friday 14 May 2027 at 8:30 pm
Reference: TT-5519
Address: Beco do Teste 3, Lisboa`),
  ).toEqual([
    {
      kind: 'Activity',
      sort: 'Restaurant',
      title: 'Taberna Exemplo',
      code: 'TT-5519',
      date: '2027-05-14',
      at: '20:30',
      address: 'Beco do Teste 3, Lisboa',
    },
  ]);
  expect(
    read(`Car rental voucher
Company: Example Cars
Reservation number: 77X42B
Pick-up: 13/05/2027 09:00
Pick-up location: Lisbon Airport, Terminal 1
Drop-off: 16/05/2027 18:00
Total amount: 145.00 EUR`)[0],
  ).toMatchObject({
    kind: 'Transit',
    sort: 'Car',
    title: 'Example Cars',
    code: '77X42B',
    date: '2027-05-13',
    at: '09:00',
    endDate: '2027-05-16',
    endAt: '18:00',
    address: 'Lisbon Airport, Terminal 1',
    minor: 14500,
  });
});

it('takes the date inside the trip when a date can be read in two ways', () => {
  const text = 'Museum ticket\nDate of visit: 06/07/2027 10:30\nOrder number: 90210A';
  const trip = (startDate: string, endDate: string) => ({
    trip: { startDate: day(startDate), endDate: day(endDate) },
  });
  expect(read(text, trip('2027-06-05', '2027-06-09'))[0]?.date).toBe('2027-06-07');
  expect(read(text, trip('2027-07-01', '2027-07-09'))[0]?.date).toBe('2027-07-06');
  expect(read(text)[0]).toMatchObject({ date: '2027-07-06', at: '10:30', code: '90210A' });
});

it('leaves out what it cannot be sure of', () => {
  expect(read('')).toEqual([]);
  expect(read('See you soon! We are looking forward to it.')).toEqual([]);
  // A year, a phone number and a customer number are not codes.
  const [visit] = read(
    'City tour\n14 May 2027\nCustomer number: 5521190\nPhone: +351 210 000 000\nReservation: 2027',
  );
  expect(visit).toEqual({ kind: 'Activity', title: 'City tour', code: '', date: '2027-05-14' });
});

it('knows airport clocks and no others', () => {
  expect(airportZone('COK')).toBe('Asia/Kolkata');
  expect(airportZone('HNL')).toBe('Pacific/Honolulu');
  expect(airportZone('THE')).toBeUndefined();
});
