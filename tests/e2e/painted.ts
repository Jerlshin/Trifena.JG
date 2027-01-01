import type { Page } from '@playwright/test';

/**
 * Axe reads colours from the stylesheet and gives up where a picture shows through. This reads the
 * picture: every word in the window against the pixels it stands on, with the words taken away.
 * Returns what falls below WCAG AA (4.5, or 3 for large type).
 */
export async function faint(page: Page) {
  const words = await page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!pen) throw Error('No canvas');
    const known = new Map<string, number[]>();
    const rgba = (colour: string) => {
      let found = known.get(colour);
      if (!found) {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 1, 1);
        found = [...pen.getImageData(0, 0, 1, 1).data];
        known.set(colour, found);
      }
      return found;
    };
    const found: { text: string; ink: number[]; least: number; box: number[] }[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const text = node.textContent?.trim();
      const e = node.parentElement;
      if (!text || !e || e.closest('.sr-only, [inert], script, style, option, :disabled')) continue;
      const style = getComputedStyle(e);
      // Also leaves out what a closed disclosure holds.
      if (style.visibility !== 'visible' || !e.checkVisibility()) continue;
      let seen = 1;
      for (let at: Element | null = e; at; at = at.parentElement)
        seen *= Number(getComputedStyle(at).opacity);
      if (seen < 0.1) continue;
      const svg = e instanceof SVGElement;
      const [r = 0, g = 0, b = 0, a = 255] = rgba(svg ? style.fill : style.color);
      const size = Number.parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const q of range.getClientRects()) {
        const box = [
          Math.max(0, Math.ceil(q.left)),
          Math.max(0, Math.ceil(q.top)),
          Math.min(innerWidth, Math.floor(q.right)),
          Math.min(innerHeight, Math.floor(q.bottom)),
        ] as const;
        if (box[2] - box[0] < 3 || box[3] - box[1] < 6) continue;
        // Cut off by the edge of the window, or covered by a bar or a sheet: it can be scrolled free.
        if (q.left < 0 || q.right > innerWidth || q.bottom > innerHeight || q.top < 0) continue;
        const free = [box[0] + 1, (box[0] + box[2]) / 2, box[2] - 1].every((x) =>
          [box[1] + 1, box[3] - 1].every((y) => {
            const top = document.elementFromPoint(x, y);
            return top && (top.contains(e) || e.contains(top));
          }),
        );
        if (!free) continue;
        found.push({
          text: text.slice(0, 50),
          ink: [r, g, b, (a / 255) * seen],
          least: large ? 3 : 4.5,
          box: [...box],
        });
      }
    }
    return found;
  });
  const bare = await page.addStyleTag({
    content:
      '*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important;transition:none!important}svg text{fill:transparent!important}',
  });
  const picture = (await page.screenshot({ animations: 'disabled' })).toString('base64');
  await bare.evaluate((e) => (e as Element).remove());
  return page.evaluate(
    async ([data, words]) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const scale = image.width / innerWidth;
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d', {
        willReadFrequently: true,
      });
      if (!pen) throw Error('No canvas');
      pen.drawImage(image, 0, 0);
      const line = (v: number) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const light = (r: number, g: number, b: number) =>
        0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b);
      const failed: string[] = [];
      for (const { text, ink, least, box } of words) {
        const [x = 0, y = 0, right = 0, bottom = 0] = box.map((v) => Math.round(v * scale));
        const { data: px } = pen.getImageData(x, y, right - x, bottom - y);
        const [r = 0, g = 0, b = 0, a = 1] = ink;
        const ratios: number[] = [];
        for (let i = 0; i < px.length; i += 12) {
          const [pr = 0, pg = 0, pb = 0] = [px[i], px[i + 1], px[i + 2]];
          const one = light(r * a + pr * (1 - a), g * a + pg * (1 - a), b * a + pb * (1 - a));
          const two = light(pr, pg, pb);
          ratios.push((Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05));
        }
        ratios.sort((m, n) => m - n);
        // One grain of the paper or the edge of a line is no background.
        const ratio = ratios[Math.floor(ratios.length * 0.06)] ?? 21;
        if (ratio < least) failed.push(`${ratio.toFixed(2)} < ${least} “${text}” at ${box}`);
      }
      return failed;
    },
    [picture, words] as const,
  );
}
