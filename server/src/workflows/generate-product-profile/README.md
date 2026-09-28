# Generate Product Profile workflow

Purpose: execute Product → durable Job → Product Intelligence → AI Run → immutable Profile Version.

The workflow validates Product identity, AI JSON Schema, provider provenance, and evidence-backed facts. Provider calls occur outside the success transaction; the repository atomically commits the successful AI run, Profile version, Job result, and Project stage. Failures persist an explicit retryable/final state and never create a successful Profile.

Public interfaces are `ProductProfileApplicationService`, `productIntelligenceInput`, and DTO mappers. Creative Setup is explicitly outside this module.
