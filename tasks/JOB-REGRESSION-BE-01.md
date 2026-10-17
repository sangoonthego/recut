---
task_id: JOB-REGRESSION-BE-01
task_type: BE
owner: BE
feature: Product Profile Job cancellation and state-field regression
status: PARTIAL
allowed_paths:
  - tasks/JOB-REGRESSION-BE-01.md
  - server/src/shared/persistence/postgresProductProfileRepository.ts
  - server/src/workflows/generate-product-profile/mappers.ts
  - tests/job-regression.test.ts
  - tests/database/job-regression.test.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - src/**
  - ai/**
  - .agents/**
  - scripts/**
  - tests/fixtures/**
  - server/src/main.ts
  - server/src/fastify-app.ts
  - server/src/shared/persistence/postgresCreativeAngleRepository.ts
  - server/src/workflows/creative-angle/**
  - docs/quality/job-regression-test-contract.md
  - docs/architecture/**
  - docs/engineering/**
  - docs/implementation/ownership.md
  - AGENTS.md
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - compose.yaml
  - docs/quality/qa-strategy.md
  - docs/architecture/app-architecture.md
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
  - .agents/skills/backend/SKILL.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

## Objective

Cancel một Product Profile Job hợp lệ phải trả DTO đúng contract và persist trạng thái nhất quán.
Ngăn lỗi hiện tại bị phát lại ở non-failure states; giữ error ở failure states và result ở success.

## Context

Task được chuẩn bị theo yêu cầu lập kế hoạch ngày 2026-10-08. **DRAFT chưa cho phép sửa runtime**;
khi người dùng giao thực hiện task này, ghi nhận authorization và chuyển ACTIVE trước implementation.
Không suy ra quyền triển khai từ task lập kế hoạch JOB-REGRESSION-PLAN-01.

Source hiện tại: cancel đổi FAILED_RETRYABLE thành CANCELLED nhưng giữ errorCode/errorMessage;
jobDto phát error theo sự tồn tại của errorCode. Job schema cấm error ở CANCELLED nên outbound
validation trả 500 sau khi repository đã cập nhật. DB không tự rollback vì lỗi mapper/HTTP xảy ra sau commit.
Read-check rồi update theo ID cũng chưa bảo vệ eligibility tại thời điểm mutation.
Audit lại source/commit trước code; finding không thay thế baseline automated test của task.

## Audit Before Change

Theo reading order trong AGENTS. Đọc scoped rules/README trước source; truy vết routes → service →
repository → mapper → outbound validation và worker claim/retry/failure/success. Đọc tests hiện có,
gồm tests/product-profile.test.ts, tests/error-handling.test.ts và tests/database/foundation.test.ts.
Ghi commit, dirty paths và content baseline; giữ nguyên các thay đổi migration/governance đã có.
Không mở/ghi connection string trong evidence. Không chạy backend worker với Neon chung để test.

## Scope

- Cancel eligible Job: atomically đổi status, xóa current error fields và stage, ghi timestamps.
- Bảo vệ cancel eligibility tại mutation nếu worker đã claim; không đổi các trạng thái được phép hủy.
- jobDto chỉ phát error khi state là FAILED_RETRYABLE hoặc FAILED_FINAL và có errorCode.
- Viết unit/HTTP và PostgreSQL regression theo Test Contract, gồm retry → success và dữ liệu legacy.
- Sau verification PASS, cập nhật finding Job liên quan trong current-state và report task.

## Out of Scope

Control Script; route/schema mới; đổi retry budget/semantics; cho phép cancel RUNNING; queue/worker redesign;
AI provider/auth/FE; migration/bulk cleanup; xóa historical ai_runs; xử lý mọi dạng corrupted DB record;
refactor di chuyển module; thay đổi Creative Angle hoặc các lỗi khác trong backend-plan.

## Allowed Paths

Sáu đường dẫn frontmatter là expected implementation paths. Test fixture nằm trong hai test files
riêng của task. Supporting changes thật sự cần thiết phải có record theo execution policy;
không mở rộng bảo vệ hoặc đổi product intent để hoàn thành test.

## Protected Paths

Các đường dẫn frontmatter là HARD_PROTECTED. Test Contract là oracle từ nguồn đã chốt, không được
nới assertions để hợp thức hóa code. Contract/schema, migration, secrets, routing/auth và adjacent
features giữ nguyên. Evidence nằm trong Active teamwork summary; không tạo report family. Original baseline thiếu: không giả lập hoặc ghi đè bằng chứng.

## Implementation Requirements

1. Viết/chạy tests trước khi sửa hai runtime files. Phân biệt behavioral RED với setup UNAVAILABLE.
2. Cancel cập nhật status + stage + errorCode/errorMessage + timestamps cùng một DB mutation/transaction.
   Dùng conditional update hoặc transaction/row locking; kiểm tra owner và state khi ghi. Khi cạnh tranh,
   reread/classify đúng hiện trạng, không trả thành công với undefined row hoặc stale snapshot.
3. CANCELLED replay giữ identity/timestamps/attempt; RUNNING/SUCCEEDED/FAILED_FINAL vẫn không cancellable.
   Retry semantics hiện tại giữ nguyên, bao gồm replay QUEUED/RUNNING/SUCCEEDED.
4. Non-failure DTO bỏ hẳn property error, không dùng null hoặc object rỗng. Failed DTO giữ safe error,
   retryable đúng state; SUCCEEDED giữ ArtifactRef result. Không fabricate error khi corrupted failure thiếu code.
5. GET legacy non-failure có stale error trả DTO hợp lệ mà không ghi DB. Không xóa history để sửa response.
6. Dùng fake provider hợp lệ, Fastify inject thật và repository thật trong PostgreSQL tests. Testcontainers
   sở hữu DB; không dùng DATABASE_URL/.env hoặc shared Neon. Không paid/live AI call.

## Test Contract

Matrix: [job-regression-test-contract.md](../docs/quality/qa-strategy.md#job-cases), revision v1.
Scenario definition: READY theo frozen sources; automation: NOT_WRITTEN; baseline/final: NOT_RUN.
Pin SHA-256 của matrix và Git commit contract lúc activate, lưu trong run evidence. Không ghi RED hồi tố.
JR-TC-001 đến JR-TC-015 là required; mapping và Given/When/Then nằm trong matrix.
State/replay/race cases kiểm chứng cả API và DB, không chỉ schema hoặc fake repository.

## Stop Conditions

AUTO_RESOLVE lỗi harness/tooling trong scope; SELF_EXPAND_WITHIN_TASK cho neutral support được ghi rõ,
không chạm protected paths. Theo budget của execution policy, chẩn đoán và revalidate.
HARD_STOP nếu cần đổi contract/security/eligibility, migration/destructive cleanup, shared Neon mutation,
cross-owner product implementation hoặc kiến trúc worker mới. Nêu nguồn xung đột, owner và follow-up nhỏ nhất.
Docker thiếu/chưa chạy là verification UNAVAILABLE; làm phần độc lập được phép nhưng không claim DONE.

## Validation Commands

Baseline và focused final:

```powershell
node --import tsx --test tests/job-regression.test.ts
node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts
```

Final regression/gates:

```powershell
npm.cmd run test
npm.cmd run db:test
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run ai:check
npm.cmd run boundaries:check
npm.cmd run docs:check
npm.cmd run db:check
npm.cmd run build
npm.cmd run task:check -- --task JOB-REGRESSION-BE-01 --baseline .recut-data/governance/job-regression-be-01/scope-baseline.json
git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check
```

Scope baseline capture và process-local Git trust theo execution plan. Không dùng db:migrate/db:reset
hoặc mutation smoke trên .env hiện tại. db:test chạy isolated containers theo harness đã audit.

## Acceptance Criteria

- JR-TC-001 tái hiện behavioral failure trước runtime edit, cuối cùng tất cả required cases PASS.
- Cancel từ FAILED_RETRYABLE/QUEUED trả 200 CANCELLED hợp lệ; DB current errors/stage NULL;
  subsequent GET và project recovery không phát lỗi validation.
- Hủy không vượt eligibility khi cạnh tranh claim; không ghi khi sai owner/state/auth.
- Retry/failure/success/history giữ semantics, identity/input và không duplicate artifact.
- Không có contract/protected/unrelated mutation; scopes + affected checks PASS.
- Có case-to-test evidence, baseline/final commands và empirical current-state update.
  Thiếu PostgreSQL/race proof bắt buộc thì PARTIAL, không DONE.

## Final Report Format

TASK, TYPE, STATUS, SUMMARY, exact FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS,
CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS, CURRENT-STATE UPDATED.
Thêm TEST CONTRACT/hash, BASELINE, CASE COVERAGE cho mọi ID và các NOT_RUN/UNAVAILABLE còn lại.
Tách task-local delta khỏi pre-existing dirty work; scope checker kiểm tra paths, không chứng minh semantics
hay thứ tự tests-before-code.


## Reading map

Documentation-only routing revision authorized by DOC-REDESIGN-IMPL-01. Required-reading file destinations migrated; original allowed/protected path lists and product scope retain historical authority, not permission to recreate retired docs or widen business work. Original specification/report is recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/JOB-REGRESSION-BE-01.md. Explicitly load applicable skill and relevant SOT sections; full frozen semantics before implementation.

## Active teamwork summary

Owner: original task owner; orchestrator alone updates this section. Status: PARTIAL original report retained historically. Later BE-02 verified Job P0: Node 13/13, focused PostgreSQL 17/17 and all 15 JR + 10 JRR IDs. Do not fabricate the original pre-code behavioral RED; original run directory was missing before migration.

Historical source: 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/JOB-REGRESSION-BE-01.md. No acceptance result was rerun/promoted by documentation migration. Immutable scope baselines are preserved separately; relocated evidence is not new authority and old ownership/reading hashes must not be rewritten.

Documentation migration protection transfer: retired exact protected paths remain historical guards and their consolidated destinations are additionally HARD_PROTECTED (whole-file, conservatively). No allowed product path was widened; a shared destination conflict requires separately reviewed scope, not a bypass. Original authority hashes are retained and direct old-baseline comparison must reject these explicit reading/protection revisions.
