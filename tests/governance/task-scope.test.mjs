import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, renameSync, unlinkSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { parseTask, parseOwnership, checkPaths, matches, ownerOf, deltaPaths, taskAuthority, gitChangedPaths, evidenceRoot, localEvidencePath, runCLI } from '../../scripts/check-task-scope.mjs';
import { taskRoleBlocks } from './markdown-fixture.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const ownership = readFileSync(resolve(repo, 'docs/architecture/app-architecture.md'), 'utf8');
const rules = parseOwnership(ownership);
const templateText = readFileSync(resolve(repo, 'tasks/_templates/TASK.md'), 'utf8').replaceAll('\r\n', '\n');
const body = templateText.slice(templateText.indexOf('## Objective'), templateText.indexOf('## Role examples'));
const foundation = { ...parseTask(templateText), task_id: 'TEST-FOUNDATION', status: 'ACTIVE' };
const foundationText = `---\n${stringify(foundation)}---\n\n${body}`;
const taskText = metadata => `---\n${stringify(metadata)}---\n\n${body}`;
const taskFor = (type, allowed, extra = {}) => ({ ...foundation, task_id: `TEST-${type.replaceAll('_', '-')}`, owner: ['BE', 'FE', 'AI'].includes(type) ? type : 'SHARED', task_type: type,
    allowed_paths: allowed, protected_paths: ['.env', 'server/protected.ts'], contract_mutation: false, cross_layer_mutation: type === 'INTEGRATION', ...extra });
const support = path => ({ path, necessity: 'Directly required isolated validation support for the approved task.',
  intent_preserved: 'No product, API, auth, data or architecture change.', validation: 'Run affected tests, docs and task scope; retain actual evidence.' });

test('FROZEN describes CONTRACT completion only and never relaxes source/owner/protected guards', () => {
  const task = parseTask(taskText(taskFor('CONTRACT', ['contracts/openapi/public.json'], {
    status: 'FROZEN', contract_mutation: true,
  })));
  assert.deepEqual(checkPaths(task, ['contracts/openapi/public.json'], rules), []);
  assert.match(checkPaths(task, ['server/protected.ts'], rules)[0].reason, /Protected/);
  assert.match(checkPaths({ ...task, allowed_paths: ['src/App.tsx'] }, ['src/App.tsx'], rules)[0].reason, /cannot mutate/);
  assert.equal(taskAuthority(task), taskAuthority({ ...task, status: 'ACTIVE' }));
  for (const type of ['BE', 'FE', 'AI', 'INTEGRATION', 'GOVERNANCE_POLICY']) {
    assert.throws(() => parseTask(taskText(taskFor(type, ['tasks/README.md'], {
      status: 'FROZEN', owner: type === 'GOVERNANCE_POLICY' ? 'GOV' : type === 'INTEGRATION' ? 'SHARED' : type,
    }))), /FROZEN status requires CONTRACT/);
  }
});

test('GOVERNANCE_POLICY is GOV-only and cannot implement business or change contracts', () => {
  const task = parseTask(taskText(taskFor('GOVERNANCE_POLICY', ['AGENTS.md', 'src/AGENTS.md', 'scripts/check-task-scope.mjs'], { owner: 'GOV' })));
  assert.deepEqual(checkPaths(task, task.allowed_paths, rules), []);
  assert.throws(() => parseTask(taskText({ ...task, owner: 'FE' })), /requires GOV/);
  assert.throws(() => parseTask(taskText({ ...task, contract_mutation: true })), /Only CONTRACT/);
  assert.throws(() => parseTask(taskText({ ...task, cross_layer_mutation: true })), /Ordinary/);
  for (const path of ['src/App.tsx', 'server/src/main.ts', 'ai/evaluation/smoke.ts', 'database/migrations/forward.sql']) {
    assert.match(checkPaths({ ...task, allowed_paths: [path] }, [path], rules)[0].reason, /cannot mutate/);
  }
  assert.match(checkPaths({ ...task, allowed_paths: ['contracts/openapi/public.json'] }, ['contracts/openapi/public.json'], rules)[0].reason, /requires CONTRACT/);
});

test('supporting records allow unexpected ignore/config/docs and own-layer stale test repairs', () => {
  const paths = ['.gitignore', 'playwright.config.ts', 'docs/report/current-state.md', 'src/README.md', 'tests/e2e/stale-approved-flow.spec.ts'];
  const task = parseTask(taskText(taskFor('FE', ['src/features/approved/**'], { supporting_changes: paths.map(support) })));
  assert.deepEqual(checkPaths(task, paths, rules), []);
  assert.match(checkPaths({ ...task, supporting_changes: [] }, ['.gitignore'], rules)[0].reason, /Outside expected/);
});

