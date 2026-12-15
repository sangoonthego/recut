import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync, existsSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTask } from './check-task-scope.mjs';

// Count hidden first-party Markdown too. The budget cannot invalidate approved active work.
export const permanentMarkdown = [
  'AGENTS.md', 'CLAUDE.md', 'README.md',
  ...['ai-pipeline', 'api-contract', 'backend', 'frontend', 'recut-domain', 'testing']
    .map(name => `.agents/skills/${name}/SKILL.md`),
  'docs/architecture/app-architecture.md', 'docs/product/pipeline-contract.md',
  'docs/product/control-script-contract.md', 'docs/engineering/tech-stack.md',
  'docs/engineering/design-system.md', 'docs/quality/qa-strategy.md', 'docs/report/current-state.md',
  'docs/design-generation-integration-spec.md', // Exact handoff authorized by Design Generation Final Contract Readiness.
  'contracts/README.md', 'database/README.md', 'ai/README.md', 'server/README.md', 'public/SOURCES.md',
  'src/features/landing-language/README.md', // Existing feature guide retained during documentation repair.
  'tasks/README.md', 'tasks/_templates/TASK.md',
];
export const baselineTasks = ['CA-AI-REAL-01', 'CS-AI-GEMINI-01', 'CS-AI-LIVE-01',
  'JOB-REGRESSION-BE-01', 'JOB-REGRESSION-PLAN-02', 'TASK-ARCH01', 'CS-CONTRACT-01', 'DOC-REDESIGN-IMPL-01',
  'BE-DEVELOPER-GUIDE-01',
  // Exact pre-merge Auth/BE document task history retained after route review in AUTH-MERGE-01.
  'AUTH-BE-01', 'AUTH-BE-02', 'AUTH-BE-PLAN-01', 'AUTH-CONTRACT-GUARD-02',
  'AUTH-DOCS-01', 'AUTH-GIT-SPLIT-01', 'AUTH-PLAN-02', 'AUTH-REVIEW-01',
  'BE-DOCS-CLEANUP-01', 'AUTH-MERGE-01']; // No general DONE exemption.
// Exact retained completions reviewed under GOV-LIFECYCLE-REVIEW-01 and
// the human-approved GOV-AUTH-GUARD-CLOSE-01 FINAL CLOSURE.
// This list accepts DONE only; it does not grant approval to DRAFT or future tasks.
export const reviewedDoneTasks = ['BE-ARCH-SCAFFOLD-01', 'DB-SNAPSHOT-REPAIR-01', 'GOV-LIFECYCLE-REVIEW-01',
  'AUTH-GUARD-01', 'GOV-AUTH-GUARD-CLOSE-01'];
