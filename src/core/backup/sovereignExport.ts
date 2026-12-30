import type { BackupArchiveV4 } from '@shared/schemas/base';

/** Pure-JS CRC32 table for zero-dependency store-mode ZIP creation (Obsidian Markdown Vault export). */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = (CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Builds a valid uncompressed (STORE) ZIP archive in memory with zero third-party packages. */
export function buildZipArchive(files: Array<{ path: string; content: string }>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.path);
    const dataBytes = enc.encode(file.content);
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function safeName(raw: string): string {
  return (
    raw
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 64) || 'untitled'
  );
}

/** Converts a full Trifena archive into an Obsidian-compatible Markdown Vault with preserved [[wikilinks]]. */
export function buildMarkdownVaultFiles(
  archive: BackupArchiveV4,
): Array<{ path: string; content: string }> {
  const files: Array<{ path: string; content: string }> = [
    {
      path: 'README.md',
      content: [
        `# ${archive.data.profile.displayName} — Trifena Sovereign Life Vault`,
        '',
        `Exported: ${archive.exportedAt}`,
        `Currency: ${archive.data.profile.displayCurrency} · Timezone: ${archive.data.profile.timezone}`,
        '',
        'Every folder holds plain Markdown files with YAML frontmatter and preserved `[[wikilinks]]`.',
      ].join('\n'),
    },
  ];

  const allPlugins = {
    ...archive.data.plugins,
    ...(archive.data.customPlugins ?? {}),
  };

  for (const [pluginId, bundle] of Object.entries(allPlugins)) {
    const items = bundle.records.items ?? [];
    for (const rec of items) {
      if (rec.deletedAt) continue;
      const inner = (rec.payload?.payload as Record<string, unknown> | undefined) ?? rec.payload;
      const title = String(inner?.title ?? rec.id);
      const body = String(inner?.body ?? inner?.text ?? inner?.line ?? '');
      const tags = Array.isArray(inner?.tags) ? (inner.tags as string[]) : [];
      const yaml = [
        '---',
        `id: ${rec.id}`,
        `module: ${pluginId}`,
        `updated: ${rec.updatedAt}`,
        ...(tags.length ? [`tags: [${tags.map((t) => JSON.stringify(t)).join(', ')}]`] : []),
        '---',
        '',
        `# ${title}`,
        '',
        body,
      ].join('\n');
      files.push({
        path: `${pluginId}/${safeName(title)}-${rec.id.slice(0, 6)}.md`,
        content: yaml,
      });
    }
  }
  return files;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Generates a 2050-proof standalone printable HTML editorial Life Book (works with Browser Print → PDF). */
export function buildPrintableLifeBookHtml(archive: BackupArchiveV4): string {
  const sections: string[] = [];
  const allPlugins = { ...archive.data.plugins, ...(archive.data.customPlugins ?? {}) };

  for (const [pluginId, bundle] of Object.entries(allPlugins)) {
    const items = (bundle.records.items ?? []).filter((r) => !r.deletedAt);
    if (!items.length) continue;
    const rows = items
      .slice(0, 120)
      .map((rec) => {
        const inner = (rec.payload?.payload as Record<string, unknown> | undefined) ?? rec.payload;
        const title = escapeHtml(String(inner?.title ?? rec.id));
        const body = escapeHtml(
          String(inner?.body ?? inner?.text ?? inner?.line ?? '').slice(0, 1200),
        );
        const day = escapeHtml(String(inner?.day ?? rec.updatedAt.slice(0, 10)));
        return `<article class="entry"><h3>${title}</h3><p class="meta">${day}</p>${body ? `<p class="body">${body.replaceAll('\n', '<br/>')}</p>` : ''}</article>`;
      })
      .join('');
    sections.push(`<section><h2>${escapeHtml(pluginId.toUpperCase())}</h2>${rows}</section>`);
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(archive.data.profile.displayName)} — Trifena Life Book</title>
<style>
  body { font-family: Georgia, serif; max-width: 740px; margin: 2rem auto; padding: 0 1.25rem; color: #1c1917; background: #faf8f4; line-height: 1.65; }
  h1 { font-size: 2.4rem; margin-bottom: 0.2rem; }
  h2 { font-family: system-ui, sans-serif; font-size: 0.85rem; letter-spacing: 0.14em; color: #2f6f4e; border-bottom: 1px solid #d6d1c6; padding-bottom: 0.3rem; margin-top: 2.5rem; }
  .entry { margin: 1.25rem 0; break-inside: avoid; }
  .entry h3 { margin: 0 0 0.2rem; font-size: 1.25rem; }
  .meta { font-family: system-ui, sans-serif; font-size: 0.78rem; color: #68625c; margin: 0 0 0.5rem; }
  .body { margin: 0; }
  @media print { body { background: #fff; margin: 0; } }
</style>
</head>
<body>
  <h1>${escapeHtml(archive.data.profile.displayName)}’s Life Book</h1>
  <p class="meta">Generated from Trifena · ${escapeHtml(archive.exportedAt.slice(0, 10))} · ${escapeHtml(archive.data.profile.timezone)}</p>
  ${sections.join('')}
</body>
</html>`;
}

export function downloadBinary(filename: string, bytes: Uint8Array, mime: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
