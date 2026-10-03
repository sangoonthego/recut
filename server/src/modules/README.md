# Backend modules

Purpose: hold domain-facing records, repository contracts, mappings, and invariants used by workflows.

Modules may depend on generated boundary types when defining an explicit adapter contract, but never on React or provider SDK types. Infrastructure implements repository contracts; HTTP invokes workflows. Database rows must not cross the public API boundary.

Module tests should cover ownership, idempotency, versioning, legal transitions, and negative paths. Avoid generic repositories, service locators, and business logic in route handlers.

## Current and target placement

CURRENT VERIFIED / LEGACY_PLACEMENT: flat repository contracts and mappers reuse generated
transport snapshots; this is not a pure target domain. [Code organization](../../../docs/architecture/code-organization.md)
defines domain + application/ports/use-cases + inbound/outbound adapters, generic infrastructure
and intentional public indexes. TODO MIGRATE: split core models from transport contracts and map
at adapters during approved material work. New canonical domain/application must not import
generated DTOs/frameworks/concrete adapters; the legacy permission above is not a new-code rule.
