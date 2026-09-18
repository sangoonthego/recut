import { readdir, readFile, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.filter(e => !['node_modules', '.git', 'dist', '.recut-data'].includes(e.name)).map(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : `${dir}/${e.name}`))).flat();
}
const failures = [];
for (const file of (await walk('.')).filter(f => f.endsWith('.md'))) {
  const text = await readFile(file, 'utf8');
  for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
    const link = match[1].split('#')[0];
    if (!link || /^https?:|^mailto:/.test(link)) continue;
    try { await access(resolve(dirname(file), decodeURI(link))); }
    catch { failures.push(`${file}: ${link}`); }
  }
}
if (failures.length) throw new Error(`Broken local documentation links:\n${failures.join('\n')}`);
console.log('Local Markdown file links passed');