export const markdownBudget = 32; // BE-DEVELOPER-GUIDE-01: README plus reviewed guide task evidence.
// Exact lifecycle review authorized by GOV-FE-BASELINE-CLOSE-01 (not baseline history).
// Digests bind the complete retained task: approval, scope, acceptance, executed gates,
// limitations and independent review. This is reviewed evidence, not runtime attestation.
// New IDs or any substantive evidence edit require another explicit lifecycle review.
const reviewedClosures = {
  'FE-BASELINE-01': 'd9b468970fb69568a6ea6cb0d0d3588240f8580ebf3c7b231a185801a264ab6b',
  'GOV-FE-BASELINE-CLOSE-01': '57c670d1277a114bbc66b50376bbfc677298a46134dcc06fbaacc631bc5ece45',
  'RECUT-P0-C-GOLDEN-FIXTURE': '9f9cb81cd0e959e0e7bf7a5d4c13e58c5087a52fb4ac35c1679815def6f97af8',
  'GOV-P0-C-VERIFY-CLOSE-01': 'ed9136665761d22406a1150c3c41a10cee74f573a016f4d0dfb3b266ab1dfece',
  'RECUT-GOLDEN-V2-ENRICHMENT': 'ee78158b99026e16582a95d4fa5f27b00ae8ac20132913aac73725207f3f5a9e',
  'RECUT-P0-D-LOCAL-FOUNDATION': '61e49546820a4171ed15101ec5aa46e88cf94bcb869887d728ae5869b2a9ea25',
  'GOV-P0-D-BOUNDARY-01': 'efabcc944aa98bc277427872ed9924f669dd5683568c5015072952acd3785d5b',
  'RECUT-P0-E-GENERATION-PREPARATION': 'd22ee51cf8e7b21fca523eed9183b38c09643b842dcca1d40aed49266f7794c2',
  'GOV-P0-E-CLOSE-01': 'f5a8fb1f815a447ec0666cf09858fe2176a731c42e986eafb9bcf0dda36dc4e6',
  'RECUT-P0-F-KAGGLE-BUNDLE-01': 'c2707a28a7bc013dccb0fc6f20917bafde2198a7a493cdf9469363b6da0c132a',
  'GOV-P0-F-CLOSE-01': '20f93628c08f8fb52846a7aba38560af1d7a801e514813f879c8507af042af4c',
  // GOV-LEAN-FINALIZE-01 authorizes retaining these exact historical DONE records.
  // This binds the preserved evidence and repaired reading lists without attesting to a new run.
  'FE-LANDING-LANGUAGE-01': '40eb23c0292d2a70ac8f9f4882f7fb6a9ba1cb8003951148888bf5b7eee8d430',
  'TOOL-UI-INSPECT-01': '0f66e848cf78c7db89a6777a6712efef79e882be54da43b17f384ff61b068a75',
};
// Explicit human GOV-P0-C-VERIFY-CLOSE-01 approval: only this complete reviewed pair.
const p0cClosurePair = ['RECUT-P0-C-GOLDEN-FIXTURE', 'GOV-P0-C-VERIFY-CLOSE-01'];
// Explicit three-task lifecycle review under GOV-P0-D-BOUNDARY-01; no general DONE grant.
const p0dClosureTriple = ['RECUT-GOLDEN-V2-ENRICHMENT', 'RECUT-P0-D-LOCAL-FOUNDATION', 'GOV-P0-D-BOUNDARY-01'];
// Explicit human GOV-P0-E-CLOSE-01 review; exact retained pair only.
const p0eClosurePair = ['RECUT-P0-E-GENERATION-PREPARATION', 'GOV-P0-E-CLOSE-01'];
// Explicit human GOV-P0-F-CLOSE-01 review; only this complete local-handoff pair.
const p0fClosurePair = ['RECUT-P0-F-KAGGLE-BUNDLE-01', 'GOV-P0-F-CLOSE-01'];
function matchesReviewedClosure(root, id) {
  const path = resolve(root, `tasks/${id}.md`);
  if (!Object.hasOwn(reviewedClosures, id) || !existsSync(path) || !lstatSync(path).isFile()) return false;
  const text = readFileSync(path, 'utf8');
  const task = parseTask(text);
  return task.task_id === id && task.status === 'DONE'
    && createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex') === reviewedClosures[id];
}
function hasReviewedClosure(root, task) {
  if (['FE-LANDING-LANGUAGE-01', 'TOOL-UI-INSPECT-01'].includes(task.task_id)) return matchesReviewedClosure(root, task.task_id);
  if (p0fClosurePair.includes(task.task_id)) return p0fClosurePair.every(id => matchesReviewedClosure(root, id));
  if (p0eClosurePair.includes(task.task_id)) return p0eClosurePair.every(id => matchesReviewedClosure(root, id));
  if (p0dClosureTriple.includes(task.task_id)) return p0dClosureTriple.every(id => matchesReviewedClosure(root, id));
  if (p0cClosurePair.includes(task.task_id)) return p0cClosurePair.every(id => matchesReviewedClosure(root, id));
  return matchesReviewedClosure(root, task.task_id)
    && matchesReviewedClosure(root, 'GOV-FE-BASELINE-CLOSE-01');
}
const generatedRoots = /^(?:node_modules|dist|dist-ssr|test-results|playwright-report)\//;

export function markdownInventory(root) {
  const paths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\0').filter(Boolean);
  return [...new Set(paths)].filter(path => /\.(?:md|markdown|mdx)$/i.test(path) && !generatedRoots.test(path)
    && existsSync(resolve(root, path))).sort();
}

// Historical quoted records/code examples are not operational Markdown links.
export function operationalText(text) {
  let fence;
  return text.split(/\r?\n/).map(line => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (marker && (!fence || marker[1][0] === fence[0] && marker[1].length >= fence.length)) {
      fence = fence ? undefined : marker[1]; return '';
    }
    return fence ? '' : line;
  }).join('\n');
}

