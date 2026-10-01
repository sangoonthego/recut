# AI provider adapters

Purpose: implement the replaceable `ProductIntelligenceProvider` boundary.

Creative Angle adds `CreativeAngleProvider` and `FakeCreativeAngleProvider`. It is explicitly
deterministic/offline, independent of Product Intelligence provider selection; there is no
Creative Angle OpenAI adapter or hidden fallback. Generated internal input/output validates
exactly three; provenance/digest/context and evidence-aware controlled templates are enforced
before persistence. A keyword filter alone is not a semantic safety proof. Free-form real
LLM reasoning needs a separately evaluated safety policy/adapter; live calls are TODO VERIFY.
Tests cover weak evidence, clinical/performance invention, duplicate directions and invalid output.

- `FakeProductIntelligenceProvider` is deterministic, offline, and the default for tests/local development.
- `OpenAiProductIntelligenceProvider` is optional, server-only, uses structured output, and reads credentials from environment configuration.
- Adapters return untrusted structured results; workflows validate and persist them.
- Adapters never access business repositories or mutate jobs/profiles.

Forbidden: secrets in source/client bundles, provider types outside this folder, hidden fallback from a requested real provider to fake output, or direct database writes.
