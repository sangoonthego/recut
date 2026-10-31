import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative, dirname, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const slash = value => value.replaceAll('\\', '/');
const stripExtension = value => value.replace(/(?:\.d)?\.(?:[cm]?[jt]sx?)$/, '');
const feature = file => file.match(/^src\/features\/([^/]+)\/(.*)$/);
const modulePath = file => file.match(/^server\/src\/modules\/([^/]+)\/(.*)$/);
const canonicalModule = file => /^server\/src\/modules\/[^/]+\/(?:domain\/|application\/|adapters\/|index\.)/.test(file);
const canonical = file => /^src\/(?:features|app|shared|infrastructure)\//.test(file)
  || canonicalModule(file) || /^server\/src\/(?:app|infrastructure|shared\/kernel)\//.test(file);
const vendor = name => /^(?:openai|@anthropic-ai\/|@google\/(?:generative-ai|genai))(?:\/|$)/.test(name)
  || /^@anthropic-ai\//.test(name);
const framework = name => /^(?:react(?:-dom)?|fastify|drizzle-orm|drizzle-kit|pg|openai)(?:\/|$)/.test(name)
  || /^(?:@tanstack|@aws-sdk|@supabase|@anthropic-ai|@fastify)\//.test(name) || vendor(name);

// GOV-P0-C-VERIFY-CLOSE-01: authoring/test tools only, never a general AI storage grant.
const goldenFixtureTools = new Set([
  'ai/evaluation/build-golden-serum-fixture.ts',
  'ai/evaluation/generation-context-package.ts',
  'ai/evaluation/generation-context-fixtures.test.ts',
]);
const goldenFixtureModules = new Set([...goldenFixtureTools].map(stripExtension));
// GOV-P0-D-BOUNDARY-01: exact offline I/O boundaries; pure S01-S03 receive bytes/ports.
const localResearchTools = new Set([
  'ai/evaluation/build-enriched-serum-fixture.ts',
  'ai/evaluation/enriched-serum-fixture.test.ts',
  'ai/evaluation/local-foundation-assets.test.ts',
  'ai/evaluation/local-foundation-runner.ts',
  'ai/evaluation/local-foundation-e2e.test.ts',
]);
const localResearchModules = new Set([...localResearchTools].map(stripExtension));
const packageResolver = 'ai/src/local-foundation/package-asset-resolver.ts';
const resolverCallers = new Set([
  'ai/evaluation/local-foundation-assets.test.ts',
  'ai/evaluation/local-foundation-runner.ts',
  'ai/evaluation/local-foundation-e2e.test.ts',
]);
const filesystem = name => /^(?:node:)?fs(?:\/|$)/.test(name);

const authAdapter = 'src/infrastructure/auth/supabase-auth.ts';
const authSdk = '@supabase/supabase-js';
const authTypes = new Set(['AuthUser', 'AuthSession', 'AuthChangeEvent', 'Subscription', 'Provider', 'AuthError']);

// The installed root exports AuthClient without requiring a full database/storage client.
// Allow static named Auth imports only; this is not a runtime capability sandbox.
function allowedAuthImport(file, node, name) {
  if (file !== authAdapter || name !== authSdk || !ts.isImportDeclaration(node)) return false;
  const clause = node.importClause, bindings = clause?.namedBindings;
  return !clause?.name && bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0
    && bindings.elements.every(element => {
      const imported = (element.propertyName ?? element.name).text;
      return imported === 'AuthClient' || (clause.isTypeOnly || element.isTypeOnly) && authTypes.has(imported);
    });
}

const staticName = node => node && (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) ? node.text : undefined;
function unwrapExpression(node) {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
    || ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node))) node = node.expression;
  return node;
}

async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(e => e.isDirectory() ? files(`${dir}/${e.name}`) : `${dir}/${e.name}`))).flat();
}

function compilerOptions(root, config) {
  const loaded = ts.readConfigFile(resolve(root, config), ts.sys.readFile);
  if (loaded.error) throw new Error(ts.flattenDiagnosticMessageText(loaded.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(loaded.config, ts.sys, root);
  if (parsed.errors.length) throw new Error(parsed.errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, '\n')).join('\n'));
  return parsed.options;
}

