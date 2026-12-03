import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDocumentation, markdownInventory, operationalText, permanentMarkdown } from '../../scripts/check-docs.mjs';
import { parseTask, parseOwnership, ownerOf } from '../../scripts/check-task-scope.mjs';
import { taskRoleBlocks } from './markdown-fixture.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const read = path => readFileSync(resolve(repo, path), 'utf8');
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function taskExample(id, status = 'ACTIVE') {
  const template = read('tasks/_templates/TASK.md');
  const block = taskRoleBlocks(template).find(([, type]) => type === 'GOVERNANCE_POLICY');
  assert.ok(block, 'Template must contain the GOVERNANCE_POLICY role');
  const metadata = block[2]
    .replace('TEMPLATE-GOVERNANCE-POLICY', id).replace('status: DRAFT', `status: ${status}`);
  const body = template.slice(template.indexOf('## Objective'), template.indexOf('## Role examples'))
    .replaceAll('../../', '../');
  return `---\n${metadata}\n---\n\n${body}\n## Active teamwork summary\n\nIsolated fixture only; not repository task authority.\n`;
}

function fixture(fn) {
  const root = mkdtempSync(resolve(tmpdir(), 'recut-docs-test-'));
  const put = (path, value) => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), value); };
  const ensure = path => {
    if (!existsSync(resolve(root, path))) put(path, existsSync(resolve(repo, path)) ? read(path) : '{}');
  };
  try {
    git(root, 'init', '--quiet');
    put('.gitignore', '.scratch/\n.agent-runs/\n');
    for (const path of markdownInventory(repo)) {
      put(path, read(path));
      for (const link of operationalText(read(path)).matchAll(/\]\(([^)]+)\)/g)) {
        const url = link[1].split('#')[0];
        if (!url || /^(https?:|mailto:)/.test(url)) continue;
        const target = resolve(dirname(resolve(repo, path)), decodeURI(url.replace(/^<|>$/g, '')));
        ensure(target.slice(resolve(repo).length + 1).split(sep).join('/'));
      }
      if (/^tasks\/[A-Z0-9]+(?:-[A-Z0-9]+)+\.md$/.test(path)) {
        const task = parseTask(read(path));
        for (const dependency of [...task.required_reading, ...task.referenced_contracts]) ensure(dependency);
      }
    }
    ensure('contracts/frozen/control-script-v1.json');
    put('tasks/TEST-DOCS-01.md', taskExample('TEST-DOCS-01'));
    git(root, 'add', '.');
    git(root, '-c', 'user.name=Docs Fixture', '-c', 'user.email=docs@example.invalid', 'commit', '--quiet', '-m', 'Isolated documentation fixture');
    assert.deepEqual(checkDocumentation(root).failures, []);
    return fn({ root, put, git: (...args) => git(root, ...args) });
  } finally {
    assert.ok(root.startsWith(resolve(tmpdir()) + sep) && root.includes('recut-docs-test-'));
    rmSync(root, { recursive: true, force: true });
  }
}

test('real checkout passes strict documentation validation', () => {
  assert.deepEqual(checkDocumentation(repo).failures, []);
});

test('historical landing and tooling closures require the exact reviewed evidence', () => fixture(({ root, put }) => {
  for (const id of ['FE-LANDING-LANGUAGE-01', 'TOOL-UI-INSPECT-01']) {
    const path = `tasks/${id}.md`;
    const record = read(path);
    put(path, record.replace('## Run Evidence', '## Run Evidence\n\nUnreviewed verification.'));
    assert.ok(checkDocumentation(root).failures.includes(`Additional task requires lifecycle review: ${path}`));
    put(path, record);
  }
}));

test('approved baseline counts effective files, six skills and registered owners', () => {
  const result = checkDocumentation(repo);
  assert.equal(result.count, result.files.length, 'Effective count must include pending permanent files');
  assert.ok(result.count >= permanentMarkdown.length);
  assert.equal(permanentMarkdown.filter(p => p.startsWith('.agents/skills/')).length, 6);
  const architecture = read('docs/architecture/app-architecture.md');
  const ownership = parseOwnership(architecture);
  assert.equal(ownership.length, 58, 'All 57 original rows remain plus the exact documentation row');
  assert.deepEqual(ownership.filter(rule => ['src/**', 'server/**', 'ai/**', 'contracts/generated/**', 'database/migrations/**'].includes(rule.pattern)), [
    { pattern: 'contracts/generated/**', owner: 'GENERATED' },
    { pattern: 'database/migrations/**', owner: 'BE' },
    { pattern: 'server/**', owner: 'BE' },
    { pattern: 'src/**', owner: 'FE' },
    { pattern: 'ai/**', owner: 'AI' },
  ]);
});

