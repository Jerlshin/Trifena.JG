import type { ReactNode } from 'react';

export interface Column<Row> {
  label: string;
  cell: (row: Row) => ReactNode;
  /** One lead cell, one figure. Supporting fields flow beneath on narrow screens. */
  role?: 'lead' | 'figure';
}
export function Ledger<Row>({
  rows,
  columns,
  caption,
  rowKey,
}: {
  rows: Row[];
  columns: Column<Row>[];
  caption: string;
  rowKey: (row: Row) => string;
}) {
  return (
    <div className="ledger">
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} scope="col" data-role={c.role}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.label} data-role={c.role}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
