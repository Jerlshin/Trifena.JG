/**
 * Signing in leads Home, from wherever it began. A chapter of the welcome page, a module someone was
 * in before the session ended or an old address is not where a person expects to arrive.
 */
const slot = 'trifena.arriving';

/** Before the whole page leaves for Google. It comes back as a new one that remembers nothing. */
export function awaitReturn() {
  try {
    sessionStorage.setItem(slot, '1');
  } catch {
    // Then the return looks like any other visit, and still ends signed in.
  }
}
/** Whether this page is the way back from Google. True once. */
export function returned() {
  try {
    const back = sessionStorage.getItem(slot) === '1';
    sessionStorage.removeItem(slot);
    return back;
  } catch {
    return false;
  }
}
/** Undefined when the address carries something that was sent here: an invitation or shared words. */
export function arrivalAt({ pathname, hash }: { pathname: string; hash: string }) {
  return hash.startsWith('#invite=') || pathname === '/capture' ? undefined : '/';
}
