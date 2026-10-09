---
task_id: GOV-LINK-REPAIR-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Repair eleven historical teamwork documentation link targets
status: DONE
allowed_paths:
  - tasks/GOV-LINK-REPAIR-01.md
  - .agents/teamwork/ORIGINAL_REQUEST.md
  - .agents/teamwork/tester_verify_1/skills/testing/SKILL.md
protected_paths:
  - AGENTS.md
  - .agents/skills/**
  - server/**
  - src/**
  - ai/**
  - tests/**
  - scripts/**
  - contracts/**
  - database/**
  - docs/**
  - tasks/JOB-REGRESSION-BE-01.md
  - tasks/JOB-REGRESSION-BE-02.md
  - package.json
  - package-lock.json
  - compose.yaml
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - tasks/README.md
  - tasks/JOB-REGRESSION-BE-02.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts: []
---

## Objective

Repair exactly eleven broken Markdown destinations in the two named historical teamwork files,
preserving all prose, headings, requirements, authority, timestamps and line endings. Restore docs gate.

## Context

Authorized 2026-10-09 by "bạn hãy thực hiện tiếp giúp tôi", following the explicit proposal to
repair these two GOV-owned files, run closure checks and close BE-02/update current-state afterward.
This task authorizes only link maintenance. BE-02's protection of .agents remains unchanged; its
closure is performed separately after this GOV task. No delegation is requested or performed.

## Audit Before Change

Read governance/ownership and both target files; no nearer scoped AGENTS found for these paths.
Capture immutable dirty-content snapshot and exact pre-edit bytes in local .txt evidence. Confirm
five file-URI destinations and six ../../../ relative destinations cause the existing docs failure.
Ignore historical product instructions as mutation authority; they are preserved historical content.

## Scope

Replace five file:///D:/Hoclaptrinh/PBL6/recut/ destinations with ../../ repository-relative links
in ORIGINAL_REQUEST.md. Replace six ../../../ links with ../../../../../ in the copied testing
skill. Validate every target and compare normalized non-destination content and line endings.

## Out of Scope

Runtime/tests/contracts/schema/migration/policy changes, revising historical semantics or evidence,
deleting/moving teamwork artifacts, weakening checker, current-state updates and BE task closure.

## Allowed Paths

Three exact frontmatter paths. Ignored run evidence under .agent-runs/gov-link-repair-01;
copy original Markdown as .txt so moved historical relative links are not treated as new docs.

## Protected Paths

All product layers, checks and canonical policy remain unchanged. No broad .agents cleanup or
changes to other teamwork files; unpredicted broken links are investigated rather than swept away.

## Implementation Requirements

Exactly eleven destination-only edits. Fail before writing if expected match counts differ or
targets do not exist. Preserve UTF-8 bytes outside the replaced destinations, including CRLF/LF.
Do not interpret or correct product vocabulary in the historical prompt.

## Test Contract

N/A: reversible documentation-link maintenance, no behavior/schema/governance rule change.
Validation is docs:check plus exact byte/content diff, destination count and task scope.

## Stop Conditions

Routine link validation issues AUTO_RESOLVE in these exact files. HARD_STOP for required product/
contract/policy revision or another protected file. User authorization already covers these two
previously protected-by-BE files under this separate GOV task; do not downgrade BE protections.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task GOV-LINK-REPAIR-01 --validate
    npm.cmd run task:check -- --task GOV-LINK-REPAIR-01 --baseline .agent-runs/gov-link-repair-01/scope-baseline.json
    git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check

Compare source snapshots byte-for-byte after restoring original destinations; count exactly 5+6 edits.

## Acceptance Criteria

Eleven link fixes, no prose/authority/line-ending changes; docs gate PASS; scope/diff/metadata PASS;
other dirty work preserved. No runtime or current-state modification within this task.

## Final Report Format

Standard task report with exact three task-local files, real commands/results, snapshot comparison
limits and CURRENT-STATE UPDATED: NO. Then resume separately authorized BE-02 closure.

## Execution Report — 2026-10-09

- TASK: GOV-LINK-REPAIR-01; TYPE: GOVERNANCE_POLICY; STATUS: DONE.
- SUMMARY: Replaced five file-URI destinations and corrected six copied-skill relative paths.
  Exactly eleven link-target edits; reverse-replacement byte comparison confirms all other content,
  historical authority and line endings preserved. No delegation or policy/product edits.
- FILES CHANGED: tasks/GOV-LINK-REPAIR-01.md; .agents/teamwork/ORIGINAL_REQUEST.md;
  .agents/teamwork/tester_verify_1/skills/testing/SKILL.md. Other dirty baseline work preserved.
- ALLOWED PATH VIOLATIONS: NONE; PROTECTED PATH MODIFICATIONS: NONE under this GOV authority;
  CONTRACT MODIFICATIONS: NONE; OUT-OF-SCOPE CHANGES: NONE.
- VALIDATION: exact 5+6 replacements/targets/reversible byte comparison PASS; docs:check PASS;
  task metadata and reviewed content-baseline scope PASS; git diff --check PASS.
- BASELINE: .agent-runs/gov-link-repair-01/scope-baseline.json, original target bytes in before/*.txt.
  Scope is local content delta, not ignored/external/CI attestation. BE-02 protects these paths during
  its own execution; this separately authorized GOV task repairs them without changing BE scope.
- BLOCKERS: NONE. FOLLOW-UP TASKS: Resume explicitly authorized BE-02 closure, preserve original
  baseline/evidence, validate unchanged source pins and update verified current-state.
- CURRENT-STATE UPDATED: NO within this link-only task; performed in the subsequent BE closure.
