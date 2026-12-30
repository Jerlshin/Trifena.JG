import type { UserPreferences } from '@shared/schemas/base';
import { useEffect } from 'react';

function resolveTheme(mode: UserPreferences['themeMode']): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function applyThemeTokens(
  themeMode: UserPreferences['themeMode'],
  accent: UserPreferences['accent'],
  surfaceStyle: UserPreferences['surfaceStyle'] = 'linen',
  density: UserPreferences['density'] = 'balanced',
  fontScale = 100,
  serifHeadings = true,
): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(themeMode);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.accent = accent;
  root.dataset.surface = surfaceStyle;
  root.dataset.density = density;
  root.dataset.serif = String(serifHeadings);
  root.style.fontSize = fontScale === 100 ? '' : `${fontScale}%`;

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute(
      'content',
      resolved === 'dark'
        ? surfaceStyle === 'studio'
          ? '#0C0E14'
          : '#141311'
        : surfaceStyle === 'studio'
          ? '#F4F6FA'
          : '#F7F5F0',
    );
  }
}

export function useThemeSync(
  themeMode: UserPreferences['themeMode'],
  accent: UserPreferences['accent'],
  surfaceStyle: UserPreferences['surfaceStyle'] = 'linen',
  density: UserPreferences['density'] = 'balanced',
  fontScale = 100,
  serifHeadings = true,
): void {
  useEffect(() => {
    applyThemeTokens(themeMode, accent, surfaceStyle, density, fontScale, serifHeadings);
    if (themeMode !== 'system' || typeof window === 'undefined') return;

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () =>
      applyThemeTokens('system', accent, surfaceStyle, density, fontScale, serifHeadings);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [themeMode, accent, surfaceStyle, density, fontScale, serifHeadings]);
}
