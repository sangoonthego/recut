import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';

const types = ['CONTRACT', 'BE', 'FE', 'AI', 'INTEGRATION'];
const owners = ['BE', 'FE', 'AI', 'SHARED', 'GOV', 'DOCS', 'TOOLING', 'GENERATED'];
const fields = ['task_id', 'task_type', 'owner', 'feature', 'status', 'allowed_paths', 'protected_paths',
  'contract_mutation', 'cross_layer_mutation', 'required_reading', 'referenced_contracts'];
const headings = ['Objective', 'Context', 'Audit Before Change', 'Scope', 'Out of Scope', 'Allowed Paths',
  'Protected Paths', 'Implementation Requirements', 'Stop Conditions', 'Validation Commands', 'Acceptance Criteria', 'Final Report Format'];

function requireCondition(value, message) { if (!value) throw new Error(message); }

export function validPath(path, pattern = false) {
  requireCondition(typeof path === 'string' && path.length > 0 && path === path.trim(), 'Invalid empty/whitespace path');
  requireCondition(!/^[A-Za-z]:|^\/|\\|[\0\r\n]/.test(path), `Use a repository-relative POSIX path: ${path}`);
  requireCondition(!path.split('/').some(p => ['', '.', '..', '.git'].includes(p)), `Unsafe path: ${path}`);
  requireCondition(!/[!{}[\]?]/.test(path), `Unsupported path syntax: ${path}`);
  requireCondition(pattern || !path.includes('*'), `A referenced file cannot be a glob: ${path}`);
  if (pattern) {
    requireCondition(path !== '*' && path !== '**' && !path.startsWith('**/'), `Whole-repository wildcard forbidden: ${path}`);
    requireCondition(!path.split('/').some(p => p.includes('**') && p !== '**'), `** must be a whole segment: ${path}`);
  }
  return path;
}

export function matches(path, pattern) {
  validPath(pattern, true);
  const parts = pattern.split('/');
  let source = '^';
  parts.forEach((part, index) => {
    if (part === '**') source += index === parts.length - 1 ? '.*' : '(?:[^/]+/)*';
    else source += part.split('*').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + (index < parts.length - 1 ? '/' : '');
  });
  return new RegExp(source + '$').test(path);
}

export function parseTask(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  requireCondition(match, 'Task requires YAML frontmatter');
  const doc = parseDocument(match[1], { uniqueKeys: true });
  requireCondition(doc.errors.length === 0, `Invalid/duplicate YAML: ${doc.errors.map(e => e.message).join('; ')}`);
  const task = doc.toJS();
  requireCondition(task && typeof task === 'object' && !Array.isArray(task), 'Task metadata must be an object');
  for (const field of fields) requireCondition(Object.hasOwn(task, field), `Missing metadata: ${field}`);
  for (const key of Object.keys(task)) requireCondition([...fields, 'generated_paths'].includes(key), `Unknown metadata: ${key}`);
  requireCondition(typeof task.task_id === 'string' && /^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(task.task_id), 'Invalid task_id');
  requireCondition(types.includes(task.task_type), 'Invalid task_type');
  requireCondition(owners.includes(task.owner), 'Invalid owner');
  requireCondition(typeof task.feature === 'string' && task.feature.trim().length > 0, 'Missing feature');
  requireCondition(['DRAFT', 'READY', 'ACTIVE', 'DONE', 'PARTIAL', 'BLOCKED'].includes(task.status), 'Invalid status');
  for (const key of ['contract_mutation', 'cross_layer_mutation']) requireCondition(typeof task[key] === 'boolean', `${key} must be a boolean`);
  requireCondition(!task.contract_mutation || task.task_type === 'CONTRACT', 'Only CONTRACT may mutate shared contract sources');
  requireCondition(!task.cross_layer_mutation || ['CONTRACT', 'INTEGRATION'].includes(task.task_type), 'Ordinary BE/FE/AI cannot authorize cross-layer mutation');
  if (['BE', 'FE', 'AI'].includes(task.task_type)) requireCondition(task.owner === task.task_type, 'Ordinary task owner must match its layer');
  if (['CONTRACT', 'INTEGRATION'].includes(task.task_type)) requireCondition(['SHARED', 'GOV'].includes(task.owner), 'Shared task requires SHARED/GOV owner');
  task.generated_paths ??= [];
  for (const key of ['allowed_paths', 'protected_paths', 'generated_paths', 'required_reading', 'referenced_contracts']) {
    requireCondition(Array.isArray(task[key]), `${key} must be an array`);
    for (const path of task[key]) validPath(path, key.endsWith('_paths'));
    requireCondition(new Set(task[key]).size === task[key].length, `Duplicate paths in ${key}`);
  }
  requireCondition(task.allowed_paths.length > 0 && task.protected_paths.length > 0 && task.required_reading.length > 0, 'Scope/protection/reading cannot be empty');
  requireCondition(!task.generated_paths.length || (task.task_type === 'CONTRACT' && task.contract_mutation), 'Generated outputs require an authorized CONTRACT task');
  for (const heading of headings) requireCondition(new RegExp(`^## ${heading}\\s*$`, 'm').test(text), `Missing section: ${heading}`);
  return task;
}

