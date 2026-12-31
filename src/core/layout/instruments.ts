import { createContext, useContext, useLayoutEffect } from 'react';

export type Verb = readonly [label: string, perform: () => void];
export type Verbs = readonly (Verb | false | undefined | null)[];
export type Daylight = { day: string; progress: number; grace?: boolean };
export interface Instruments {
  register: (items: Verbs) => () => void;
  light: (room: string, value: Daylight) => void;
}
export const InstrumentsContext = createContext<Instruments | null>(null);

/** Each loaded room lends the dial only the commands this viewer may use right now. */
export function useRoomVerbs(verbs: Verbs) {
  const shell = useContext(InstrumentsContext);
  useLayoutEffect(() => shell?.register(verbs), [shell, verbs]);
}
export function turns<T extends string>(values: readonly T[], set: (v: T) => void): Verb[] {
  return values.map((v) => [v, () => set(v)]);
}

/** Only a local-day signal travels out of a room. No record, title or value is retained. */
export function useDaylightSignal(room: string, day: string, progress: number, grace = false) {
  const shell = useContext(InstrumentsContext);
  useLayoutEffect(() => {
    shell?.light(room, { day, progress, grace });
  }, [shell, room, day, progress, grace]);
}
