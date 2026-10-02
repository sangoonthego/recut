# Active tasks and scope enforcement

> SOT: task metadata, file mutation scope, scope-check usage and standard final report.
> Global authority: [AGENTS](../AGENTS.md). Path roles: [ownership](../docs/implementation/ownership.md).

## Task lifecycle

Every implementation run resolves one human-approved `tasks/<TASK-ID>.md` before mutation.
Use one of the five [_templates](#templates), fill exact feature/path scope, review with affected
owners and set READY; the run may set ACTIVE. DRAFT templates/proposals grant no implementation
authority. End as DONE, PARTIAL or BLOCKED. Continuing a task retains its authority; expanding it
requires explicit human approval and a reviewed task revision/new task, not an agent's self-edit.

Required frontmatter: `task_id`, `task_type` (CONTRACT/BE/FE/AI/INTEGRATION), `owner`, `feature`,
`status`, `allowed_paths`, `protected_paths`, `contract_mutation`, `cross_layer_mutation`,
`required_reading`, `referenced_contracts`. Optional `generated_paths` authorizes only reproducible
CONTRACT-generation outputs, never manual edits. Paths are repository-relative, case-sensitive
POSIX paths. Exact names, `*` within one segment and `**` as whole segments are supported; `..`,
absolute paths, negation, brace/extglob syntax and whole-repository wildcards are rejected.

Protected paths override allowed paths. Do not copy a broad example unchanged: narrow it to the
affected feature/files before approval. The owner matrix is an additional restriction, not a
substitute for explicit allowed paths. GOV/DOCS edits must be relevant and named. Ordinary BE/FE/AI
tasks cannot change another product layer even if it is erroneously listed as allowed.

Task body sections: Objective, Context, Audit Before Change, Scope, Out of Scope, Allowed Paths,
Protected Paths, Implementation Requirements, Stop Conditions, Validation Commands, Acceptance
Criteria, Final Report Format. Metadata is machine scope; prose must agree, never expand it.
Referenced contracts should be pinned to the frozen revision in Context/requirements before
independent implementation. No missing endpoint may be invented by an implementation task.

## Templates

| Type | Template | Intended permission |
|---|---|---|
| CONTRACT | [CONTRACT-task.md](_templates/CONTRACT-task.md) | Shared sources/review/freeze; no product implementation |
| BE | [BE-task.md](_templates/BE-task.md) | Server, approved persistence, backend tests |
| FE | [FE-task.md](_templates/FE-task.md) | UI/client/query, frontend/E2E tests |
| AI | [AI-task.md](_templates/AI-task.md) | Stateless capabilities/providers, AI/data evaluation |
| INTEGRATION | [INTEGRATION-task.md](_templates/INTEGRATION-task.md) | Explicit existing multi-owner wiring; no shared source redesign |

The current governance-only task is [FOUNDATION-01](FOUNDATION-01.md). Feature slices define
meaning, not task permissions; see [slice registry](../docs/implementation/slices/README.md).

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
ownership rules or task authority changed after capture, STOP and review/re-authorize; don't take
a new snapshot to erase violations. Task status/reporting edits do not change scope authority.
Never treat pre-existing product changes as FOUNDATION edits or claim the whole tree is clean.

The check fails on missing/ambiguous metadata, draft task, unknown ownership, forbidden layer,
protected/outside path, source-contract mutation outside CONTRACT, or undeclared generated output.
It prints task, path, expected owner and reason, then exits nonzero. A red gate is a STOP signal,
not permission to broaden allowed_paths or alter another layer.

Limits: path checks do not prove semantic correctness, human approval, generated provenance or
absence of ignored/external writes. A snapshot intentionally excludes pre-existing work and is
local review evidence, not a trusted CI attestation. Scripts can be bypassed absent configured CI/
branch protection. Use contract drift/import checks and review too. No hooks, GitHub owners or CI
policy are invented in FOUNDATION-01.

## Final report

Every task reports these fields, even when blocked:

```text
TASK: <task ID>
TYPE: <CONTRACT | BE | FE | AI | INTEGRATION>
STATUS: <DONE | PARTIAL | BLOCKED>
SUMMARY: <concise evidence-backed result>
FILES CHANGED: <exact task-local list; distinguish initial dirty work>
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
snapshot requirements for material changes. A failing external-layer test is a dependency report,
never opportunistic full-stack authority.
