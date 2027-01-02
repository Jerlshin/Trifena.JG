import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'Where you would like to be, and how far you have come. A goal can count up, count down, or keep something the way it is.',
    well: [
      'Write down why it matters. In a slow month that line helps more than the number.',
      'Link the habits and tasks that move it, and they stand beside it.',
      'Three goals at a time are plenty. The others can rest without being lost.',
    ],
  },
  forecast: {
    what: 'When you arrive if the coming weeks are like the last eight. It is a span of dates and no single day, because weeks differ.',
    why: 'A date you cannot trust is worse than none. So it stays silent until there is enough to go on.',
    well: [
      'It needs six entries over at least three weeks.',
      'Too far away? Move the date, or make the goal smaller. Both are honest answers.',
    ],
  },
  measure: {
    what: 'A goal can follow another room, be a number you write down yourself, or be a row of steps without any number.',
    well: [
      [
        'A module',
        'keeps the number for you: pages read, hours slept, money put aside. You never type it twice.',
      ],
      'The other room has to stay on. If you turn it off, the goal waits until it is back.',
    ],
  },
  milestones: {
    what: 'Steps on the way, each with a day of its own if you like.',
    well: [
      'A good first step is one you could take this week.',
      'They do not change the number. They show that something is moving while it stands still.',
    ],
  },
} satisfies Guide;
