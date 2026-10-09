# Test Contract — JOB-REGRESSION-BE-01

Revision v1, 2026-10-08. Scenario definition **READY**; automated tests **NOT_WRITTEN**;
baseline và final **NOT_RUN**. Đây là acceptance matrix của [task DRAFT](../../tasks/JOB-REGRESSION-BE-01.md),
không phải wire contract mới hoặc bằng chứng đã sửa lỗi.
Tuân thủ [testcase-first SOT](backend-test-contract.md).

## Nguồn và fixtures

- **S1:** [foundation.json](../../contracts/schemas/foundation.json), Job và Error: result chỉ ở
  SUCCEEDED; error chỉ ở FAILED_RETRYABLE/FAILED_FINAL; RUNNING cần stage và attempt ≥ 1.
- **S2:** [public OpenAPI](../../contracts/openapi/public.json), GET Job, retry/cancel và project Profile state.
- **S3:** [API conventions](../engineering/api-contract.md), async jobs: same-ID/input retry, budget,
  QUEUED/FAILED_RETRYABLE → CANCELLED; RUNNING không cancellable; auth/error/ownership.
- **S4:** Existing source để bảo toàn replay: repository/service Product Profile và mapper; kiểm chứng
  với S1–S3 khi audit. Existing behavior không có quyền override frozen sources.

Pin contract commit và SHA-256 matrix lúc activate; ghi commit/dirty delta thay vì giả freeze revision mới.
Fixtures dùng owner A/B, project owned bởi A, valid UUID/date, accepted immutable Job input,
safe synthetic error code/message. RUNNING có stage/attempt hợp lệ; SUCCEEDED có ArtifactRef thật
với Profile fixture. Failed states có Error hợp lệ trừ corruption case được đánh dấu rõ.
Tạo dữ liệu bằng isolated harness, không copy shared Neon records/credentials.

Test mapping dự kiến:

- **U/H:** tests/job-regression.test.ts — mapper/schema và HTTP qua buildFastifyApp.inject với
  injected fake services/provider; không khởi chạy server/main hoặc production worker.
- **D/H:** tests/database/job-regression.test.ts — PostgresProductProfileRepository + application service
  thật + Fastify inject, DB Testcontainers riêng; schema thật, migrations hiện có.
- Test title chứa literal Case ID; có thể chia subtests cho parameterized variants.

## Matrix Given / When / Then

Mọi case có baseline NOT_RUN và final NOT_RUN cho tới khi agent ghi actual evidence.
HTTP paths dưới /api/v1; mọi response dùng validator thật, không sửa schema/assertion để pass.

