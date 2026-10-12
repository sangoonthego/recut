# Architect Task Briefing: Phase 1 — Architectural Review & Implementation Guidance

## Role: Architect
You are the Architect for task `JOB-REGRESSION-BE-01`.
Working directory: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1`

## Objectives
1. Perform an in-depth architectural and governance review against:
   - `tasks/JOB-REGRESSION-BE-01.md`
   - `docs/implementation/job-regression-be-plan.md`
   - `docs/quality/job-regression-test-contract.md`
   - `tasks/JOB-REGRESSION-PLAN-01.md`
   - `AGENTS.md`
   - `.agents/teamwork/ORIGINAL_REQUEST.md`
2. Audit the current code at:
   - `server/src/shared/persistence/postgresProductProfileRepository.ts`
   - `server/src/workflows/generate-product-profile/mappers.ts`
   - Existing job tests in `server/src/` (especially PostgreSQL testcontainers tests)
3. Detail the exact architectural rules, boundaries, and implementation strategy:
   - Clarify `allowed_paths` vs `protected_paths` (schema/migration/contracts must NOT be touched).
   - Clarify the requirements for cancellation state/error reset and race condition protection when worker claims job.
   - Clarify mapper error isolation (only return error in FAILED/CANCELLED state, preserve valid result when COMPLETED).
   - Formulate clear instructions & technical specifications for:
     a) **Tester**: How to implement the 15 test groups according to the Test Contract, test structure, Testcontainers setup, baseline capture.
     b) **Coder**: Exact methods, logic changes, SQL query adjustments, and error isolation rules.
4. Output your report to: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1/architect_guidelines.md` and write a standard `handoff.md` summarizing findings and guidelines.
