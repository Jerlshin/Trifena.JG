import type { AuthUser, WorkspaceData } from './types';

/**
 * Who was here last and how their workspace was arranged: names, theme, modules and layout. Read
 * before the first frame, so a returning person sees their own place while everything else loads.
 * Records are kept elsewhere, and signing out removes both.
 */
export interface Boot {
  user: AuthUser;
  data: WorkspaceData;
}
const slot = 'trifena.boot.v1';

export function readBoot(): Boot | null {
  try {
    const boot = JSON.parse(localStorage.getItem(slot) ?? 'null') as Boot | null;
    const whole =
      boot?.user.uid &&
      // Someone still in the introduction may have finished it elsewhere. Only the server knows.
      boot.data.profile.onboardingCompleted &&
      boot.data.profile.uid === boot.user.uid &&
      Array.isArray(boot.data.preferences.bentoLayouts.desktop) &&
      Array.isArray(boot.data.moduleConfigs);
    return whole ? boot : null;
  } catch {
    return null;
  }
}
export function keepBoot({ user, data }: Boot) {
  try {
    // The address is not needed to draw a workspace, and the real account brings it back.
    const profile = { ...data.profile, email: null, photoUrl: null };
    localStorage.setItem(
      slot,
      JSON.stringify({
        user: { ...user, email: null, photoUrl: null },
        data: { ...data, profile },
      }),
    );
  } catch {
    forgetBoot();
  }
}
export function forgetBoot() {
  try {
    localStorage.removeItem(slot);
  } catch {
    // Without storage there was nothing to forget.
  }
}

const empty = 'trifena.nobody';
/**
 * Whether the welcome page can open before Firebase has loaded: it said last time that nobody is
 * signed in, or this browser has never seen Trifena. Anyone else waits for the answer, so that no
 * one is greeted as a stranger for a moment.
 */
export function nobodyHere() {
  try {
    return localStorage.getItem(empty) === '1' || localStorage.length === 0;
  } catch {
    return false;
  }
}
export function noteNobody(nobody: boolean) {
  try {
    if (nobody) localStorage.setItem(empty, '1');
    else localStorage.removeItem(empty);
  } catch {
    // Then the next visit waits for Firebase, as it always did.
  }
}
