# Prompt-based work and historical task records

> SOT: task metadata, file mutation scope, scope-check usage and standard final report.
> Global authority: [AGENTS](../AGENTS.md). Path roles: [ownership](../docs/architecture/app-architecture.md#path-ownership).
> Execution/recovery SOT: [agent execution policy](README.md#execution).

## Task lifecycle

The human prompt can define the outcome, scope, protections and acceptance directly. Keep routine implementation evidence in chat or the PR. Use `npm run task:check` to inspect the actual diff and identify affected owners. A task file or replacement metadata is unnecessary. A prompt, diff check or template cannot expand ownership or execution authority.

The metadata format, templates, lifecycle and scope options below apply when preserving or explicitly continuing a historical record. Existing references, approvals and task-specific protections retain their meaning. For prompt-based work, put necessary supporting paths and relevant Test Contract evidence in chat or the PR. Approval and freeze of shared contracts follow the [contract lifecycle](../contracts/README.md#lifecycle-and-mutation-policy).

Required frontmatter: `task_id`, `task_type` (CONTRACT/BE/FE/AI/INTEGRATION/GOVERNANCE_POLICY), `owner`, `feature`,
`status`, `allowed_paths`, `protected_paths`, `contract_mutation`, `cross_layer_mutation`,
`required_reading`, `referenced_contracts`. Optional `generated_paths` authorizes only reproducible
CONTRACT-generation outputs, never manual edits. Paths are repository-relative, case-sensitive
POSIX paths. Exact names, `*` within one segment and `**` as whole segments are supported; `..`,
absolute paths, negation, brace/extglob syntax and whole-repository wildcards are rejected.

`allowed_paths` retains its machine name for PRIMARY EXPECTED PATHS, not an exhaustive prediction.
Document necessary support below; do not change it to whole-repository globs. Legacy `protected_paths`
is HARD_PROTECTED and wins over all expected/support declarations. BEHAVIOR_PROTECTED/SCOPE_PROTECTED
may be described in task prose without silently downgrading existing hard protection. Ownership still
restricts product-layer mutation. GOV/DOCS support does not authorize new policy/business semantics.

Task body sections: Objective, Context, Audit Before Change, Scope, Out of Scope, Allowed Paths,
Protected Paths, Implementation Requirements, Stop Conditions, Validation Commands, Acceptance
Criteria, Final Report Format. Prose/metadata must agree with approved intent; record support rather
than silently widening objective, hard protections, contract or cross-layer flags.
Pin the exact contract dependency in Context/requirements. Authorized isolated work can use a
versioned candidate. Shared active integration follows the [contract lifecycle](../contracts/README.md#lifecycle-and-mutation-policy).

Behavior-changing BE tasks additionally require a **Test Contract** section before product code:
inline case matrix or an explicit case-document link, pinned sources, Given/When/Then, expected
public/domain results and DB effects, test mapping and pre-change baseline evidence. Follow the
[QA testcase SOT](../docs/quality/qa-strategy.md#backend-testcase-workflow) and the updated BE template. Scenarios
determined by approved intent can be derived without a second permission request. Pure planning/docs
may record N/A with a reason; completed tasks are not retroactively given fabricated RED evidence.
BE reports add TEST CONTRACT, BASELINE, CASE COVERAGE and unavailable/deferred cases to the standard
report. Existing path scope checks do not prove scenario semantics or test-before-code chronology.

## Templates

Use [the unified DRAFT template](_templates/TASK.md) and its six distinct role examples. A template grants no authority. Behavioral BE tasks require Test Contract/Case IDs/baseline; AI provenance, FE public-only, CONTRACT freeze, INTEGRATION owner limits and GOV no-business rules remain distinct.

## Supporting change records

Describe necessary supporting edits in chat or the PR. For a historical record checked with `--task`, use its existing auditable format:

```yaml
supporting_changes:
  - path: .gitignore
    necessity: The approved task's build produces a non-intentional cache.
    intent_preserved: Ignore policy only; no product, data, security or contract change.
    validation: Check ignore matching and rerun build/diff/scope checks; record actual results.
```

All four fields are nonempty strings, paths exact/unique and outside `protected_paths`. Explain
root cause/classification and actual validation in run evidence. No routine human approval.
Checker-supported neutral surfaces: `.gitignore`, root Playwright/Vitest config, relevant topic
docs (not architecture/ownership policy), active task metadata, own-layer tests and nearby READMEs.
It does not auto-authorize product sources, shared fixtures, schema/migrations, secrets, policy-guard
rewrites, dependency upgrades or another owner's tests/code. Other necessary support needs explicit
existing task/tool authority and documented review; the policy applies more broadly than this narrow
path guard. Do not bypass a gate or forge evidence because semantic support is not machine-provable.

Records are excluded from the approved-authority hash, like status, so support can be added after
baseline capture without replacing initial evidence. Their schema, surface, protection and owner
guards still run; CLI prints each changed supporting record for review. `allowed_paths`, protections,
ownership and contract/cross-layer flags remain authority-bound. Removing a record makes its path
fail unless already expected. No CLI blanket bypass is introduced.

Existing `compiler_cache_untrack_paths` is a separate narrow INTEGRATION/GOV authorization: exact
allowed root `tsconfig*.tsbuildinfo`, cross-layer true, contract mutation false, staged index deletion,
retained ignored regular local file. That guard is unchanged; support is not a generated exemption.
Other cache/build hygiene is policy-authorized but not inferred by this checker; disclose this limit.

## Scope check

```text
npm run task:check
npm run task:check -- --base <reviewed-commit-or-ref>
```

Diff review uses the base commit's ownership table, lists owners and rejects unknown paths, credential and local evidence paths, and edits or removals of migrations and freeze records already present at the base. It includes staged, unstaged and non-ignored untracked paths. It cannot check ignored files, decide prompt scope, or authorize a side effect. Run applicable [PR checks](../README.md#validate) separately. Use a reviewed base for PRs and report unrelated dirty paths separately when working locally.

Legacy record and evidence commands:

```text
npm run task:check -- --task TASK-ID --validate
npm run task:check -- --task TASK-ID
npm run task:check -- --task TASK-ID --base <reviewed-commit-or-ref>
npm run task:check -- --task TASK-ID --snapshot scope/TASK-ID/baseline.json
npm run task:check -- --task TASK-ID --baseline scope/TASK-ID/baseline.json
npm run test:governance
```

On Windows PowerShell, if the installed `npm.ps1` wrapper drops forwarded flags, use
`npm.cmd run task:check -- --task TASK-ID --validate` (or invoke the Node script directly).
Do not alter the task checker or broaden scope to accommodate stripped command arguments.

`--validate` checks task/ownership metadata and referenced file existence without approving a
change. Default checks tracked staged+unstaged changes against HEAD plus non-ignored untracked
paths. `--base` compares the reviewed base directly to the current working tree (committed and
uncommitted changes, including non-ignored untracked files); CI needs an actual configured review
base. Deletions and both rename endpoints are checked with Git rename detection disabled.

For a dirty shared checkout, review/document existing changes BEFORE implementation and preserve
an immutable manifest. Explicit human policy on 2026-10-13 permanently bans `.recut-data/`, including
new snapshot creation. Future evidence must use OS-managed temporary locations outside the repository
or explicitly approved tracked evidence; no nested repositories/worktrees/source copies in ReCut.
Snapshot/baseline arguments are portable logical JSON names, resolved under OS temporary storage
`recut-evidence/<Git-common-directory-key>/`. No committed machine-specific absolute path or
historical local artifact is required for normal governance/fresh clones. The key only locates
ephemeral evidence on this machine; approved task metadata, ownership and review decisions remain
version-controlled authority. Both banned and legacy repository storage, traversal, absolute paths,
links/junctions and non-regular artifacts are rejected. Do not run historical creation commands,
bypass validation or replace existing baseline hashes. Metadata-only `--validate` does not prove
change scope. See [migration/preservation ledger](evidence/RECUT-DATA-BAN-01.json) and
[RECUT-DATA-BAN-01](RECUT-DATA-BAN-01.md).

Capture a new task baseline before implementation, not after changes to hide them. OS-temp evidence
is disposable execution proof, not trusted CI authorization; retain required run artifacts until
acceptance. Historical migrated manifests preserve original bytes/HEAD/authority/ownership, not
rebased approvals. Unique historical approval/reconciliation records and artifact hashes are retained
in the tracked ledger; past manifests cannot approve current changes or survive an altered HEAD by
themselves. A fresh clone uses its actual reviewed Git base or captures its own pre-change baseline;
it never needs another developer's absolute path/archive. Lost required local evidence must be
reported, never reconstructed as a purported original. Do not purge active evidence automatically.

Snapshots refuse overwrite, capture tracked/non-ignored untracked content hashes (including link
targets/modes), bind HEAD and task mutation authority, and report initial dirty paths. Baseline
comparison catches later edits to an already dirty file, not just newly appearing paths. If HEAD,
ownership rules or task authority changed after capture, review the original evidence and actual
authorization; never replace a baseline to erase violations. Only a genuinely new authority decision
needs HARD_STOP approval. Authorized governance revisions may bind the ORIGINAL manifest to reviewed
new authority hashes with an immutable explanation, retaining original evidence and all file deltas.
Task status/reporting/support evidence does not change approved scope authority.
Never treat pre-existing product changes as FOUNDATION edits or claim the whole tree is clean.

The check fails on missing/ambiguous metadata, draft task, unknown ownership, forbidden layer,
hard-protected/unrecorded outside path, source-contract mutation outside CONTRACT, or undeclared
generated output. It prints task/path/owner/reason and exits nonzero. Classify the red gate before
blocking: fix routine metadata/test/tool problems, document legitimate support, or HARD_STOP for an
actual new authority decision. Never weaken guards to conceal another layer's business defect.

Limits: path checks do not prove semantic correctness, human approval, generated provenance or
absence of ignored/external writes. A snapshot intentionally excludes pre-existing work and is
local review evidence, not a trusted CI attestation. Scripts can be bypassed absent configured CI/
branch protection. Use contract drift/import checks and review too. No hooks, GitHub owners or CI
policy are invented in FOUNDATION-01.

## Task naming convention and retention policy

### Filename convention and tooling compatibility exception

Historical task records use the exact pattern `tasks/<TASK-ID>.md`.
The filename must match the internal uppercase `task_id` (`/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/`), as strictly
enforced by repository scope validation tooling (`scripts/check-task-scope.mjs` lines 50 and 217:
`Task filename must match task_id`). The unified tasks/_templates/TASK.md is a DRAFT example with six role metadata blocks, not an active specification. Renaming task specifications to lowercase kebab-case is strictly incompatible with existing repository
scope checking tooling and governance tests without prior authorized governance tooling revision.

### Retention and lifecycle cleanup policy

Thirty-two is the steady-state permanent Markdown budget approved by BE-DEVELOPER-GUIDE-01 for the Backend guide and its reviewed task evidence, not a cap on valid new work. NEW → ACTIVE/PARTIAL/BLOCKED → IMPLEMENT+VALIDATE → DONE → PRESERVE APPROVED DECISIONS/EVIDENCE → RETIRE HISTORICAL TASK → FREE SLOT. READY/ACTIVE/PARTIAL/BLOCKED and FROZEN authority is protected; never mark DONE or delete open tasks to fit a count. Completed canonical tasks can retire only after unique rules enter SOT, source approval/evidence has a verified recoverable immutable Git object or durable record, active authoritative dependencies and tooling references are resolved, and links pass. FROZEN contract tasks remain while frozen sources rely on them. IDs stay stable; historical Git preserves retired IDs. Future authorized active tasks may temporarily exceed thirty-two; review retirement after completion. The docs checker retains the exact reviewed guide task and historical baseline. GOV-LIFECYCLE-REVIEW-01 separately approves retained DONE recognition for BE-ARCH-SCAFFOLD-01, DB-SNAPSHOT-REPAIR-01 and itself, after evidence review and applicable verification. These exact IDs enter reviewedDoneTasks, which accepts DONE only and does not approve DRAFT or future/lookalike tasks. All metadata/dependency/summary/link and authority-preservation guards still apply. Checker recognition records review; it does not execute tests or prove completion from report text. Other new DONE tasks still require separate lifecycle review; no budget increase, automatic completion or retirement permission is granted.

### Reviewed closure evidence

GOV-FE-BASELINE-CLOSE-01 explicitly reviews retention of only FE-BASELINE-01 and its own
governance closure. The docs checker binds each complete retained DONE specification (authority,
acceptance, executed validation, limitations and independent review) to a reviewed SHA-256,
normalizing CRLF only. FE closure also requires the matching completed governance review.
Missing, edited or unrelated records fail closed. These are exact reviewed records, not additions
to historical baselineTasks, a generic DONE exemption or automatic authority from summary prose.
Hashes are review evidence, not proof that commands ran; independent review remains necessary.
Any new ID or substantive record edit requires explicit lifecycle review. Budget remains32;
retirement/preservation requirements and BE-ARCH-SCAFFOLD-01 PARTIAL are unchanged.

## Final report

Every task reports these fields, even when blocked:

```text
TASK: <task ID>
TYPE: <CONTRACT | BE | FE | AI | INTEGRATION | GOVERNANCE_POLICY>
STATUS: <DONE | PARTIAL | BLOCKED>
SUMMARY: <concise evidence-backed result>
FILES CHANGED: <exact task-local list; distinguish initial dirty work and supporting records>
ALLOWED PATH VIOLATIONS: NONE | <paths/reasons>
PROTECTED PATH MODIFICATIONS: NONE | <paths/reasons>
CONTRACT MODIFICATIONS: NONE | <exact sources/revisions and approval>
OUT-OF-SCOPE CHANGES: NONE | <exact changes>
VALIDATION: <commands, comparison mode, exits/results/warnings, skipped checks>
BLOCKERS: <dependency, why task cannot fix it, affected owners>
FOLLOW-UP TASKS: <minimal proposal; do not implement it>
CURRENT-STATE UPDATED: YES | NO (reason)
```

DONE requires applicable acceptance/validation evidence, not only a build. Follow AGENTS living
snapshot requirements for material changes. A failing external-layer test is investigated and
classified, never opportunistic full-stack authority. A genuine HARD_STOP also uses the actionable
blocked-decision format in the execution SOT; routine verification failures are not automatically BLOCKED.

<a id="execution"></a>

## Execution

> SOT: autonomous execution, issue classification and recovery. Adopted by
> [TASK-GOV01](README.md#execution). [AGENTS](../AGENTS.md) owns repository-wide
> authority/reading order; [tasks](README.md) owns metadata/checker mechanics.

### Purpose

Complete approved tasks end-to-end: audit → plan → implement → validate → repair → report.
This governs execution strategy, not permission to invent product requirements.

### Core Authority Principle

Agents may autonomously change implementation strategy inside approved product intent.
Agents may NOT autonomously change product intent. Classify every unexpected issue into
exactly one of AUTO_RESOLVE, SELF_EXPAND_WITHIN_TASK or HARD_STOP before deciding to stop.

### Approved Intent Boundary

Use the objective, non-goals, acceptance criteria, approved semantics and affected owners.
Root authority order still constrains tasks: frozen contracts/DB decisions are not overwritten
by tests, implementation, or a current-state claim. A later explicit human decision can authorize
a reviewed governance/CONTRACT revision; record it, do not silently invent that authority.
Keep Beauty/Skincare scope, immutable lineage and ONE intervention/changed-variable invariants.
Preserve FE Feature-first/FSL-lite, BE Modular Monolith + Clean/Hexagonal and gradual adoption.

### AUTO_RESOLVE

Diagnose → prove intent is preserved → smallest fix → document → affected validation → continue.
Do not ask routine permission. Includes stale unit/integration/E2E expectations, fixtures, lint,
types, imports, task metadata, README alignment, non-production local/test config, harness lifecycle,
port isolation, safe retry and compiler caches. Regenerate contracts only after an already-approved
source edit. Never delete assertions to conceal a real product defect or substitute API-only proof
for required browser behavior. An unrelated failure is reported, not opportunistically fixed.

### SELF_EXPAND_WITHIN_TASK

An unpredicted supporting file is directly necessary for the approved objective, with no material
new product behavior, public business semantics, security/auth policy or destructive operation.
Proceed without asking: record exact unexpected path, necessity, why intent is preserved and
regression validation. Examples: test helper, nearby README, `.gitignore`, local Playwright isolation,
validation tooling, approved-move aliases or missing scoped guidance. Primary paths are expectations,
not a complete prediction. Support never grants another owner's product implementation, an
unapproved contract change or an exception to a HARD_PROTECTED area. A checker limitation is an
execution issue to diagnose, not automatic new product authority; use the recorded support mechanism
in [tasks](README.md#supporting-change-records) and report its limits.

### HARD_STOP

Require explicit human authorization for the exact action if not already authorized:

1. Destructive database/data operations or deleting/overwriting user/business data.
2. Rewriting accepted historical migrations.
3. Breaking public API contract semantics (compatibility/version plan required).
4. Material auth/authz changes or unclear security-sensitive policy.
5. Exposing, committing, rotating or transmitting secrets. Do not print values in the request.
6. Production deployment or external irreversible effects.
7. Activating paid external services/billing-sensitive capabilities.
8. Changing approved workflow/semantics or implementing an unrelated feature.
9. Introducing a new major architecture paradigm.
10. Destructive Git/history actions, force push or deleting unrelated local work.
11. Genuinely ambiguous intent with materially different product decisions, or a required
    hard-protected/cross-owner semantic revision not authorized by the task.

This is not unrestricted autonomy. Do safe independent work first; ask a narrow actionable decision,
never conceal the boundary by editing scope, tests or a validator. Read-only audit may continue.

### Missing Task Specification

An explicit human prompt can supply the task specification directly. Preserve existing approvals and use `--task` only for an existing historical record. Investigate vague intent first and ask only when an unresolved material decision prevents safe progress.

### Expected vs Protected Paths

`allowed_paths` is the backward-compatible machine name for PRIMARY EXPECTED PATHS; documented
necessary support is additional, not a rewrite of the approved objective. Do not replace it with
whole-repository globs. Categorize protection in task prose where appropriate:

| Category | Meaning |
|---|---|
| HARD_PROTECTED | Explicit approval before mutation; legacy `protected_paths` defaults here |
| BEHAVIOR_PROTECTED | Mechanical touches only, identical observable behavior proven by affected tests |
| SCOPE_PROTECTED | No unrelated feature behavior; authorized feature/support edits only |

Do not silently downgrade existing protection. Machine `protected_paths` always wins. Contracts,
accepted migrations, secrets and production effects retain hard protections. Mechanical edits to
other owners' product code still need authorized task ownership; neutral docs/tests/tooling support
is not product-layer integration. Preserve initial dirty work, baseline hashes and full evidence.

### Validation Recovery

Failing validation → classify → inspect root cause → smallest repair → affected revalidation →
required final gates. A red gate is evidence, not an automatic approval request. Distinguish stale
assertions from actual implementation defects using approved behavior and observable evidence.
For unavailable infrastructure, exhaust safe local diagnostics/isolation; do not improvise a
refactor. Report verification PARTIAL/unavailable without claiming PASS. BLOCKED is normally reserved
for a HARD_STOP human decision, not difficulty, a temporary red test or environmental waiting.

### Repair Budget

Up to three diagnose/fix/revalidate cycles per routine issue, without asking between cycles.
After three failed cycles reassess root cause, narrow the problem and use higher reasoning/model
effort if available; do not pretend to switch a model unavailable in the environment. Normal effort
for lint/tests/docs/imports/caches; deeper reasoning for transactions, concurrency, migration ambiguity,
cross-module invariants or architecture conflicts. Difficulty is not a HARD_STOP. Avoid endless loops;
report PARTIAL if unresolved verification needs external recovery but no new human decision.

### Stale Tests

For resolving stale assertions: **Approved Product Intent > Canonical Current-State / Task
Specification > Current Implementation > Tests > Generated Artifacts**. This is an evidence priority,
not a second authority hierarchy: current-state describes observed reality and cannot authorize
breaking frozen contracts, DB design or approved semantics. An unverified snapshot claim is not
proof a failing test is stale. Align tests to a later explicit approved decision, retain meaningful
negative paths and verify the actual flow. Do not revert approved UX just to satisfy obsolete tests.

### Generated Artifacts

Audit accidentally tracked, non-intentional caches/build/coverage/Playwright output; safely ignore
and untrack without deleting local source/data, document and validate. Never hand-edit generated
contracts; regenerate after an approved source edit and drift-check. Cache hygiene is not authority
to remove intentional repository artifacts. The current checker verifies exact root TypeScript
compiler-cache index removals in a declared INTEGRATION/GOV task with retained ignored regular files;
that existing narrow guard is unchanged. Other task types/cache outputs are not inferred by this
checker. Other generated hygiene needs
reviewable provenance, not a blanket generated-path exemption.

### Current-State Updates

After applicable task validation PASS and verified final state, re-read and update
[current-state](../docs/report/current-state.md) in place. Update only affected facts, blockers and
validation; never a changelog, architecture replacement or claim that unrelated product gates passed.
Do not mark incomplete/unverified work DONE. Use one orchestrator-owned task summary; no multi-file diagnostic Markdown family or replacement report tree. Immutable hash evidence uses external OS-managed temporary storage or approved tracked records, never `.recut-data/`. Preserve original bytes/bindings and required evidence; historical mentions never permit recreating the directory.
Routine failures fixed during the run do not cause premature BLOCKED status. If final verification
remains unavailable, report it honestly and leave DONE claims unchanged.

### Blocked Report Format

```text
BLOCKER TYPE:
WHY IT IS HARD STOP:
EXACT DECISION REQUIRED:
OPTION A:
OPTION B:
IMPACT OF EACH:
SAFE WORK COMPLETED BEFORE STOP:
FILES UNCHANGED DUE TO BLOCKER:
```

Include affected owners and the smallest follow-up, with no secret values.

### Examples

| Case | Classification | Action |
|---|---|---|
| Explicit prompt, missing TASK-ID file | AUTO_RESOLVE | Derive concise task, record approval, continue |
| E2E waits for removed Profile page; newer approved UX proves consolidation | AUTO_RESOLVE | Test approved Product → Setup flow, not weaker API-only substitutes |
| Build dirties `tsconfig.app.tsbuildinfo` | AUTO_RESOLVE | Audit non-intentional cache, ignore/untrack safely, verify |
| Unpredicted `.gitignore` support | SELF_EXPAND_WITHIN_TASK | Record necessity/preserved intent/validation; no approval pause |
| Angle needs a non-semantic PostgreSQL index | SELF_EXPAND_WITHIN_TASK only if authorized DB owner/forward-migration policy permits | Audit benchmark/locks; protected design/history or unclear invariant needs explicit review, never rewrite history |
| Drop/rebuild business tables | HARD_STOP | Ask exact target/data-loss decision, leave data intact |
| Break public wire semantics | HARD_STOP | Obtain CONTRACT compatibility/version authorization |
| Expose a provider secret | HARD_STOP | Leave credentials untouched; never log their value |
| Replace fake Angle with unapproved paid API | HARD_STOP | Billing/provider/product authority required |
| Add an unrelated product feature | HARD_STOP | Request a separate explicit objective |

These are documented semantic decisions, not executable intent/security inference. Scope tests
prove declared paths and negative guards, not whether a natural-language justification is true.

### Agent Checklist

- Resolve approved intent; auto-create missing concise task when sufficient.
- Read global routing/applicable skills, task/SOT sections; review initial dirty baseline; audit and plan.
- Classify surprises before stopping; document necessary supporting changes.
- Preserve contracts, layer ownership, product invariants, data, secrets and unrelated edits.
- Repair within budget, rerun affected/final gates, never weaken proof to claim completion.
- After PASS update affected current-state facts, report exact files/checks/limits and stop at task end.

## Execution records

One Active teamwork summary section per authoritative task, updated only by orchestrator; subagents report to it and never write the same summary concurrently. Preserve original acceptance/authority metadata. taskAuthority hashes scope metadata, excluding status/support evidence, not summary prose; prose is not machine-secured approval. Routine summary changes do not change authority, but scope/protection/reading changes require recorded approved revision and must invalidate old baselines. No briefing/progress/handoff/report families. Read-only tasks produce chat evidence, not source writes.

## Historical evidence

All retired tracked source paths are recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5. Verify with git cat-file -e <revision>:<path> and git show <revision>:<path>; retain this reachable commit in repository history, never promise recovery after destructive history pruning. The 55 old .agents/teamwork Markdown files are historical collaboration evidence, not current authority. Approved unique job requirements are in QA, architecture and the open Job tasks. Fifteen DONE task specifications retain their original IDs/approval/results in that same commit; they grant no new work permission. Original local content baselines remain immutable checker evidence; an approved ownership/reading migration invalidates their direct current comparison, never rewrite them to hide it.