// Read-only discovery simulations, not model runs or authorization to implement.
// Token counts are UTF-8 bytes/4 plus a 100-token synthetic scenario brief;
// complete task authority/contracts/source must be loaded before real implementation.
const routingScenarios = [
  {
    "name": "Control Script backend",
    "docs": [
      [
        "AGENTS.md"
      ],
      [
        "server/README.md"
      ],
      [
        ".agents/skills/backend/SKILL.md"
      ],
      [
        "docs/report/current-state.md",
        "Current phase"
      ],
      [
        "docs/architecture/app-architecture.md",
        "Module boundaries"
      ],
      [
        "docs/architecture/app-architecture.md",
        "SEQ-GEN-04 — Async lifecycle"
      ],
      [
        "docs/architecture/app-architecture.md",
        "Mutation permission"
      ],
      [
        "contracts/README.md",
        "Lifecycle and mutation policy"
      ],
      [
        "docs/quality/qa-strategy.md",
        "Backend testcase workflow"
      ],
      [
        "database/README.md",
        "DB safety"
      ]
    ],
    "expand": [
      "docs/product/control-script-contract.md",
      "contracts/frozen/control-script-v1.json",
      "contracts/openapi/public.json",
      "contracts/schemas/foundation.json",
      "server/src/modules/",
      "server/src/workflows/",
      "tests/job-regression.test.ts",
      "tests/database/"
    ]
  },
  {
    "name": "AI provider",
    "docs": [
      [
        "AGENTS.md"
      ],
      [
        ".agents/skills/ai-pipeline/SKILL.md"
      ],
      [
        "docs/report/current-state.md",
        "Current phase"
      ],
      [
        "ai/README.md",
        "Current implementation"
      ],
      [
        "ai/README.md",
        "Node ↔ Python boundary"
      ],
      [
        "ai/README.md",
        "Gemini Control Script handoff"
      ],
      [
        "contracts/README.md",
        "Sources"
      ]
    ],
    "expand": [
      "contracts/openapi/internal-ai.json",
      "contracts/schemas/foundation.json",
      "ai/providers/control-script.ts",
      "ai/providers/control-script-gemini.ts",
      "ai/prompts/control-script.ts",
      "ai/capabilities/control-script-generation.ts",
      "ai/evaluation/control-script-gemini.test.ts"
    ]
  },
  {
    "name": "Database migration",
    "docs": [
      [
        "AGENTS.md"
      ],
      [
        ".agents/skills/backend/SKILL.md"
      ],
      [
        "docs/report/current-state.md",
        "Current phase"
      ],
      [
        "database/README.md"
      ],
      [
        "docs/architecture/app-architecture.md",
        "Mutation permission"
      ]
    ],
    "expand": [
      "database/schema/recut-db-v1.dbml",
      "database/schema/recut-db-v1.sql",
      "server/src/shared/database/schema.ts",
      "database/migrations/meta/_journal.json",
      "drizzle.config.ts",
      "tests/database/"
    ]
  }
];

test('backend guide is mandatory and approved steady-state budget is thirty-two', () => {
  const result = checkDocumentation(repo);
  assert.ok(permanentMarkdown.includes('server/README.md'));
  assert.equal(result.budget, 32);
  assert.equal(result.temporaryExcess, Math.max(0, result.count - 32));
  fixture(({ root }) => {
    unlinkSync(resolve(root, 'server/README.md'));
    assert.ok(checkDocumentation(root).failures.includes('Missing authoritative Markdown: server/README.md'));
  });
});

