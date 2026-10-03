# ReCut Agent Execution Policy

> SOT: autonomous execution, issue classification and recovery. Adopted by
> [TASK-GOV01](../../tasks/TASK-GOV01.md). [AGENTS](../../AGENTS.md) owns repository-wide
> authority/reading order; [tasks](../../tasks/README.md) owns metadata/checker mechanics.

## Purpose

Complete approved tasks end-to-end: audit → plan → implement → validate → repair → report.
This governs execution strategy, not permission to invent product requirements.

## Core Authority Principle

Agents may autonomously change implementation strategy inside approved product intent.
Agents may NOT autonomously change product intent. Classify every unexpected issue into
exactly one of AUTO_RESOLVE, SELF_EXPAND_WITHIN_TASK or HARD_STOP before deciding to stop.

## Approved Intent Boundary

Use the objective, non-goals, acceptance criteria, approved semantics and affected owners.
Root authority order still constrains tasks: frozen contracts/DB decisions are not overwritten
by tests, implementation, or a current-state claim. A later explicit human decision can authorize
a reviewed governance/CONTRACT revision; record it, do not silently invent that authority.
Keep Beauty/Skincare scope, immutable lineage and ONE intervention/changed-variable invariants.
Preserve FE Feature-first/FSL-lite, BE Modular Monolith + Clean/Hexagonal and gradual adoption.

## AUTO_RESOLVE

Diagnose → prove intent is preserved → smallest fix → document → affected validation → continue.
Do not ask routine permission. Includes stale unit/integration/E2E expectations, fixtures, lint,
types, imports, task metadata, README alignment, non-production local/test config, harness lifecycle,
port isolation, safe retry and compiler caches. Regenerate contracts only after an already-approved
source edit. Never delete assertions to conceal a real product defect or substitute API-only proof
for required browser behavior. An unrelated failure is reported, not opportunistically fixed.

## SELF_EXPAND_WITHIN_TASK

An unpredicted supporting file is directly necessary for the approved objective, with no material
new product behavior, public business semantics, security/auth policy or destructive operation.
Proceed without asking: record exact unexpected path, necessity, why intent is preserved and
regression validation. Examples: test helper, nearby README, `.gitignore`, local Playwright isolation,
validation tooling, approved-move aliases or missing scoped guidance. Primary paths are expectations,
not a complete prediction. Support never grants another owner's product implementation, an
unapproved contract change or an exception to a HARD_PROTECTED area. A checker limitation is an
execution issue to diagnose, not automatic new product authority; use the recorded support mechanism
in [tasks](../../tasks/README.md#supporting-change-records) and report its limits.

## HARD_STOP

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

## Missing Task Specification

If the human prompt provides a task ID/derivable name, objective, scope, non-goals and acceptance
criteria/expected result, automatically create concise `tasks/<ID>.md` as READY/ACTIVE and record
the approval source. No second approval is needed for the physical file. A sufficiently explicit
approval can similarly activate a matching DRAFT. A template or vague "finish Script" is not intent;
investigate first, HARD_STOP only if the material product choice remains ambiguous.
The checker cannot read human intent or generate a specification from an unavailable prompt.

## Expected vs Protected Paths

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

## Validation Recovery

Failing validation → classify → inspect root cause → smallest repair → affected revalidation →
required final gates. A red gate is evidence, not an automatic approval request. Distinguish stale
assertions from actual implementation defects using approved behavior and observable evidence.
For unavailable infrastructure, exhaust safe local diagnostics/isolation; do not improvise a
refactor. Report verification PARTIAL/unavailable without claiming PASS. BLOCKED is normally reserved
for a HARD_STOP human decision, not difficulty, a temporary red test or environmental waiting.

## Repair Budget

Up to three diagnose/fix/revalidate cycles per routine issue, without asking between cycles.
After three failed cycles reassess root cause, narrow the problem and use higher reasoning/model
effort if available; do not pretend to switch a model unavailable in the environment. Normal effort
for lint/tests/docs/imports/caches; deeper reasoning for transactions, concurrency, migration ambiguity,
cross-module invariants or architecture conflicts. Difficulty is not a HARD_STOP. Avoid endless loops;
report PARTIAL if unresolved verification needs external recovery but no new human decision.

## Stale Tests

For resolving stale assertions: **Approved Product Intent > Canonical Current-State / Task
Specification > Current Implementation > Tests > Generated Artifacts**. This is an evidence priority,
not a second authority hierarchy: current-state describes observed reality and cannot authorize
breaking frozen contracts, DB design or approved semantics. An unverified snapshot claim is not
proof a failing test is stale. Align tests to a later explicit approved decision, retain meaningful
negative paths and verify the actual flow. Do not revert approved UX just to satisfy obsolete tests.

## Generated Artifacts

Audit accidentally tracked, non-intentional caches/build/coverage/Playwright output; safely ignore
and untrack without deleting local source/data, document and validate. Never hand-edit generated
contracts; regenerate after an approved source edit and drift-check. Cache hygiene is not authority
to remove intentional repository artifacts. The current checker verifies exact root TypeScript
compiler-cache index removals in a declared INTEGRATION/GOV task with retained ignored regular files;
that existing narrow guard is unchanged. Other task types/cache outputs are not inferred by this
checker. Other generated hygiene needs
reviewable provenance, not a blanket generated-path exemption.

## Current-State Updates

After applicable task validation PASS and verified final state, re-read and update
[current-state](../report/current-state.md) in place. Update only affected facts, blockers and
validation; never a changelog, architecture replacement or claim that unrelated product gates passed.
Do not mark incomplete/unverified work DONE. Keep temporary diagnostics in ignored
`.agent-runs/<task>/` (audit/plan/summary/validation/review/report); those are not permanent truth.
Routine failures fixed during the run do not cause premature BLOCKED status. If final verification
remains unavailable, report it honestly and leave DONE claims unchanged.

## Blocked Report Format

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

## Examples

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

## Agent Checklist

- Resolve approved intent; auto-create missing concise task when sufficient.
- Read root/scoped rules, task/SOTs; review initial dirty baseline; audit and plan.
- Classify surprises before stopping; document necessary supporting changes.
- Preserve contracts, layer ownership, product invariants, data, secrets and unrelated edits.
- Repair within budget, rerun affected/final gates, never weaken proof to claim completion.
- After PASS update affected current-state facts, report exact files/checks/limits and stop at task end.