// Repository imports and isolated virtual fixtures share the TypeScript resolver and rules.
export function analyzeSources(sources, { root = process.cwd(), frontendOptions, backendOptions } = {}) {
  root = resolve(root);
  const options = frontendOptions ?? { moduleResolution: ts.ModuleResolutionKind.Bundler,
    baseUrl: root, paths: { '@/*': ['src/*'] } };
  const absolute = new Map(Object.entries(sources).map(([file, text]) => [slash(resolve(root, file)), text]));
  const host = { ...ts.sys,
    fileExists: file => absolute.has(slash(file)) || ts.sys.fileExists(file),
    readFile: file => absolute.get(slash(file)) ?? ts.sys.readFile(file),
    directoryExists: dir => [...absolute.keys()].some(file => file.startsWith(slash(dir) + '/')) || ts.sys.directoryExists(dir),
  };
  const failures = [], edges = new Map();
  const owner = file => feature(file) ? `FE:${feature(file)[1]}`
    : canonicalModule(file) ? `BE:${modulePath(file)[1]}` : undefined;

  for (const [file, source] of Object.entries(sources)) {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
      file.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const report = (node, message) => failures.push(`${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}: ${message}`);
    const authBindings = new Set(tree.statements.flatMap(node => {
      if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== authSdk) return [];
      const bindings = node.importClause?.namedBindings;
      return bindings && ts.isNamedImports(bindings) ? bindings.elements.map(element => element.name.text) : [];
    }));
    const dependency = (node, name) => {
      const opts = file.startsWith('src/') ? options : backendOptions ?? options;
      const resolved = ts.resolveModuleName(name, resolve(root, file), opts, host).resolvedModule?.resolvedFileName;
      let target;
      if (resolved && !slash(resolved).includes('/node_modules/')) target = slash(relative(root, resolved));
      else if (name.startsWith('.')) target = slash(relative(root, resolve(root, dirname(file), name)));
      else if (isAbsolute(name)) target = slash(relative(root, name));
      else {
        // Missing local aliases must not hide their layer; typecheck diagnoses missing symbols.
        for (const [pattern, replacements] of Object.entries(opts.paths ?? {})) {
          const [prefix, suffix = ''] = pattern.split('*');
          if ((!pattern.includes('*') && name === pattern) || (pattern.includes('*') && name.startsWith(prefix) && name.endsWith(suffix))) {
            const middle = pattern.includes('*') ? name.slice(prefix.length, suffix ? -suffix.length : undefined) : '';
            target = slash(relative(root, resolve(opts.baseUrl ?? root, replacements[0].replace('*', middle))));
            break;
          }
        }
      }
      const local = target && stripExtension(target);
      const fe = feature(file), be = modulePath(file);
      const targetFe = target && feature(target), targetBe = target && modulePath(target);

      // Preserve original guards, extending them to resolved, dynamic and type dependencies.
      const supabaseDependency = /supabase/.test(name) && local !== stripExtension(authAdapter)
        || /(?:^|\/)node_modules\/@supabase\//.test(slash(resolved ?? ''))
        || /^node_modules\/@supabase\//.test(target ?? '');
      if (file.startsWith('src/') && (/server\/|ai\/|internal-ai|contracts\/runtime|openai|anthropic|generative-ai|drizzle|(?:^|\/)pg$/.test(name)
        || supabaseDependency && !allowedAuthImport(file, node, name)
        || name === 'server-only' || name.startsWith('node:')
        || /^(?:server|database|ai)\//.test(target ?? '') || /contracts\/(?:runtime|generated\/internal-ai)/.test(target ?? '')
        || /^database\//.test(name) || vendor(name) || /^(?:fastify(?:\/|$)|@fastify\/)/.test(name))) report(node, `forbidden FE dependency ${name}`);
      if (file.startsWith('ai/') && (/server\/|src\/store|prisma|supabase|drizzle|(?:^|\/)pg$|sqlite/.test(name)
        || filesystem(name) && !(name === 'node:fs' && (goldenFixtureTools.has(file)
          || localResearchTools.has(file) || file === packageResolver))
        || /^(?:server|database|src)\//.test(target ?? ''))) report(node, `forbidden AI business/storage dependency ${name}`);
      // Use Node URL semantics for local/file specifiers (percent escapes and suffixes).
      // This only classifies the three tools; it never grants filesystem access.
      let toolPath = target ?? '';
      if (name.startsWith('.') || name.startsWith('file:')) {
        try { toolPath = slash(relative(root, fileURLToPath(new URL(name, pathToFileURL(resolve(root, file)))))); }
        catch { /* Invalid file specifiers remain a typecheck/runtime error. */ }
      }
      const toolTarget = stripExtension(toolPath.split(/[?#]/, 1)[0]).toLowerCase();
      if (file.startsWith('ai/') && !goldenFixtureTools.has(file) && goldenFixtureModules.has(toolTarget))
        report(node, `fixture tool outside approved authoring files ${name}`);
      if (file.startsWith('ai/') && !localResearchTools.has(file) && localResearchModules.has(toolTarget))
        report(node, `evaluation tool outside approved research files ${name}`);
      if (file.startsWith('ai/') && toolTarget === stripExtension(packageResolver) && !resolverCallers.has(file))
        report(node, `local processing filesystem boundary outside research composition ${name}`);
      const providerPlacement = file.startsWith('server/src/integrations/')
        || /^server\/src\/modules\/[^/]+\/adapters\/outbound\/ai\//.test(file)
        || file.startsWith('server/src/infrastructure/openai/');
      if (file.startsWith('server/') && (/openai|anthropic|generative-ai/.test(name) || vendor(name)) && !providerPlacement)
        report(node, 'provider outside integration adapter');

      if (fe && targetFe && fe[1] !== targetFe[1] && stripExtension(targetFe[2]) !== 'index')
        report(node, `cross-feature deep import ${name}; use public index`);
      if (canonicalModule(file) && targetBe && be[1] !== targetBe[1] && stripExtension(targetBe[2]) !== 'index')
        report(node, `cross-module deep import ${name}; use public index`);
      if (fe && /^(?:model|domain|application)\//.test(fe[2])) {
        const prefix = `src/features/${fe[1]}/`;
        const ownPure = local?.startsWith(prefix) && /^(?:model|domain|application)\//.test(local.slice(prefix.length));
        if (framework(name) || (local && !ownPure && !local.startsWith('src/shared/lib/')))
          report(node, `pure FE layer imports outer dependency ${name}`);
      }
      if (fe && fe[2].startsWith('api/') && (name.startsWith('@tanstack/') || (targetFe && /^(?:queries|ui|pages)\//.test(targetFe[2]))))
        report(node, `API adapter imports presentation/query layer ${name}`);
      if (fe && fe[2].startsWith('queries/') && targetFe && /^(?:ui|pages)\//.test(targetFe[2]))
        report(node, `query layer imports presentation ${name}`);
      if (/^src\/(?:shared|infrastructure)\//.test(file) && local && (/^src\/(?:features|app)\//.test(local)
        || (!/^src\/(?:shared|infrastructure)\//.test(local) && !local.startsWith('contracts/generated/public'))))
        report(node, `neutral FE layer imports feature/legacy business dependency ${name}`);
      if (file.startsWith('src/shared/lib/') && (framework(name) || (local && !local.startsWith('src/shared/lib/'))))
        report(node, `pure shared utility imports outer dependency ${name}`);

      if (be && /^(?:domain|application)\//.test(be[2])) {
        const prefix = `server/src/modules/${be[1]}/`;
        const ownCore = local?.startsWith(prefix) && (be[2].startsWith('domain/')
          ? local.slice(prefix.length).startsWith('domain/') : /^(?:domain|application)\//.test(local.slice(prefix.length)));
        if (framework(name) || /^(?:node:)?(?:fs|http|https|net|child_process)(?:\/|$)/.test(name)
          || (local && !ownCore && !local.startsWith('server/src/shared/kernel/')))
          report(node, `BE ${be[2].split('/')[0]} imports outer dependency ${name}`);
      }
      if (be && be[2].startsWith('adapters/inbound/') && targetBe?.[2].startsWith('adapters/outbound/'))
        report(node, `inbound adapter imports concrete outbound implementation ${name}`);
      if (/^server\/src\/(?:infrastructure|shared\/kernel)\//.test(file) && local && /^server\/src\/(?:modules|workflows|app|integrations)\//.test(local))
        report(node, `neutral BE layer imports feature/composition dependency ${name}`);
      if (file.startsWith('server/src/shared/kernel/') && (framework(name) || (local && !local.startsWith('server/src/shared/kernel/'))))
        report(node, `pure kernel imports outer dependency ${name}`);
      const from = owner(file), to = target && owner(target);
      if (from && to && from !== to) {
        if (!edges.has(from)) edges.set(from, new Set());
        edges.get(from).add(to);
      }
    };
    function inspect(node) {
      if (file === authAdapter) {
        const exported = node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
        if (ts.isExportDeclaration(node) && !node.moduleSpecifier && node.exportClause && ts.isNamedExports(node.exportClause)
          && node.exportClause.elements.some(element => authBindings.has((element.propertyName ?? element.name).text))
          || ts.isExportAssignment(node) && authBindings.has(staticName(unwrapExpression(node.expression)))
          || exported && ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => authBindings.has(staticName(unwrapExpression(declaration.initializer))))
          || exported && ts.isTypeAliasDeclaration(node) && ts.isTypeReferenceNode(node.type) && authBindings.has(staticName(node.type.typeName))) {
          report(node, 'Auth SDK binding re-export; expose provider-neutral adapter functions/types');
        }
        const property = ts.isPropertyAccessExpression(node) ? node.name.text
          : ts.isElementAccessExpression(node) && node.argumentExpression && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text
            : ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) ? staticName(node.propertyName ?? node.name) : undefined;
        if (property === 'admin') report(node, 'privileged Auth admin access');
      }
      if (file.startsWith('src/') && (ts.isIdentifier(node) || ts.isStringLiteralLike(node))
        && /SUPABASE_(?:SERVICE_ROLE|SECRET)_KEY|^serviceRoleKey$|^service_role$|^sb_secret_/i.test(node.text)) {
        report(node, 'privileged Supabase credential in browser source');
      }
      let specifier = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier : undefined;
      if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) specifier = node.moduleReference.expression;
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) specifier = node.argument.literal;
      if (ts.isCallExpression(node)) {
        const expression = node.expression;
        if (expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(expression) && expression.text === 'require')) {
          specifier = node.arguments[0];
          if (!specifier || !ts.isStringLiteralLike(specifier)) {
            if (canonical(file)) report(node, 'computed dependency in canonical layer; use a statically checkable port/adapter');
            specifier = undefined;
          }
        }
        const fetchCall = ts.isIdentifier(expression) && expression.text === 'fetch'
          || ts.isPropertyAccessExpression(expression) && ['window', 'globalThis'].includes(expression.expression.getText(tree)) && expression.name.text === 'fetch';
        const transport = file.startsWith('src/api/') || /^src\/features\/[^/]+\/api\//.test(file) || file.startsWith('src/infrastructure/http/');
        if (file.startsWith('src/') && fetchCall && !transport) report(node, 'fetch outside public data layer');
      }
      if (specifier && ts.isStringLiteralLike(specifier)) dependency(node, specifier.text);
      ts.forEachChild(node, inspect);
    }
    inspect(tree);
    if (file.startsWith('src/') && /process\.env|VITE_\w*(?:SECRET|API_KEY|TOKEN)/.test(source))
      failures.push(`${file}: secret-bearing environment access`);
  }
  const visiting = new Set(), visited = new Set(), stack = [];
  function visit(node) {
    if (visiting.has(node)) {
      failures.push(`circular feature/module dependency: ${[...stack.slice(stack.indexOf(node)), node].join(' → ')}`);
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node); stack.push(node);
    for (const next of edges.get(node) ?? []) visit(next);
    stack.pop(); visiting.delete(node); visited.add(node);
  }
  for (const node of edges.keys()) visit(node);
  return [...new Set(failures)];
}

export async function run(root = process.cwd()) {
  root = resolve(root);
  const paths = (await Promise.all(['src', 'server', 'ai'].map(dir => files(resolve(root, dir))))).flat().filter(file => /\.[cm]?tsx?$/.test(file));
  const sources = Object.fromEntries(await Promise.all(paths.map(async file => [slash(relative(root, file)), await readFile(file, 'utf8')])));
  const failures = analyzeSources(sources, { root,
    frontendOptions: compilerOptions(root, 'tsconfig.app.json'), backendOptions: compilerOptions(root, 'tsconfig.foundation.json') });
  if (failures.length) throw new Error(failures.join('\n'));
  console.log('FE/BE/AI boundaries passed: legacy safety + canonical layers/public surfaces/cycles (runtime indirection needs review)');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch(error => { console.error(error.message); process.exitCode = 1; });
}
