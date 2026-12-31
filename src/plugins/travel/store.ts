import { emitCoreEvent } from '@core/automations/engine';
import { entryId, revise } from '@core/data/documents';
import { useItems } from '@core/data/items';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  asPack,
  bookingsOf,
  firstTrip,
  mostPacks,
  type Pack,
  type Phase,
  packingOf,
  packsOf,
  type Row,
  type Stage,
  stageOf,
  type Trip,
  turned,
  unnamed,
} from './engine';

const plugin = 'travel';

/** The time, looked at twice a minute and whenever the screen comes back. */
export function useNow() {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    const look = () => set(new Date());
    const timer = window.setInterval(look, 30_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return now;
}
const listen = (changed: () => void) => {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
};
export const useOnline = () => useSyncExternalStore(listen, () => navigator.onLine);

export function useTravel() {
  const model = useItems<Trip>(plugin);
  const now = useNow();
  const home = model.profile.timezone;
  const { settings } = model.context(plugin);
  const trips = [...model.items].sort((a, b) =>
    a.payload.startDate.localeCompare(b.payload.startDate),
  );
  const stage = (row: Row): Stage => stageOf(row.payload, home, now);
  const on = (key: string) => featureEnabled(settings, key);

  /** Changes some fields of the newest copy and keeps the stage right for older apps. */
  function change(
    row: Row,
    make: Partial<Trip> | ((t: Trip) => Partial<Trip>),
    say?: string,
  ): boolean {
    const item = model.items.find((i) => i.id === row.id) ?? row;
    const { payload } = item;
    const t = { ...payload, packing: packingOf(payload), bookings: bookingsOf(payload) };
    const patch = typeof make === 'function' ? make(t) : make;
    const { phase } = stageOf({ ...t, ...patch }, home);
    return !!model.update({ ...item, payload: t }, { ...patch, phase }, say);
  }
  function announce({ id, payload }: Row, phase: Phase) {
    emitCoreEvent({
      event: 'trip.phase_changed',
      pluginId: plugin,
      itemId: id,
      root: model.space.root,
      data: { phase, title: payload.title },
    });
  }
  /** Someone says where the trip stands. Without a phase its days decide again. */
  function stand(row: Row, phase?: Phase) {
    const before = stage(row).phase;
    const patch: Partial<Trip> = phase ? { phase, phaseSet: true } : { phaseSet: undefined };
    const after = stageOf({ ...row.payload, ...patch }, home).phase;
    if (change(row, patch) && after !== before) {
      remember({ [row.id]: after });
      announce(row, after);
    }
  }

  const packs = packsOf(settings);
  const { pushToast } = useShellStore.getState();
  /** Own packing lists belong to the person, also while they look at a circle. */
  function keepPack(pack: Omit<Pack, 'id'> & { id?: string }) {
    const old = packs.find((p) => p.id === pack.id);
    if (!old && packs.length >= mostPacks) {
      pushToast({
        message: `You keep ${mostPacks} lists already. Please remove one first.`,
        tone: 'warning',
      });
      return false;
    }
    const next: Pack = { ...pack, id: old?.id ?? entryId(), things: asPack(pack.things as never) };
    write(old ? packs.map((p) => (p === old ? next : p)) : [...packs, next]);
    pushToast({ message: `“${next.name}” is kept for next time` });
    return true;
  }
  function dropPack(pack: Pack) {
    write(packs.filter((p) => p !== pack));
    pushToast({
      message: `“${pack.name}” removed`,
      undoLabel: 'Undo',
      onUndo: () => write(packs),
    });
  }
  function write(next: Pack[]) {
    void model.updateModuleSettings?.(plugin, { ...settings, packs: next });
  }
  const nameOf = (who?: string) =>
    who === model.uid ? 'You' : (model.people.find((p) => p.uid === who)?.label ?? 'Someone');
  return {
    ...model,
    now,
    home,
    trips,
    stage,
    first: firstTrip(trips, stage),
    on,
    change,
    announce,
    stand,
    packs,
    keepPack,
    dropPack,
    nameOf,
  };
}
export type Travel = ReturnType<typeof useTravel>;

// ---- What happened by itself ----

const slot = 'trifena.travel.stages';
function remembered(): Record<string, Phase> {
  try {
    return JSON.parse(localStorage.getItem(slot) ?? '{}') as Record<string, Phase>;
  } catch {
    return {};
  }
}
function remember(more: Record<string, Phase>) {
  try {
    const all = Object.entries({ ...remembered(), ...more }).slice(-40);
    localStorage.setItem(slot, JSON.stringify(Object.fromEntries(all)));
  } catch {
    // Without storage the suggestion itself remembers that it was made.
  }
}
/**
 * Says once on this device that a trip began or ended. Automations then offer a break for habits and
 * the travel Scene. Nothing is written, and a trip in somebody else's own space is none of ours.
 */
export function useDepartures({ mine, space, trips, stage, announce }: Travel) {
  const moved = mine || space.circle ? trips.filter((r) => stage(r).phase !== r.payload.phase) : [];
  const key = moved.map((r) => `${r.id} ${stage(r).phase}`).join();
  useEffect(() => {
    if (!key) return;
    // The shell listens once everything is drawn.
    const timer = window.setTimeout(() => {
      const seen = remembered();
      for (const row of moved) {
        const phase = turned(row.payload, stage(row), seen[row.id]);
        if (!phase) continue;
        remember({ [row.id]: phase });
        announce(row, phase);
      }
    });
    return () => window.clearTimeout(timer);
  }, [key]);
}
/**
 * Lists from before their entries could be told apart get that now, once, when somebody opens the
 * trip. From then on two people can tick at the same time. The day of the last real change stays.
 */
export function useNames(model: Travel, row?: Row) {
  const wanted = !!row && unnamed(row.payload) && model.canEdit(row) && navigator.onLine;
  useEffect(() => {
    if (!row || !wanted) return;
    const { payload, updatedAt } = row;
    const next = { ...payload, packing: packingOf(payload), bookings: bookingsOf(payload) };
    void model.save({ ...revise(row, { payload: next }), updatedAt }, true);
  }, [wanted, row?.id]);
}
