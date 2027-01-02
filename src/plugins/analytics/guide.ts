import type { Guide, GuideWords } from '@core/plugins/types';

const seen: GuideWords = ({ where, name }) =>
  where === 'mine'
    ? 'Only you. It is worked out on this device, and nothing is sent anywhere.'
    : `It is worked out on your device, from what you may see in ${name}. Nothing from Mine goes into it.`;
export default {
  room: {
    what: 'Insights reads your other rooms and looks for days that go together, such as sleep and mood. It keeps no records of its own.',
    why: 'Most days hold no secret. It is built to say so when nothing stands out.',
    well: [
      'Give it two weeks of notes from two rooms. The more days there are, the clearer it gets.',
      'Things that go together need not cause each other. Take a finding as something to look at.',
      [
        'What is compared',
        'is yours to choose. Fewer comparisons make a real finding easier to see.',
      ],
    ],
    seen,
  },
  questions: {
    what: 'Ask about two things you already wonder about. One clear question needs far fewer days than searching through everything.',
    well: [
      'Ask before you look at the numbers. Afterwards every answer seems obvious.',
      'It is looked at once a week, and says so when it is still too early.',
    ],
    seen: 'Only you. Questions are kept in Mine.',
  },
  areas: {
    what: 'How many days touched each part of your life in the last four weeks, beside what is usual for you.',
    why: 'Usual means your own twelve weeks before. Nobody else is the measure.',
    well: [
      'A day counts once for an area, no matter how much you did.',
      'You can mark what you intend for each area. It is a mark to look at, and not a target to hit.',
    ],
    seen,
  },
  weekday: {
    what: 'What a Monday usually looks like for you, and a Sunday. It speaks of a day only when it clearly differs.',
    well: ['It needs about eight weeks, so that each weekday has come round often enough.'],
    seen,
  },
  digest: {
    what: 'Your week on one page: what each room noted, day by day, and what was different from usual.',
    well: [
      'Read it on Sunday with a cup of something.',
      'Add a line of your own. It is the part you will look for later.',
    ],
    seen,
  },
} satisfies Guide;