test('support evidence requires exact unique paths and all four explanations', () => {
  const task = taskFor('FE', ['src/**']);
  const record = support('.gitignore');
  for (const key of ['path', 'necessity', 'intent_preserved', 'validation']) {
    const incomplete = { ...record }; delete incomplete[key];
    assert.throws(() => parseTask(taskText({ ...task, supporting_changes: [incomplete] })), /Support requires/);
    assert.throws(() => parseTask(taskText({ ...task, supporting_changes: [{ ...record, [key]: ' ' }] })), /Support requires/);
  }
  for (const records of [null, 'all', [null], [record, record], [{ ...record, bypass: true }], [support('tests/e2e/**')]]) {
    assert.throws(() => parseTask(taskText({ ...task, supporting_changes: records })));
  }
});

test('support cannot authorize product sources, policy rewrites, schema, secrets or generated outputs', () => {
  for (const path of ['src/pages/UnrelatedFeature.tsx', 'server/src/main.ts', 'ai/providers/paid.ts',
    'database/migrations/destructive.sql', 'database/schema/recut-db-v1.sql', 'contracts/openapi/public.json',
    'contracts/generated/public.ts', '.env', '.env.example', 'AGENTS.md', 'CLAUDE.md', 'tasks/README.md',
    'docs/architecture/app-architecture.md', 'docs/architecture/app-architecture.md', 'scripts/check-task-scope.mjs',
    'scripts/check-boundaries.mjs', 'package.json', 'tests/fixtures/shared.json']) {
    assert.throws(() => parseTask(taskText(taskFor('FE', ['src/**'], { supporting_changes: [support(path)] }))), /Not a neutral/);
  }
});

test('hard protections and ownership still win over supporting records', () => {
  assert.throws(() => parseTask(taskText(taskFor('FE', ['src/**'], { protected_paths: ['.gitignore'], supporting_changes: [support('.gitignore')] }))), /override protection/);
  const own = taskFor('FE', ['src/**'], { supporting_changes: [support('tests/database/owned-by-be.test.ts')] });
  assert.match(checkPaths(parseTask(taskText(own)), ['tests/database/owned-by-be.test.ts'], rules)[0].reason, /cannot mutate/);
  const foreign = taskFor('AI', ['ai/**'], { supporting_changes: [support('tests/e2e/owned-by-fe.spec.ts')] });
  assert.match(checkPaths(parseTask(taskText(foreign)), ['tests/e2e/owned-by-fe.spec.ts'], rules)[0].reason, /cannot mutate/);
});

test('support metadata cannot revise a different task', () => {
  const task = taskFor('FE', ['src/**']);
  assert.throws(() => parseTask(taskText({ ...task, supporting_changes: [support('tasks/OTHER-TASK.md')] })), /active task only/);
  assert.deepEqual(checkPaths(parseTask(taskText({ ...task, supporting_changes: [support('tasks/TEST-FE.md')] })), ['tasks/TEST-FE.md'], rules), []);
});

test('support never excuses ordinary contract/cross-layer flags or generated output', () => {
  const task = taskFor('FE', ['src/**'], { supporting_changes: [support('.gitignore')] });
  assert.throws(() => parseTask(taskText({ ...task, contract_mutation: true })), /Only CONTRACT/);
  assert.throws(() => parseTask(taskText({ ...task, cross_layer_mutation: true })), /Ordinary/);
  assert.match(checkPaths({ ...task, allowed_paths: ['contracts/generated/public.ts'] }, ['contracts/generated/public.ts'], rules)[0].reason, /generated/);
});

test('support evidence preserves legacy hashes but never authority/protection changes', () => {
  const legacy = { ...foundation }; delete legacy.supporting_changes;
  assert.equal(taskAuthority(foundation), taskAuthority(legacy));
  assert.equal(taskAuthority({ ...legacy, supporting_changes: [support('.gitignore')] }), taskAuthority(legacy));
  assert.notEqual(taskAuthority({ ...legacy, protected_paths: ['.env'] }), taskAuthority(legacy));
  assert.notEqual(taskAuthority({ ...legacy, allowed_paths: [...legacy.allowed_paths, 'server/**'] }), taskAuthority(legacy));
});

test('unified template preserves all six DRAFT roles and truthful authority defaults', () => {
  const blocks = taskRoleBlocks(templateText);
  assert.equal(blocks.length, 6);
  for (const [, type, metadata] of blocks) {
    const task = parseTask(`---\n${metadata}\n---\n\n${body}`);
    assert.equal(task.task_type, type);
    assert.equal(task.status, 'DRAFT');
    assert.equal(task.contract_mutation, type === 'CONTRACT');
    assert.equal(task.cross_layer_mutation, type === 'INTEGRATION');
    assert.equal(task.owner, type === 'GOVERNANCE_POLICY' ? 'GOV' : ['BE', 'FE', 'AI'].includes(type) ? type : 'SHARED');
    assert.ok(task.allowed_paths.length && task.protected_paths.length);
  }
  for (const phrase of ['Test Contract before code', 'Case IDs', 'AI', 'provenance', 'responsive', 'freeze authorization', 'multi-owner', 'no business source']) assert.ok(templateText.includes(phrase), phrase);
});

