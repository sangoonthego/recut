---
task_id: AUTH-REVIEW-01
task_type: BE
owner: BE
feature: A0 backend planning review
status: DONE
allowed_paths:
  - tasks/AUTH-REVIEW-01.md
  - docs/implementation/auth-be-plan.md
  - docs/implementation/auth-plan.md
protected_paths:
  - server/**
  - src/**
  - ai/**
  - tests/**
  - database/**
  - contracts/**
  - scripts/**
  - .agents/**
  - AGENTS.md
  - docs/engineering/**
  - docs/architecture/**
  - docs/report/current-state.md
  - .env*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - server/README.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/control-script-v1.json
---

## Objective

Evaluate the supplied A0 review against code and primary documentation; incorporate supported
clarifications into existing plans without treating review suggestions as frozen policy.

## Context

The user supplied a review attachment on 2026-10-09 and explicitly requested continuation.
This continues the authorized planning work. Chosen logout policy remains refresh revocation
with old access JWT accepted until short expiry; exact TTL and new errors/config are unresolved.

## Audit Before Change

Reviewed security-digest calculation, current users constraints, Fastify identity injection,
test fixtures, package/lockfile and official jose/Supabase docs. An in-memory read-only probe
confirmed that changing description alone changes the pinned security digest. No source modified.
The checkout already contains prior A0 docs/governance edits; capture a content baseline first.

## Scope

Clarify freeze succession, email collision/error proposal, claim trust, verifier port,
library/config candidates and user-status freshness trade-offs. Extend planned case assertions
and record disposition of the review in this task report.

## Out of Scope

Runtime/auth implementation, package installation, machine-contract changes, new endpoints,
configuration/secrets, provider setup, migrations, commit and push.

## Allowed Paths

Only the three declared paths. Existing guides remain the delivery artifacts; no new review guide.

## Protected Paths

All protected paths are read-only. Existing task reports and other dirty files remain intact.

## Implementation Requirements

Correct review inaccuracies with source evidence. Separate verified code facts from recommended
design and unresolved security choices. Do not promise immediate disable while proposing stale
status caching; do not equate signed email with immutable identity or metadata authority.

## Test Contract

N/A: documentation only. Future BE case groups remain NOT_WRITTEN/NOT_RUN until authorized execution.

## Stop Conditions

No security policy or frozen contract can be changed by accepting a review suggestion silently.
Unresolved choices are recorded for AUTH-CONTRACT-01; they do not block finishing this review.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task AUTH-REVIEW-01 --validate
    npm.cmd run task:check -- --task AUTH-REVIEW-01 --baseline .agent-runs/auth-review-01/scope-baseline.json
    git diff --check

## Acceptance Criteria

Each review issue has a documented disposition; concrete planning gaps are filled and inaccurate
claims corrected. Proposals remain clearly labeled. Docs/metadata/scope/diff checks PASS.

## Final Report Format

Standard task fields, reviewed evidence, exact files changed, validation limits and follow-ups.

## Review disposition — 2026-10-09

| Review topic | Disposition |
|---|---|
| Frozen auth metadata | Corrected: preserving type/scheme does not preserve digest if description changes. Read-only in-memory probe: baselineMatches=true, descriptionOnlyChangesDigest=true. Added reviewed successor strategy and negative-test gates; predecessor unchanged |
| Email collision | Added proposed 409 IDENTITY_COLLISION with generic envelope, constraint-specific mapping, rollback/no owner transfer and same-sub concurrency distinction. New code/status is not frozen |
| Claims versus metadata | Added trust matrix. Signed email is an issuer snapshot, not proof of immutable/fresh/verified mailbox under every configuration. Display metadata is user-editable and not authorization |
| Verifier port and old tests | Added transport-independent sketch with verified/invalid/unavailable outcomes. Existing tests inject maps; not all read RECUT_DEV_TOKEN. Keep test seam and validate production UUID separately |
| jose | Preferred candidate only; no current direct/locked dependency. Distinguish jwtVerify claim validation/required claims from remote key caching; no promise of immediate key revocation or automatic security-policy selection |
| Environment specification | Added candidate config names with explicit auth mode, trusted issuer/JWKS pairing, expected audience/algorithms and tolerance. No implicit production dev fallback; sample values are not approved |
| User-status lookup/cache | Proposed authoritative per-request lookup and no status cache for initial MVP. Cache 30–60 seconds conflicts with immediate disable; measure latency/pool pressure before adding bounded staleness/invalidation |

## Execution Report

- TASK: AUTH-REVIEW-01; TYPE: BE; STATUS: DONE (planning review).
- SUMMARY: Incorporated the seven review topics with source-backed corrections and concrete
  design candidates. Preserved the selected logout policy and all unresolved CONTRACT decisions.
- FILES CHANGED (task-local): tasks/AUTH-REVIEW-01.md; docs/implementation/auth-be-plan.md;
  docs/implementation/auth-plan.md. Prior documentation/governance edits and task reports preserved.
- ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE.
  OUT-OF-SCOPE CHANGES: NONE task-local. No package/config/runtime/DB changes.
- VALIDATION: docs:check PASS; task metadata PASS; reviewed local baseline scope PASS;
  git diff --check PASS. Read-only digest probe and dependency/test-fixture inspection confirm
  the relevant review corrections. Official Supabase/jose docs were checked; runtime auth tests
  are N/A because this task changes documentation only.
- SCOPE MODE/LIMITS: .agent-runs/auth-review-01/scope-baseline.json captures all previous dirty
  paths before this task's edits; path/content comparison does not prove security semantics.
- BLOCKERS: NONE for this review. FOLLOW-UP TASKS: AUTH-CONTRACT-01 decides error mapping,
  identity/provisioning freshness, config values and successor compatibility before AUTH-BE-01.
- CURRENT-STATE UPDATED: NO; no runtime implementation or completion status changed. No commit/push.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
