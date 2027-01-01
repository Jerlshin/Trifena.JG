import { readBoot } from '@core/data/boot';
import { whenIdle } from '@core/ui/idle';

const minute = 60_000;
/** Something that a reload would take away or interrupt. */
const busy =
  '[role=dialog], dialog[open], .dock .drafts, [data-settled=false], :is(input, textarea, select, [contenteditable=true]):focus';

/** Whether an open page may move to the newer release now. */
export function mayRenew(
  {
    newer,
    touched,
    opened,
    away,
  }: {
    /** A newer release is on this device and ready. */
    newer: boolean;
    /** Someone has used this page. */
    touched: boolean;
    /** Milliseconds since it was opened. */
    opened: number;
    /** Milliseconds it was out of sight just before this moment. */
    away: number;
  },
  page: ParentNode = document,
) {
  if (!newer || page.querySelector(busy)) return false;
  // Just opened and not touched yet: a page that draws itself once more is hardly seen.
  if (!touched && opened < 20_000) return true;
  // Coming back after a while. Not without an account: the Google window hides the page as well.
  return away >= minute && !!readBoot();
}

/**
 * Registers the worker and keeps long-lived pages current. An installed app on a phone can stay open
 * for days without one visit, and only a visit looks for a newer release.
 */
export function keepCurrent() {
  const worker = navigator.serviceWorker;
  if (!worker || import.meta.env.DEV) return;
  let registration: ServiceWorkerRegistration | undefined;
  // The first worker of a device also takes control of the page. That is not an update.
  let inCharge = !!worker.controller;
  let newer = false;
  let touched = false;
  let hidden = 0;
  let looked = Date.now();
  const renew = (away = 0) => {
    if (mayRenew({ newer, touched, opened: performance.now(), away })) location.reload();
  };
  const touch = () => {
    touched = true;
  };
  for (const act of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
    addEventListener(act, touch, { once: true, capture: true, passive: true });
  worker.addEventListener('controllerchange', () => {
    newer = inCharge;
    inCharge = true;
    renew();
  });
  document.addEventListener('visibilitychange', () => {
    if (Date.now() - looked > 20 * minute && navigator.onLine) {
      looked = Date.now();
      void registration?.update().catch(() => {});
    }
    if (document.visibilityState === 'hidden') hidden = Date.now();
    else if (hidden) renew(Date.now() - hidden);
  });
  const register = () =>
    whenIdle(async () => {
      registration = await worker
        .register('/sw.js', { updateViaCache: 'none' })
        .catch(() => undefined);
    });
  // What the first screen needs comes before everything the worker keeps for later.
  if (document.readyState === 'complete') register();
  else addEventListener('load', register, { once: true });
}
