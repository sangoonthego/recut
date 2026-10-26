# ReCut agent contract

## Authority

Global authority and context router. Governance/approved architecture → frozen contracts/approved DB design → feature semantics → approved task → current-state → reports. Explicit human revision authority must be recorded; never silently erase frozen boundaries.

Resolve one approved tasks/<TASK-ID>.md before implementation. Sufficient explicit objective/scope/non-goals/acceptance automatically derives READY/ACTIVE; vague intent/templates grant no authority. Read-only tasks stay read-only. Capture/review original dirty paths/content hashes, preserve unrelated work, audit callers/tests, plan exact expected/support paths.

## No Unnecessary Markdown Generation

Default: do not create new `.md` files while implementing, fixing, auditing, testing or refactoring code. Do not automatically generate task files, audit reports, implementation plans, progress logs, handoff documents or additional READMEs. Reuse existing approved task files, architecture docs and instructions whenever possible; report results, test evidence and summaries in chat. Create or modify Markdown only when the user explicitly requests it, a new permanent document is genuinely required, or existing authoritative governance explicitly requires it. Before creating a governance-required task Markdown, check whether an existing approved parent task covers the work; never bypass task authority or governance checks. Never delete or modify frozen/approved task documents merely to reduce file count.

## Context routes

Always load this file, full active task authority/STOP/acceptance, applicable hard safety and relevant [current-state](docs/report/current-state.md) gates. Links do not auto-load. Explicitly load the relevant skill/sections below before source; expand complete frozen contracts/source when dependencies require. YAML required_reading uses real paths; task Reading map selects sections. Initial Markdown target 3–7K estimated tokens is soft: never omit safety. No default all-docs/all-skills/history loading.

