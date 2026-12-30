import { readBoot } from '@core/data/boot';
import { applyThemeTokens } from './useTheme';

/** Someone who chose the dark should never be met by a white flash. */
export function applyRememberedTheme() {
  const data = readBoot()?.data;
  const prefs = data?.preferences;
  if (!prefs) return;
  const scene = prefs.scenes?.find((s) => s.id === prefs.activeSceneId);
  applyThemeTokens(
    prefs.themeMode,
    scene?.accent ?? prefs.accent,
    prefs.surfaceStyle,
    scene?.density ?? prefs.density,
    prefs.fontScale,
    prefs.serifHeadings,
    prefs,
    data?.profile.timezone,
  );
}