export function checkDocumentation(root, base = 'HEAD') {
  const files = markdownInventory(root);
  const failures = [];
  for (const path of permanentMarkdown) if (!files.includes(path)) failures.push(`Missing authoritative Markdown: ${path}`);
  // Detect deleted open authority against the review base, even after commit. DONE retirement
  // still needs human/source preservation review; this check never fabricates completion.
  let previous = [];
  try { previous = execFileSync('git', ['ls-tree', '-r', '--name-only', base, '--', 'tasks/'], { cwd: root, encoding: 'utf8' }).split('\n'); }
  catch (error) { if (base !== 'HEAD' || error.status !== 128) throw error; }
  for (const path of previous.filter(path => /^tasks\/[A-Z0-9]+(?:-[A-Z0-9]+)+\.md$/.test(path) && !files.includes(path))) {
    try {
      const before = parseTask(execFileSync('git', ['show', `${base}:${path}`], { cwd: root, encoding: 'utf8' }));
      if (['READY', 'ACTIVE', 'PARTIAL', 'BLOCKED', 'FROZEN'].includes(before.status)) failures.push(`Deleted open/frozen task authority: ${path}`);
    } catch (error) { failures.push(`Cannot verify retired task authority: ${path}: ${error.message}`); }
  }
  const freezePath = resolve(root, 'contracts/frozen/control-script-v1.json');
  if (existsSync(freezePath)) {
    const frozen = JSON.parse(readFileSync(freezePath, 'utf8'));
    if (!existsSync(resolve(root, `tasks/${frozen.taskId}.md`))) failures.push('Missing frozen Control Script task authority');
  }
  for (const file of files) {
    if (!lstatSync(resolve(root, file)).isFile()) { failures.push(`Markdown must be a regular file: ${file}`); continue; }
    const text = readFileSync(resolve(root, file), 'utf8');
    if (!permanentMarkdown.includes(file)) {
      if (!/^tasks\/[A-Z0-9]+(?:-[A-Z0-9]+)+\.md$/.test(file)) failures.push(`Markdown outside approved architecture: ${file}`);
      else {
        try {
          const task = parseTask(text);
          if (file !== `tasks/${task.task_id}.md`) failures.push(`Task filename/ID mismatch: ${file}`);
          const reviewedDone = task.status === 'DONE' && (reviewedDoneTasks.includes(task.task_id) || hasReviewedClosure(root, task));
          if (!baselineTasks.includes(task.task_id) && !reviewedDone && !['READY', 'ACTIVE', 'PARTIAL', 'BLOCKED', 'FROZEN'].includes(task.status)) {
            failures.push(`Additional task requires lifecycle review: ${file}`);
          }
          for (const target of [...task.required_reading, ...task.referenced_contracts]) {
            if (!existsSync(resolve(root, target))) failures.push(`Missing task authority dependency: ${file}: ${target}`);
          }
          if ((text.match(/^## Active teamwork summary\s*$/gmi) ?? []).length !== 1) failures.push(`Task needs exactly one teamwork summary: ${file}`);
        } catch (error) { failures.push(`Invalid task: ${file}: ${error.message}`); }
      }
    }
    for (const match of operationalText(text).matchAll(/\]\((<[^>]+>|[^)]+)\)/g)) {
      const url = match[1].replace(/^<|>$/g, '');
      if (!url || /^(?:https?:|mailto:)/.test(url)) continue;
      const [raw, anchor] = url.split('#');
      let target;
      try { target = raw ? resolve(dirname(resolve(root, file)), decodeURI(raw)) : resolve(root, file); }
      catch { failures.push(`Malformed link: ${file}: ${url}`); continue; }
      const local = relative(root, target);
      if (local === '..' || local.startsWith('..' + sep) || !existsSync(target)) {
        failures.push(`Broken local link: ${file}: ${url}`); continue;
      }
      if (anchor && target.endsWith('.md')) {
        const targetText = operationalText(readFileSync(target, 'utf8'));
        const anchors = new Set([...targetText.matchAll(/^#{1,6}\s+(.+)$/gm)].map(m =>
          m[1].toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')));
        for (const id of targetText.matchAll(/<a\s+id=["']([^"']+)["']/g)) anchors.add(id[1]);
        if (!anchors.has(decodeURI(anchor))) failures.push(`Broken Markdown anchor: ${file}: ${url}`);
      }
    }
  }
  return { files, failures, count: files.length, budget: markdownBudget, temporaryExcess: Math.max(0, files.length - markdownBudget) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--base')) throw new Error('Usage: check-docs.mjs [--base REF]');
    const base = args.length ? execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${args[1]}^{commit}`], { encoding: 'utf8' }).trim() : undefined;
    const result = checkDocumentation(process.cwd(), base);
    if (result.failures.length) throw new Error(result.failures.join('\n'));
    console.log(`Documentation PASS: ${result.count} effective first-party Markdown; steady-state budget ${result.budget}`);
    if (result.temporaryExcess) console.warn(`Temporary authorized task excess: ${result.temporaryExcess}; preserve open authority, review DONE retirement.`);
  } catch (error) { console.error(`Documentation FAIL: ${error.message}`); process.exitCode = 1; }
}
