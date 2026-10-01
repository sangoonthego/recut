# Creative Angle application workflow

Purpose: orchestrate generation and explicit confirmation, stopping at Script readiness.
Source of truth: [pipeline](../../../../docs/product/pipeline-contract.md),
[API conventions](../../../../docs/engineering/api-contract.md).

- Interface: CreativeAngleApplicationService getState/generate/confirm/getJob/retryJob/
  cancelJob/processNext/recoverInterruptedJobs.
- Responsibilities: generated-contract command validation, typed errors, validated provider
  execution, atomic repository commits. Existing in-process dispatcher invokes processNext.
- Dependencies: module repository, stateless validated AI boundary, shared safe AppError.
  No SQL/provider SDK/React in orchestration.
- Invariants: accepted input persists before 202; retry retains Job ID/context, maximum three
  attempts; malformed/ungrounded output is final and creates no candidates. Context is
  rechecked at completion/confirmation/readiness. No automatic selection.
- Non-responsibilities: distributed worker leasing, Script generation or demo store.
- Tests: root backend/provider, Testcontainers ownership/transactions/concurrency/recovery,
  browser hard reload and explicit ONE confirmation.
- Anti-patterns: frontend-owned async lifecycle, simulation presented as real reasoning/model,
  provider errors in UI, success before candidate/run/job transaction commits.