| Task | Explicit route |
|---|---|
| BE | Identify approved task/ownership → [Backend guide](server/README.md) → [backend skill](.agents/skills/backend/SKILL.md) → relevant [architecture](docs/architecture/app-architecture.md#module-boundaries) placement/ownership/catalog, source, contracts and tests; expand only when needed (QA/DB for persistence) |
| FE | [frontend skill](.agents/skills/frontend/SKILL.md), architecture/catalog, [design](docs/engineering/design-system.md), public DTO/API conventions |
| AI | [ai-pipeline skill](.agents/skills/ai-pipeline/SKILL.md), [AI guide](ai/README.md), internal IO, provenance/claim safety, verification/cost limits |
| Database | [database guide](database/README.md): source hierarchy, DB safety, metadata, shared-dev; actual schema/migrations; BE/testing skill as relevant |
| CONTRACT | [api-contract skill](.agents/skills/api-contract/SKILL.md), registry/lifecycle, complete affected frozen sources |
| INTEGRATION | Only affected owner skills, authoritative cross-layer contracts/acceptance |
| GOVERNANCE_POLICY | [task execution](tasks/README.md#execution), ownership and affected checker/tests |
| Domain / testing | [recut-domain](.agents/skills/recut-domain/SKILL.md) / [testing](.agents/skills/testing/SKILL.md), affected pipeline/QA |

Sources: [contracts](contracts/README.md), [QA](docs/quality/qa-strategy.md), [pipeline/demo/phase acceptance](docs/product/pipeline-contract.md), [Script semantics](docs/product/control-script-contract.md), [stack/development](docs/engineering/tech-stack.md), [media credits](public/SOURCES.md). Scoped instructions/module READMEs migrated into these mandatory routes. Before new/moved code classify owner/layer and load its catalog entry; no empty future modules, cosmetic mass moves or opportunistic refactors.

## Ownership and protection

FE src/: public APIs only, no DB/internal AI/providers/secrets; Query server state, Zustand local/demo. BE server/: authoritative ownership/lifecycle/jobs/persistence. AI ai/: stateless structured IO, no business DB writes/jobs. Shared contracts are not Backend property. CONTRACT needs explicit review/version/freeze scope, no adjacent implementation. Ordinary BE/FE/AI cannot cross owners. INTEGRATION wires declared owners only; GOVERNANCE_POLICY permits policy/docs/tooling, never business behavior.

[First-match ownership](docs/architecture/app-architecture.md#path-ownership), task expected paths and documented neutral support apply; support never expands product intent. Legacy protected_paths is HARD_PROTECTED and wins; no silent downgrade. Generated contracts: approved regeneration/drift only, never hand-edit. Accepted migrations immutable; forward changes require DB authority/isolated tests. No shared-dev mutation-capable tests/workers or blind migration of a loaded Neon URL. No secrets in logs/Git/browser. Accepted stack choices do not authorize installation.

## Execution and HARD_STOP

Classify surprises AUTO_RESOLVE / SELF_EXPAND_WITHIN_TASK / HARD_STOP; record exact necessary support, repair/revalidate up to three cycles per issue, never weaken meaningful tests. Preserve original baseline/authority bindings. HARD_STOP unauthorized destructive data/Git/history, accepted migration rewrite, breaking contract/cross-owner semantics, auth/security/secrets, production/deployment, paid/external irreversible effects, new product/architecture or materially ambiguous intent. Complete safe independent work; ask only the exact new decision using [blocked report](tasks/README.md#execution).

## Permanent temporary-storage ban

Explicit human revision 2026-10-13: NEVER create or recreate `.recut-data/`, including evidence, tests or future tasks. This overrides historical storage conventions. Never create nested repositories, Git worktrees or duplicated source trees inside ReCut. All implementation targets the canonical repository: FE `src/`, BE `server/`, AI `ai/`.

The subsequent explicit integration approval permits only the already registered `fe/remediation-arch-01` worktree to finish its existing six-phase task before verified Git integration into canonical `src/`. Do not create another tree or directory; final delivery is canonical only. Classify/stage exact approved baseline files separately and retain unmerged work/evidence until all cleanup gates pass.

Use OS-managed temporary storage outside the repository or explicitly approved tracked evidence; preserve original immutable hashes and reproducibility. If a protected checker still requires the banned location, stop that operation and request narrow governance authorization; never bypass checks or create the directory. Preserve existing unmerged work and required evidence until safe integration and byte-preserving migration are verified. Remove a registered worktree only with `git worktree remove` after clean/merged verification; delete the validated directory only after all preservation preconditions. See [active migration authority/blockers](tasks/RECUT-DATA-BAN-01.md).

## Product invariants

Beauty/Skincare short-form ads. Generation: Product Information → Profile → Setup → Angle → Control Script/Storyboard → Controlled Variants → Review/Export/Test. Pipeline defines five-step UI and retained Optimizer. One hypothesis, ONE intervention, ONE changed variable, explicit locks. Same control/intervention: new variant version, same experiment; different intervention: new experiment. Immutable approved references/lineage/provenance; preserve canonical demo facts. Correlation/Performance Prior is not causal truth/guaranteed uplift. No winner/outcome before completion; disclose deterministic simulation.

## Acceptance and completion

Behavior-changing BE: source-grounded Test Contract, Case-ID tests and pre-code baseline; setup failure is not behavioral RED. Never rewrite expectations to fit code. Apply QA, contract/type/import/scope checks and responsive rendered QA for meaningful UI; build is not feature proof. Distinguish VERIFIED/INFERRED/PROPOSED/TODO VERIFY.

After material behavior/architecture/contracts/DB/infra/AI/test changes and applicable verification PASS, re-read current-state and replace affected phase/facts/gates/blockers/next step in place. Snapshot, not permission/changelog; never mark unrun/failed/blocked gates DONE. One orchestrator-owned task summary; preserve scope metadata. Finish with every [standard report field](tasks/README.md#final-report), exact task-local/pre-existing paths, actual exits/warnings, current-state update YES/NO and smallest follow-up. Stop at task boundary.
