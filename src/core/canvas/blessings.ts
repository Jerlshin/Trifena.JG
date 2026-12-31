import { daylight } from '@core/theme/useTheme';

export type Light = ReturnType<typeof daylight>;
export const lightNames: Record<Light, string> = {
  morning: 'Morning',
  golden: 'Golden hour',
  evening: 'Evening',
  night: 'Night',
};
/** Written for Trifena. They ask for nothing, promise nothing and belong to no tradition. */
const blessings: Record<Light, readonly string[]> = {
  morning: [
    'Go gently into this day. There is room in it for you.',
    'May what you water today grow while you are busy with other things.',
    'There is light enough for the next step, and the next step is enough.',
    'Begin small. The river did.',
    'May your hands be busy with good things, and your heart be light.',
    'Let the first hour be quiet, and let the quiet stay near you.',
    'Whatever yesterday left undone, the morning has forgiven it.',
  ],
  golden: [
    'The day has come this far with you. Let the rest of it be light.',
    'What was done with love today is already enough.',
    'Look up for a moment. The light is doing its best work.',
    'May the last of the sun find you beside someone you love.',
    'Slow down with the light. Nothing good is running away.',
  ],
  evening: [
    'Set down what is not yours to carry through the night.',
    'The lamps are lit. Nothing more has to be proved today.',
    'May those you love be near tonight, even the ones far away.',
    'Give thanks for one small thing, and let it be enough.',
    'Let the day fold itself up. You have done your part in it.',
  ],
  night: [
    'Rest now. The morning knows its own way here.',
    'May sleep come in like the tide, and leave you new.',
    'Let the dark be soft around you, and the house be still.',
    'Even the river is quieter at this hour.',
    'What you could not finish will keep until there is light.',
  ],
};
/** The light where this person is. The picture may show another one, if they chose it. */
export const lightNow = (zone: string, now = new Date()) => daylight('auto', false, zone, now);

/** One for each day, the same on every device, and never the same two days running. */
export function blessingFor(day: string, light: Light): string {
  const lines = blessings[light];
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return lines[((n % lines.length) + lines.length) % lines.length] ?? '';
}
