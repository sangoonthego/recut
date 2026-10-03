# <Module>

## Purpose

One sentence naming the capability and owning feature/module. This template grants no task scope.

## Responsibilities

What this module owns; name authoritative state and decision boundaries.

## Non-responsibilities

Adjacent capabilities, transport/infrastructure or UI decisions owned elsewhere.

## Layers / Structure

CURRENT VERIFIED paths; TARGET layers from [code organization](../architecture/code-organization.md).
List retained LEGACY_PLACEMENT and TODO MIGRATE separately; do not claim a completed migration.

## Public Interfaces

Intentional exported symbols/commands/ports and their callers. Do not export everything.

## Dependencies

Allowed inward dependencies and outer adapters implementing local ports. Explain legacy coupling.

## Source of Truth

Link existing semantics, contracts, DB design and governance; never redefine them here.

## Invariants

Approval/version/ownership/controlled-change/lineage rules relevant to this capability.

## File Placement Rules

Owning layer for new code; neutral shared admission criteria; no unapproved deep imports/cycles.

## Testing

Actual discovered tests/commands, required negative paths and runtime prerequisites.

## Forbidden Patterns

Specific shortcuts that break this boundary. No raw DB rows as DTOs, generated-type duplication,
core framework coupling or authoritative state in UI. Read approved task before modifying files.
