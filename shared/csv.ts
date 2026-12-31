/** RFC 4180 output. Text that a spreadsheet would run as a formula is neutralised. */
export function toCsv(header: string[], rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    if (typeof value === 'number') return String(value);
    const plain = /^-?\d+(\.\d+)?$/.test(value);
    const text = !plain && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return `${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}

/**
 * Reads RFC 4180 text into rows of cells. Commas, semicolons and tabs are told apart from the first
 * rows. Quoted cells may hold line breaks. Blank lines are left out.
 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  // Excel can name the separator in a first line of its own.
  const named = /^sep=([,;\t])(?:\r\n|\r|\n|$)/i.exec(source);
  if (named?.[1]) return readCells(source.slice(named[0].length), named[1]);
  // The right one splits most rows into equally many cells, whatever a bank writes above its table.
  // Money such as 12,50 also has commas, so of two that fit as well the comma comes last.
  const [best] = ['\t', ';', ',']
    .map((mark) => {
      const widths = readCells(source, mark, 30).map((row) => row.length);
      const counts = new Map<number, number>();
      for (const width of widths) if (width > 1) counts.set(width, (counts.get(width) ?? 0) + 1);
      return { mark, rows: Math.max(0, ...counts.values()), width: Math.max(1, ...widths) };
    })
    .sort((a, b) => b.rows - a.rows || b.width - a.width);
  return readCells(source, best?.rows ? best.mark : ',');
}

function readCells(source: string, mark: string, limit = Number.POSITIVE_INFINITY): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  while (at < source.length && rows.length < limit) {
    let cell = '';
    if (source[at] === '"') {
      // Up to the closing quote. Two in a row stand for one.
      for (at += 1; at < source.length; at += 2) {
        const end = source.indexOf('"', at);
        cell += source.slice(at, end < 0 ? undefined : end);
        at = end < 0 ? source.length : end;
        if (source[at + 1] !== '"') break;
        cell += '"';
      }
      at += 1;
    }
    const from = at;
    while (at < source.length && source[at] !== mark && !/[\r\n]/.test(source[at] ?? '')) at += 1;
    row.push(cell + source.slice(from, at));
    if (source[at] === mark) {
      at += 1;
      // A row may end in an empty cell, also at the end of the file.
      if (at < source.length) continue;
      row.push('');
    }
    at += source.startsWith('\r\n', at) ? 2 : 1;
    if (row.length > 1 || row[0]) rows.push(row);
    row = [];
  }
  return rows;
}
