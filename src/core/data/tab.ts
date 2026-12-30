/**
 * Which tab this is. Each one holds a named lock while it is open, so what a closed tab left behind
 * can be told apart from what an open one is still working on.
 */
const lockName = (id: string) => `trifena.tab.${id}`;
let tab = '';
function remember(id: string) {
  tab = id;
  sessionStorage.setItem('trifena.tab', id);
}
export function tabId() {
  if (!tab) remember(sessionStorage.getItem('trifena.tab') ?? crypto.randomUUID());
  return tab;
}
function hold(id: string) {
  return new Promise<boolean>((resolve) => {
    void navigator.locks.request(lockName(id), { ifAvailable: true }, (lock) => {
      resolve(!!lock);
      return lock ? new Promise<void>(() => {}) : undefined;
    });
  });
}
let claim: Promise<void> | undefined;
/** A duplicated tab inherits session storage, so it must pick a fresh identity before writing. */
export function claimTab() {
  claim ??= (async () => {
    if (!navigator.locks) return;
    while (!(await hold(tabId()))) remember(crypto.randomUUID());
  })();
  return claim;
}
/** The tabs that are alive right now. */
export async function openTabs() {
  const locks = (await navigator.locks?.query())?.held ?? [];
  const start = lockName('');
  return new Set(
    locks.flatMap((l) => (l.name?.startsWith(start) ? [l.name.slice(start.length)] : [])),
  );
}
