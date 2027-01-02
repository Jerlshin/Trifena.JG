import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'Your days as a list, a week, a month or a quarter. Events are kept here, and what other rooms have on a day can stand beside them.',
    well: [
      'One line is enough: “Dinner with Ana fri 19:30 to 22:00”.',
      ({ touch }) =>
        touch
          ? 'In the week, tap an empty hour to begin something there.'
          : 'In the week, draw over empty hours to set them aside.',
      [
        'Time zones',
        'An event keeps the place it belongs to, so it is right again after a flight.',
      ],
      ['Countdowns', 'count towards a day, or from one.'],
    ],
  },
  sources: {
    what: 'Due tasks, trips, bills and birthdays from your other rooms, beside your own events. Turn off what you would rather not see here.',
    well: [
      'They are only shown here. Each of them still lives in its own room.',
      'Switching one off changes this page and nothing else.',
    ],
  },
  files: {
    what: 'Events go in and out as .ics files, which every calendar can read. There is no live connection to another calendar.',
    well: [
      'Before anything is saved, you see what the file holds.',
      'Importing the same file again does not make everything double.',
    ],
  },
  totals: {
    what: 'You see how many entries fell on a week, and nothing else about them.',
    seen: 'Titles, times and places are not shared with you.',
  },
} satisfies Guide;
