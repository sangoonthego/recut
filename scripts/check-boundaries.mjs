import { readdir, readFile } from 'node:fs/promises';
import ts from 'typescript';

async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(e => e.isDirectory() ? files(`${dir}/${e.name}`) : `${dir}/${e.name}`))).flat();
}
const failures = [];
for (const root of ['src', 'server', 'ai']) {
  for (const file of (await files(root)).filter(f => /\.tsx?$/.test(f))) {
    const text = await readFile(file, 'utf8');
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    function inspect(node) {
      const specifier = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier : undefined;
      if (specifier && ts.isStringLiteral(specifier)) {
        const name = specifier.text;
        if (root === 'src' && /server\/|ai\/|internal-ai|contracts\/runtime|openai|anthropic|generative-ai|supabase|drizzle|(?:^|\/)pg$/.test(name)) failures.push(`${file}: forbidden FE dependency ${name}`);
        if (root === 'ai' && /server\/|src\/store|prisma|supabase|drizzle|(?:^|\/)pg$|sqlite|node:fs/.test(name)) failures.push(`${file}: forbidden AI business/storage dependency ${name}`);
        if (root === 'server' && /openai|anthropic|generative-ai/.test(name) && !file.includes('/integrations/')) failures.push(`${file}: provider outside integration adapter`);
      }
      if (root === 'src' && ts.isCallExpression(node) && node.expression.getText(tree) === 'fetch' && !file.startsWith('src/api/')) failures.push(`${file}: fetch outside public data layer`);
      ts.forEachChild(node, inspect);
    }
    inspect(tree);
    if (root === 'src' && /process\.env|VITE_\w*(?:SECRET|API_KEY|TOKEN)/.test(text)) failures.push(`${file}: secret-bearing environment access`);
  }
}
if (failures.length) throw new Error(failures.join('\n'));
console.log('FE/BE/AI static boundary checks passed (review dynamic imports/adapters separately)');