test('missing fields, ambiguous YAML, string booleans, unknown fields and missing sections fail closed', () => {
  for (const key of ['task_id', 'task_type', 'owner', 'feature', 'status', 'allowed_paths', 'protected_paths', 'contract_mutation', 'cross_layer_mutation', 'required_reading', 'referenced_contracts']) {
    const metadata = { ...foundation }; delete metadata[key];
    assert.throws(() => parseTask(taskText(metadata)), /Missing metadata/);
  }
  assert.throws(() => parseTask(foundationText.replace('task_id: TEST-FOUNDATION', 'task_id: TEST-FOUNDATION\ntask_id: OTHER-01')), /duplicate YAML/);
  assert.throws(() => parseTask(taskText({ ...foundation, contract_mutation: 'false' })), /boolean/);
  assert.throws(() => parseTask(taskText({ ...foundation, unreviewed_scope: ['src/**'] })), /Unknown metadata/);
  assert.throws(() => parseTask(foundationText.replace('## Stop Conditions', '## Missing')), /Missing section/);
});

test('normal task metadata cannot grant itself contract or cross-layer rights', () => {
  assert.throws(() => parseTask(taskText(taskFor('FE', ['src/**'], { contract_mutation: true }))), /Only CONTRACT/);
  assert.throws(() => parseTask(taskText(taskFor('BE', ['server/**'], { cross_layer_mutation: true }))), /Ordinary/);
  assert.throws(() => parseTask(taskText(taskFor('AI', ['ai/**'], { owner: 'BE' }))), /owner must match/);
  assert.throws(() => parseTask(taskText(taskFor('FE', ['src/**'], { generated_paths: ['contracts/generated/**'] }))), /authorized CONTRACT/);
});

test('scope rejects absolute/traversal/negation/extglob/root-wildcard patterns', () => {
  for (const path of ['../src/a.ts', '/src/a.ts', 'C:/repo/a.ts', 'src\\a.ts', '**', '*', '**/src/**', 'src/**a', 'src/../server/**', '!src/**', 'src/{a,b}', 'src/?', '.git/config']) {
    assert.throws(() => parseTask(taskText({ ...foundation, allowed_paths: [path] })), `Reject ${path}`);
  }
});

test('exact paths, segment globs and recursive globs do not escape adjacent directories', () => {
  assert.equal(matches('src/a.ts', 'src/**'), true);
  assert.equal(matches('src/deep/a.ts', 'src/**/*.ts'), true);
  assert.equal(matches('src/a.ts', 'src/**/*.ts'), true);
  assert.equal(matches('src2/a.ts', 'src/**'), false);
  assert.equal(matches('tests/deep/a.test.ts', 'tests/*.test.ts'), false);
  assert.equal(matches('a(config).ts', 'a(config).ts'), true);
});

test('ownership covers actual major layers and specific rules override general rules', () => {
  for (const [path, owner] of [['src/App.tsx', 'FE'], ['server/src/fastify-app.ts', 'BE'], ['server/src/integrations/ai/creative-angle.ts', 'BE'],
    ['ai/capabilities/creative-angle-generation.ts', 'AI'], ['contracts/README.md', 'GOV'], ['contracts/openapi/public.json', 'SHARED'],
    ['contracts/generated/public.ts', 'GENERATED'], ['database/migrations/0000_001_foundation.sql', 'BE'], ['database/schema/recut-db-v1.dbml', 'SHARED'],
    ['tests/governance/task-scope.test.mjs', 'GOV'], ['tests/frontend/creative-angle.test.tsx', 'FE'], ['tests/e2e/creative-angle.spec.ts', 'FE'],
    ['tests/database/foundation.test.ts', 'BE'], ['AGENTS.md', 'GOV'], ['tasks/FOUNDATION-01.md', 'GOV']]) assert.equal(ownerOf(path, rules), owner);
  assert.equal(ownerOf('unregistered/a.ts', rules), 'UNMAPPED');
});

test('protection wins even when a path is explicitly allowed; unknown paths fail', () => {
  const task = taskFor('FE', ['src/**', 'unregistered/**'], { protected_paths: ['src/App.tsx'] });
  assert.match(checkPaths(task, ['src/App.tsx'], rules)[0].reason, /Protected/);
  assert.match(checkPaths(task, ['unregistered/a.ts'], rules)[0].reason, /not registered/);
  assert.match(checkPaths(task, ['public/a.png'], rules)[0].reason, /Outside/);
});

test('ordinary BE/FE/AI cannot change another implementation owner even when allowed', () => {
  for (const [type, path] of [['BE', 'src/App.tsx'], ['FE', 'server/src/main.ts'], ['AI', 'src/App.tsx'], ['AI', 'server/src/integrations/ai/creative-angle.ts']]) {
    const failure = checkPaths(taskFor(type, [path]), [path], rules)[0];
    assert.match(failure.reason, /cannot mutate/);
    assert.notEqual(failure.owner, type);
  }
});

