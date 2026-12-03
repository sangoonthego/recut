import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';

const types = ['CONTRACT', 'BE', 'FE', 'AI', 'INTEGRATION', 'GOVERNANCE_POLICY'];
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
  for (const key of Object.keys(task)) requireCondition([...fields, 'generated_paths', 'compiler_cache_untrack_paths', 'supporting_changes'].includes(key), `Unknown metadata: ${key}`);
  requireCondition(typeof task.task_id === 'string' && /^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(task.task_id), 'Invalid task_id');
  requireCondition(types.includes(task.task_type), 'Invalid task_type');
  requireCondition(owners.includes(task.owner), 'Invalid owner');
  requireCondition(typeof task.feature === 'string' && task.feature.trim().length > 0, 'Missing feature');
  requireCondition(['DRAFT', 'READY', 'ACTIVE', 'DONE', 'PARTIAL', 'BLOCKED', 'FROZEN'].includes(task.status), 'Invalid status');
  requireCondition(task.status !== 'FROZEN' || task.task_type === 'CONTRACT', 'FROZEN status requires CONTRACT');
  for (const key of ['contract_mutation', 'cross_layer_mutation']) requireCondition(typeof task[key] === 'boolean', `${key} must be a boolean`);
  requireCondition(!task.contract_mutation || task.task_type === 'CONTRACT', 'Only CONTRACT may mutate shared contract sources');
  requireCondition(!task.cross_layer_mutation || ['CONTRACT', 'INTEGRATION'].includes(task.task_type), 'Ordinary BE/FE/AI cannot authorize cross-layer mutation');
  if (['BE', 'FE', 'AI'].includes(task.task_type)) requireCondition(task.owner === task.task_type, 'Ordinary task owner must match its layer');
  if (['CONTRACT', 'INTEGRATION'].includes(task.task_type)) requireCondition(['SHARED', 'GOV'].includes(task.owner), 'Shared task requires SHARED/GOV owner');
  if (task.task_type === 'GOVERNANCE_POLICY') requireCondition(task.owner === 'GOV', 'Governance policy requires GOV owner');
  task.generated_paths ??= [];
  task.compiler_cache_untrack_paths ??= [];
  if (task.supporting_changes === undefined) task.supporting_changes = [];
  requireCondition(Array.isArray(task.supporting_changes), 'supporting_changes must be an array');
  for (const record of task.supporting_changes) {
    requireCondition(record && typeof record === 'object' && !Array.isArray(record), 'Invalid support record');
    requireCondition(Object.keys(record).length === 4 && ['path', 'necessity', 'intent_preserved', 'validation'].every(key =>
      typeof record[key] === 'string' && record[key].trim().length > 0), 'Support requires path, necessity, intent_preserved and validation');
    validPath(record.path);
    requireCondition(supportSurface(record.path), `Not a neutral supporting surface: ${record.path}`);
    requireCondition(!record.path.startsWith('tasks/') || record.path === `tasks/${task.task_id}.md`, 'Supporting metadata belongs to the active task only');
    requireCondition(!task.protected_paths.some(p => matches(record.path, p)), `Supporting record cannot override protection: ${record.path}`);
  }
  requireCondition(new Set(task.supporting_changes.map(r => r.path)).size === task.supporting_changes.length, 'Duplicate supporting paths');
  for (const key of ['allowed_paths', 'protected_paths', 'generated_paths', 'required_reading', 'referenced_contracts']) {
    requireCondition(Array.isArray(task[key]), `${key} must be an array`);
    for (const path of task[key]) validPath(path, key.endsWith('_paths'));
    requireCondition(new Set(task[key]).size === task[key].length, `Duplicate paths in ${key}`);
  }
  requireCondition(task.allowed_paths.length > 0 && task.protected_paths.length > 0 && task.required_reading.length > 0, 'Scope/protection/reading cannot be empty');
  requireCondition(!task.generated_paths.length || (task.task_type === 'CONTRACT' && task.contract_mutation), 'Generated outputs require an authorized CONTRACT task');
  requireCondition(Array.isArray(task.compiler_cache_untrack_paths), 'compiler_cache_untrack_paths must be an array');
  requireCondition(new Set(task.compiler_cache_untrack_paths).size === task.compiler_cache_untrack_paths.length, 'Duplicate compiler cache paths');
  for (const path of task.compiler_cache_untrack_paths) {
    validPath(path);
    requireCondition(compilerCachePermission(task, path), 'Compiler cache untracking requires INTEGRATION/GOV, cross-layer permission and an exact allowed root tsconfig*.tsbuildinfo path');
  }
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

