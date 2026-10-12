# Tester Task Briefing: Phase 2 — 15 Test Groups Implementation & Baseline Capture

## Role: Tester
You are the Tester Agent for task `JOB-REGRESSION-BE-01`.
Working directory: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1`

## Required Reading
1. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1\architect_guidelines.md` (Authoritative blueprint from Architect)
2. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1\handoff.md`
3. `d:\Hoclaptrinh\PBL6\recut\docs\quality\job-regression-test-contract.md` (Test Contract defining JR-TC-001 through JR-TC-015)
4. `d:\Hoclaptrinh\PBL6\recut\tasks\JOB-REGRESSION-BE-01.md`
5. `d:\Hoclaptrinh\PBL6\recut\AGENTS.md`
6. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\ORIGINAL_REQUEST.md`

## Objectives
1. Implement the 15 test groups strictly covering the Test Contract:
   - Create `tests/job-regression.test.ts` (Fastify HTTP injection / mapper / fake service unit & API tests).
   - Create `tests/database/job-regression.test.ts` (PostgreSQL Testcontainers tests for concurrency, race condition, state transitions, replay).
   - Use the code structure and test cases detailed in `architect_guidelines.md`.
   - IMPORTANT: Only touch allowed paths (`tests/job-regression.test.ts` and `tests/database/job-regression.test.ts`). Do NOT touch `server/src/` or any production code!
2. Execute the pre-change baseline test runs:
   - Run `node --import tsx --test tests/job-regression.test.ts`
   - Run `node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts`
3. Record the pre-change baseline results:
   - Confirm that the baseline reproduces the known bugs (specifically `JR-TC-001`, `JR-TC-009`, `JR-TC-010` failing due to behavioral assertions).
   - Save the baseline report to `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1\baseline_report.md`.
4. Output your results:
   - Write `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1\handoff.md` with:
     * Observation (exact test execution output, commands, failing vs passing tests)
     * Logic Chain (which bugs are confirmed reproduced)
     * Baseline status and guidance for Coder Agent
5. Send a completion message back to the Orchestrator with summary and links to your artifacts.
