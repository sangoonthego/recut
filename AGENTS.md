# ReCut agent contract

## Authority

Global authority and context router. Governance/approved architecture → frozen contracts/approved DB design → feature semantics → approved task → current-state → reports. Explicit human revision authority must be recorded; never silently erase frozen boundaries.

The human prompt is the task specification when it establishes the outcome, scope and acceptance. Use an existing approved record when continuing that work. Read-only tasks stay read-only. Before editing, check the dirty baseline, applicable owners, callers and relevant tests. Preserve unrelated changes and use the smallest supporting edits that serve the approved outcome.

## No Unnecessary Markdown Generation

Use chat or the PR for task specifications, evidence and decisions. Routine implementation requires no task Markdown or substitute metadata file. Preserve historical records and honor existing scope and protections when continuing one. Update durable documentation when the project needs it or the user requests it.

## Context routes

Read the task specification, applicable safety rules and relevant [current-state](docs/report/current-state.md) gates. Links do not auto-load. Load the relevant owner skill and source sections below. Expand inspection only when a material dependency, compatibility issue or correctness risk warrants it.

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

FE src/: public APIs only, no DB/internal AI/providers/secrets; Query server state, Zustand local/demo. BE server/: authoritative ownership/lifecycle/jobs/persistence. AI ai/: stateless structured IO, no business DB writes/jobs. Ordinary BE/FE/AI work stays within its owner. INTEGRATION wires declared owners only. GOVERNANCE_POLICY permits policy/docs/tooling, never business behavior.

Explicitly authorized FE, BE and AI work may use a versioned contract candidate in isolation before freeze. Pin the candidate revision and verify dependent behavior. Follow the [contract lifecycle](contracts/README.md#lifecycle-and-mutation-policy) for affected-owner review, active integration and successor approval. Preserve existing frozen and security guarantees. Runtime activation requires separate authority.

[First-match ownership](docs/architecture/app-architecture.md#path-ownership) and authorized scope apply. `npm run task:check` reviews Git paths without metadata. It cannot infer prompt authority. Run contract, generated drift and boundary checks when affected. Legacy `protected_paths` is HARD_PROTECTED and wins when continuing a historical task. Accepted migrations are immutable. Forward changes need DB authority and isolated tests. No shared-dev mutation-capable tests/workers, blind database migrations, or secrets in logs, Git or the browser.

## Execution and HARD_STOP

Use AAEF V3 proportionally: M1 for small reversible work, M2 for normal implementation or debugging, M3 for consequential architecture, security, contract or research uncertainty, and M4 for explicitly authorized parallel work with a concrete benefit. Use deterministic checks, fix in-scope issues and stop when acceptance is proven. Escalate exact unresolved decisions involving product intent, scope/authority, breaking contracts, essential unverifiable behavior, material security or integrity risk, or destructive, paid or external actions. Those actions require authority before execution. Complete independent safe work while a blocker remains.

## Permanent temporary-storage ban

Explicit human revision 2026-10-13: NEVER create or recreate `.recut-data/`, including evidence, tests or future tasks. This overrides historical storage conventions. Never create nested repositories, Git worktrees or duplicated source trees inside ReCut. All implementation targets the canonical repository: FE `src/`, BE `server/`, AI `ai/`.

The subsequent explicit integration approval permits only the already registered `fe/remediation-arch-01` worktree to finish its existing six-phase task before verified Git integration into canonical `src/`. Do not create another tree or directory; final delivery is canonical only. Classify/stage exact approved baseline files separately and retain unmerged work/evidence until all cleanup gates pass.

Use OS-managed temporary storage outside the repository or explicitly approved tracked evidence; preserve original immutable hashes and reproducibility. If a protected checker still requires the banned location, stop that operation and request narrow governance authorization; never bypass checks or create the directory. Preserve existing unmerged work and required evidence until safe integration and byte-preserving migration are verified. Remove a registered worktree only with `git worktree remove` after clean/merged verification; delete the validated directory only after all preservation preconditions. See [active migration authority/blockers](tasks/RECUT-DATA-BAN-01.md).

## Product invariants

Beauty/Skincare short-form ads. Generation: Product Information → Profile → Setup → Angle → Control Script/Storyboard → Controlled Variants → Review/Export/Test. Pipeline defines five-step UI and retained Optimizer. One hypothesis, ONE intervention, ONE changed variable, explicit locks. Same control/intervention: new variant version, same experiment; different intervention: new experiment. Immutable approved references/lineage/provenance; preserve canonical demo facts. Correlation/Performance Prior is not causal truth/guaranteed uplift. No winner/outcome before completion; disclose deterministic simulation.

## Acceptance and completion

Behavior-changing BE: source-grounded Test Contract, Case-ID tests and pre-code baseline; setup failure is not behavioral RED. Never rewrite expectations to fit code. Apply QA, contract/type/import/scope checks and responsive rendered QA for meaningful UI; build is not feature proof. Distinguish VERIFIED/INFERRED/PROPOSED/TODO VERIFY.

Use focused checks locally. Before merge, run the applicable PR quality gates and obtain risk-based review. Report changes, actual verification, limitations and any departures from the task scope in chat or the PR. Update affected current-state facts when material verified changes make the existing snapshot inaccurate. Stop at task acceptance or a concrete blocker.
