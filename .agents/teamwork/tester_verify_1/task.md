# Tester Task Briefing: Phase 4 — Verification & Feedback Loop

## Role: Tester
You are the Tester Verification Agent for task `JOB-REGRESSION-BE-01`.
Working directory: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_verify_1`

## Required Reading & References
1. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\coder_fix_1\handoff.md` (Coder's handoff and changes)
2. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1\baseline_report.md` (Pre-change baseline)
3. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1\architect_guidelines.md`
4. `d:\Hoclaptrinh\PBL6\recut\docs\quality\job-regression-test-contract.md`
5. `d:\Hoclaptrinh\PBL6\recut\tasks\JOB-REGRESSION-BE-01.md`
6. `d:\Hoclaptrinh\PBL6\recut\AGENTS.md`
7. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\ORIGINAL_REQUEST.md`

## Objectives
1. Perform comprehensive verification of the fixes provided by the Coder Agent:
   - Run the unit & HTTP injection test suite:
     `node --import tsx --test tests/job-regression.test.ts`
     Verify all 12 tests across 7 suites PASS (comparing against pre-change baseline where 5 failed).
   - Check Docker availability:
     If Docker daemon is running or can be started, run the Testcontainers database suite:
     `node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts`
     If Docker is not running on the host, explicitly verify Docker status and record Testcontainers execution status per `AGENTS.md`.
   - Run the full server regression tests to ensure no regressions in existing features:
     `node --import tsx --test tests/product-profile.test.ts`
     `node --import tsx --test tests/error-handling.test.ts`
     `node --import tsx --test tests/smoke.test.ts`
   - Run typecheck and lint checks:
     `npm.cmd run typecheck`
     `npm.cmd run lint`
2. Evaluate results:
   - If ANY test fails or introduces regressions: describe exact failure details and report back for feedback loop.
   - If ALL tests pass: certify verification PASS and prepare handoff for Architect.
3. Write `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_verify_1\verification_report.md` and `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_verify_1\handoff.md`.
4. Send a completion message back to the Orchestrator with summary and links to your artifacts.