test('BE router explicitly loads the guide before the skill without scoped README proliferation', () => {
  const row = read('AGENTS.md').split(/\r?\n/).find(line => line.startsWith('| BE |'));
  assert.ok(row.includes('approved task/ownership'));
  assert.ok(row.includes('(server/README.md)'));
  assert.ok(row.indexOf('(server/README.md)') < row.indexOf('(.agents/skills/backend/SKILL.md)'));
  assert.ok(row.includes('expand only when needed'));
  assert.deepEqual(markdownInventory(repo).filter(path => path.startsWith('server/')), ['server/README.md']);
  const guide = read('server/README.md').replaceAll('\r\n', '\n');
  for (const heading of ['Architecture Overview', 'Where New Code Goes', 'How to Implement a New Feature',
    'Dependency Rules', 'Legacy Migration Policy', 'Validation Checklist', 'Authoritative References']) {
    assert.ok(guide.includes('## ' + heading), heading);
  }
  for (const phrase of ['IMPLEMENTED', 'LEGACY_RETAINED', 'TARGET', 'FUTURE', 'contract-only',
    'No Fastify/Drizzle/provider SDK', 'shared Neon', 'Test Contract']) assert.ok(guide.includes(phrase), phrase);
  assert.ok(Math.ceil(Buffer.byteLength(guide, 'utf8') / 4) <= 800, 'Keep the initial guide concise; byte heuristic, not exact tokenizer');
});

test('exact guide documentation ownership preserves backend source ownership', () => {
  const rules = parseOwnership(read('docs/architecture/app-architecture.md'));
  assert.deepEqual(rules.find(rule => rule.pattern === 'server/README.md'), { pattern: 'server/README.md', owner: 'DOCS' });
  assert.ok(rules.findIndex(rule => rule.pattern === 'server/README.md') < rules.findIndex(rule => rule.pattern === 'server/**'));
  assert.equal(rules.filter(rule => rule.pattern !== 'server/README.md').length, 57);
  assert.equal(ownerOf('server/README.md', rules), 'DOCS');
  for (const path of ['server/src/main.ts', 'server/src/app/bootstrap/start-backend.ts',
    'server/src/modules/foundation/domain/records.ts']) assert.equal(ownerOf(path, rules), 'BE');
});

test('GOV-LC-002: reviewed guide task may complete; unrelated and lookalike DONE tasks still require lifecycle review', () => fixture(({ root, put }) => {
  put('tasks/BE-DEVELOPER-GUIDE-01.md', taskExample('BE-DEVELOPER-GUIDE-01', 'DONE'));
  assert.deepEqual(checkDocumentation(root).failures, []);
  put('tasks/UNREVIEWED-DOCS-01.md', taskExample('UNREVIEWED-DOCS-01', 'DONE'));
  assert.ok(checkDocumentation(root).failures.some(x => x.includes('Additional task requires lifecycle review: tasks/UNREVIEWED-DOCS-01.md')));
  // Exact GOV-LIFECYCLE-REVIEW-01 approval does not approve a similar future task.
  for (const id of ['BE-ARCH-SCAFFOLD-02', 'DB-SNAPSHOT-REPAIR-02', 'GOV-LIFECYCLE-REVIEW-02']) {
    put(`tasks/${id}.md`, taskExample(id, 'DONE'));
    assert.ok(checkDocumentation(root).failures.includes(`Additional task requires lifecycle review: tasks/${id}.md`));
  }
}));

test('GOV-LC-001: the exact reviewed architecture, snapshot and GOV tasks may complete', () => fixture(({ root, put }) => {
  for (const id of ['BE-ARCH-SCAFFOLD-01', 'DB-SNAPSHOT-REPAIR-01', 'GOV-LIFECYCLE-REVIEW-01']) {
    const path = `tasks/${id}.md`;
    put(path, read(path).replace(/^status: \w+/m, 'status: DONE'));
    assert.deepEqual(checkDocumentation(root).failures, [], id);
  }
}));

test('GOV-LC-003: reviewed completion does not bypass draft, metadata, dependency, summary or link guards', () => fixture(({ root, put }) => {
  const path = 'tasks/BE-ARCH-SCAFFOLD-01.md';
  const completed = read(path).replaceAll('\r\n', '\n').replace(/^status: \w+/m, 'status: DONE');
  const cases = [
    [completed.replace('status: DONE', 'status: DRAFT'), 'Additional task requires lifecycle review'],
    [completed.replace('task_type: BE', 'task_type: UNKNOWN'), 'Invalid task_type'],
    [completed.replace('required_reading:\n', 'required_reading:\n  - docs/missing-completion-proof.md\n'), 'Missing task authority dependency'],
    [completed + '\n## Active teamwork summary\n\nDuplicate.\n', 'exactly one teamwork summary'],
    [completed + '\n[invalid evidence](../docs/missing-completion-proof.md)\n', 'Broken local link'],
  ];
  for (const [text, expected] of cases) {
    put(path, text);
    assert.ok(checkDocumentation(root).failures.some(message => message.includes(expected)), expected);
  }
}));