| Case ID | Source | Given | When | Then: API/domain và DB effects | Mapping / proposed title |
|---|---|---|---|---|---|
| JR-TC-001 | S1–S3 | Job A FAILED_RETRYABLE có errorCode/errorMessage, attempt=1 | A POST /jobs/{id}/cancel | 200, same ID, CANCELLED, không property error/result; persisted errors/stage NULL, completedAt có giá trị; giữ attempt/input, không tạo/xóa artifact hoặc ai_runs | D/H: cancel failed-retryable clears current errors |
| JR-TC-002 | S1–S3 | Job sau JR-TC-001 | A GET /jobs/{id}; GET /projects/{projectId}/product-profile | Cả hai 200/schema-valid; latestJob CANCELLED không error; GET không ghi dữ liệu | D/H: recover cancelled job through both reads |
| JR-TC-003 | S1–S3 | Job QUEUED, attempt=0 | A cancel | 200 CANCELLED; errors/stage NULL; giữ attempt/input/ID, không provider call/artifact write | D/H: cancel queued job |
| JR-TC-004 | S2–S4 | Clean CANCELLED từ lần cancel trước | A cancel lại | 200 cùng ID/state; createdAt/updatedAt/completedAt/attempt và counts không đổi | D/H: cancelled replay is unchanged |
| JR-TC-005 | S2–S3 | RUNNING có stage/attempt hợp lệ | A cancel | 409 JOB_NOT_CANCELLABLE; row, input, timestamps, result/run counts không đổi | D/H: reject running cancellation |
| JR-TC-006 | S1–S3 | Parameterize SUCCEEDED có result; FAILED_FINAL có error | A cancel | 409 JOB_NOT_CANCELLABLE; giữ nguyên success result hoặc final error và toàn bộ DB snapshot liên quan | D/H: reject terminal cancellation |
| JR-TC-007 | S2–S3 | Job/project thuộc A; B đã xác thực; thêm ID không tồn tại | B get/cancel/retry; A get/cancel/retry missing ID | 404 NOT_FOUND; không lộ trạng thái/error của A; DB unchanged | D/H: hide foreign and missing jobs |
| JR-TC-008 | S2–S3 | Thiếu hoặc sai bearer token | get/cancel/retry | 401 UNAUTHORIZED; repository mutation không được gọi, DB unchanged | U/H: reject unauthenticated job operations |
| JR-TC-009 | S1–S2 | Legacy CANCELLED có stale error fields, stage NULL | A GET Job và project Profile state | 200/schema-valid, không error; persisted stale values giữ nguyên vì GET không phải bulk repair | D/H: read legacy cancelled rows without writes |
| JR-TC-010 | S1 | Parameterize QUEUED/RUNNING/SUCCEEDED/CANCELLED với stale code/message; các field khác hợp lệ | jobDto + schema validation | Omit error ở cả bốn states; RUNNING giữ stage, SUCCEEDED giữ result; mapper không mutate input | U/H: omit stale errors in all non-failure states |
| JR-TC-011 | S1 | FAILED_RETRYABLE và FAILED_FINAL có safe code/message | jobDto + schema validation; A GET | Giữ error; retryable lần lượt true/false; không result; reads không sửa DB | U/H + D/H: retain failure error semantics |
| JR-TC-012 | S1–S4 | FAILED_RETRYABLE attempt=1 với immutable input; valid fake provider | retry → claim → complete; thêm replay retry lúc QUEUED/RUNNING/SUCCEEDED | Same ID/input; QUEUED errors NULL; RUNNING attempt=2, no error; SUCCEEDED valid result/no error, đúng một Profile mới; replay không tạo Job/artifact/attempt mới | D/H: retry succeeds without stale errors or duplicates |
| JR-TC-013 | S2–S4 | CANCELLED hoặc FAILED_FINAL | A retry | 409 JOB_NOT_RETRYABLE; DB snapshot unchanged | D/H: reject non-retryable jobs |
| JR-TC-014 | S1 | Corrupt failed record thiếu errorCode (chỉ injected unit/HTTP fixture) | jobDto → outbound validation | Schema vẫn reject; HTTP 500 INTERNAL_ERROR an toàn; không fabricate failure error hoặc nới validator; không lộ SQL/stack/provider secrets | U/H: preserve failure validation guard |
| JR-TC-015 | S2–S3 | QUEUED, hai DB connections cho claim/cancel | Tạo competing claim/cancel theo barrier/lock có bounded timeout | Chỉ outcome hợp lệ: claim thắng → RUNNING + cancel 409; cancel thắng → CANCELLED + claim không lấy Job đó; không có overwrite RUNNING thành CANCELLED từ stale read | D/H: serialize cancel eligibility against worker claim |

## Assertions bổ sung và cách chứng minh

- Check `Object.hasOwn(dto, 'error') === false` ở non-failure, không chỉ error falsy.
  Chạy validator thật trên DTO/response; kiểm tra literal status/error code theo S2/S3.
- Snapshot row/input/counts trước/sau rejected/replayed requests. History ai_runs và Profile versions
  giữ nguyên khi cancel; JR-TC-012 chỉ tạo một successful Profile/run theo lifecycle hiện có.
- JR-TC-015 dùng transaction locks/barriers hoặc orchestration DB có thể chứng minh critical ordering,
  không dựa random sleeps hay test-private hook buộc một implementation cụ thể. Timeout phải làm FAIL
  với diagnostics. Nếu không dựng được race meaningful thì báo thiếu proof, không đổi thành unit test giả.
- Case mapping U/H không thay proof DB của D/H. Test fake repository alone không chứng minh atomicity.
- Version/revision/stale creative context/controlled variants N/A: task không thay approved artifact,
  context generation hoặc experiment. Existing regressions vẫn chạy để phát hiện collateral effects.

## Harness và evidence

Theo isolated harness trong tests/database/foundation.test.ts: PostgreSQLContainer image đang dùng
`pgvector/pgvector:0.8.6-pg18-bookworm`, credentials test cục bộ, createDatabaseContext với container URI,
migrateDatabase hiện có, teardown đóng pool và dừng container của test. Chỉ tắt Ryuk theo convention
đã có khi suite tự sở hữu cleanup. Không đọc .env hoặc dùng DATABASE_URL cho mutation fixture.

Trước runtime edits, lưu baseline từng Case ID tại .agent-runs/job-regression-be-01 với command/exit,
assertion failure và nguyên nhân. Expected JR-TC-001/009/010 bắt được lỗi; đây là kỳ vọng, chưa phải RED.
Test setup/import/Docker failures là UNAVAILABLE. Sau sửa, ghi file/title thực tế, final PASS/FAIL và
counts; bảo toàn baseline để reviewer đối chiếu. Đừng ghi evidence hoặc secret vào matrix frozen này.
