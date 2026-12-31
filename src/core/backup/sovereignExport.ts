import { createMoney, formatMinorToPlainDecimal } from '@shared/money/minorUnits';
import type { BackupArchive } from '@shared/schemas/base';
import lifeBookStyle from '../../design-system/life-book.css?raw';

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

type Content = Record<string, unknown>;
type Rows = BackupArchive['data']['plugins'][string]['records'][string];
const contentOf = (rec: Rows[number]) =>
  (rec.payload?.payload as Content | undefined) ?? rec.payload;
const isPlain = (v: unknown) => ['string', 'number', 'boolean'].includes(typeof v);
const isEmpty = (v: unknown) =>
  v === null ||
  v === undefined ||
  v === '' ||
  (typeof v === 'object' && Object.keys(v as object).length === 0);
/** Shown as the page itself, or only of use to the app. */
const elsewhere = new Set([
  'title',
  'body',
  'text',
  'line',
  'notes',
  'tags',
  'links',
  'activity',
  'soon',
]);
/** `reviewDate` reads as "Review date". */
const words = (key: string) => {
  const spaced = key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};
function inline(value: unknown): string {
  if (isEmpty(value)) return '';
  if (Array.isArray(value)) return value.map(inline).filter(Boolean).join(', ');
  if (typeof value !== 'object') return String(value);
  const { minorUnits, currency, ...rest } = value as Content;
  if (Number.isSafeInteger(minorUnits) && typeof currency === 'string') {
    const amount = formatMinorToPlainDecimal(createMoney(minorUnits as number, currency));
    return [`${amount} ${currency}`, inline(rest)].filter(Boolean).join(' · ');
  }
  return Object.entries(value as Content)
    .filter(([key, v]) => key !== 'id' && !isEmpty(v) && v !== false)
    .map(([key, v]) => (v === true ? words(key).toLowerCase() : `${words(key)}: ${inline(v)}`))
    .join(' · ');
}
/** A letter to later stays closed on paper too. The full backup keeps its text. */
function writing(content: Content, now: number) {
  const capsule = content.capsule as { unlockAt?: number; opened?: boolean } | undefined;
  if (capsule?.unlockAt && !capsule.opened && capsule.unlockAt > now)
    return `*Sealed until ${new Date(capsule.unlockAt).toISOString().slice(0, 10)}.*`;
  const parts = [content.text, content.line, content.body, content.notes];
  return parts.filter((v): v is string => typeof v === 'string' && !!v).join('\n\n');
}
/** One record as a page. Fields this version has never heard of are written out as well. */
function page(pluginId: string, rec: Rows[number], now: number) {
  const content = contentOf(rec);
  const title = String(content.title ?? rec.id);
  const tags = Array.isArray(content.tags) ? content.tags : [];
  const links = (Array.isArray(content.links) ? content.links : []) as { label?: string }[];
  const fields = Object.entries(content).filter(([k, v]) => !elsewhere.has(k) && !isEmpty(v));
  const flat = fields.filter(([, v]) => isPlain(v) || (Array.isArray(v) && v.every(isPlain)));
  const nested = fields.filter((f) => !flat.includes(f) && f[0] !== 'capsule');
  return [
    '---',
    `id: ${rec.id}`,
    `module: ${pluginId}`,
    `created: ${rec.createdAt}`,
    `updated: ${rec.updatedAt}`,
    ...(tags.length ? [`tags: ${JSON.stringify(tags)}`] : []),
    ...flat.map(([key, v]) => `${key}: ${JSON.stringify(v)}`),
    '---',
    '',
    `# ${title}`,
    '',
    writing(content, now),
    ...nested.flatMap(([key, v]) => [
      '',
      `## ${words(key)}`,
      '',
      ...(Array.isArray(v) ? v : Object.entries(v as Content).map(([k, x]) => `${k}: ${inline(x)}`))
        .map(inline)
        .filter(Boolean)
        .map((text) => `- ${text}`),
    ]),
    ...(links.length
      ? ['', '## Linked', '', ...links.map((l) => `- [[${l.label ?? 'Untitled'}]]`)]
      : []),
    '',
  ].join('\n');
}
const cell = (v: unknown) => inline(v).replaceAll('|', '\\|').replace(/\s+/g, ' ');
const table = (head: string[], rows: unknown[][]) =>
  [head, head.map(() => '---'), ...rows].map((row) => `| ${row.map(cell).join(' | ')} |`);
