import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'A trip from the first idea to the memory of it. The page changes along the way: before you leave it plans, on the road it shows today, and afterwards it keeps what was good.',
    well: [
      'Put in the bookings first. The days arrange themselves around them.',
      'It can all be read without a connection, on the train and in the air.',
      ({ where }) =>
        where === 'mine'
          ? 'Travelling with others? Plan it in a circle, and everyone can add to it.'
          : '',
    ],
  },
  bookings: {
    what: 'Flights, rooms and tables with their codes, in the order you need them.',
    well: [
      [
        'Paste a confirmation',
        'reads the mail on this device and fills in the form. The mail itself is not kept.',
      ],
      'Each time stands in the time zone of its place.',
      'A price on a booking counts as planned in the money of this trip.',
    ],
  },
  money: {
    what: 'What you planned beside what you spent. Planned comes from the prices of your bookings. Spent comes from entries in Money with the tag of this trip.',
    well: [
      'Write the tag on an entry, such as #lisbon, and it counts here.',
      'The entry itself stays in Money. This page only reads the sum.',
    ],
    seen: ({ where, name }) =>
      where === 'circle'
        ? `People in ${name} see the plan. What they see as spent comes from the circle’s ledger, never from your own.`
        : 'Your ledger is never shared, also when you share the trip.',
  },
  packing: {
    what: 'One list for this bag. Bring in a list you made before, and only what is missing is added.',
    well: [
      ['Same as last time', 'takes over what you packed for an earlier trip.'],
      'Something you never used is worth a note afterwards, for the next time.',
      ({ where }) =>
        where === 'circle' ? 'Say who brings what, and only one of you packs the charger.' : '',
    ],
  },
  papers: {
    what: 'When a passport or visa runs out, and where you keep it. Trifena says so in time if it ends too early for this trip.',
    well: [
      'Leave out the number of the document. You do not need it here, and nobody can read it then.',
    ],
  },
} satisfies Guide;
