import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { worlds } from '../../src/core/theme/useTheme';
import { accents } from '../../src/design-system/tokens';

const source = readFileSync('src/design-system/tokens.css', 'utf8');
function luminance(hex: string) {
  if (!/^#[\da-f]{6}$/i.test(hex)) throw new Error(`Expected a solid sRGB colour, got ${hex}`);
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

describe('Semantic palette contrast', () => {
  for (const mode of ['light', 'dark']) {
    for (const [world] of worlds) {
      for (const [surface, accent] of ['linen', 'studio'].flatMap((s) =>
        accents.map((a) => [s, a] as const),
      )) {
        it(`${mode} · ${world} · ${surface} · ${accent}`, () => {
          const colors = new Map<string, number>();
          for (const block of source.matchAll(
            /:root((?:\[data-[^\]]+\]|:where\(\[data-[^\]]+\]\))*)\s*\{([^}]+)\}/g,
          )) {
            const selector = block[1] ?? '';
            if (selector && !selector.includes(`[data-theme="${mode}"]`)) continue;
            if (selector.includes('data-world') && !selector.includes(`[data-world="${world}"]`))
              continue;
            if (selector.includes('data-accent') && !selector.includes(`[data-accent="${accent}"]`))
              continue;
            if (
              selector.includes('data-surface') &&
              !selector.includes(`[data-surface="${surface}"]`)
            )
              continue;
            for (const [, key, hex] of (block[2] ?? '').matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi))
              if (key && hex) colors.set(key, luminance(hex));
          }
          function contrast(a: string, b: string, minimum = 4.5) {
            const x = colors.get(a) ?? Number.NaN;
            const y = colors.get(b) ?? Number.NaN;
            expect(
              (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05),
              `${a} against ${b}`,
            ).toBeGreaterThanOrEqual(minimum);
          }
          for (const bg of ['bg-canvas', 'bg-surface', 'bg-surface-subtle']) {
            contrast('text-primary', bg, 7);
            for (const ink of ['text-secondary', 'text-muted', 'accent']) contrast(ink, bg);
          }
          for (const bg of ['bg-canvas', 'bg-surface']) contrast('warm-ink', bg);
          for (const key of ['positive', 'warning', 'danger', 'shared'])
            contrast(`status-${key}`, `status-${key}-bg`);
          for (const key of ['accent', 'accent-hover']) contrast('text-on-accent', key);
          contrast('accent', 'accent-soft');
          contrast('partner', 'partner-bg');
          for (const slot of [1, 2, 3, 4]) contrast(`series-${slot}`, 'bg-surface', 3);
        });
      }
    }
  }
});