function routedSection(path, title) {
  const text = read(path).replaceAll("\r\n", "\n");
  if (!title) return text;
  const lines = text.split("\n");
  const start = lines.findIndex(line => /^#{1,6} /.test(line) && line.replace(/^#+ /, "") === title);
  assert.ok(start >= 0, path + "#" + title);
  const depth = lines[start].match(/^#+/)[0].length;
  const end = lines.findIndex((line, index) => index > start && new RegExp("^#{1," + depth + "} ").test(line));
  return lines.slice(start, end < 0 ? undefined : end).join("\n");
}

for (const scenario of routingScenarios) {
  test("read-only context route: " + scenario.name, t => {
    const initial = scenario.docs.map(([path, title]) => routedSection(path, title));
    for (const path of scenario.expand) assert.ok(existsSync(resolve(repo, path)), "Missing conditional expansion: " + path);
    const estimated = Math.ceil((initial.reduce((bytes, text) => bytes + Buffer.byteLength(text, "utf8"), 0) + 400) / 4);
    t.diagnostic("Estimated initial Markdown: " + estimated + " tokens; historical common chain ~50700. Soft target 3000–7000; excludes later full task/source/contracts.");
    assert.ok(Number.isFinite(estimated) && estimated > 0);
    // The budget is intentionally not a hard test failure: safety always wins.
  });
}

test('hidden tracked and nonignored pending Markdown cannot bypass the target architecture', () => fixture(({ root, put, git }) => {
  put('.hidden/extra.md', '# Unauthorized permanent documentation');
  assert.ok(checkDocumentation(root).failures.some(x => x.includes('outside approved architecture')));
  git('add', '.hidden/extra.md');
  assert.ok(markdownInventory(root).includes('.hidden/extra.md'));
  assert.ok(checkDocumentation(root).failures.some(x => x.includes('outside approved architecture')));
  for (const extension of ['MD', 'markdown', 'mdx']) {
    // Distinct basename avoids .md/.MD aliasing on case-insensitive Windows.
    const path = '.hidden/extra-' + extension + '.' + extension;
    put(path, '# No extension-based budget bypass');
    assert.ok(checkDocumentation(root).failures.some(x => x.includes(path)));
  }
}));

test('ignored scratch is excluded while indexed deletions and new permanent files are honest', () => fixture(({ root, put }) => {
  const beforeCount = markdownInventory(root).length;
  put('.agent-runs/old/broken.md', '[old](missing.md)');
  put('.scratch/scratch.md', '[old](missing.md)');
  assert.deepEqual(checkDocumentation(root).failures, []);
  unlinkSync(resolve(root, 'public/SOURCES.md'));
  assert.ok(checkDocumentation(root).failures.includes('Missing authoritative Markdown: public/SOURCES.md'));
  assert.equal(markdownInventory(root).length, beforeCount - 1);
}));

test('broken files, anchors and mandatory SOTs are rejected', () => fixture(({ root, put }) => {
  put('README.md', read('README.md') + '\n[bad](docs/missing.md)\n[anchor](AGENTS.md#not-a-rule)\n');
  const errors = checkDocumentation(root).failures;
  assert.ok(errors.some(x => x.includes('Broken local link')));
  assert.ok(errors.some(x => x.includes('Broken Markdown anchor')));
  unlinkSync(resolve(root, 'AGENTS.md'));
  assert.ok(checkDocumentation(root).failures.includes('Missing authoritative Markdown: AGENTS.md'));
}));

test('valid newly authorized active work may exceed thirty-two; no fake DONE or deletion of open authority', () => fixture(({ root, put, git }) => {
  const before = checkDocumentation(root);
  const next = taskExample('DOC-FOLLOWUP-01');
  put('tasks/DOC-FOLLOWUP-01.md', next);
  assert.deepEqual(checkDocumentation(root).failures, []);
  assert.equal(checkDocumentation(root).count, before.count + 1);
  assert.equal(checkDocumentation(root).temporaryExcess, Math.max(0, before.count + 1 - 32));
  put('tasks/DOC-FOLLOWUP-01.md', next.replace('status: ACTIVE', 'status: DONE'));
  assert.ok(checkDocumentation(root).failures.some(x => x.includes('lifecycle review')));
  unlinkSync(resolve(root, 'tasks/TEST-DOCS-01.md'));
  git('add', '-u');
  assert.ok(checkDocumentation(root).failures.some(x => x.includes('Deleted open/frozen task authority')));
}));

test('documentation review rejects a committed deletion of open authority against the PR base', t => {
  const root = mkdtempSync(resolve(tmpdir(), 'recut-docs-pr-base-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '--quiet');
  mkdirSync(resolve(root, 'tasks'));
  const path = 'tasks/TEST-DOCS-01.md';
  writeFileSync(resolve(root, path), taskExample('TEST-DOCS-01'));
  git(root, 'add', path);
  const commit = message => git(root, '-c', 'user.name=Docs Fixture', '-c', 'user.email=docs@example.invalid', 'commit', '--quiet', '-m', message);
  commit('Open task authority');
  const base = git(root, 'rev-parse', 'HEAD').trim();
  git(root, 'rm', path);
  commit('Remove the open record');
  assert.ok(checkDocumentation(root, base).failures.includes(`Deleted open/frozen task authority: ${path}`));
});

test('invalid task metadata and duplicate teamwork summaries fail closed', () => fixture(({ root, put }) => {
  const task = taskExample('TEST-DOCS-01');
  put('tasks/TEST-DOCS-01.md', task.replace('task_type: GOVERNANCE_POLICY', 'task_type: UNKNOWN'));
  assert.ok(checkDocumentation(root).failures.some(x => x.includes('Invalid task_type')));
  put('tasks/TEST-DOCS-01.md', task + '\n## Active teamwork summary\n\nSecond writer.\n');
  assert.ok(checkDocumentation(root).failures.some(x => x.includes('exactly one teamwork summary')));
}));

for (const [style, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  const p0dIds = ['RECUT-GOLDEN-V2-ENRICHMENT', 'RECUT-P0-D-LOCAL-FOUNDATION', 'GOV-P0-D-BOUNDARY-01'];
  const p0dCompleted = id => read(`tasks/${id}.md`).replaceAll('\r\n', '\n').replace(/^status: \w+/m, 'status: DONE').replaceAll('\n', newline);
  test(`GOV-P0D-LC01 ${style}: only the exact complete reviewed triple accepts DONE`, () => fixture(({ root, put }) => {
    for (const id of p0dIds) put(`tasks/${id}.md`, p0dCompleted(id));
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const id of ['RECUT-GOLDEN-V3-ENRICHMENT', 'RECUT-P0-D-LOCAL-FOUNDATION-02', 'GOV-P0-D-BOUNDARY-02']) {
      put(`tasks/${id}.md`, taskExample(id, 'DONE'));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`lifecycle review: tasks/${id}.md`)));
      unlinkSync(resolve(root, `tasks/${id}.md`));
    }
  }));
  test(`GOV-P0D-LC02 ${style}: missing, edited, invalid or incomplete member invalidates both counterpart closures`, () => fixture(({ root, put }) => {
    for (const id of p0dIds) put(`tasks/${id}.md`, p0dCompleted(id));
    for (const id of p0dIds) {
      const path = `tasks/${id}.md`, original = p0dCompleted(id);
      const counterparts = p0dIds.filter(other => other !== id);
      for (const changed of [original + newline + 'Unreviewed closure evidence.' + newline,
        original.replace('contract_mutation: false', 'contract_mutation: true'),
        original.replace('status: DONE', 'status: ACTIVE'), original.replace('status: DONE', 'status: DRAFT')]) {
        assert.notEqual(changed, original); put(path, changed);
        const errors = checkDocumentation(root).failures;
        for (const other of counterparts) assert.ok(errors.some(error => error.includes(`tasks/${other}.md`)), other);
        if (changed.includes('status: DRAFT')) assert.ok(errors.some(error => error.includes(path)), 'DRAFT is never reviewed completion');
      }
      unlinkSync(resolve(root, path));
      for (const other of counterparts) assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${other}.md`)));
      put(path, original); assert.deepEqual(checkDocumentation(root).failures, []);
    }
  }));
  const p0cIds = ['RECUT-P0-C-GOLDEN-FIXTURE', 'GOV-P0-C-VERIFY-CLOSE-01'];
  const p0cCompleted = id => read(`tasks/${id}.md`).replaceAll('\r\n', '\n').replace(/^status: \w+/m, 'status: DONE').replaceAll('\n', newline);
  test(`GOV-P0C-LC01 ${style}: exact complete reviewed pair accepts DONE; future IDs and DRAFT do not`, () => fixture(({ root, put }) => {
    for (const id of p0cIds) put(`tasks/${id}.md`, p0cCompleted(id));
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const id of ['RECUT-P0-C-GOLDEN-FIXTURE-02', 'GOV-P0-C-VERIFY-CLOSE-02']) {
      put(`tasks/${id}.md`, taskExample(id, 'DONE'));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`lifecycle review: tasks/${id}.md`)));
      unlinkSync(resolve(root, `tasks/${id}.md`));
    }
    for (const id of p0cIds) {
      put(`tasks/${id}.md`, p0cCompleted(id).replace('status: DONE', 'status: DRAFT'));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`lifecycle review: tasks/${id}.md`)));
      put(`tasks/${id}.md`, p0cCompleted(id));
    }
  }));
  test(`GOV-P0C-LC02 ${style}: stale evidence, scope and incomplete or absent counterpart invalidate paired closure`, () => fixture(({ root, put }) => {
    for (const id of p0cIds) put(`tasks/${id}.md`, p0cCompleted(id));
    for (const id of p0cIds) {
      const path = `tasks/${id}.md`, original = p0cCompleted(id);
      const counterpart = p0cIds.find(other => other !== id);
      for (const changed of [original + newline + 'Unreviewed acceptance claim.' + newline,
        original.replace('contract_mutation: false', 'contract_mutation: true'),
        original.replace('status: DONE', 'status: ACTIVE')]) {
        assert.notEqual(changed, original);
        put(path, changed);
        // Invalid counterpart metadata can fail parsing before the lifecycle diagnostic;
        // either path must refuse the unchanged DONE record on the other side.
        assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${counterpart}.md`)));
      }
      unlinkSync(resolve(root, path));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`lifecycle review: tasks/${counterpart}.md`)));
      put(path, original);
      assert.deepEqual(checkDocumentation(root).failures, []);
    }
  }));
  const encode = text => text.replaceAll('\r\n', '\n').replaceAll('\n', newline);
  test(`${style}: only exact reviewed FE/GOV DONE records retain closure`, () => fixture(({ root, put }) => {
    // GOV-LIFECYCLE-REVIEW-01 explicitly approved the exact BE architecture task too.
    for (const id of ['FE-BASELINE-01', 'GOV-FE-BASELINE-CLOSE-01', 'BE-ARCH-SCAFFOLD-01']) {
      const text = read(`tasks/${id}.md`);
      assert.equal(parseTask(text).status, 'DONE', 'Reviewed records must carry actual completed evidence');
      put(`tasks/${id}.md`, encode(text));
    }
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const id of ['UNREVIEWED-DOCS-01', 'BE-ARCH-SCAFFOLD-02']) {
      put(`tasks/${id}.md`, encode(taskExample(id, 'DONE')));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`lifecycle review: tasks/${id}.md`)));
    }
  }));
  test(`${style}: stale evidence/scope and invalid acceptance cannot self-authorize reviewed DONE`, () => fixture(({ root, put }) => {
    for (const id of ['FE-BASELINE-01', 'GOV-FE-BASELINE-CLOSE-01']) {
      const path = `tasks/${id}.md`; const original = read(path).replaceAll('\r\n', '\n');
      for (const changed of [original + '\nUnreviewed acceptance claim.\n',
        original.replace('contract_mutation: false', 'contract_mutation: true'),
        original.replace('## Acceptance Criteria', '## Missing acceptance'),
        original.replace('  - AGENTS.md', '  - CLAUDE.md'),
        original.replace('status: DONE', 'status: DRAFT')]) {
        assert.notEqual(changed, original, 'Negative fixture must actually mutate its review record');
        put(path, encode(changed));
        assert.ok(checkDocumentation(root).failures.some(error => error.includes(path)), path);
      }
      put(path, encode(original));
      assert.deepEqual(checkDocumentation(root).failures, []);
    }
  }));
  test(`${style}: FE DONE requires present, valid and completed governing review`, () => fixture(({ root, put }) => {
    const path = 'tasks/GOV-FE-BASELINE-CLOSE-01.md';
    const original = read(path).replaceAll('\r\n', '\n');
    for (const changed of [original.replace('status: DONE', 'status: ACTIVE'),
      original.replace('owner: GOV', 'owner: FE'), taskExample('GOV-FE-BASELINE-CLOSE-01', 'DONE')]) {
      put(path, encode(changed));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes('tasks/FE-BASELINE-01.md')));
    }
    unlinkSync(resolve(root, path));
    assert.ok(checkDocumentation(root).failures.some(error => error.includes('tasks/FE-BASELINE-01.md')));
    put(path, encode(original));
    assert.deepEqual(checkDocumentation(root).failures, []);
  }));
  test(`${style}: documentation accepts active authority but rejects missing/invalid approval and lifecycle`, () => fixture(({ root, put }) => {
    const text = taskExample('TEST-DOCS-01').replaceAll('\r\n', '\n');
    const write = value => put('tasks/TEST-DOCS-01.md', value.replaceAll('\n', newline));
    write(text);
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const [value, expected] of [
      [text.replace('## Acceptance Criteria', '## Not acceptance'), /Missing section/],
      [text.replace('task_type: GOVERNANCE_POLICY', 'task_type: UNKNOWN'), /Invalid task_type/],
      [text.replace('owner: GOV', 'owner: FE'), /requires GOV/],
      [text.replace('status: ACTIVE', 'status: DRAFT'), /lifecycle review/],
      [text.replace('status: ACTIVE', 'status: DONE'), /lifecycle review/],
      [text.replace('status: ACTIVE', 'status: FROZEN'), /requires CONTRACT/],
      [text.replace('---\n', ''), /frontmatter/],
    ]) {
      write(value);
      assert.ok(checkDocumentation(root).failures.some(error => expected.test(error)), expected.toString());
    }
  }));
}

