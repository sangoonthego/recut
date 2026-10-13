---
name: api-contract
description: Design or evolve ReCut public API and internal AI contracts, generated types and DTO mappings.
---

# api-contract

<a id="rules"></a>

## Required context and rules

Read [global AGENTS](../../../AGENTS.md) and the approved active task. Explicitly load the relevant route before auditing source; links are discovery, not automatic context.

Explicitly load contracts registry/lifecycle, affected frozen sources, feature semantic SOT and architecture representation/placement boundaries. Stack only for compatibility implications.

Public OpenAPI owns HTTP IO; internal AI OpenAPI/shared JSON Schema owns capability IO. Generated DTOs are derived, never hand-edited or duplicated. Target domain excludes generated transport types; adapters map wire↔application/domain↔persistence. Existing DTO-coupled repository seams are documented legacy.

Identify affected consumers before requirement→schema/spec→validate→authorized generation→drift check→BE/AI/FE impact tests. Shared/frozen schema or semantic evolution requires an explicit CONTRACT task, source scope and compatibility/version/review/freeze plan. Normal GOV/BE/FE/AI/INTEGRATION cannot invent fields, mutate frozen meaning or fabricate approvals. Diagnose mapping/tool issues before declaring a contract gap.

Runtime validation and business invariants remain required beyond generated types. Preserve old operations, security/components, failure envelopes, job identity and intentional generated protections.

Run contracts:validate, authorized contracts:generate, contracts:check, relevant type/tests/boundaries. Report exact sources/revisions, consumer compatibility, actual evidence and private-field/endpoint drift limits.

## Safety and completion

This skill cannot expand task permission. Preserve unrelated edits, approved artifacts/demo facts, secrets, immutable migrations and frozen contracts; generated code only through approved regeneration. Follow [task execution](../../../tasks/README.md#execution) for recorded support, three-cycle repair and HARD_STOP. After applicable PASS, re-read/update current-state for material verified changes and report every standard field.
