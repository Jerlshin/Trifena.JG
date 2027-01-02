import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'Books, series, films and whatever else you read, watch or hear. Four shelves are enough: want to, in progress, finished and put aside.',
    well: [
      'Putting a book aside is a shelf of its own, and no failure.',
      'Note the page you are on. After a few days it says how long the rest may take.',
      'A list from Goodreads or StoryGraph can be brought in at the foot of the page.',
      ({ where }) => (where === 'circle' ? 'Everyone has their own place in the same book.' : ''),
    ],
  },
  quotes: {
    what: 'Lines you want to keep, with their page.',
    well: [
      ({ where }) =>
        where === 'circle'
          ? 'A line from further on than you have read stays covered. Nobody spoils the ending for you.'
          : 'They gather under Quotes, from all your books.',
      'Add a word about why it struck you. In a year you will not know.',
    ],
  },
  pace: {
    what: 'How much you usually read on a day when you read at all.',
    why: 'Days without reading do not pull it down. It should tell you how long a book takes, and nothing about discipline.',
    well: ['It shows once you have read on three days.'],
  },
  together: {
    what: 'Where each of you is in this book.',
    well: ['Lines from ahead of your page stay covered until you get there.'],
  },
} satisfies Guide;
