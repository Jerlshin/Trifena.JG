import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'The people you want to stay close to, with what you would like to remember: how they take their tea, what they were worried about, when you last spoke.',
    well: [
      'Write down one thing to ask next time, right after you hang up.',
      ['Rings', 'sort people by how often you want to hear each other.'],
      [
        'Quiet dates',
        'are for days that are hard. They appear on the day and are never counted down to.',
      ],
    ],
  },
  hello: {
    what: 'People whose usual time between two talks has passed. You choose that rhythm for each person, or none at all.',
    why: 'It is a nudge to think of someone. Nobody keeps score.',
    well: [
      'A message counts, and so does a postcard.',
      ['Not now', 'puts someone to rest for a week or longer.'],
      'If someone is always on this list, the rhythm is too tight. Loosen it.',
    ],
  },
  gifts: {
    what: 'Ideas you picked up during the year, from idea to bought to given. Last year’s stand above, so nothing is given twice.',
    well: ['Note the idea when they mention it. In December it is gone.'],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'Only you, until you share this person’s page. Then whoever can open it reads the gifts too, so keep surprises on a page you do not share.'
        : where === 'circle'
          ? `Everyone in ${name} who may open this page, and that can include the person it is for. Choose “Keep new ideas in Mine” for a surprise.`
          : 'Everyone who can open this page. Keep a surprise in Mine.',
  },
} satisfies Guide;
