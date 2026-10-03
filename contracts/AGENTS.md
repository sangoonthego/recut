# Contract scope

Inherit [root](../AGENTS.md); read [registry](README.md) and
[code organization](../docs/architecture/code-organization.md).
Follow [execution policy](../docs/architecture/agent-execution-policy.md): automatically regenerate
derived DTOs after already-approved source edits and repair affected tooling. New/breaking business
semantics require explicit CONTRACT authority, never an incidental supporting change.

- Public OpenAPI owns HTTP IO; internal AI OpenAPI/JSON Schema owns provider IO.
- Generated files are derived and never manually edited; no parallel handwritten DTO source.
- Target domain must not depend on generated public/internal transport types. Adapters explicitly
  map wire ↔ application/domain; existing generated-type repository seams remain documented legacy.
- A business contract change requires an approved CONTRACT task, compatibility/version review,
  source validation, authorized regeneration, drift check and affected-consumer tests.
- Governance-only tasks do not change API semantics or invent freeze approval. HARD_STOP when an
  unsupported frozen schema requires an unauthorized semantic decision; inspect mapping/tool issues
  first. Runtime validation remains necessary in addition to generated types.
