import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'Everything you want to get done, and a short sheet for today. The rest waits in Inbox and Upcoming until you call it.',
    well: [
      ['In one line', '“Call Ana tomorrow at 10 #home !high” is read the way you say it.'],
      ['Inbox', 'is for writing down first and deciding later.'],
      'Give a task a day only when that day matters. Then Today stays honest.',
      [
        'Carried over',
        'holds what is left from earlier days. Move it on or let it go, both are fine.',
      ],
      ({ where }) =>
        where === 'circle' ? 'Write @ and a name to hand a task to someone in the circle.' : '',
    ],
  },
  line: {
    what: 'Write a task the way you would say it. Trifena reads the day, the time and the rest out of your words.',
    well: [
      ['Day and time', '“Call Ana tomorrow at 10”, or “every friday”.'],
      ['Priority', '!high'],
      ['Place', '#garden for a tag, /house/kitchen for a project and its section.'],
      ['Length', '25m says how long it may take.'],
      ['Not yet', '“not before 12 Jan” hides it until then.'],
      'Below the line you read what was understood before you save.',
    ],
  },
  plan: {
    what: 'A few minutes in the morning to choose what belongs on today’s sheet. The gauge beside it shows how much of the day is taken.',
    why: 'Most lists are too long for one day. Better to see that in the morning than in the evening.',
    well: [
      'Give each task a rough length. Without one, the gauge cannot count it.',
      'What is in your calendar is counted in by itself.',
      'Set your free hours for each weekday once, at the foot of the sheet.',
      'Leave some room. Something always comes up.',
    ],
  },
  focus: {
    what: 'One task on a quiet page with a clock. When you stop, the minutes are added to the task.',
    well: [
      'The clock goes on while the screen is locked.',
      'Steps of the task stand below, to tick off as you go.',
      'If you forget to stop it, you decide how many minutes count.',
    ],
  },
} satisfies Guide;
