---
name: testing
description: Validate ReCut cross-layer contracts, job recovery, controlled variants or affected UI behavior.
---

# testing

## Required context and rules

Read [global AGENTS](../../../AGENTS.md) and the approved active task. Explicitly load the relevant route before auditing source; links are discovery, not automatic context.

Explicitly load affected QA cases/acceptance and architecture boundaries; backend-testcase-workflow for behavioral BE work, database safety for DB tests, design/visual rules for meaningful UI validation.

Inspect actual package scripts/side effects and changed paths first. Derive approved Given/When/Then and DB effects, map Case IDs to automated tests before BE implementation. Run pre-change baseline; behavioral RED differs from unavailable infrastructure. Preserve the source-grounded oracle and meaningful negative paths through final validation.

Test observable domain/HTTP/DB behavior, ownership, retry/replay/recovery, concurrent orders, history and controlled changes; API-only proof is not browser acceptance. Use isolated temporary data/Testcontainers, never shared Neon URL for mutations. No migrations/reset/workers/live providers just to test documentation. Respect exact target authorization for destructive cleanup.

Run applicable lint/type/tests/build, contracts, ai:check, boundaries, docs, scope and affected FE/isolated DB/browser gates. Unrun/failed/unavailable is not PASS. Report exact exits/warnings and case-level baseline/final coverage; UI changes need responsive light/dark interaction/visual checks.

## Safety and completion

This skill cannot expand task permission. Preserve unrelated edits, approved artifacts/demo facts, secrets, immutable migrations and frozen contracts; generated code only through approved regeneration. Follow [task execution](../../../tasks/README.md#execution) for recorded support, three-cycle repair and HARD_STOP. After applicable PASS, re-read/update current-state for material verified changes and report every standard field.
