import type { UserPreferences, UserProfile } from '@shared/schemas/base';

const store = 'trifena.backup.later';
const day = 86_400_000;
/** Quiet by design: at most one line on the dashboard, and "later" means a week. */
export function backupDue(
  preferences: UserPreferences,
  profile: UserProfile,
  now = Date.now(),
): number | null {
  const every = preferences.backupReminderDays;
  if (!every || Number(localStorage.getItem(store) ?? 0) > now) return null;
  const since = Date.parse(preferences.lastBackupExportedAt ?? profile.createdAt);
  const days = Math.floor((now - since) / day);
  return days >= every ? days : null;
}
export function remindLater(now = Date.now()) {
  localStorage.setItem(store, String(now + 7 * day));
}
