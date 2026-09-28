# Backend modules

Purpose: hold domain-facing records, repository contracts, mappings, and invariants used by workflows.

Modules may depend on generated boundary types when defining an explicit adapter contract, but never on React or provider SDK types. Infrastructure implements repository contracts; HTTP invokes workflows. Database rows must not cross the public API boundary.

Module tests should cover ownership, idempotency, versioning, legal transitions, and negative paths. Avoid generic repositories, service locators, and business logic in route handlers.