/** Every posted entry, a page for each month. */
function ledgerPages(rows: Rows) {
  const months = new Map<string, Content[]>();
  for (const { payload } of rows) {
    const entry = payload.entry as Content | undefined;
    const month = String(entry?.day ?? '').slice(0, 7);
    if (entry && month) months.set(month, [...(months.get(month) ?? []), entry]);
  }
  const amount = (e: Content) => {
    const { amount: minor, currency } = e as { amount: number; currency: string };
    return formatMinorToPlainDecimal(createMoney(minor, currency));
  };
  return [...months].map(([month, entries]) => ({
    path: `money/ledger/${month}.md`,
    content: [
      `# Money in ${month}`,
      '',
      ...table(
        ['Day', 'What', 'Category', 'Amount', 'Currency', 'Kind', 'Note', 'Tags'],
        entries
          .sort((x, y) => String(x.day).localeCompare(String(y.day)))
          .map((e) => [e.day, e.title, e.category, amount(e), e.currency, e.kind, e.note, e.tags]),
      ),
      '',
    ].join('\n'),
  }));
}
/** Logs and monthly rollups: one line for each mark. */
function markPages(pluginId: string, kind: string, rows: Rows) {
  return rows.flatMap((rec) => {
    const marks = Object.entries((rec.payload.marks ?? {}) as Record<string, unknown>)
      .filter(([, mark]) => !(mark as { gone?: boolean } | null)?.gone)
      .sort(([x], [y]) => x.localeCompare(y));
    if (!marks.length) return [];
    return {
      path: `${pluginId}/${kind}/${rec.id}.md`,
      content: [
        `# ${pluginId}, ${rec.id}`,
        '',
        ...marks.map(([key, mark]) => `- **${key}** ${inline(mark)}`),
        '',
      ].join('\n'),
    };
  });
}
/** The whole archive as Markdown files that open in Obsidian, with [[wikilinks]] kept. */
export function buildMarkdownVaultFiles(
  archive: BackupArchive,
  now = Date.now(),
): Array<{ path: string; content: string }> {
  const { profile, plugins, customPlugins } = archive.data;
  const files = [
    {
      path: 'README.md',
      content: [
        `# ${profile.displayName} — Trifena Sovereign Life Vault`,
        '',
        `Exported: ${archive.exportedAt}`,
        `Currency: ${profile.displayCurrency} · Timezone: ${profile.timezone}`,
        '',
        'Every folder holds plain Markdown files. Fields are in the front matter of each page.',
        'Amounts in front matter are in the smallest unit of their currency. Ledger tables are not.',
      ].join('\n'),
    },
  ];
  for (const [pluginId, { records }] of Object.entries({ ...plugins, ...customPlugins })) {
    for (const [kind, rows] of Object.entries(records)) {
      const kept = rows.filter((r) => !r.deletedAt);
      if (kind === 'items')
        for (const rec of kept)
          files.push({
            path: `${pluginId}/${safeName(String(contentOf(rec).title ?? rec.id))}-${rec.id.slice(0, 6)}.md`,
            content: page(pluginId, rec, now),
          });
      else if (kind === 'transactions') files.push(...ledgerPages(kept));
      else files.push(...markPages(pluginId, kind, kept));
    }
  }
  // Two records with one title and a similar id must not overwrite each other when unpacked.
  const taken = new Map<string, number>();
  return files.map((file) => {
    const key = file.path.toLowerCase();
    const n = taken.get(key) ?? 0;
    taken.set(key, n + 1);
    return n ? { ...file, path: file.path.replace(/\.md$/, `-${n + 1}.md`) } : file;
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Generates a 2050-proof standalone printable HTML editorial Life Book (works with Browser Print → PDF). */
export function buildPrintableLifeBookHtml(archive: BackupArchive, now = Date.now()): string {
  const sections: string[] = [];
  const allPlugins = { ...archive.data.plugins, ...(archive.data.customPlugins ?? {}) };

  for (const [pluginId, bundle] of Object.entries(allPlugins)) {
    const items = (bundle.records.items ?? []).filter((r) => !r.deletedAt);
    if (!items.length) continue;
    const rows = items
      .map((rec) => {
        const inner = contentOf(rec);
        const title = escapeHtml(String(inner.title ?? rec.id));
        const body = escapeHtml(writing(inner, now));
        const day = escapeHtml(String(inner.day ?? rec.updatedAt.slice(0, 10)));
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
<style>${lifeBookStyle}</style>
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
