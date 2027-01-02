import type { Guide } from '@core/plugins/types';

/** Who can see what. These are the tips that matter most, so they say it without softening. */
export default {
  spaces: {
    what: 'A space decides who you are writing for. Everything on the page belongs to the one named at the top, and nothing moves between them by itself.',
    well: [
      ['Mine · Private', 'is yours alone. It is where you start.'],
      ['Us', 'is a circle with records of its own. Joining one brings nothing of yours along.'],
      [
        'A shared profile',
        'is the part of someone’s own space they opened to you. You only see what they marked.',
      ],
      'Colour and icon change with the space: a lock for you, two people for a circle, one person for a shared profile.',
    ],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'You are in Mine. Nobody else sees this space.'
        : where === 'circle'
          ? `You are in ${name}. What you add here belongs to the circle.`
          : `You are looking at what ${name} shares with you.`,
  },
  here: {
    what: ({ where, name }) =>
      where === 'circle'
        ? `You are in ${name}. What you add here is for everyone in the circle who may open the room you are in.`
        : `This is ${name}’s own space. You see what they marked for sharing, and nothing else.`,
    why: ({ where }) =>
      where === 'circle'
        ? 'The line stays in view so that you always know who is reading along.'
        : 'They can change or end this at any time. Your own records are not part of it.',
    well: [
      'The words after the name say what you may do in this room.',
      ({ where }) =>
        where === 'circle'
          ? 'Something only you should read belongs in Mine. Return to Mine brings you there.'
          : 'What you note for yourself belongs in Mine. Return to Mine brings you there.',
    ],
    seen: ({ where, name }) =>
      where === 'circle'
        ? `People in ${name}, room by room, as far as their access goes.`
        : `${name}, and whoever else they chose. Your visit changes nothing for them.`,
  },
  circles: {
    what: 'Two ways to share. A circle is a place of its own for a household, a couple or a group. Personal sharing opens single things from your own space to one person.',
    why: 'Most of life does not need to be shared. So everything starts closed, and you open one door at a time.',
    well: [
      ['A circle', 'suits what you do together: groceries, chores, a trip, shared costs.'],
      ['Personal sharing', 'suits what is yours and worth showing, such as one goal.'],
      [
        'Never shared',
        'Your personal Money, Journal, Body and Decisions. There is no setting that opens them.',
      ],
    ],
    seen: 'Who you are connected with is known to you and to them, not to other circles.',
  },
  levels: {
    what: 'What a person may do, room by room. Each step includes the ones before it.',
    well: [
      ['Not shared', 'The room stays closed for them.'],
      ['Totals only', 'Numbers such as “3 of 5 done”. No titles and no words behind them.'],
      ['Can look', 'They read and change nothing.'],
      ['Can comment', 'They read and answer.'],
      [
        'Can add and edit their own',
        'What others wrote stays as it is. They can still tick groceries, chores and tasks given to them.',
      ],
      ['Can edit everything', 'For people you would hand the pen to.'],
      'Begin with less. Raising it later takes a moment, and people rarely mind getting more.',
    ],
    seen: 'Whoever started the circle can always see and edit everything in it. The server checks every step for everyone else.',
  },
  personal: {
    what: 'This opens rooms of your own space to one person. It takes two steps: the room here, and then each item you mark for sharing.',
    why: 'Two steps mean that opening a room never shows everything in it at once.',
    well: [
      'Open the room here. Then open an item and mark it for the people you share with.',
      ['Totals only', 'counts the items you mark for totals, and shows none of them.'],
      'Saving replaces what this person had before. “Not shared” closes the room straight away.',
    ],
    seen: 'Money, Journal, Body and Decisions are not in this list. They can never be opened to anyone.',
  },
  invites: {
    what: 'An invitation lets someone ask to join. It does not let them in: you look at each request and decide.',
    why: 'A code can travel further than you meant it to. Your yes cannot.',
    well: [
      'The code is shown once. Trifena does not keep it, so make a new one if it gets lost.',
      'Before you approve, compare the account ID with them in person or by phone.',
      'Revoke an invitation and the code stops working, also when it was sent on.',
    ],
    seen: 'Whoever holds the code sees the name of the circle and the access on offer. They see no records.',
  },
  ways: {
    what: 'How this circle stands: who is in it, what you may do here, and the way out.',
    well: [
      'What you add to a circle stays with it when you leave. Your own space is never touched.',
      'Coming back needs a new invitation.',
      'The owner and the admins can read who was let in, whose access changed and who was removed.',
    ],
    seen: 'Everyone in the circle can see who else belongs to it.',
  },
  item: {
    what: ({ where, name }) =>
      where === 'mine'
        ? 'This belongs to you alone until you tick something here. Two things have to be true before anyone sees it: they have access to this room, and this item is marked.'
        : where === 'circle'
          ? `This belongs to ${name}. Everyone with access to this room sees it.`
          : `This belongs to ${name}, who marked it for the people they share with.`,
    well: [
      ({ where }) =>
        where === 'mine'
          ? 'Access to the room is given in Connections, for each person. The tick here is for this one item.'
          : 'If it is only for you, keep it in Mine instead.',
      ['Maximum item access', 'can hold this item lower than the room, and never higher.'],
      ({ where }) =>
        where === 'mine'
          ? 'Counting it in daily totals shares a number. The title and the words stay with you.'
          : '',
    ],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'Only you, until both steps are done.'
        : where === 'circle'
          ? `People in ${name} with access to this room.`
          : `${name}, and the people they chose.`,
  },
  totals: {
    what: 'A day as a number, such as “3 of 5 done”. People with Totals only see that, and nothing of what it counts.',
    why: 'So someone can know that it is going well without reading along.',
    well: [
      ({ where }) =>
        where === 'mine'
          ? 'Only items you mark for totals are counted.'
          : 'In a circle every item is counted.',
      'The number is kept apart from the records, so there is nothing behind it to open.',
    ],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'People you gave Totals only or more in this room.'
        : where === 'circle'
          ? `People in ${name} with Totals only or more in this room.`
          : `${name} chose what is counted here.`,
  },
} satisfies Guide;
