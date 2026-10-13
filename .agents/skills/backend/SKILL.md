---
name: backend
description: Implement ReCut backend modules, jobs, ownership checks or persistence using canonical contracts.
---

# backend

<a id="rules"></a>

## Required context and rules

Read [global AGENTS](../../../AGENTS.md) and the approved active task. Explicitly load the relevant route before auditing source; links are discovery, not automatic context.

Explicitly load architecture module boundaries, placement-and-imports, path-ownership and affected module catalog; contracts lifecycle/API conventions and complete affected frozen IO; QA backend-testcase-workflow/cases; database guide for persistence. Stack/development only for runtime choices.

HTTP owns transport/auth/validation; application orchestrates; domain enforces invariants. Target Modular Monolith + Clean/Hexagonal: pure domain; application/use-cases and local ports; inbound HTTP maps DTOs; outbound persistence/AI/external implements ports; infrastructure provides neutral clients; app composes. Core imports no framework/SQL/provider/generated transport types; no concrete adapters in application, raw rows as DTOs, deep cross-module imports/cycles or export-all barrels. Existing generated-type repository seams are LEGACY_PLACEMENT, not new-code permission.

Before behavioral code, pin source-grounded Test Contract, author/reuse Case-ID tests, record pre-change baseline; setup failure is not meaningful RED. Enforce ownership, current approved versions, ONE intervention/change, locks and lineage server-side. Validate AI schema then business meaning before transactional persistence. Job acceptance/idempotency is atomic; retry reuses ID; artifact versions append. Local file storage is regression/single-process only, not production DB.

Audit handler→workflow→domain→repository, locks/concurrency/recovery. No schema/migration/provider/framework changes without exact authority. Cover cross-owner access, duplicate commands, interrupted jobs and invalid AI output. Run applicable contract/lint/type/test/ai:check/boundaries and isolated DB gates. Report Test Contract revision, baseline and required-case coverage; unavailable is not PASS.

## Safety and completion

This skill cannot expand task permission. Preserve unrelated edits, approved artifacts/demo facts, secrets, immutable migrations and frozen contracts; generated code only through approved regeneration. Follow [task execution](../../../tasks/README.md#execution) for recorded support, three-cycle repair and HARD_STOP. After applicable PASS, re-read/update current-state for material verified changes and report every standard field.
