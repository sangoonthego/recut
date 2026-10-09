# Execution Plan: Task JOB-REGRESSION-BE-01

## Objective
Sửa lỗi hồi quy Backend Job (cancellation state/error reset, mapper error isolation, worker claim race protection, và kiểm chứng retry/concurrency/ownership trên PostgreSQL Testcontainers) tuân thủ nghiêm ngặt task JOB-REGRESSION-BE-01 và Test Contract 15 nhóm testcase.

## Roles & Sequence
1. **Phase 1: Architect (Architectural Review & Guidance)**
   - Agent Type: `teamwork_preview_explorer`
   - Working Directory: `.agents/teamwork/architect_plan_1`
   - Scope: Review `tasks/JOB-REGRESSION-BE-01.md`, `docs/implementation/job-regression-be-plan.md`, `docs/quality/job-regression-test-contract.md`, and code boundaries in `AGENTS.md`. Produce architectural guidelines, boundary rules, and step-by-step checklist for Tester and Coder.

2. **Phase 2: Tester (Testcase-First Implementation & Baseline)**
   - Agent Type: `teamwork_preview_test_writer`
   - Working Directory: `.agents/teamwork/tester_baseline_1`
   - Scope: Implement the automated tests covering all 15 testcase groups according to `docs/quality/job-regression-test-contract.md` targeting PostgreSQL Testcontainers. Execute pre-change baseline test run and record failing baseline evidence (confirming bugs before code fix).

3. **Phase 3: Coder (Implementation of Bug Fixes)**
   - Agent Type: `teamwork_preview_worker`
   - Working Directory: `.agents/teamwork/coder_fix_1`
   - Scope: Implement code fixes in `server/src/shared/persistence/postgresProductProfileRepository.ts` and `server/src/workflows/generate-product-profile/mappers.ts` adhering strictly to `allowed_paths`, resolving cancellation error reset, worker claim race condition, and mapper error isolation.

4. **Phase 4: Tester (Verification & Feedback Loop)**
   - Agent Type: `teamwork_preview_reviewer` / `teamwork_preview_test_writer`
   - Working Directory: `.agents/teamwork/tester_verify_1`
   - Scope: Execute the full 15 test groups against the updated codebase on PostgreSQL Testcontainers. Verify 15/15 PASS. If any failure occurs, report to Coder for iterative fix.

5. **Phase 5: Architect (Review, Audit & Final Acceptance)**
   - Agent Type: `teamwork_preview_worker`
   - Working Directory: `.agents/teamwork/architect_acceptance_1`
   - Scope: Verify git diff vs `allowed_paths`, run `npm run boundaries:check`, run server regression tests, update `docs/report/current-state.md`, and generate final completion report per `tasks/README.md`.
