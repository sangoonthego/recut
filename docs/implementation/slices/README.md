# Feature slice registry

> SOT: what a slice specifies, not an individual agent's mutation authority.
> See [AGENTS](../../../AGENTS.md), [tasks](../../../tasks/README.md),
> [pipeline semantics](../../product/pipeline-contract.md) and [contracts](../../../contracts/README.md).

A feature slice describes objective, inputs, outputs, domain semantics, invariants, non-goals,
relevant approved contracts/revisions, affected ownership, acceptance criteria and integration
expectations. It links to canonical rules rather than copying them. Slice semantics constrain
implementations, but a slice MUST NOT grant allowed_paths or authorize an agent run; that belongs
only to the approved `tasks/<task-id>.md` specification.

Use existing canonical feature documents where sufficient; do not duplicate current verified
slices into a new documentation tree:

| Feature | Existing semantic / implementation references |
|---|---|
| Product/Profile | [Workflow](../../../server/src/workflows/generate-product-profile/README.md), [module](../../../server/src/modules/product-profile/README.md) |
| Creative Setup | [Workflow](../../../server/src/workflows/creative-setup/README.md), [module](../../../server/src/modules/creative-setup/README.md) |
| Creative Angle | [Workflow](../../../server/src/workflows/creative-angle/README.md), [module](../../../server/src/modules/creative-angle/README.md) |
| A0 Authentication (planning; contract/runtime pending) | [Backend plan and decisions](../auth-be-plan.md), [accepted direction](../../engineering/tech-stack.md#13-authentication-and-authorization), [cross-owner handoff](../auth-plan.md) |
| Control Script / Storyboard V1 (contract-only) | [Semantic SOT / handoffs](../../product/control-script-contract.md), [frozen revision](../../../contracts/frozen/control-script-v1.json) |
| All Generation/Optimizer semantics | [Pipeline contract](../../product/pipeline-contract.md) |

Future slice checklist: Objective → Inputs/Outputs → Semantics/Invariants → Non-goals → Contract
references → Ownership → Acceptance → Integration expectations. A missing contract/freeze is a
dependency to resolve before independent implementation, not a license to design another layer.
Control Script V1 has a contract-only CS-CONTRACT-01 freeze; runtime and later stages are not
implemented by this registry or FOUNDATION-01.