test('normal source contract changes remain forbidden even in explicit allowed paths', () => {
  for (const path of ['contracts/openapi/public.json', 'contracts/openapi/internal-ai.json', 'contracts/schemas/foundation.json', 'database/schema/recut-db-v1.sql']) {
    assert.match(checkPaths(taskFor('BE', [path]), [path], rules)[0].reason, /requires CONTRACT/);
    assert.match(checkPaths(taskFor('INTEGRATION', [path]), [path], rules)[0].reason, /requires CONTRACT/);
    assert.deepEqual(checkPaths(taskFor('CONTRACT', [path], { contract_mutation: true }), [path], rules), []);
  }
});

test('exact legacy contract README documentation remains scope/owner protected, never a machine-source bypass', () => {
  const docs = ['contracts/openapi/README.md', 'contracts/schemas/README.md'];
  assert.deepEqual(checkPaths(taskFor('INTEGRATION', docs), docs, rules), []);
  for (const type of ['BE', 'FE', 'AI', 'GOVERNANCE_POLICY']) {
    const task = taskFor(type, docs, type === 'GOVERNANCE_POLICY' ? { owner: 'GOV' } : {});
    assert.equal(checkPaths(task, docs, rules).length, 2);
  }
  assert.equal(checkPaths(taskFor('INTEGRATION', []), docs, rules).length, 2);
  assert.equal(checkPaths(taskFor('INTEGRATION', docs, { cross_layer_mutation: false }), docs, rules).length, 2);
  assert.equal(checkPaths(taskFor('INTEGRATION', docs, { protected_paths: docs }), docs, rules).length, 2);
  for (const path of ['contracts/openapi/public.json', 'contracts/schemas/foundation.json',
    'contracts/openapi/new.yaml', 'contracts/schemas/new.md', 'contracts/generated/README.md']) {
    const failure = checkPaths(taskFor('INTEGRATION', [path]), [path], rules)[0];
    assert.match(failure.reason, /requires CONTRACT|generated/);
  }
});

test('CONTRACT cannot implement product layers; INTEGRATION needs explicit cross-layer permission', () => {
  const paths = ['src/api/client.ts', 'server/src/main.ts', 'ai/evaluation/smoke.ts'];
  assert.equal(checkPaths(taskFor('CONTRACT', paths), paths, rules).length, 3);
  assert.deepEqual(checkPaths(taskFor('INTEGRATION', paths), paths, rules), []);
  assert.equal(checkPaths(taskFor('INTEGRATION', paths, { cross_layer_mutation: false }), paths, rules).length, 3);
});

test('generated output is protected unless explicitly declared and authorized', () => {
  const path = 'contracts/generated/public.ts';
  assert.match(checkPaths(taskFor('CONTRACT', [path], { contract_mutation: true }), [path], rules)[0].reason, /Undeclared generated/);
  assert.deepEqual(checkPaths(taskFor('CONTRACT', [path], { contract_mutation: true, generated_paths: [path] }), [path], rules), []);
  assert.match(checkPaths(taskFor('FE', [path]), [path], rules)[0].reason, /generated/);
});

const cachePath = 'tsconfig.app.tsbuildinfo';
const cacheTask = (extra = {}) => taskFor('INTEGRATION', [cachePath, 'tasks/TEST-INTEGRATION.md', '.gitignore'], {
  owner: 'GOV', compiler_cache_untrack_paths: [cachePath], required_reading: ['tasks/TEST-INTEGRATION.md'], referenced_contracts: [], ...extra,
});

test('cache metadata grants only exact root compiler-cache untracking to authorized governance', () => {
  assert.deepEqual(parseTask(taskText(cacheTask())).compiler_cache_untrack_paths, [cachePath]);
  for (const path of ['*.tsbuildinfo', 'nested/tsconfig.app.tsbuildinfo', 'contracts/generated/public.ts', 'other.tsbuildinfo']) {
    assert.throws(() => parseTask(taskText(cacheTask({ allowed_paths: [path], compiler_cache_untrack_paths: [path] }))));
  }
  for (const extra of [{ owner: 'SHARED' }, { cross_layer_mutation: false }, { task_type: 'FE', owner: 'FE', cross_layer_mutation: false },
    { allowed_paths: ['tsconfig*.tsbuildinfo'] }, { compiler_cache_untrack_paths: [cachePath, cachePath] }, { compiler_cache_untrack_paths: 'all' }]) {
    assert.throws(() => parseTask(taskText(cacheTask(extra))));
  }
});

test('cache declaration is not an exemption for generated edits or protected paths', () => {
  assert.match(checkPaths(cacheTask(), [cachePath], rules)[0].reason, /generated/);
  const proof = { untrackedCompilerCaches: [cachePath, 'contracts/generated/public.ts'] };
  assert.deepEqual(checkPaths(cacheTask(), [cachePath], rules, proof), []);
  assert.match(checkPaths(cacheTask({ protected_paths: [cachePath] }), [cachePath], rules, proof)[0].reason, /Protected/);
  assert.match(checkPaths(cacheTask({ allowed_paths: ['tsconfig*.tsbuildinfo'] }), [cachePath], rules, proof)[0].reason, /generated/);
  assert.match(checkPaths(cacheTask({ allowed_paths: [cachePath, 'contracts/generated/public.ts'] }), ['contracts/generated/public.ts'], rules, proof)[0].reason, /generated/);
  assert.notEqual(taskAuthority(cacheTask()), taskAuthority(cacheTask({ compiler_cache_untrack_paths: [] })));
});