test('frozen historical review identifier resolves to byte-bound original evidence, never a new freeze', () => {
  const frozen = JSON.parse(read('contracts/frozen/control-script-v1.json'));
  assert.equal(frozen.review.record, '.agent-runs/cs-contract-01/05-final-review.md');
  assert.equal(frozen.review.verdict, 'APPROVED');
  const task = read('tasks/CS-CONTRACT-01.md');
  for (const kind of ['review', 'validation']) {
    const block = task.match(new RegExp('<!-- preserved-' + kind + ':start -->\\r?\\n~~~markdown\\r?\\n([\\s\\S]*?)~~~\\r?\\n<!-- preserved-' + kind + ':end -->'));
    assert.ok(block, kind);
    const recorded = task.match(new RegExp((kind === 'review' ? 'Review' : 'Validation') + ' SHA-256: ([a-f0-9]{64})'))[1];
    assert.equal(createHash('sha256').update(block[1].replaceAll('\r\n', '\n')).digest('hex'), recorded);
  }
  assert.ok(read('contracts/README.md').includes('non-semantic evidence mapping'));
});

test('case IDs, mandatory routed safeguards and source-grounded backend acceptance survive consolidation', () => {
  const qa = read('docs/quality/qa-strategy.md');
  for (let n = 1; n <= 15; n++) assert.ok(qa.includes('JR-TC-' + String(n).padStart(3, '0')));
  for (let n = 1; n <= 10; n++) assert.ok(qa.includes('JRR-TC-' + String(n).padStart(3, '0')));
  assert.match(qa, /Given/);
  assert.match(qa, /pre-change baseline/);
  const root = read('AGENTS.md');
  for (const phrase of ['Links do not auto-load', 'Read-only tasks stay read-only', 'HARD_PROTECTED', 'ONE intervention', 'paid', 'shared-dev', 'backend skill', 'AI guide', 'database guide']) assert.ok(root.includes(phrase), phrase);
  const db = read('database/README.md');
  for (const phrase of ['ON DELETE RESTRICT', 'UUIDv4', 'vector(D)', 'shared-dev', 'production', 'Testcontainers', 'immutable', 'not a read-only smoke']) assert.ok(db.includes(phrase), phrase);
  const ai = read('.agents/skills/ai-pipeline/SKILL.md');
  for (const phrase of ['claim safety', 'input digest', 'timestamp', 'MOCK VERIFIED', 'paid providers', 'no business DB']) assert.ok(ai.toLowerCase().includes(phrase.toLowerCase()), phrase);
});