// Supporting evidence cannot grant policy revisions, product sources, contracts or DB changes.
// Semantic necessity still requires agent/reviewer evidence; this is not an intent inference engine.
function supportSurface(path) {
  return path === '.gitignore' || ['playwright.config.ts', 'vitest.config.ts'].includes(path)
    || /^docs\/(?!architecture\/|implementation\/ownership\.md).*\.md$/.test(path)
    || /^tasks\/(?!README\.md$|_templates\/)[^/]+\.md$/.test(path)
    || /^tests\/(?:frontend|e2e|database)\//.test(path) || /^tests\/[^/]+\.test\.ts$/.test(path)
    || /^(?:README\.md|(?:src|server|ai)\/(?:.*\/)?README\.md)$/.test(path);
}

function compilerCachePermission(task, path) {
  return task.task_type === 'INTEGRATION' && task.owner === 'GOV' && task.cross_layer_mutation === true
    && task.contract_mutation === false && /^tsconfig(?:\.[A-Za-z0-9_-]+)?\.tsbuildinfo$/.test(path)
    && task.allowed_paths.includes(path) && task.compiler_cache_untrack_paths?.includes(path);
}

export function checkPaths(task, paths, rules, { untrackedCompilerCaches = [] } = {}) {
  const failures = [];
  const allowedOwners = { BE: ['BE', 'GOV', 'DOCS'], FE: ['FE', 'GOV', 'DOCS'], AI: ['AI', 'GOV', 'DOCS'],
    CONTRACT: ['SHARED', 'GOV', 'DOCS', 'TOOLING', 'GENERATED'], INTEGRATION: owners,
    GOVERNANCE_POLICY: ['GOV', 'DOCS', 'TOOLING'] };
  for (const path of [...new Set(paths)].sort()) {
    validPath(path);
    const owner = ownerOf(path, rules);
    const supporting = task.supporting_changes?.some(r => r.path === path && supportSurface(path));
    let reason;
    if (task.protected_paths.some(p => matches(path, p))) reason = 'Protected path (protection overrides allow)';
    else if (!task.allowed_paths.some(p => matches(path, p)) && !supporting) reason = 'Outside expected paths; record necessary neutral support or diagnose new intent';
    else if (owner === 'UNMAPPED') reason = 'Ownership is not registered';
    // These two legacy README paths are governance documentation, not machine sources.
    // Expected/protected paths, SHARED ownership and cross-layer guards still apply.
    else if ((/^contracts\/(?:openapi|schemas)\//.test(path)
      && !['contracts/openapi/README.md', 'contracts/schemas/README.md'].includes(path)) || path.startsWith('database/schema/')) {
      if (task.task_type !== 'CONTRACT' || !task.contract_mutation) reason = 'Shared source mutation requires CONTRACT + contract_mutation';
    }
    const cacheUntrack = compilerCachePermission(task, path) && untrackedCompilerCaches.includes(path);
    if (!reason && owner === 'GENERATED' && !task.generated_paths.some(p => matches(path, p)) && !cacheUntrack) reason = 'Undeclared generated output (never hand-edit)';
    if (!reason && !allowedOwners[task.task_type].includes(owner) && !(supporting && owner === 'TOOLING')) reason = 'Task type cannot mutate this owner';
    if (!reason && task.task_type === 'INTEGRATION' && !task.cross_layer_mutation && ['BE', 'FE', 'AI', 'SHARED', 'TOOLING'].includes(owner) && !(supporting && owner === 'TOOLING')) reason = 'Integration wiring requires explicit cross_layer_mutation';
    if (reason) failures.push({ path, owner, reason });
  }
  return failures;
}

const digest = value => createHash('sha256').update(value).digest('hex');
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const nulPaths = output => output.split('\0').filter(Boolean);

// No CLI bypass flag: cache permission needs actual staged Git deletion and retained ignored files.
function verifiedCompilerCacheUntracks(root, task, base) {
  if (!task.compiler_cache_untrack_paths.length) return [];
  const tracked = new Set(nulPaths(git(root, 'ls-files', '--cached', '-z')));
  const deleted = new Set(nulPaths(git(root, 'diff', '--cached', '--diff-filter=D', '--name-only', '-z', base, '--', ...task.compiler_cache_untrack_paths)));
  return task.compiler_cache_untrack_paths.filter(path => {
    if (!compilerCachePermission(task, path) || tracked.has(path) || !deleted.has(path)) return false;
    const local = resolve(root, path);
    if (!existsSync(local) || !lstatSync(local).isFile()) return false;
    try { git(root, 'check-ignore', '--no-index', '--quiet', '--', path); return true; }
    catch (error) { if (error.status === 1) return false; throw error; }
  });
}

