import type { Guide } from '@core/plugins/types';

/** What is set once and then left alone. */
export default {
  suggestions: {
    what: 'Small offers at the right moment, such as a check-in in the evening. Each one opens a page for you and does nothing by itself.',
    well: [
      'An offer comes once a day at most, or once for each thing it is about. It never reaches you outside Trifena.',
      'Turn off what you dismiss three times in a row. It was not for you.',
    ],
    seen: 'Only you. It runs in this browser, and nothing about it is sent anywhere.',
  },
  areas: {
    what: 'The parts of life you want to keep an eye on, such as health, home or work. Habits, goals and tasks can belong to one.',
    why: 'They let The River and Insights answer a question no single room can: where did my days go?',
    well: [
      'Four to six are easy to hold in mind.',
      'Name them the way you talk, and not the way a planner would.',
    ],
    seen: 'Only you.',
  },
  backup: {
    what: 'Your records as files you can keep. The JSON file is the one that can be brought back. The others are for reading elsewhere.',
    why: 'What you write here is yours. It should never depend on one app.',
    well: [
      'Give the file a passphrase if it leaves your device. Nobody can open it without, so write the phrase down.',
      ['Obsidian', 'gets your notes as Markdown with their links.'],
      ['Life Book', 'is a page to print.'],
      'Once a month is a good rhythm.',
    ],
    seen: 'Whoever has the file can read it, private pages and sealed letters included. Keep it somewhere safe, or encrypt it.',
  },
  restore: {
    what: 'Choose a backup file, and you first see what it would change. Nothing is saved until you say so.',
    well: [
      [
        'When a record exists in both places',
        'you decide whether yours stays, the newer one wins, or the file does.',
      ],
      'Posted money entries are only ever added. A restore never rewrites your ledger.',
      'Make a fresh backup first. Then there is always a way back.',
    ],
    seen: 'It goes into your own space. A backup never gives anyone access to a circle.',
  },
  trash: {
    what: 'What you remove waits here for at least 30 days. Bring it back, and it is where it was.',
    well: [
      'Nothing is erased by itself, also not after 30 days.',
      'Undo right after removing something is quicker than coming here.',
    ],
    seen: ({ where, name }) =>
      where === 'mine' ? 'Only you.' : `This is the Trash of ${name}, not your own.`,
  },
  ai: {
    what: 'If you have a key from an AI provider, Trifena can ask it for a short reflection on your last two weeks. It is off unless you turn it on.',
    why: 'Everything else in Trifena works without it.',
    well: [
      'You see exactly what would be sent before it goes: counts and averages.',
      'Your writing and your money amounts are never part of it.',
      ['Ollama', 'keeps the whole thing on your own computer.'],
    ],
    seen: 'The key stays in this browser and is wiped when you sign out. What you send goes to the provider you chose, under their terms.',
  },
  device: {
    what: 'Trifena keeps a copy of your records on this device, so it opens at once and works offline. Signing out sends what is waiting and then clears that copy.',
    well: [
      'On a borrowed computer, always sign out when you are done.',
      'On your own device you can stay signed in.',
    ],
    seen: 'Anyone who can unlock this device while you are signed in.',
  },
} satisfies Guide;
