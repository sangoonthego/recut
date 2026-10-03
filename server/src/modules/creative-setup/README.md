# Creative Setup Module

## Purpose & Scope
This module defines the domain interfaces and contracts for the Creative Setup stage in the Generation pipeline:
- Prerequisite: Product Profile must be confirmed (`PROFILE_CONFIRMED`).
- Versioning: `creative_setup_versions` table in PostgreSQL.
- Immutability: Approved setup versions are immutable; edits to an approved version yield a new draft version.
- Confirmation: Transitions the project to `SETUP_READY` and unlocks Creative Angle readiness (`CREATIVE_ANGLE_READY = YES`).

## Boundaries
- Does NOT interact with LLMs or AI providers.
- Does NOT generate Creative Angles or scripts.
- Implements authoritative business rules and persistence isolation.

## Current and target placement

CURRENT VERIFIED: `repository.ts` uses generated public types; workflow service performs setup
orchestration and shared persistence implements storage. This is LEGACY_PLACEMENT.
[Code organization](../../../../docs/architecture/code-organization.md) targets pure domain,
application/use-cases/ports and explicit inbound/outbound adapters. TODO MIGRATE when materially
touched under an approved task, not by changing Setup semantics or moving files here.
Keep CreativeSetupRepository surface, prerequisite/version/approval rules and Node/DB/frontend/
E2E regression coverage; no AI generation belongs in this module.