export function gitChangedPaths(root, base = 'HEAD') {
  return [...new Set([...nulPaths(git(root, 'diff', '--name-only', '-z', '--no-renames', base, '--')),
    ...nulPaths(git(root, 'diff', '--cached', '--name-only', '-z', '--no-renames', base, '--')),
    ...nulPaths(git(root, 'ls-files', '--others', '--exclude-standard', '-z'))])];
}

/** Diff review without task metadata. It cannot infer or grant permission from a prompt. */
function checkWorkingDiff(root, base) {
  requireCondition(!base.startsWith('-'), 'Invalid base reference');
  const commit = git(root, 'rev-parse', '--verify', `${base}^{commit}`).trim();
  const rules = parseOwnership(git(root, 'show', `${commit}:docs/architecture/app-architecture.md`));
  const protectedHistory = new Set(nulPaths(git(root, 'ls-tree', '-r', '--name-only', '-z', commit,
    '--', 'contracts/frozen', 'database/migrations')).map(path => path.toLowerCase()));
  const paths = gitChangedPaths(root, commit).sort();
  const failures = [];
  const touchedOwners = new Set();
  console.log(`Diff review against ${commit} (${paths.length} changed paths)`);
  for (const path of paths) {
    validPath(path);
    const owner = ownerOf(path, rules);
    const lower = path.toLowerCase();
    const parts = lower.split('/');
    const filename = parts.at(-1);
    touchedOwners.add(owner);
    console.log(`  ${owner}: ${path}`);
    if (parts.some(part => ['.git', '.recut-data', '.agent-runs', '.aws', '.ssh'].includes(part))
        || (filename.startsWith('.env') && filename !== '.env.example')) {
      failures.push(`${path}: protected credential or local evidence path`);
    } else if (protectedHistory.has(lower)) {
      failures.push(`${path}: preserve the reviewed migration or freeze record; add a successor`);
    } else if (owner === 'UNMAPPED') {
      failures.push(`${path}: ownership is not registered`);
    }
  }
  if (failures.length) {
    for (const failure of failures) console.error(`SCOPE VIOLATION: ${failure}`);
    return 1;
  }
  if (touchedOwners.size > 1 || [...touchedOwners].some(owner => !['FE', 'BE', 'AI', 'DOCS'].includes(owner))) {
    console.log('Review required for the affected owners and protected or shared changes.');
  }
  console.log('Result: PASS (diff safeguards only; prompt scope, authority and quality checks are separate)');
  return 0;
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
  const { status: _status, supporting_changes: _supportingEvidence, compiler_cache_untrack_paths, ...authority } = task;
  // Preserve older baseline hashes for tasks without this new, optional permission.
  if (compiler_cache_untrack_paths?.length) authority.compiler_cache_untrack_paths = compiler_cache_untrack_paths;
  return digest(JSON.stringify(Object.fromEntries(Object.entries(authority).sort(([a], [b]) => a.localeCompare(b)))));
}

// Logical names are portable; only disposable execution evidence lives in OS temp.
// The common Git directory groups existing worktrees without duplicating source trees.
export function evidenceRoot(root) {
  // Git expands Windows short-path aliases consistently for CLI and imported callers.
  const common = realpathSync(git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim());
  const temp = realpathSync(tmpdir());
  const destination = resolve(temp, 'recut-evidence', digest(common).slice(0, 24));
  requireCondition(!destination.startsWith(realpathSync(root) + sep)
    && !destination.startsWith(common + sep), 'Evidence must remain outside repository/Git storage');
  return destination;
}

