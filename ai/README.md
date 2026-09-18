# AI capability boundary

Stateless TypeScript capabilities with structured, validated IO and provenance.
Backend calls them through its integration adapter; they never own business state.

Implemented deterministic simulations:

- Product intelligence: normalize a supplied skincare/cosmetics brief; do not fetch
  source URLs or invent claims, prices or reviews.
- Variant planning: propose one parameter change from an explicit control snapshot.
  Backend must still enforce ownership, approval, locked fields and experiment identity.

`npm run ai:check` imports and exercises both capabilities.
`npm run test` covers invalid results and downstream business validation.
No standalone AI server, provider credentials, paid requests or model weights are required.

Step 6 target: context preparation → reference retrieval → plan → controlled video
generator → validation → render/package. Only planning exists here. Future pretrained
video + LoRA/adapter research belongs to the controlled generator, not every capability.
No training, inference provider or render pipeline is claimed by this foundation.

Provenance includes provider, model/prompt/configuration versions, input digest,
timestamp and explicit simulation. Provider-specific SDKs belong behind adapters.

See [architecture](../docs/architecture/app-architecture.md),
[contracts](../contracts/README.md) and [agent rules](AGENTS.md).

