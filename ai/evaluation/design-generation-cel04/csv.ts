export function csv(rows: readonly (readonly string[])[]): string {
  return rows.map(row => row.map(cell => /[",\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell).join(',')).join('\n') + '\n';
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let state: 'OPEN' | 'QUOTED' | 'CLOSED' = 'OPEN';
  for (let index = text[0] === '\uFEFF' ? 1 : 0; index < text.length; index++) {
    const ch = text[index];
    if (state === 'QUOTED') {
      if (ch === '"' && text[index + 1] === '"') { cell += ch; index++; }
      else if (ch === '"') state = 'CLOSED';
      else cell += ch;
    } else if (ch === ',' || ch === '\r' || ch === '\n') {
      row.push(cell);
      cell = '';
      state = 'OPEN';
      if (ch !== ',') {
        rows.push(row);
        row = [];
        if (ch === '\r' && text[index + 1] === '\n') index++;
      }
    } else if (ch === '"' && state === 'OPEN' && !cell.length) state = 'QUOTED';
    else {
      if (state === 'CLOSED' || ch === '"') throw new Error('Malformed CSV quoting');
      cell += ch;
    }
  }
  if (state === 'QUOTED') throw new Error('Unclosed CSV quote');
  if (row.length || cell.length || state === 'CLOSED') rows.push([...row, cell]);
  return rows;
}
