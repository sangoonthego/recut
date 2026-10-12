# Active tasks and scope enforcement

> SOT: task metadata, file mutation scope, scope-check usage and standard final report.
> Global authority: [AGENTS](../AGENTS.md). Path roles: [ownership](../docs/implementation/ownership.md).
> Execution/recovery SOT: [agent execution policy](../docs/architecture/agent-execution-policy.md).

## Task lifecycle

Every implementation run resolves approved intent and a concise `tasks/<TASK-ID>.md`. If an explicit
human prompt supplies ID/derivable name, objective, scope, non-goals and acceptance/expected result,
automatically derive READY/ACTIVE metadata, recording the prompt authorization; no second approval
for the physical file. A matching DRAFT can be activated from that approval; templates alone grant
none. Use the [_templates](#templates) as structure, not giant copied prompts. End DONE, PARTIAL or
HARD_STOP/BLOCKED honestly. CONTRACT tasks may finish FROZEN after approved review and required
validation PASS; this is contract readiness, never runtime feature completion. FROZEN is invalid
for other task types and grants no broader mutation permission.
Continuing retains authority; necessary support is pre-authorized,
whereas changing product intent/hard authority requires a human-reviewed revision/new task.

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
Referenced contracts should be pinned to the frozen revision in Context/requirements before
independent implementation. No missing endpoint may be invented by an implementation task.

Behavior-changing BE tasks additionally require a **Test Contract** section before product code:
inline case matrix or an explicit case-document link, pinned sources, Given/When/Then, expected
public/domain results and DB effects, test mapping and pre-change baseline evidence. Follow the
[QA testcase SOT](../docs/quality/backend-test-contract.md) and the updated BE template. Scenarios
determined by approved intent can be derived without a second permission request. Pure planning/docs
may record N/A with a reason; completed tasks are not retroactively given fabricated RED evidence.
BE reports add TEST CONTRACT, BASELINE, CASE COVERAGE and unavailable/deferred cases to the standard
report. Existing path scope checks do not prove scenario semantics or test-before-code chronology.

## Templates

| Type | Template | Intended permission |
|---|---|---|
| CONTRACT | [CONTRACT-task.md](_templates/CONTRACT-task.md) | Shared sources/review/freeze; no product implementation |
| BE | [BE-task.md](_templates/BE-task.md) | Server, approved persistence, backend tests |
| FE | [FE-task.md](_templates/FE-task.md) | UI/client/query, frontend/E2E tests |
| AI | [AI-task.md](_templates/AI-task.md) | Stateless capabilities/providers, AI/data evaluation |
| INTEGRATION | [INTEGRATION-task.md](_templates/INTEGRATION-task.md) | Explicit existing multi-owner wiring; no shared source redesign |
| GOVERNANCE_POLICY | [TASK-GOV01.md](TASK-GOV01.md) (concise example, not a template) | GOV-owned policy/docs/validation tooling, no business implementation |

Autonomous execution is established by [TASK-GOV01](TASK-GOV01.md). [FOUNDATION-01](FOUNDATION-01.md)
records the original governance foundation. Feature slices define
meaning, not task permissions; see [slice registry](../docs/implementation/slices/README.md).

## Supporting change records

Before an unexpected necessary supporting edit, add an exact auditable record to the active task:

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
npm run task:check -- --task TASK-ID --validate
npm run task:check -- --task TASK-ID
npm run task:check -- --task TASK-ID --base <reviewed-commit-or-ref>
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

For a dirty shared checkout, review/document existing changes BEFORE implementation, then capture
an immutable local manifest:

```text
npm run task:check -- --task TASK-ID --snapshot .agent-runs/TASK-ID/scope-baseline.json
npm run task:check -- --task TASK-ID --baseline .agent-runs/TASK-ID/scope-baseline.json
```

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

Active and canonical task specifications reside under `tasks/` using the exact pattern `tasks/<TASK-ID>.md`.
The filename must match the internal uppercase `task_id` (`/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/`), as strictly
enforced by repository scope validation tooling (`scripts/check-task-scope.mjs` lines 50 and 217:
`Task filename must match task_id`). Template specifications under `tasks/_templates/` follow
`${type}-task.md` (e.g., `BE-task.md`, `CONTRACT-task.md`) as enforced by governance test suites
(`tests/governance/task-scope.test.mjs`). `tasks/README.md` retains its uppercase standard name.
Renaming task specifications to lowercase kebab-case is strictly incompatible with existing repository
scope checking tooling and governance tests without prior authorized governance tooling revision.

### Retention and lifecycle cleanup policy

Task specifications under `tasks/` are classified and managed under four lifecycle categories:

1. **KEEP_ACTIVE:** Tasks in `READY`, `ACTIVE`, `IN_PROGRESS`, `PARTIAL`, `BLOCKED`, or `TODO VERIFY`
   must never be deleted or archived while work remains open, pending, or blocked.
2. **KEEP_CANONICAL:** Completed tasks (`DONE` or `FROZEN`) that define frozen machine contracts
   (e.g., `CS-CONTRACT-01`), database bootstrap and migration foundations (e.g., `NEON-DB-01`, `DB-MIGRATION-META-01`),
   core architecture/governance decisions (e.g., `FOUNDATION-01`, `TASK-GOV01`), or are actively cited by
   canonical documentation and automated governance tests are permanently preserved as immutable lineage.
3. **DELETE_SAFE:** Completed task files are eligible for safe removal only when ALL eight conditions hold:
   - Status is genuinely DONE with all acceptance criteria verified.
   - No unresolved actions or follow-ups remain.
   - No active task depends on the file as an authoritative specification.
   - No frozen contract or architecture decision depends exclusively on its content.
   - Evidence is fully retained in Git history or canonical living documentation (`docs/report/current-state.md`).
   - Removing the file introduces zero broken inbound markdown links across the workspace.
   - No governance tooling, checker rule, or automated test references the file.
4. **REVIEW_REQUIRED:** Completed tasks with human authorization prompts, ambiguous dependencies, or
   superseded versions with retained references remain preserved pending explicit stakeholder review.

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