export function parseOwnership(text) {
  const rules = [...text.matchAll(/^\| `([^`]+)` \| ([A-Z]+) \|/gm)].map(([, pattern, owner]) => ({ pattern: validPath(pattern, true), owner }));
  requireCondition(rules.length > 0 && rules.every(r => owners.includes(r.owner)), 'Missing/invalid ownership table');
  requireCondition(new Set(rules.map(r => r.pattern)).size === rules.length, 'Duplicate ownership pattern');
  return rules;
}

export function ownerOf(path, rules) { return rules.find(rule => matches(path, rule.pattern))?.owner ?? 'UNMAPPED'; }

export function checkPaths(task, paths, rules) {
  const failures = [];
  const allowedOwners = { BE: ['BE', 'GOV', 'DOCS'], FE: ['FE', 'GOV', 'DOCS'], AI: ['AI', 'GOV', 'DOCS'],
    CONTRACT: ['SHARED', 'GOV', 'DOCS', 'TOOLING', 'GENERATED'], INTEGRATION: owners };
  for (const path of [...new Set(paths)].sort()) {
    validPath(path);
    const owner = ownerOf(path, rules);
    let reason;
    if (task.protected_paths.some(p => matches(path, p))) reason = 'Protected path (protection overrides allow)';
    else if (!task.allowed_paths.some(p => matches(path, p))) reason = 'Outside allowed_paths';
    else if (owner === 'UNMAPPED') reason = 'Ownership is not registered';
    else if (/^contracts\/(?:openapi|schemas)\//.test(path) || path.startsWith('database/schema/')) {
      if (task.task_type !== 'CONTRACT' || !task.contract_mutation) reason = 'Shared source mutation requires CONTRACT + contract_mutation';
    }
    if (!reason && owner === 'GENERATED' && !task.generated_paths.some(p => matches(path, p))) reason = 'Undeclared generated output (never hand-edit)';
    if (!reason && !allowedOwners[task.task_type].includes(owner)) reason = 'Task type cannot mutate this owner';
    if (!reason && task.task_type === 'INTEGRATION' && !task.cross_layer_mutation && ['BE', 'FE', 'AI', 'SHARED', 'TOOLING'].includes(owner)) reason = 'Integration wiring requires explicit cross_layer_mutation';
    if (reason) failures.push({ path, owner, reason });
  }
  return failures;
}

const digest = value => createHash('sha256').update(value).digest('hex');
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const nulPaths = output => output.split('\0').filter(Boolean);

export function gitChangedPaths(root, base = 'HEAD') {
  return [...new Set([...nulPaths(git(root, 'diff', '--name-only', '-z', '--no-renames', base, '--')),
    ...nulPaths(git(root, 'ls-files', '--others', '--exclude-standard', '-z'))])];
}

export function inventory(root) {
  const paths = new Set(nulPaths(git(root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z')));
  const files = {};
  for (const path of [...paths].sort()) {
    validPath(path);
    try {
      const info = lstatSync(resolve(root, path));
      const kind = info.isSymbolicLink() ? 'link' : 'file';
      requireCondition(info.isFile() || kind === 'link', `Unsupported inventory path: ${path}`);
      const value = kind === 'link' ? readlinkSync(resolve(root, path)) : readFileSync(resolve(root, path));
      files[path] = `${kind}:${(info.mode & 0o777).toString(8)}:${digest(value)}`;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return files;
}

export function deltaPaths(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(path => before[path] !== after[path]);
}

export function taskAuthority(task) {
  const { status: _status, ...authority } = task;
  return digest(JSON.stringify(Object.fromEntries(Object.entries(authority).sort(([a], [b]) => a.localeCompare(b)))));
}

function localEvidencePath(root, value) {
  validPath(value);
  requireCondition(value.startsWith('.agent-runs/') && value.endsWith('.json'), 'Baseline/snapshot must be a local .agent-runs/...json artifact');
  const path = resolve(root, value);
  requireCondition(path.startsWith(root + sep), 'Evidence path escapes repository');
  return path;
}

export function runCLI(args, cwd = process.cwd()) {
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    requireCondition(['--task', '--base', '--baseline', '--snapshot', '--validate'].includes(key) && !Object.hasOwn(options, key), `Unknown/duplicate option: ${key}`);
    if (key === '--validate') options[key] = true;
    else { requireCondition(args[i + 1] && !args[i + 1].startsWith('--'), `Missing value: ${key}`); options[key] = args[++i]; }
  }
  requireCondition(options['--task'], 'Use --task TASK-ID (or tasks/TASK-ID.md)');
  requireCondition(['--base', '--baseline', '--snapshot', '--validate'].filter(k => options[k]).length <= 1, 'Choose one comparison/validation mode');
  const root = resolve(git(cwd, 'rev-parse', '--show-toplevel').trim());
  const requested = options['--task'];
  const taskPath = validPath(requested.endsWith('.md') ? requested : `tasks/${requested}.md`);
  requireCondition(taskPath.startsWith('tasks/') && !taskPath.startsWith('tasks/_templates/'), 'Resolve an active task, not a template');
  const task = parseTask(readFileSync(resolve(root, taskPath), 'utf8'));
  requireCondition(task.task_id === taskPath.slice(6, -3), 'Task filename must match task_id');
  requireCondition(task.status !== 'DRAFT', 'DRAFT task grants no implementation authority');
  for (const path of [...task.required_reading, ...task.referenced_contracts]) requireCondition(existsSync(resolve(root, path)), `Missing task reference: ${path}`);
  const ownershipText = readFileSync(resolve(root, 'docs/implementation/ownership.md'), 'utf8');
  const rules = parseOwnership(ownershipText);
  if (options['--validate']) { console.log(`Task metadata PASS: ${task.task_id}`); return 0; }
  const head = git(root, 'rev-parse', 'HEAD').trim();
  if (options['--snapshot']) {
    const path = localEvidencePath(root, options['--snapshot']);
    requireCondition(!existsSync(path), 'Snapshot already exists; refusing to overwrite audit evidence');
    mkdirSync(dirname(path), { recursive: true });
    const snapshot = { version: 1, head, task_id: task.task_id, authority: taskAuthority(task), ownership: digest(ownershipText), files: inventory(root) };
    writeFileSync(path, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' });
    console.log(`Snapshot captured (not scope approval): ${relative(root, path)}\nInitial dirty paths:\n${gitChangedPaths(root).join('\n') || '(none)'}`);
    return 0;
  }
  let paths;
  let mode;
  if (options['--baseline']) {
    const snapshot = JSON.parse(readFileSync(localEvidencePath(root, options['--baseline']), 'utf8'));
    requireCondition(snapshot.version === 1 && snapshot.files && typeof snapshot.files === 'object' && !Array.isArray(snapshot.files), 'Invalid baseline format');
    requireCondition(snapshot.head === head && snapshot.task_id === task.task_id, 'Baseline HEAD/task changed; STOP and review');
    requireCondition(snapshot.authority === taskAuthority(task) && snapshot.ownership === digest(ownershipText), 'Baseline task authority/ownership changed; STOP and review');
    for (const [path, value] of Object.entries(snapshot.files)) {
      validPath(path);
      requireCondition(typeof value === 'string' && /^(file|link):[0-7]+:[a-f0-9]{64}$/.test(value), `Invalid baseline digest: ${path}`);
    }
    paths = deltaPaths(snapshot.files, inventory(root));
    mode = `reviewed local baseline ${options['--baseline']}`;
  } else {
    const base = options['--base'] ?? 'HEAD';
    requireCondition(!base.startsWith('-'), 'Invalid base reference');
    git(root, 'rev-parse', '--verify', `${base}^{commit}`);
    paths = gitChangedPaths(root, base);
    mode = `Git base ${base} + worktree/untracked`;
  }
  const failures = checkPaths(task, paths, rules);
  console.log(`Task: ${task.task_id}\nMode: ${mode}\nChanged paths (${paths.length}):\n${paths.sort().join('\n') || '(none)'}`);
  if (failures.length) {
    for (const item of failures) console.error(`SCOPE VIOLATION\nTask: ${task.task_id}\nUnauthorized path: ${item.path}\nExpected ownership: ${item.owner}\nReason: ${item.reason}`);
    console.error('Result: FAIL — STOP; report dependency, do not expand scope.');
    return 1;
  }
  console.log('Result: PASS (path scope only; semantic review and contract/boundary checks still required)');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = runCLI(process.argv.slice(2)); }
  catch (error) { console.error(`Task scope FAIL: ${error.message}`); process.exitCode = 1; }
}
