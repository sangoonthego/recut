# AI provider adapters

Purpose: implement the replaceable `ProductIntelligenceProvider` boundary.

- `FakeProductIntelligenceProvider` is deterministic, offline, and the default for tests/local development.
- `OpenAiProductIntelligenceProvider` is optional, server-only, uses structured output, and reads credentials from environment configuration.
- Adapters return untrusted structured results; workflows validate and persist them.
- Adapters never access business repositories or mutate jobs/profiles.

Forbidden: secrets in source/client bundles, provider types outside this folder, hidden fallback from a requested real provider to fake output, or direct database writes.
