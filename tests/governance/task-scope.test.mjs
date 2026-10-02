import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, renameSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { parseTask, parseOwnership, checkPaths, matches, ownerOf, deltaPaths, taskAuthority, gitChangedPaths, runCLI } from '../../scripts/check-task-scope.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const ownership = readFileSync(resolve(repo, 'docs/implementation/ownership.md'), 'utf8');
const rules = parseOwnership(ownership);
const foundationText = readFileSync(resolve(repo, 'tasks/FOUNDATION-01.md'), 'utf8');
const foundation = parseTask(foundationText);
const body = foundationText.slice(foundationText.indexOf('## Objective'));
const taskText = metadata => `---\n${stringify(metadata)}---\n\n${body}`;
const taskFor = (type, allowed, extra = {}) => ({ ...foundation, task_id: `TEST-${type}`, owner: ['BE', 'FE', 'AI'].includes(type) ? type : 'SHARED', task_type: type,
    allowed_paths: allowed, protected_paths: ['.env', 'server/protected.ts'], contract_mutation: false, cross_layer_mutation: type === 'INTEGRATION', ...extra });

test('all five draft templates have complete metadata/body and truthful type defaults', () => {
  for (const type of ['CONTRACT', 'BE', 'FE', 'AI', 'INTEGRATION']) {
    const task = parseTask(readFileSync(resolve(repo, `tasks/_templates/${type}-task.md`), 'utf8'));
    assert.equal(task.task_type, type);
    assert.equal(task.status, 'DRAFT');
    assert.equal(task.contract_mutation, type === 'CONTRACT');
    assert.equal(task.cross_layer_mutation, type === 'INTEGRATION');
    assert.ok(task.allowed_paths.length && task.protected_paths.length);
  }
});

test('missing fields, ambiguous YAML, string booleans, unknown fields and missing sections fail closed', () => {
  for (const key of ['task_id', 'task_type', 'owner', 'feature', 'status', 'allowed_paths', 'protected_paths', 'contract_mutation', 'cross_layer_mutation', 'required_reading', 'referenced_contracts']) {
    const metadata = { ...foundation }; delete metadata[key];
    assert.throws(() => parseTask(taskText(metadata)), /Missing metadata/);
  }
  assert.throws(() => parseTask(foundationText.replace('task_id: FOUNDATION-01', 'task_id: FOUNDATION-01\ntask_id: OTHER-01')), /duplicate YAML/);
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

test('content baselines detect subsequent changes to initially dirty files plus additions/deletions', () => {
  assert.deepEqual(deltaPaths({ 'src/already-dirty.ts': 'a', 'deleted.ts': 'd' }, { 'src/already-dirty.ts': 'b', 'new.ts': 'n' }).sort(), ['deleted.ts', 'new.ts', 'src/already-dirty.ts']);
});

test('baseline authority is stable for status edits, not scope/protection expansion', () => {
  assert.equal(taskAuthority(foundation), taskAuthority({ ...foundation, status: 'DONE' }));
  assert.notEqual(taskAuthority(foundation), taskAuthority({ ...foundation, allowed_paths: [...foundation.allowed_paths, 'src/**'] }));
  assert.notEqual(taskAuthority(foundation), taskAuthority({ ...foundation, protected_paths: ['.env'] }));
});

function withGitRepo(fn) {
  const root = mkdtempSync(resolve(tmpdir(), 'recut-scope-test-'));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const put = (path, value) => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), value); };
  try {
    git('init', '--quiet');
    put('.gitignore', '.agent-runs/\n');
    put('src/existing.ts', 'before');
    put('server/protected.ts', 'before');
    put('docs/implementation/ownership.md', ownership);
    const task = taskFor('FE', ['src/**', 'tasks/TEST-FE.md'], { required_reading: ['tasks/TEST-FE.md'], referenced_contracts: [] });
    put('tasks/TEST-FE.md', taskText(task));
    git('add', '.');
    git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--quiet', '-m', 'Isolated governance fixture');
    return fn({ root, git, put, task });
  } finally {
    assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep) && root.includes('recut-scope-test-'), 'Only remove the exact isolated fixture directory');
    rmSync(root, { recursive: true, force: true });
  }
}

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
  const evidence = '.agent-runs/TEST-FE/baseline.json';
  assert.equal(runCLI(['--task', 'TEST-FE', '--snapshot', evidence], root), 0);
  assert.throws(() => runCLI(['--task', 'TEST-FE', '--snapshot', evidence], root), /refusing to overwrite/);
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', evidence], root), 0);
  put('src/existing.ts', 'authorized change');
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', evidence], root), 0);
  put('server/protected.ts', 'unauthorized second change');
  assert.equal(runCLI(['--task', 'TEST-FE', '--baseline', evidence], root), 1);
}));

test('CLI rejects missing/draft tasks, templates, unsafe IDs, conflicting flags and missing references', () => withGitRepo(({ root, put, task }) => {
  assert.throws(() => runCLI([], root), /Use --task/);
  assert.throws(() => runCLI(['--task', '../../outside'], root), /Unsafe path/);
  assert.throws(() => runCLI(['--task', 'tasks/_templates/FE-task.md'], root), /not a template/);
  assert.throws(() => runCLI(['--task', 'TEST-FE', '--validate', '--base', 'HEAD'], root), /Choose one/);
  put('tasks/TEST-FE.md', taskText({ ...task, status: 'DRAFT' }));
  assert.throws(() => runCLI(['--task', 'TEST-FE'], root), /DRAFT/);
  put('tasks/TEST-FE.md', taskText({ ...task, referenced_contracts: ['missing.json'] }));
  assert.throws(() => runCLI(['--task', 'TEST-FE', '--validate'], root), /Missing task reference/);
}));

test('CLI baseline refuses changed authority or HEAD instead of hiding expansion', () => withGitRepo(({ root, git, put, task }) => {
  const args = ['--task', 'TEST-FE', '--baseline', '.agent-runs/TEST-FE/baseline.json'];
  runCLI(['--task', 'TEST-FE', '--snapshot', args[3]], root);
  put('tasks/TEST-FE.md', taskText({ ...task, allowed_paths: [...task.allowed_paths, 'server/**'] }));
  assert.throws(() => runCLI(args, root), /authority\/ownership changed/);
  put('tasks/TEST-FE.md', taskText(task));
  put('docs/implementation/ownership.md', ownership + '\nUnreviewed ownership edit\n');
  assert.throws(() => runCLI(args, root), /authority\/ownership changed/);
  put('docs/implementation/ownership.md', ownership);
  git('-c', 'user.name=Scope Test', '-c', 'user.email=scope-test@example.invalid', 'commit', '--allow-empty', '--quiet', '-m', 'Changed base');
  assert.throws(() => runCLI(args, root), /HEAD\/task changed/);
}));
