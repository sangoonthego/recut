---
name: frontend
description: Implement ReCut frontend workflow or API integration changes while preserving the current theme and demo.
---

# frontend

<a id="rules"></a>

## Required context and rules

Read [global AGENTS](../../../AGENTS.md) and the human task prompt or existing approved record. Load the relevant source route. Routine work needs no task file.

Explicitly load architecture placement/imports, ownership and affected catalog; design-system approved UI/theme; affected generated public DTO/API conventions; runtime stack only if relevant.

Authorized isolated FE work can consume generated public types pinned to a candidate revision. Follow the [contract lifecycle](../../../contracts/README.md#lifecycle-and-mutation-policy) for compatibility and active integration.

Target Feature-first/FSL-lite: feature pages/ui, queries, generated-public API adaptation, pure model; optional pure domain/application only for complex rules. Browser infrastructure and genuinely reusable business-neutral shared UI/lib/config stay separate. Intentional feature indexes expose public surfaces; no cycles/deep imports or shared business dumping. Existing flat paths are LEGACY_PLACEMENT; migrate only during approved material work.

Frontend calls public backend APIs only through src/api; no server/DB/internal-AI/provider SDK/secret access or duplicate DTOs. Query owns server snapshots; React forms/selection and Zustand demo/local state remain separate. Do not replace the explicit demo or add another global state system.

Audit routes, prerequisites, store partialization, fixtures and selected versions. Async UX distinguishes queued/running/retryable/final/cancelled, restores by Job ID; animation/navigation is not business success. Preserve theme/shared shadcn/media and approved layout. Routine affected FE fixtures/harness repairs stay in intent; no backend/AI implementation or new auth/workflow/contract policy.

Run applicable lint/typecheck/build/boundaries and affected FE/browser tests; inspect responsive light/dark UI/interactions for meaningful changes. No build-only visual correctness claim.

## Safety and completion

This skill cannot expand task permission. Preserve unrelated edits, approved artifacts/demo facts, secrets, immutable migrations and frozen contracts; generated code only through approved regeneration. Follow [task execution](../../../tasks/README.md#execution) for recorded support, three-cycle repair and HARD_STOP. After applicable PASS, re-read/update current-state for material verified changes and report every standard field.