test('content baselines detect subsequent changes to initially dirty files plus additions/deletions', () => {
  assert.deepEqual(deltaPaths({ 'src/already-dirty.ts': 'a', 'deleted.ts': 'd' }, { 'src/already-dirty.ts': 'b', 'new.ts': 'n' }).sort(), ['deleted.ts', 'new.ts', 'src/already-dirty.ts']);
});

test('baseline authority is stable for status edits, not scope/protection expansion', () => {
  assert.equal(taskAuthority(foundation), taskAuthority({ ...foundation, status: 'DONE' }));
  assert.notEqual(taskAuthority(foundation), taskAuthority({ ...foundation, allowed_paths: [...foundation.allowed_paths, 'src/**'] }));
  assert.notEqual(taskAuthority(foundation), taskAuthority({ ...foundation, protected_paths: ['.env'] }));
});

test('optional absent cache permission preserves pre-existing task authority hashes', () => {
  const legacy = { ...foundation };
  delete legacy.compiler_cache_untrack_paths;
  assert.equal(taskAuthority(foundation), taskAuthority(legacy));
  assert.equal(taskAuthority({ ...legacy, compiler_cache_untrack_paths: [] }), taskAuthority(legacy));
  assert.notEqual(taskAuthority(cacheTask()), taskAuthority(cacheTask({ compiler_cache_untrack_paths: [] })));
});

function withGitRepo(fn, newline = '\n') {
  const root = mkdtempSync(resolve(tmpdir(), 'recut-scope-test-'));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const put = (path, value) => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), value); };
  try {
    git('init', '--quiet');
    put('.gitignore', '.recut-data/\n');
    put('src/existing.ts', 'before');
    put('server/protected.ts', 'before');
    put('docs/architecture/app-architecture.md', ownership);
    const task = taskFor('FE', ['src/**', 'tasks/TEST-FE.md'], { required_reading: ['tasks/TEST-FE.md'], referenced_contracts: [] });
    put('tasks/TEST-FE.md', taskText(task).replaceAll('\r\n', '\n').replaceAll('\n', newline));
    git('add', '.');
    git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--quiet', '-m', 'Isolated governance fixture');
    return fn({ root, git, put, task });
  } finally {
    assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep) && root.includes('recut-scope-test-'), 'Only remove the exact isolated fixture directory');
    const evidence = evidenceRoot(root);
    assert.ok(evidence.startsWith(resolve(tmpdir(), 'recut-evidence') + sep));
    assert.equal(existsSync(resolve(root, '.recut-data')), false, 'Governance must never recreate banned storage');
    if (existsSync(evidence)) rmSync(evidence, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
}

