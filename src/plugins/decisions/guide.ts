import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'A place for questions that deserve a second look. Write the options and what speaks for each, decide, and come back later to see how it went.',
    why: 'Memory quietly rewrites why we did something. A page does not.',
    well: [
      'Write it as a question: “Do we move to the coast?”',
      'Small things do not belong here. Three or four a season is a good number.',
      ['Principles', 'are rules you have earned. Link one when it helped you choose.'],
    ],
  },
  commit: {
    what: 'This closes the question and sets a day to look back. Until the end of tomorrow you can still correct it. After that, your reasons stay as you wrote them.',
    why: 'What you thought before you knew is the part worth keeping.',
    well: [
      'Say what you expect, in a sentence that will turn out true or not.',
      'Say how sure you are. “Seven times out of ten” is a good way to think about it.',
      'Note how you feel too. Later you may see what that did.',
    ],
  },
  sure: {
    what: 'When you were 80% sure, did it happen about 80% of the time? Each point is one level of sureness.',
    why: 'It shows whether you can trust your own “quite sure”. It is no grade.',
    well: [
      'Points below the line mean you were surer than you should have been.',
      'It needs ten decisions you have looked back on, each with a number for how sure you were.',
    ],
  },
  leaning: {
    what: 'Before you agree, each of you can say which way you lean.',
    why: 'Quiet voices get a line of the same length.',
    well: [
      'Say it before you talk it through. You can change your mind at any time until you decide.',
    ],
    seen: ({ name }) => `Everyone in ${name} who may open this room, as soon as you choose.`,
  },
} satisfies Guide;
