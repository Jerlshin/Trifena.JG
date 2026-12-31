/** One line of a calendar or contact file, unfolded and split into its parts. */
export interface Line {
  name: string;
  /** Parameter names in capitals. A parameter given twice is joined with commas. */
  params: Map<string, string>;
  value: string;
  /** "item1" in "item1.TEL", which ties lines together. */
  group?: string;
}

const quotedPrintable = (line: string) =>
  /^[^:]*;(?:ENCODING=)?QUOTED-PRINTABLE[;:]/i.test(line.slice(0, 300));

/** Joins what was folded. Old contact files end a folded line with "=" instead. */
function unfold(text: string): string[] {
  const lines: string[] = [];
  let soft = false;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const last = lines.length - 1;
    if (soft) lines[last] = `${lines[last]?.slice(0, -1)}${raw}`;
    else if (/^[ \t]/.test(raw) && last >= 0) lines[last] += raw.slice(1);
    else lines.push(raw);
    const line = lines.at(-1) ?? '';
    soft = line.endsWith('=') && quotedPrintable(line);
  }
  return lines;
}

function readLine(line: string): Line | null {
  // Quoted parameters may hold the marks that divide a line.
  const cuts: number[] = [];
  let quoted = false;
  let end = -1;
  for (let i = 0; i < line.length && end < 0; i++) {
    const char = line.charAt(i);
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === ';') cuts.push(i);
    else if (!quoted && char === ':') end = i;
  }
  if (end < 1) return null;
  cuts.push(end);
  const head = line.slice(0, cuts[0]).trim();
  const dot = head.lastIndexOf('.');
  const params = new Map<string, string>();
  cuts.slice(0, -1).forEach((cut, i) => {
    const param = line.slice(cut + 1, cuts[i + 1]);
    const at = param.indexOf('=');
    // Version 2.1 wrote TEL;CELL: instead of TEL;TYPE=CELL:
    const key = at < 0 ? 'TYPE' : param.slice(0, at).trim().toUpperCase();
    const value = param.slice(at + 1).replaceAll('"', '');
    params.set(key, params.has(key) ? `${params.get(key)},${value}` : value);
  });
  return {
    name: head.slice(dot + 1).toUpperCase(),
    params,
    value: line.slice(end + 1),
    ...(dot > 0 ? { group: head.slice(0, dot).toLowerCase() } : {}),
  };
}

export const readLines = (text: string): Line[] => unfold(text).flatMap((l) => readLine(l) ?? []);

const octets = (char: string) => {
  const code = char.codePointAt(0) ?? 0;
  return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
};
/** At most 75 octets a line, and never a cut inside a character. */
export function foldLine(line: string): string {
  let out = '';
  let width = 0;
  for (const char of line) {
    const size = octets(char);
    if (width + size > 75) {
      out += '\r\n ';
      width = 1;
    }
    out += char;
    width += size;
  }
  return out;
}
export const writeLines = (lines: string[]) =>
  lines.map((line) => `${foldLine(line)}\r\n`).join('');

export const unescapeText = (value: string) =>
  value.replace(/\\([nN,;:"\\])/g, (_, char: string) => (/n/i.test(char) ? '\n' : char));
export const escapeText = (value: string) =>
  value
    .replace(/\r\n?/g, '\n')
    // Control characters are not allowed in either format.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is removed
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/[\\,;]/g, '\\$&')
    .replace(/\n/g, '\\n');
/** Splits at a mark that is not escaped. The parts are still escaped. */
export function splitText(value: string, mark: ';' | ','): string[] {
  const parts = [''];
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i);
    if (char === mark) parts.push('');
    else parts[parts.length - 1] += char === '\\' ? char + value.charAt(++i) : char;
  }
  return parts;
}
