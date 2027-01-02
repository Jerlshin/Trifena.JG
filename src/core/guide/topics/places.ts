import type { Guide } from '@core/plugins/types';

/** The places that gather from several rooms. */
export const river = {
  room: {
    what: 'The River brings your days together. What each room noted or planned stands on its day, in one line of time.',
    why: 'A day is easier to remember whole than in parts.',
    well: [
      ['Stream', 'runs through the days and also shows what is ahead.'],
      ['Story Mode', 'sets the days that have passed like a chapter, ready to print.'],
      'Filter by room, by Life Area or by a tag to follow one thread.',
    ],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'Only you. It gathers on this device and keeps nothing of its own.'
        : where === 'circle'
          ? `It shows what ${name} keeps together, as far as your access goes. Nothing from Mine flows in.`
          : `It shows only what ${name} shares with you.`,
  },
} satisfies Guide;
export const rituals = {
  room: {
    what: ({ where }) =>
      where === 'circle'
        ? 'Three things to do together that need no planning: a jar of thanks, a monthly check-in, and a chapter of your days.'
        : 'Rituals belong to a circle. Enter one, or start one in Connections, and they open there.',
    why: 'Being close is mostly small things, repeated.',
    well: [
      'Choose one to begin with. A note in the jar takes a minute.',
      'Nobody is reminded and nobody is counted.',
    ],
    seen: ({ where, name }) =>
      where === 'circle' ? `The people in ${name}, and nobody outside it.` : '',
  },
  jar: {
    what: 'Write down one thing you appreciated and seal it until a day you choose. Then it opens for everyone in the circle.',
    well: [
      'Small and exact is best: what they did, and when.',
      'A sealed note cannot be changed or taken back, so read it once more before you drop it in.',
      'New Year’s Eve or a birthday is a good day to open many at once.',
    ],
    seen: ({ name }) =>
      `Until its day, people in ${name} see only who sealed a note and when it opens. The server gives the words to nobody else before then.`,
  },
  state: {
    what: 'Three questions, once a month. Everyone answers alone, and answers open only to those who have written their own.',
    why: 'Nobody has to go first, and nobody writes what the other wants to hear.',
    well: [
      'Write before you talk. The conversation is better for it.',
      'One honest line is enough. You can leave a question out.',
    ],
    seen: ({ name }) =>
      `People in ${name} who have answered this month. Until someone has written, the server keeps yours from them.`,
  },
  chapter: {
    what: 'The last thirty days you shared in this circle, set as one chapter that you can read or print.',
    well: [
      'It writes itself from what the circle noted. There is nothing to fill in.',
      'Print it once a season and you have a small book after a few years.',
    ],
    seen: ({ name }) => `Everyone in ${name}. It holds nothing from anyone’s own space.`,
  },
} satisfies Guide;
export const forge = {
  room: {
    what: 'Here you make a module of your own, for what no other room covers: sourdough, allergies, guitar practice.',
    why: 'It is a full member of the house, with a page, a widget and a place in The River, Insights, Goals and your backups.',
    well: [
      'Begin with a blueprint if one comes close.',
      'Two or three fields are enough. The fewer there are, the longer you will keep it up.',
      'Removing a module hides its entries and does not erase them. Make a backup before you do.',
    ],
    seen: 'You, to begin with. When you build a module you decide whether it may ever be used in a circle.',
  },
  build: {
    what: 'A field is one thing you note each time: a number, a choice, an amount, a line of text. Try them in the sample beside the form before you build.',
    well: [
      ['A log by day', 'suits what happens again and again.'],
      ['A collection by name', 'suits things you gather, such as wines or plants.'],
      'Put the number you care about most first. The widget draws that one.',
      'The fields stay as you build them. To change them, remove the module and build it again under the same name. Its entries come back.',
    ],
    seen: '“Only me, always” can never be shared. “Me, and circles I choose” lets a circle keep entries of its own.',
  },
  module: {
    what: 'A room you made yourself. Each entry has the fields you chose, and the picture beside them grows with every one.',
    well: [
      'Its first number can feed a goal, and Insights can compare it with your other rooms.',
      'You can take it down in the Forge. Its entries stay stored.',
    ],
  },
} satisfies Guide;
export const rooms = {
  manage: {
    what: 'Turn on the rooms you want and leave the others off. A room that is off shows nothing and loads nothing.',
    why: 'An app with everything in it is nobody’s home.',
    well: [
      'Nothing is deleted. Turn a room on again and it is as you left it.',
      'Three or four rooms are plenty for the first weeks.',
      ['Pins', 'put two rooms beside Home in the dock.'],
      'Some rooms have parts of their own to switch off. Look behind the small menu in each row.',
    ],
    seen: ({ where, name }) =>
      where === 'circle'
        ? `These are the rooms of ${name}. Your own space has its own choice.`
        : 'This is your choice alone. A circle has its own.',
  },
} satisfies Guide;
