# AI scope

Inherit [root rules](../AGENTS.md). Read [AI overview](README.md),
[contracts](../docs/engineering/api-contract.md), [sequences](../docs/architecture/app-architecture.md)
and the [technology stack](../docs/engineering/tech-stack.md).

- Organize actual capabilities, not empty model folders. Receive/return validated structured IO.
- Never own business state, database records, experiment identity or job transitions.
- Provider-specific SDKs stay behind adapters; no provider types in domain/public DTOs.
- Capture provider/model/prompt/config versions, input digest, timestamp and simulation status.
- Step 6 research concerns controlled video generation using a pretrained model plus LoRA/adapter.
  Supporting retrieval/planning/validation need not be trained models.
- Parameter-level lock validation does not prove perceptual preservation in generated media.
- Do not train, download weights, invoke paid providers or change protected schemas absent task authority.
- Run ai:check, tests, contracts checks, typecheck and boundaries:check.
  Evaluate structured validity, lineage and changed/locked attributes; disclose mock coverage limits.
