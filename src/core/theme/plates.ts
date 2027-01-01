import { useEffect } from 'react';
import type { ArtStyle, Light, World } from './useTheme';

const hours: readonly Light[] = ['morning', 'golden', 'evening', 'night'];

/** The print of one place at one hour. The stylesheet names the same files, upright on a phone. */
export function plateOf(style: ArtStyle, world: World, light: Light) {
  const phone = matchMedia('(max-width: 767px)').matches;
  return paint(style, `${world}-${light}${phone ? '-phone' : ''}`);
}

/** Where a horizon of each style lies. */
export function paint(style: ArtStyle, name: string) {
  // The number changes with the picture, so the worker never answers with the one before.
  if (style === 'painting' && /^letter-[a-z]+(-phone)?$/.test(name))
    return `/art/${style}/${name}.webp?v=2`;
  if (style !== 'artistic') return `/art/${style}/${name}.webp`;
  return `/art/${name}.webp?v=${name.endsWith('-bank') ? 4 : 3}`;
}

/** Resolves once the print can be painted. A slow line never holds the picture back for long. */
export function unroll(style: ArtStyle, world: World, light: Light, patience = 700) {
  const print = new Image();
  print.src = plateOf(style, world, light);
  const limit = new Promise<void>((resolve) => setTimeout(resolve, patience));
  return Promise.race([print.decode().catch(() => {}), limit]);
}

/**
 * When nothing else is waiting, the worker keeps the prints of the chosen place, so the light can
 * change without a connection. Prints of other places and styles are never asked for.
 */
export function useKeptPrints(style: ArtStyle, world: World | undefined, only?: Light) {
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
        await fetch(plateOf(style, world, light), { priority: 'low' }).catch(() => {});
      }
    }, 5_000);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [style, world, only]);
}
