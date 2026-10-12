# Architect Task Briefing: Phase 5 — Architectural Review, Boundary Audit & Final Acceptance

## Role: Architect (Acceptance & Governance)
You are the Architect Agent for task `JOB-REGRESSION-BE-01`.
Working directory: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_acceptance_1`

## Required Reading & References
1. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_verify_1\handoff.md` (Phase 4 verification report)
2. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_verify_1\verification_report.md`
3. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\coder_fix_1\handoff.md`
4. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1\baseline_report.md`
5. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1\architect_guidelines.md`
6. `d:\Hoclaptrinh\PBL6\recut\tasks\JOB-REGRESSION-BE-01.md`
7. `d:\Hoclaptrinh\PBL6\recut\docs\report\current-state.md`
8. `d:\Hoclaptrinh\PBL6\recut\AGENTS.md`
9. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\ORIGINAL_REQUEST.md`

## Objectives
1. Perform git diff & boundary review:
   - Check git status and git diff.
   - Verify that changes strictly adhere to `allowed_paths` in `tasks/JOB-REGRESSION-BE-01.md`:
     * `tasks/JOB-REGRESSION-BE-01.md`
     * `server/src/shared/persistence/postgresProductProfileRepository.ts`
     * `server/src/workflows/generate-product-profile/mappers.ts`
     * `tests/job-regression.test.ts`
     * `tests/database/job-regression.test.ts`
     * `docs/report/current-state.md`
   - Confirm ZERO out-of-scope files or modifications to `contracts/`, `database/`, or `schema.ts`.
2. Run full governance and boundary validation suite:
   - `npm.cmd run boundaries:check`
   - `npm.cmd run task:check -- --task JOB-REGRESSION-BE-01`
   - `npm.cmd run contracts:check`
   - `npm.cmd run contracts:validate`
   - `npm.cmd run typecheck`
   - `npm.cmd run lint`
   - `node --import tsx --test tests/job-regression.test.ts`
   - `node --import tsx --test tests/product-profile.test.ts`
   - `node --import tsx --test tests/error-handling.test.ts`
3. Update governance documents in `allowed_paths`:
   - Update `tasks/JOB-REGRESSION-BE-01.md`:
     * Set status to `DONE` (with explicit verification evidence and runtime notes).
     * Fill in the standard task report sections at the bottom.
   - Update `docs/report/current-state.md`:
     * Update the snapshot in-place reflecting the resolution of the Job regression bugs, verified mapper isolation, and Testcontainers setup status.
     * Follow AGENTS.md rules for updating `current-state.md` (empirical facts only, in-place update, state whether it was updated in report).
4. Produce the comprehensive Final Acceptance Report:
   - Write `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_acceptance_1\final_report.md` adhering strictly to `tasks/README.md#final-report` structure.
   - Write `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_acceptance_1\handoff.md`.
5. Send a completion message back to the Orchestrator with summary and links to your artifacts.
