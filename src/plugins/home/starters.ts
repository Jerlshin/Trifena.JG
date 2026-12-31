import type { Rhythm } from './rhythm';

export interface Idea extends Pick<Rhythm, 'every' | 'months'> {
  title: string;
  room: string;
}
type Line = [room: string, title: string, rhythm: string];
const units = { d: 'day', w: 'week', m: 'month', y: 'year' } as const;
/** "2w" is every two weeks, "@4,11" is each April and November. */
function idea([room, title, rhythm]: Line): Idea {
  if (rhythm.startsWith('@'))
    return { room, title, months: rhythm.slice(1).split(',').map(Number) };
  const unit = units[rhythm.slice(-1) as keyof typeof units];
  return { room, title, every: { n: Number(rhythm.slice(0, -1)), unit } };
}

const flat: Line[] = [
  ['Kitchen', 'Descale the kettle', '2m'],
  ['Kitchen', 'Wipe out the fridge', '1m'],
  ['Kitchen', 'Clean the oven', '3m'],
  ['Kitchen', 'Clean the extractor filter', '2m'],
  ['Bathroom', 'Scrub the shower', '2w'],
  ['Bathroom', 'Clear the drains', '3m'],
  ['Bathroom', 'Clean the washing machine filter', '3m'],
  ['Bedroom', 'Change the sheets', '2w'],
  ['Bedroom', 'Turn the mattress', '6m'],
  ['Living room', 'Water the plants', '1w'],
  ['Living room', 'Wash the windows', '3m'],
  ['Hallway', 'Test the smoke alarms', '6m'],
];
const house: Line[] = [
  ['Boiler room', 'Have the boiler serviced', '1y'],
  ['Boiler room', 'Bleed the radiators', '@10'],
  ['Roof', 'Clear the gutters', '@4,11'],
  ['Roof', 'Look over the roof tiles', '@3'],
  ['Roof', 'Have the chimney swept', '@9'],
  ['Cellar', 'Look for damp in the cellar', '6m'],
  ['Cellar', 'Know where the main water tap is, and turn it once', '1y'],
  ['Outside', 'Check the window seals', '@10'],
  ['Outside', 'Oil the hinges and locks', '1y'],
  ['Hallway', 'Test the smoke alarms', '6m'],
  ['Hallway', 'Trip the safety switch once', '6m'],
];
const garden: Line[] = [
  ['Garden', 'Mow the lawn', '2w'],
  ['Garden', 'Turn the compost', '1m'],
  ['Garden', 'Feed the lawn', '@4'],
  ['Garden', 'Prune the fruit trees', '@2'],
  ['Garden', 'Trim the hedge', '@6,9'],
  ['Garden', 'Drain the outside tap', '@11'],
  ['Shed', 'Sharpen and oil the tools', '@3'],
  ['Shed', 'Rinse out the rain barrel', '@3'],
];
const car: Line[] = [
  ['Car', 'Check the tyre pressure', '1m'],
  ['Car', 'Check the oil', '2m'],
  ['Car', 'Top up the screen wash', '2m'],
  ['Car', 'Wash the car', '1m'],
  ['Car', 'Put on the winter tyres', '@10'],
  ['Car', 'Put on the summer tyres', '@4'],
  ['Car', 'Have the car serviced', '1y'],
  ['Car', 'Look at the date on the first aid kit', '1y'],
];
/** Suggestions to pick from. Nothing is added by itself. */
export const starters = {
  'A flat': flat.map(idea),
  'A house': house.map(idea),
  'A garden': garden.map(idea),
  'A car': car.map(idea),
};
export type StarterSet = keyof typeof starters;
