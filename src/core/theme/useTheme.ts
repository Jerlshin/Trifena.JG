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
): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(themeMode);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.accent = accent;

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', resolved === 'dark' ? '#141311' : '#F7F5F0');
  }
}

export function useThemeSync(
  themeMode: UserPreferences['themeMode'],
  accent: UserPreferences['accent'],
): void {
  useEffect(() => {
    applyThemeTokens(themeMode, accent);
    if (themeMode !== 'system' || typeof window === 'undefined') return;

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeTokens('system', accent);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [themeMode, accent]);
}