export function localEvidencePath(root, value) {
  validPath(value);
  requireCondition(!value.split('/').some(part => ['.recut-data', '.agent-runs'].includes(part.toLowerCase()))
    && value.endsWith('.json'), 'Use an external OS-temp logical JSON artifact; banned/legacy repository storage is not supported');
  const base = evidenceRoot(root);
  const path = resolve(base, value);
  requireCondition(path.startsWith(base + sep), 'Evidence path escapes temporary storage');
  // Refuse junction/symlink aliases as well as traversal, even for read-only baselines.
  for (let cursor = path; cursor !== dirname(cursor); cursor = dirname(cursor)) {
    if (existsSync(cursor)) {
      const info = lstatSync(cursor);
      requireCondition(!info.isSymbolicLink(), 'Evidence path contains a link/junction');
      requireCondition(cursor === path ? info.isFile() : info.isDirectory(), 'Evidence path is not a regular artifact/directory');
    }
  }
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
  requireCondition(options['--task'] || !['--baseline', '--snapshot', '--validate'].some(k => options[k]),
    'Legacy metadata and snapshot modes require --task TASK-ID');
  requireCondition(['--base', '--baseline', '--snapshot', '--validate'].filter(k => options[k]).length <= 1, 'Choose one comparison/validation mode');
  const root = resolve(git(cwd, 'rev-parse', '--show-toplevel').trim());
  if (!options['--task']) return checkWorkingDiff(root, options['--base'] ?? 'HEAD');
  const requested = options['--task'];
  const taskPath = validPath(requested.endsWith('.md') ? requested : `tasks/${requested}.md`);
  requireCondition(taskPath.startsWith('tasks/') && !taskPath.startsWith('tasks/_templates/'), 'Resolve an active task, not a template');
  requireCondition(existsSync(resolve(root, taskPath)), 'Task file missing: legacy --task requires an existing record; use diff review without --task for prompt-based work');
  const task = parseTask(readFileSync(resolve(root, taskPath), 'utf8'));
  requireCondition(task.task_id === taskPath.slice(6, -3), 'Task filename must match task_id');
  requireCondition(task.status !== 'DRAFT', 'DRAFT task grants no implementation authority');
  for (const path of [...task.required_reading, ...task.referenced_contracts]) requireCondition(existsSync(resolve(root, path)), `Missing task reference: ${path}`);
  const ownershipText = readFileSync(resolve(root, 'docs/architecture/app-architecture.md'), 'utf8');
  const rules = parseOwnership(ownershipText);
  if (options['--validate']) { console.log(`Task metadata PASS: ${task.task_id}`); return 0; }
  const head = git(root, 'rev-parse', 'HEAD').trim();
  if (options['--snapshot']) {
    const path = localEvidencePath(root, options['--snapshot']);
    requireCondition(!existsSync(path), 'Snapshot already exists; refusing to overwrite audit evidence');
    mkdirSync(dirname(path), { recursive: true });
    const snapshot = { version: 1, head, task_id: task.task_id, authority: taskAuthority(task), ownership: digest(ownershipText), files: inventory(root) };
    writeFileSync(path, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' });
    console.log(`Snapshot captured (not scope approval): ${options['--snapshot']} in OS temporary storage\nInitial dirty paths:\n${gitChangedPaths(root).join('\n') || '(none)'}`);
    return 0;
  }
  let paths;
  let mode;
  let comparisonBase;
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
    comparisonBase = snapshot.head;
    mode = `reviewed local baseline ${options['--baseline']}`;
  } else {
    const base = options['--base'] ?? 'HEAD';
    requireCondition(!base.startsWith('-'), 'Invalid base reference');
    git(root, 'rev-parse', '--verify', `${base}^{commit}`);
    paths = gitChangedPaths(root, base);
    comparisonBase = base;
    mode = `Git base ${base} + worktree/untracked`;
  }
  const failures = checkPaths(task, paths, rules, { untrackedCompilerCaches: verifiedCompilerCacheUntracks(root, task, comparisonBase) });
  console.log(`Task: ${task.task_id}\nMode: ${mode}\nChanged paths (${paths.length}):\n${paths.sort().join('\n') || '(none)'}`);
  for (const record of task.supporting_changes.filter(r => paths.includes(r.path))) {
    console.log(`SUPPORTING CHANGE (semantic review required)\nPath: ${record.path}\nNecessity: ${record.necessity}\nIntent preserved: ${record.intent_preserved}\nValidation: ${record.validation}`);
  }
  if (failures.length) {
    for (const item of failures) console.error(`SCOPE VIOLATION\nTask: ${task.task_id}\nUnauthorized path: ${item.path}\nExpected ownership: ${item.owner}\nReason: ${item.reason}`);
    console.error('Result: FAIL — classify AUTO_RESOLVE / SELF_EXPAND_WITHIN_TASK / HARD_STOP; preserve hard boundaries, diagnose before blocking.');
    return 1;
  }
  console.log('Result: PASS (path scope only; semantic review and contract/boundary checks still required)');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = runCLI(process.argv.slice(2)); }
  catch (error) { console.error(`Task scope FAIL: ${error.message}`); process.exitCode = 1; }
}
