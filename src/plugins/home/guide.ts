import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'What this home needs, room by room. A chore has no due date. It grows less fresh from the last time you did it, and asks when it is about time.',
    why: 'Windows do not know what day it is. Doing them a week later is not being late.',
    well: [
      'Note a job when you have done it. The next time follows from there.',
      'Start with the suggestions and throw out what does not fit.',
      ['Plan', 'lets you choose a few jobs and adds up their minutes.'],
      ({ where, on }) =>
        where === 'circle' && on('turns')
          ? 'A chore can belong to one person, or go round so that everyone has a turn.'
          : '',
    ],
  },
  work: {
    what: 'How many jobs each person wrote down in the last 90 days. It is hidden until the owner of the circle turns it on.',
    why: 'It is meant for a fair talk, and not for a tally on the fridge.',
    well: [
      'Talk about it before you switch it on.',
      'Jobs differ. Ten small ones can be less work than one large one.',
    ],
    seen: ({ name }) => `Everyone in ${name}, as long as it is on.`,
  },
  assets: {
    what: 'What you own and would have to look up one day: the boiler, the bicycle, the washing machine. With its serial number, warranty and history.',
    well: [
      'Note the serial number while you can still reach it.',
      'Repairs and costs add up here, which helps when you decide whether to mend or replace.',
    ],
  },
  labels: {
    what: 'A code to print and stick on the thing itself. Scan it, and its page opens here.',
    well: ['Put it where a hand can reach: inside the door, or on the back.'],
    seen: 'Only people who may already open this page. The code holds no name and says nothing to anyone else.',
  },
} satisfies Guide;
