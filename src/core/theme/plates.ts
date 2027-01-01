import { useEffect } from 'react';
import type { Light, World } from './useTheme';

const hours: readonly Light[] = ['morning', 'golden', 'evening', 'night'];

/** The print of one place at one hour. The stylesheet names the same files, upright on a phone. */
export function plateOf(world: World, light: Light) {
  const phone = matchMedia('(max-width: 767px)').matches;
  return `/art/${world}-${light}${phone ? '-phone' : ''}.webp${world === 'letter' ? '?v=2' : ''}`;
}

/** Resolves once the print can be painted. A slow line never holds the picture back for long. */
export function unroll(world: World, light: Light) {
  const print = new Image();
  print.src = plateOf(world, light);
  const limit = new Promise<void>((resolve) => setTimeout(resolve, 700));
  return Promise.race([print.decode().catch(() => {}), limit]);
}

/**
 * When nothing else is waiting, the worker keeps the prints of the chosen place, so the light can
 * change without a connection. Prints of other places are never asked for.
 */
export function useKeptPrints(world: World | undefined, only?: Light) {
  useEffect(() => {
    if (!world) return;
    const worker = navigator.serviceWorker;
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!worker || saving || !navigator.onLine) return;
    const wanted: readonly Light[] = only ? [only] : hours;
    let left = false;
    const timer = setTimeout(async () => {
      await worker.ready;
      // Without a worker in charge the answer would not be kept, and the next visit tries again.
      if (!worker.controller) return;
      // The store of an earlier release. Its two prints have been drawn anew.
      void caches.delete('coast-v1');
      for (const light of wanted) {
        if (left) return;
        await fetch(plateOf(world, light), { priority: 'low' }).catch(() => {});
      }
    }, 5_000);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [world, only]);
}