for (const [style, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  const encode = text => text.replaceAll('\r\n', '\n').replaceAll('\n', newline);
  test(`${style}: all six role fixtures preserve exact metadata and strict extraction`, () => {
    const blocks = taskRoleBlocks(encode(templateText));
    assert.equal(blocks.length, 6);
    for (const [, type, metadata] of blocks) {
      const parsed = parseTask(encode(`---\n${metadata}\n---\n\n${body}`));
      assert.equal(parsed.task_type, type);
      assert.equal(parsed.status, 'DRAFT');
    }
    assert.equal(taskRoleBlocks(encode(templateText.replaceAll('~~~yaml', '~~~json'))).length, 0);
  });
  test(`${style}: mandatory sections, metadata, owners and contract/protected guards fail closed`, () => {
    const text = encode(taskText(taskFor('FE', ['src/**', 'server/**', 'contracts/openapi/public.json'])));
    const parsed = parseTask(text);
    assert.deepEqual(checkPaths(parsed, ['src/allowed.ts'], rules), []);
    for (const heading of ['Objective', 'Context', 'Audit Before Change', 'Scope', 'Out of Scope', 'Allowed Paths',
      'Protected Paths', 'Implementation Requirements', 'Stop Conditions', 'Validation Commands', 'Acceptance Criteria', 'Final Report Format']) {
      assert.throws(() => parseTask(text.replace(`## ${heading}${newline}`, `## Missing${newline}`)), /Missing section/);
    }
    for (const [value, expected] of [
      [text.replace('task_type: FE', 'task_type: UNKNOWN'), /Invalid task_type/],
      [text.replace('owner: FE', 'owner: BE'), /owner must match/],
      [text.replace('status: ACTIVE', 'status: FROZEN'), /requires CONTRACT/],
      [text.replace('contract_mutation: false', 'contract_mutation: true'), /Only CONTRACT/],
      [text.replace('cross_layer_mutation: false', 'cross_layer_mutation: true'), /Ordinary/],
      [text.replace(`---${newline}`, ''), /frontmatter/],
    ]) assert.throws(() => parseTask(value), expected);
    assert.match(checkPaths(parsed, ['server/protected.ts'], rules)[0].reason, /Protected/);
    assert.match(checkPaths(parsed, ['server/src/main.ts'], rules)[0].reason, /cannot mutate/);
    assert.match(checkPaths(parsed, ['contracts/openapi/public.json'], rules)[0].reason, /requires CONTRACT/);
  });
  test(`${style}: original scope evidence detects dirty re-edits, authority drift and missing/DRAFT approval`, () => withGitRepo(({ root, put, task }) => {
    const baseline = 'scope/TEST-FE/newline-baseline.json';
    const args = ['--task', 'TEST-FE', '--baseline', baseline];
    put('server/protected.ts', 'original dirty content');
    assert.equal(runCLI(['--task', 'TEST-FE', '--snapshot', baseline], root), 0);
    const original = readFileSync(localEvidencePath(root, baseline), 'utf8');
    assert.equal(runCLI(args, root), 0);
    put('server/protected.ts', 'unauthorized re-edit');
    assert.equal(runCLI(args, root), 1);
    put('server/protected.ts', 'original dirty content');
    put('tasks/TEST-FE.md', encode(taskText({ ...task, allowed_paths: [...task.allowed_paths, 'server/**'] })));
    assert.throws(() => runCLI(args, root), /authority\/ownership changed/);
    put('tasks/TEST-FE.md', encode(taskText({ ...task, status: 'DRAFT' })));
    assert.throws(() => runCLI(args, root), /DRAFT/);
    unlinkSync(resolve(root, 'tasks/TEST-FE.md'));
    assert.throws(() => runCLI(args, root), /Task file missing/);
    assert.equal(readFileSync(localEvidencePath(root, baseline), 'utf8'), original);
  }, newline));
}

function withTrackedCache(fn) {
  return withGitRepo(({ root, git, put }) => {
    put(cachePath, 'generated fixture cache');
    put('tasks/TEST-INTEGRATION.md', taskText(cacheTask()));
    git('add', cachePath, 'tasks/TEST-INTEGRATION.md');
    git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--quiet', '-m', 'Tracked compiler cache fixture');
    const baseline = 'scope/TEST-INTEGRATION/baseline.json';
    runCLI(['--task', 'TEST-INTEGRATION', '--snapshot', baseline], root);
    return fn({ root, git, put, baseline });
  });
}

test('CLI permits declared staged cache removal only with retained ignored local file in both modes', () => withTrackedCache(({ root, git, put, baseline }) => {
  put('.gitignore', '.recut-data/\n*.tsbuildinfo\n');
  git('rm', '--cached', '--', cachePath);
  assert.equal(readFileSync(resolve(root, cachePath), 'utf8'), 'generated fixture cache');
  for (const mode of [['--base', 'HEAD'], ['--baseline', baseline]]) {
    assert.equal(runCLI(['--task', 'TEST-INTEGRATION', ...mode], root), 0);
  }
  // A later compiler run is local-only; no tracked generated edit is excused.
  put(cachePath, 'locally recreated cache');
  assert.equal(runCLI(['--task', 'TEST-INTEGRATION', '--baseline', baseline], root), 0);
}));

test('CLI rejects tracked cache edits even with explicit permission and ignore rule', () => withTrackedCache(({ root, git, put }) => {
  put('.gitignore', '.recut-data/\n*.tsbuildinfo\n');
  put(cachePath, 'unauthorized generated edit');
  assert.equal(runCLI(['--task', 'TEST-INTEGRATION', '--base', 'HEAD'], root), 1);
  git('add', '-f', cachePath);
  assert.equal(runCLI(['--task', 'TEST-INTEGRATION', '--base', 'HEAD'], root), 1);
}));

test('CLI rejects cache removal without ignore rule or with deleted local file', () => withTrackedCache(({ root, git, put }) => {
  git('rm', '--cached', '--', cachePath);
  assert.equal(runCLI(['--task', 'TEST-INTEGRATION', '--base', 'HEAD'], root), 1);
  put('.gitignore', '.recut-data/\n*.tsbuildinfo\n');
  unlinkSync(resolve(root, cachePath));
  assert.equal(runCLI(['--task', 'TEST-INTEGRATION', '--base', 'HEAD'], root), 1);
}));

test('CLI still rejects other generated contract removals despite valid cache cleanup', () => withTrackedCache(({ root, git, put }) => {
  put('contracts/generated/public.ts', 'generated contract fixture');
  put('tasks/TEST-INTEGRATION.md', taskText(cacheTask({ allowed_paths: [...cacheTask().allowed_paths, 'contracts/generated/public.ts'] })));
  git('add', 'contracts/generated/public.ts', 'tasks/TEST-INTEGRATION.md');
  git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--quiet', '-m', 'Generated contract fixture');
  put('.gitignore', '.recut-data/\n*.tsbuildinfo\ncontracts/generated/public.ts\n');
  git('rm', '--cached', '--', cachePath, 'contracts/generated/public.ts');
  assert.equal(runCLI(['--task', 'TEST-INTEGRATION', '--base', 'HEAD'], root), 1);
}));

test('actual Git enumeration includes staged rename endpoints, deletions and untracked files', () => withGitRepo(({ root, git, put }) => {
  renameSync(resolve(root, 'src/existing.ts'), resolve(root, 'src/renamed.ts'));
  unlinkSync(resolve(root, 'server/protected.ts'));
  git('add', '-A');
  put('src/untracked.ts', 'new');
  const paths = gitChangedPaths(root);
  for (const path of ['src/existing.ts', 'src/renamed.ts', 'server/protected.ts', 'src/untracked.ts']) assert.ok(paths.includes(path), path);
}));

test('CLI baseline detects protected re-edits in a dirty repo and refuses overwritten evidence', () => withGitRepo(({ root, put }) => {
  put('server/protected.ts', 'pre-existing dirty change');
  const evidence = 'scope/TEST-FE/baseline.json';
  assert.equal(runCLI(['--task', 'TEST-FE', '--snapshot', evidence], root), 0);
  assert.throws(() => runCLI(['--task', 'TEST-FE', '--snapshot', evidence], root), /refusing to overwrite/);
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', evidence], root), 0);
  put('src/existing.ts', 'authorized change');
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', evidence], root), 0);
  put('server/protected.ts', 'unauthorized second change');
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', evidence], root), 1);
}));

test('legacy CLI rejects draft tasks, templates, unsafe IDs, conflicting flags and missing references', () => withGitRepo(({ root, put, task }) => {
  assert.throws(() => runCLI(['--validate'], root), /require --task/);
  assert.throws(() => runCLI(['--task', '../../outside'], root), /Unsafe path/);
  assert.throws(() => runCLI(['--task', 'tasks/_templates/FE-task.md'], root), /not a template/);
  assert.throws(() => runCLI(['--task', 'TEST-FE', '--validate', '--base', 'HEAD'], root), /Choose one/);
  put('tasks/TEST-FE.md', taskText({ ...task, status: 'DRAFT' }));
  assert.throws(() => runCLI(['--task', 'TEST-FE'], root), /DRAFT/);
  put('tasks/TEST-FE.md', taskText({ ...task, referenced_contracts: ['missing.json'] }));
  assert.throws(() => runCLI(['--task', 'TEST-FE', '--validate'], root), /Missing task reference/);
}));

test('CLI baseline refuses changed authority or HEAD instead of hiding expansion', () => withGitRepo(({ root, git, put, task }) => {
  const args = ['--task', 'TEST-FE', '--baseline', 'scope/TEST-FE/baseline.json'];
  runCLI(['--task', 'TEST-FE', '--snapshot', args[3]], root);
  put('tasks/TEST-FE.md', taskText({ ...task, allowed_paths: [...task.allowed_paths, 'server/**'] }));
  assert.throws(() => runCLI(args, root), /authority\/ownership changed/);
  put('tasks/TEST-FE.md', taskText(task));
  put('docs/architecture/app-architecture.md', ownership + '\nUnreviewed ownership edit\n');
  assert.throws(() => runCLI(args, root), /authority\/ownership changed/);
  put('docs/architecture/app-architecture.md', ownership);
  git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--allow-empty', '--quiet', '-m', 'Changed base');
  assert.throws(() => runCLI(args, root), /HEAD\/task changed/);
}));

test('a missing legacy record fails explicitly while prompt-based review runs', () => withGitRepo(({ root, put, task }) => {
  unlinkSync(resolve(root, 'tasks/TEST-FE.md'));
  assert.throws(() => runCLI(['--task', 'TEST-FE', '--validate'], root), /Task file missing/);
  assert.equal(runCLI([], root), 0);
  put('tasks/TEST-FE.md', taskText(task));
  assert.equal(runCLI(['--task', 'TEST-FE', '--validate'], root), 0);
}));

for (const path of ['src/existing.ts', 'server/protected.ts', 'ai/change.ts']) {
  test(`working diff checks ${path} without a task record`, () => withGitRepo(({ root, put, git }) => {
    unlinkSync(resolve(root, 'tasks/TEST-FE.md'));
    git('add', '-u');
    git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--quiet', '-m', 'Fixture without task records');
    put(path, 'authorized prompt-only change');
    assert.equal(runCLI(['--base', 'HEAD'], root), 0);
  }));
}

test('working diff catches staged credentials, unknown owners and changes to reviewed history', () => withGitRepo(({ root, put, git }) => {
  const migration = 'database/migrations/0000_test.sql';
  const freeze = 'contracts/frozen/test-v1.json';
  put(migration, 'reviewed');
  put(freeze, '{}');
  git('add', '--', migration, freeze);
  git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--quiet', '-m', 'Fixture history');
  put('server/.env.local', 'test fixture');
  git('add', '--', 'server/.env.local');
  unlinkSync(resolve(root, 'server/.env.local'));
  assert.equal(runCLI([], root), 1, 'staged-only secret still fails');
  git('rm', '--cached', '--', 'server/.env.local');
  put('unknown-layer/file.ts', 'unmapped');
  put('docs/architecture/app-architecture.md', ownership + '\n| `unknown-layer/**` | FE | Self-assigned in candidate |\n');
  assert.equal(runCLI([], root), 1);
  unlinkSync(resolve(root, 'unknown-layer/file.ts'));
  put('docs/architecture/app-architecture.md', ownership);
  put(migration, 'modified');
  assert.equal(runCLI([], root), 1);
  put(migration, 'reviewed');
  unlinkSync(resolve(root, freeze));
  assert.equal(runCLI([], root), 1);
  put(freeze, '{}');
  put('database/migrations/0001_test.sql', 'forward change for review');
  assert.equal(runCLI([], root), 0);
  assert.throws(() => runCLI(['--base', '--bad'], root), /Missing value/);
}));

test('CLI admits recorded support after baseline without hiding initial file deltas', () => withGitRepo(({ root, put, task }) => {
  const baseline = 'scope/TEST-FE/support-baseline.json';
  runCLI(['--task', 'TEST-FE', '--snapshot', baseline], root);
  const initial = readFileSync(localEvidencePath(root, baseline), 'utf8');
  put('.gitignore', '.recut-data/\n*.tsbuildinfo\n');
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', baseline], root), 1);
  put('tasks/TEST-FE.md', taskText({ ...task, supporting_changes: [support('.gitignore')] }));
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', baseline], root), 0);
  assert.equal(runCLI(['--task', 'TEST-FE', '--base', 'HEAD'], root), 0);
  assert.equal(readFileSync(localEvidencePath(root, baseline), 'utf8'), initial);
  put('server/protected.ts', 'real cross-owner defect must not be hidden');
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', baseline], root), 1);
}));

test('all requested semantic cases are documented, with executable guard coverage kept separate', () => {
  const policy = readFileSync(resolve(repo, 'tasks/README.md'), 'utf8');
  for (const phrase of ['Explicit prompt, missing TASK-ID', 'E2E waits for removed Profile', 'Unpredicted `.gitignore`',
    'Drop/rebuild business tables', 'Break public wire semantics', 'Expose a provider secret', 'Add an unrelated product feature']) assert.ok(policy.includes(phrase), phrase);
  assert.match(policy, /not executable intent\/security inference/);
  assert.match(policy, /three diagnose\/fix\/revalidate cycles/);
});

test('summary prose/status cannot change authority, but metadata scope/ownership still invalidates a baseline', () => {
  const summarized = parseTask(foundationText + '\n## Active teamwork summary\n\nOffline handoff only.\n');
  assert.equal(taskAuthority(summarized), taskAuthority(foundation));
  assert.notEqual(taskAuthority({ ...summarized, required_reading: ['AGENTS.md'] }), taskAuthority(foundation));
});

test('snapshot and baseline storage rejects banned, legacy, absolute, traversal and non-JSON names without creation', () => withGitRepo(({ root }) => {
  for (const value of ['.recut-data/governance/TEST-FE/new.json', '.agent-runs/TEST-FE/old.json',
    'scope/.RECUT-DATA/new.json', '../outside.json', '/tmp/outside.json', 'C:/outside.json', 'scope/not-json.txt']) {
    for (const flag of ['--snapshot', '--baseline']) assert.throws(() => runCLI(['--task', 'TEST-FE', flag, value], root));
  }
  assert.equal(existsSync(resolve(root, '.recut-data')), false);
}));

test('fresh clone storage is external and reproducible with portable logical names and unchanged raw bindings', () => withGitRepo(({ root }) => {
  const name = 'scope/TEST-FE/baseline.json';
  const target = localEvidencePath(root, name);
  assert.ok(!target.startsWith(root + sep));
  assert.equal(target, localEvidencePath(root, name));
  assert.equal(runCLI(['--task', 'TEST-FE', '--snapshot', name], root), 0);
  const raw = readFileSync(target, 'utf8');
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', name], root), 0);
  assert.equal(readFileSync(target, 'utf8'), raw);
  assert.equal(existsSync(resolve(root, '.recut-data')), false);
}));

test('external storage refuses junction/symlink escapes and non-regular baseline artifacts', () => withGitRepo(({ root }) => {
  const base = evidenceRoot(root);
  mkdirSync(base, { recursive: true });
  symlinkSync(root, resolve(base, 'escape'), 'junction');
  assert.throws(() => localEvidencePath(root, 'escape/new.json'), /link\/junction/);
  unlinkSync(resolve(base, 'escape'));
  mkdirSync(resolve(base, 'directory.json'));
  assert.throws(() => localEvidencePath(root, 'directory.json'), /regular artifact/);
}));
