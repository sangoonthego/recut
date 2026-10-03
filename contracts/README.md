# Canonical contracts

## Registry and governance

This is the existing contract registry/lifecycle SOT, not permission to design endpoints.
See [AGENTS](../AGENTS.md), [ownership](../docs/implementation/ownership.md) and
[task scope](../tasks/README.md). Shared public semantics belong to affected BE/FE reviewers;
internal capability IO belongs primarily to BE/AI. Backend owns persistence implementation,
not unilateral API meaning.

Contract kinds are different: public API ≠ internal AI provider IO ≠ dataset/research contract
≠ DB persistence design. JSON/OpenAPI/JSON Schema define machine wire shapes; prose defines
semantics/review decisions and cannot silently replace a frozen machine contract. Database V1
is registered separately in [database/README.md](../database/README.md).

| Existing source | Consumers | Governance status |
|---|---|---|
| `openapi/public.json` | FE + BE | Established protected baseline |
| `openapi/internal-ai.json` | BE + AI | Established protected baseline |
| `schemas/foundation.json` | Public/internal validators and generated consumers | Established protected baseline |
| `generated/` | Boundary consumers | Derived output, not an authority |
| `frozen/control-script-v1.json` | BE + FE + AI | Control Script V1 semantic digest/review manifest; delivery is contract-only |
| `frozen/control-script-v1.json` | BE + FE + AI | Control Script V1 semantic digest/review manifest; delivery is contract-only |

No historical multi-party freeze approval record is present. Do not invent one. Existing canonical
sources remain read-only for ordinary implementation tasks. FOUNDATION-02 verified the existing
inventory and boundaries; its description/tooling alignment introduces no fields, endpoints or
endpoint semantic changes. See the [API/data foundation](../docs/architecture/api-contract-foundation.md)
for the source-backed inventory, representation mapping, compatibility and explicit legacy limits.

CS-CONTRACT-01 establishes the new Control Script V1 contract under explicit human freeze authority,
with local review/validation, not fabricated independent BE/FE/AI signatures. See
[feature semantics/handoffs](../docs/product/control-script-contract.md) and the manifest's status
and exact semantic digests. Five public operations and one stateless capability are contract-only;
the existing 21 operations/three capabilities remain implemented baselines. No Script runtime added.
The one shared extension is ArtifactRef.kind=CONTROL_SCRIPT; old values/payloads are unchanged.
Closed/exhaustive consumers must update before this new Job result kind is activated.

CS-CONTRACT-01 establishes the new Control Script V1 contract under explicit human freeze authority,
with local review/validation, not fabricated independent BE/FE/AI signatures. See
[feature semantics/handoffs](../docs/product/control-script-contract.md) and the manifest's status
and exact semantic digests. Five public operations and one stateless capability are contract-only;
the existing 21 operations/three capabilities remain implemented baselines. No Script runtime added.
The one shared extension is ArtifactRef.kind=CONTROL_SCRIPT; old values/payloads are unchanged.
Closed/exhaustive consumers must update before this new Job result kind is activated.

## Lifecycle and mutation policy

**DRAFT → REVIEW → FROZEN → SUPERSEDED**.

- DRAFT: exploratory proposal, not a safe independent implementation dependency.
- REVIEW: affected owners review semantics, representations, security, compatibility and evidence.
- FROZEN: approved immutable revision/commit; BE/FE/AI implementation may depend on it. Record
  source path, exact revision, affected consumers, approvers and validation in the CONTRACT task.
- SUPERSEDED: historical approved revision replaced by a reviewed successor; preserve provenance,
  compatibility/migration policy and references to both versions.

Only an explicit human-approved CONTRACT task may propose a frozen/shared source change, with
exact allowed sources and a compatibility/version plan. It does not make the old approved revision
mutable. Normal BE/FE/AI/INTEGRATION tasks must STOP when a contract cannot support implementation;
report a minimal CONTRACT follow-up instead of inventing fields or weakening validation.

Workflow: feature/slice → CONTRACT review/freeze → narrow BE/FE/AI tasks → explicit INTEGRATION
→ E2E → current-state. Validate canonical sources, regenerate authorized outputs and drift-check;
never hand-edit generated types. Dataset/research IO and DB design need their own approved scope,
not guessed mappings from the public API. No actual dataset contract is created here.

## Existing registry and workflow

- `openapi/public.json`: FE ↔ BE HTTP API, OpenAPI 3.1.
- `openapi/internal-ai.json`: BE ↔ AI capability IO; in-process transport, not HTTP routes.
- `schemas/foundation.json`: shared JSON Schema definitions; runtime Ajv validation.
- `generated/`: generated TypeScript types, never a competing source.

```text
npm run contracts:validate
npm run contracts:generate
npm run contracts:check
```

Requirement → schema/spec → validation → generated types → BE → AI if affected →
FE → tests → documentation. Removing/renaming fields, changing meaning, making inputs
required or changing lifecycle semantics requires an explicit compatibility/version plan.
Do not update snapshots to hide unexplained drift.

Validation combines OpenAPI structure/ref checks with eager Ajv compilation of every shared definition
and OpenAPI component/inline schema root. Generation remains derived; check compares normalized-newline
output. Governance regressions cover invalid unused schemas, stale output, route registration/auth,
same-name FE DTO duplication and inward domain imports; they do not prove full semantic compatibility.
Control Script freeze validation also checks immutable/baseline definition and operation digests,
with positive/negative fixtures and explicit delivery inventory. Route coverage never permits an old
operation to become a contract-only exception. Semantic/application invariants still need BE tests.
Control Script freeze validation also checks immutable/baseline definition and operation digests,
with positive/negative fixtures and explicit delivery inventory. Route coverage never permits an old
operation to become a contract-only exception. Semantic/application invariants still need BE tests.

The Product/Profile surface owns Product create/read/update, durable Profile generation,
project-scoped recovery state, immutable Profile reads, confirmation, and Job observation/retry.
Provider internals and database representation remain private.

Creative Setup owns read/save/confirm version state. Creative Angle owns project state,
async generate and ONE confirm; shared Job read/retry/cancel handles both Product Profile and
Creative Angle. Internal `creative-angle-generation` input snapshots confirmed Profile/Setup;
closed output requires exactly three explained candidates, grounding and simulation provenance.
The angle-set artifact reference uses the first persisted candidate identity plus batch version;
positions do not represent quality ranks.

See [API conventions](../docs/engineering/api-contract.md) for endpoints, async jobs,
errors, DTO mapping, security and limits. Generated types are compile-time support,
not a replacement for server-side validation.