for (const [style, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  const ids = ['RECUT-P0-E-GENERATION-PREPARATION', 'GOV-P0-E-CLOSE-01'];
  const completed = id => read(`tasks/${id}.md`).replaceAll('\r\n', '\n').replace(/^status: \w+/m, 'status: DONE').replaceAll('\n', newline);
  test(`GOV-P0E-LC01 ${style}: exact reviewed pair accepts DONE; future IDs and DRAFT fail closed`, () => fixture(({ root, put }) => {
    for (const id of ids) put(`tasks/${id}.md`, completed(id));
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const id of ['RECUT-P0-E-GENERATION-PREPARATION-02', 'GOV-P0-E-CLOSE-02']) {
      put(`tasks/${id}.md`, taskExample(id, 'DONE'));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`lifecycle review: tasks/${id}.md`)));
      unlinkSync(resolve(root, `tasks/${id}.md`));
    }
    for (const id of ids) {
      put(`tasks/${id}.md`, completed(id).replace('status: DONE', 'status: DRAFT'));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${id}.md`)));
      put(`tasks/${id}.md`, completed(id));
    }
  }));
  test(`GOV-P0E-LC02 ${style}: altered evidence/scope and incomplete counterpart invalidate closure`, () => fixture(({ root, put }) => {
    for (const id of ids) put(`tasks/${id}.md`, completed(id));
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const id of ids) {
      const path = `tasks/${id}.md`, original = completed(id), other = ids.find(candidate => candidate !== id);
      for (const changed of [original + newline + 'Unreviewed closure claim.' + newline,
        original.replace('contract_mutation: false', 'contract_mutation: true'),
        original.replace('status: DONE', 'status: ACTIVE')]) {
        assert.notEqual(changed, original); put(path, changed);
        assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${other}.md`)));
      }
      unlinkSync(resolve(root, path));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${other}.md`)));
      put(path, original); assert.deepEqual(checkDocumentation(root).failures, []);
    }
  }));
}

for (const [style, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  const ids = ['RECUT-P0-F-KAGGLE-BUNDLE-01', 'GOV-P0-F-CLOSE-01'];
  const completed = id => read(`tasks/${id}.md`).replaceAll('\r\n', '\n').replace(/^status: \w+/m, 'status: DONE').replaceAll('\n', newline);
  test(`GOV-P0F-LC01 ${style}: exact reviewed pair accepts DONE; future IDs and DRAFT fail closed`, () => fixture(({ root, put }) => {
    for (const id of ids) put(`tasks/${id}.md`, completed(id));
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const id of ['RECUT-P0-F-KAGGLE-BUNDLE-02', 'GOV-P0-F-CLOSE-02']) {
      put(`tasks/${id}.md`, taskExample(id, 'DONE'));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`lifecycle review: tasks/${id}.md`)));
      unlinkSync(resolve(root, `tasks/${id}.md`));
    }
    for (const id of ids) {
      put(`tasks/${id}.md`, completed(id).replace('status: DONE', 'status: DRAFT'));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${id}.md`)));
      put(`tasks/${id}.md`, completed(id));
    }
  }));
  test(`GOV-P0F-LC02 ${style}: altered evidence/scope and incomplete counterpart invalidate closure`, () => fixture(({ root, put }) => {
    for (const id of ids) put(`tasks/${id}.md`, completed(id));
    assert.deepEqual(checkDocumentation(root).failures, []);
    for (const id of ids) {
      const path = `tasks/${id}.md`, original = completed(id), other = ids.find(candidate => candidate !== id);
      for (const changed of [original + newline + 'Unreviewed closure claim.' + newline,
        original.replace('contract_mutation: false', 'contract_mutation: true'),
        original.replace('status: DONE', 'status: ACTIVE')]) {
        assert.notEqual(changed, original); put(path, changed);
        assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${other}.md`)));
      }
      unlinkSync(resolve(root, path));
      assert.ok(checkDocumentation(root).failures.some(error => error.includes(`tasks/${other}.md`)));
      put(path, original); assert.deepEqual(checkDocumentation(root).failures, []);
    }
  }));
}
