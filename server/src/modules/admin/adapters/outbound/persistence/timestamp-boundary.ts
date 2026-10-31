/** Ceiling to PostgreSQL's microsecond grid preserves both ends of [from,to). */
export function timestampBoundary(value: string): string {
  const match = /^(.*?)(?:\.(\d+))?Z$/.exec(value);
  if (!match) throw new Error('Invalid audit time bound.');
  const stem = match[1].replace('t', 'T'), fraction = match[2] ?? '';
  let micros = Number(fraction.padEnd(6, '0').slice(0, 6));
  if (/[1-9]/.test(fraction.slice(6))) micros++;
  if (micros === 1000000) {
    return new Date(Date.parse(stem + 'Z') + 1000).toISOString()
      .replace(/^\+0*(\d{5,})-/, '$1-').replace('.000Z', '.000000Z');
  }
  return stem + '.' + String(micros).padStart(6, '0') + 'Z';
}
