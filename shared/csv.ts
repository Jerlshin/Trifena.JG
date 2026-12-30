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
