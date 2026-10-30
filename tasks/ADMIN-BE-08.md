---
task_id: ADMIN-BE-08
task_type: BE
owner: BE
feature: Admin statistics part 2 - job statistic queries (assembled into the overview by ADMIN-BE-09)
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-BE-08.md
  - server/src/modules/admin/**
  - tests/admin-stats-jobs.test.ts
  - tests/database/admin-stats-jobs.test.ts
protected_paths:
  - contracts/**
  - src/**
  - ai/**
  - database/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/governance/**
  - docs/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/ADMIN-PLAN-01.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---
# ADMIN-BE-08 — Thống kê job

## Objective

Triển khai truy vấn thống kê job theo S-JOB-01…07 (theo loại và trạng thái, tỷ lệ thành công, thời gian chờ/chạy p50 p95, hàng đợi, job kẹt, top mã lỗi, tỷ lệ retry) và kiểm thử độc lập ở tầng truy vấn/use case. Task này **không** đăng ký route và không đổi response của endpoint nào; [ADMIN-BE-09](ADMIN-BE-09.md) lắp ghép nhóm `jobs` vào overview.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-07](ADMIN-BE-07.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-08". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Nhớ A14: `jobs.started_at` bị ghi đè ở mỗi lần claim, nên thời gian chờ chỉ tính job `attempt = 1` và thời gian chạy là của attempt cuối.

## Scope

- Chưa đăng ký route; không thêm khung rỗng vào overview.
- S-JOB-01/02: nhóm theo `job_type` và trạng thái hiện tại; `successRate` = SUCCEEDED ÷ (SUCCEEDED + FAILED_FINAL), mẫu số 0 → `null`.
- S-JOB-03: `waitMs{p50,p95,sampleCount}` chỉ job `attempt = 1` với `started_at ≥ created_at`.
- S-JOB-04: `runMs{p50,p95,sampleCount}` = `completed_at − started_at` của attempt cuối, chỉ job `SUCCEEDED`/`FAILED_FINAL` có mốc hợp lệ.
- S-JOB-05: `queued`, `running`, `stuck` (`RUNNING` và `started_at` cũ hơn 15 phút, hằng số cấu hình; không phụ thuộc kỳ).
- S-JOB-06/07: top 5 `error_code` của job lỗi trong kỳ; `retryRate` = job `attempt > 1` ÷ job đã chạy (`attempt ≥ 1`).

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T21 | Số đếm job theo loại/trạng thái khớp dữ liệu mẫu | `tests/database/admin-stats-jobs.test.ts` |
| ADM-T22 | 3 SUCCEEDED + 1 FAILED_FINAL + 1 FAILED_RETRYABLE → `successRate = 0.75` | `tests/database/admin-stats-jobs.test.ts` |
| ADM-T23 | Job attempt 1 thiếu `started_at`; job retry (tạo 09:00, claim lại 10:00); mốc âm: wait chỉ job attempt 1 hợp lệ, run là attempt cuối, `sampleCount` đúng | `tests/database/admin-stats-jobs.test.ts` |
| ADM-T24 | Job `RUNNING` bắt đầu 16 phút trước và 14 phút trước → `stuck = 1` | `tests/database/admin-stats-jobs.test.ts` |

Pin nguồn: PLAN A7/A14/D10/S-JOB-01…07 và frozen admin-contract-v1-r1; semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`, manifest SHA-256 `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`. Given owned PostgreSQL fixtures và StatsPeriod của BE-07; When gọi jobStats(period), Then trả canonical jobs fragment AJV-valid, một SQL statement cùng snapshot, không ghi DB hay đọc nội dung. T21 kiểm đủ status/type và [from,to); T22 kiểm float division 3/4; T23 kiểm timestamps/attempt, NULL measurement, numeric JS types, linear percentile 100/200/300/400 → 250/385 ms (tolerance nhỏ), một mẫu và mẫu 0 ms thật; T24 kiểm global running/queued/stuck, đúng 15 phút không tính và NULL started không stuck. Thêm empty DB, error rank/top 5, retry denominator attempt 0, TimeZone independence, bindings/no now()/no content, và unknown type không lọc. Non-DB test kiểm cutoff thuần dùng period.to và overview chưa đăng ký khi có stats service.

Quyết định theo prompt: (a) queued/running/stuck là current snapshot toàn DB; (b) top errors chỉ FAILED_RETRYABLE/FAILED_FINAL trong kỳ, error_code không NULL, count DESC/code ASC, tối đa 5; (c) retryRate trên created-in-range, attempt > 1 / attempt >= 1, mẫu 0 → NULL; (d) job_type lạ giữ nguyên, không sửa/filter; BE-09 send sẽ 500 nếu dữ liệu không khớp enum. Không clock lần hai, không route/DELIVERED change, không sửa hai method BE-07 hay các source đã ACCEPTED khác. N/A: overview assembly, AI stats, FE/E2E, DB schema/index, production/live providers.

## Out of Scope

Danh sách job (ADMIN-BE-10), nhóm `aiRuns`, FE.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; dùng đồng hồ tiêm được.
2. Phân vị dùng `percentile_cont` hoặc tương đương, ghi rõ cách nội suy trong test.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-stats-jobs.test.ts
npx tsx --test tests/database/admin-stats-jobs.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-08 --validate
npm run task:check -- --task ADMIN-BE-08
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; `sampleCount` có mặt; không số 0 giả thay cho `null`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- ACCEPTED 2026-10-30 330af11 — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-08 theo commit `330af11` (`feat(admin): add job statistics query for the admin overview`). Đã đối chiếu với repo: 7 path task-local, `task:check --baseline` PASS; chạy lại jobs unit 2/2, jobs SQL 8/8, ratchet 13/13, stats core 6/6, `npm test` 322/322, `typecheck`, `lint` (0 lỗi, 21 warning có sẵn), `boundaries:check`, `docs:check`, `contracts:validate`, `contracts:check`, `task:check --validate`, `git diff --check` đều exit 0; `task:check` mặc định exit 1 chỉ vì `CLAUDE.md` dirty gốc. `db:test` lượt đầu exit 1 (97 pass, 17 bị hủy) vì Docker không gắn cổng kịp trong 10 giây ở bước khởi tạo của `job-regression.test.ts`, không có assert sai; chạy lại nguyên suite 114/114 exit 0. Phép thử độc lập trên Testcontainers: 600 job ngẫu nhiên, mọi trường của `jobStats` khớp phép tính lại bằng JS và qua schema contract. Còn lại: `BA-TC-001` có rủi ro timeout có sẵn từ trước BE-08, đang xử lý ở phiên riêng ngoài phạm vi admin; `waitMs`/`runMs` chỉ tính job tạo trong kỳ là cách hiểu theo prompt vì S-JOB-03/04 không nói về kỳ; phần `queued`/`running`/`stuck` đọc toàn bảng `jobs`, chưa đo hiệu năng. BE-09 cần biết `job_type` lạ sẽ làm `send` trả 500. File task giữ `ACTIVE` theo quy ước non-CONTRACT.
- 2026-10-30 — TASK ADMIN-BE-08 / TYPE BE / STATUS ACTIVE: implementation và validation VERIFIED, chờ chủ repo chấp nhận kèm commit; không tự ghi ACCEPTED/DONE. SUMMARY: thêm AdminStatsReader.jobStats(period), JobsStats/JobMeasurement/JobTypeStats, named JOB_STUCK_AFTER_MS và cutoff thuần theo period.to; PostgresAdminStatsReader thực hiện một SQL statement cho cả nhóm jobs cùng snapshot. Không route mới, overview vẫn 404, DELIVERED không đổi. Không chạm fastify-app.ts/composition, guard/lock/audit/read/write đã ACCEPTED; hai method BE-07 userAndProjectStats và timeseries nguyên vẹn (đối chiếu AST method text với HEAD, chỉ chuẩn hóa LF/CRLF).
  - TEST CONTRACT / BASELINE: frozen pin ở Test Contract, task trước source SHA-256 02e3ca7992fac84d13ef864b445a8a4d0e5bb416f2f131b5844a264e347c37a1; tests DB sau sửa cleanup trước product code SHA-256 917b3ebb786b47c92119cfbb77f4fede0309f95dbf097d48addaad18b9cc9ae5. Baseline ratchet 13/13, Node 320/320, DB 106/106, typecheck/docs/metadata/diff đều exit 0. RED unit 2/2 và SQL sau sửa harness 8/8 exit 1 vì missing cutoff/jobStats; không import/Docker/setup failure. Lượt SQL RED đầu bị kẹt vì assert trước try/finally sau khi đã lease connection; đã chuyển assertion trước acquire, không đổi oracle, dọn đúng process test/container có label Testcontainers và DB recut_job_stats_test (ownership check true), không chạm process/DB khác. Lượt bị kẹt/terminate không được tính là full RED. GREEN unit 2/2 và SQL 8/8, exit 0; reviewer read-only không có actionable finding.
  - SQL / TIMING: in-range CTE chỉ chọn job_type/status/attempt/created_at/started_at/completed_at/error_code. byType sparse, job_type ASC; byStatus chỉ nhóm tồn tại. successRate SUCCEEDED / (SUCCEEDED + FAILED_FINAL), numerator ::float8 và nullif denominator. wait FILTER attempt = 1, started_at có và >= created_at; run FILTER SUCCEEDED/FAILED_FINAL, completed_at >= started_at, hai mốc có, mọi attempt (attempt cuối theo A14). Hai phép đo lọc độc lập; valid run không bị loại chỉ vì wait âm. extract(epoch) * 1000 ép ::float8 cho percentile_cont; count 0 → whole measurement NULL, có mẫu 0 ms thật → object với sampleCount 1. Linear rank (n - 1) * p: mẫu 100/200/300/400 ms cho p50 250, p95 385; kiểm tolerance 0.00001 ms. PG values đọc trực tiếp có typeof number cho p50/p95/successRate/retryRate, không ép sửa sau đọc.
  - DECISIONS (a)–(d): (a) queued/running/stuck toàn DB, không lọc kỳ; stuck RUNNING và started_at < period.to - 15 phút, dùng named constant, đúng 15 phút không tính, NULL start không stuck; không đọc clock lần hai/now(). (b) topErrorCodes chỉ FAILED_RETRYABLE/FAILED_FINAL tạo trong kỳ, loại NULL code, count DESC/code ASC, limit 5. (c) retryRate trên created-in-range, attempts > 1 / attempts >= 1, attempt 0 không vào denominator, denominator 0 → NULL. (d) job_type lạ giữ nguyên, không filter/repair; SQL test LEGACY_JOB có mặt và canonical AJV jobs fragment từ chối, nên BE-09 send sẽ 500 khi gặp dữ liệu này. Không tự thêm xử lý hoặc nới schema.
  - CASE COVERAGE: T21 đủ các type/status, exact from được tính, before/from/to/after phân biệt, job tại to và ngoài kỳ không vào byType. T22 3 SUCCEEDED + 1 FINAL + 1 RETRYABLE = 0.75; queued-only và empty → NULL. T23 có NULL started, retry 09:00→10:00→10:05 (wait loại, run 300000 ms), negative wait/negative run, RUNNING wait, đúng sample counts, một mẫu và 0 ms thật; sample counts không giả 0. T24 snapshot ngoài kỳ, starts 16/14/15 phút và NULL, strict cutoff dịch 1 ms làm đúng thêm một job. Empty DB exact arrays/counts/NULL; error ranking hơn 5 codes, tie/NULL/non-error/outside exclusions và retry attempt 0; SQL logger đúng một statement, bindings from/to, không now()/nội dung/DML, metadata rows trước/sau giữ nguyên; pinned session UTC/Los Angeles/Kiritimati không đổi kết quả. Không hoãn case task-local. Non-DB test thật xác nhận cutoff và overview absent khi có stats service.
  - VALIDATION actual exits: unit 2/2, DB jobs 8/8; typecheck; lint (0 errors, 21 pre-existing warnings); boundaries:check; docs:check; contracts:validate/check; task:check --validate; task:check --baseline; git diff --check đều exit 0. npm test lượt đầu 321 PASS / 1 FAIL exit 1: BA-TC-001 import subprocess ETIMEDOUT tại giới hạn 15000 ms, không assertion behavior thất bại; file test/source/timeout ngoài scope không đổi. Focused nguyên ca đó chạy lại 1/1 exit 0, rồi nguyên npm test chạy lại sau DB hoàn tất đạt 322/322 exit 0. db:test toàn bộ 114/114 exit 0; không skip/cancel. Lỗi timeout đầu giữ riêng log, không xóa hay gọi lượt đó PASS. task:check mặc định exit 1 chỉ CLAUDE.md dirty gốc; baseline mode PASS, không thay record/file để làm xanh.
  - FILES CHANGED (7 task-local): server/src/modules/admin/domain/job-statistics.ts; server/src/modules/admin/application/ports/stats-reader.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-stats-reader.ts; server/src/modules/admin/index.ts; tests/admin-stats-jobs.test.ts; tests/database/admin-stats-jobs.test.ts; tasks/ADMIN-BE-08.md. supporting_changes=[]; ALLOWED PATH VIOLATIONS: NONE theo baseline mode. PROTECTED PATH MODIFICATIONS: NONE task-local. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. Pre-existing CLAUDE.md giữ SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7. Không .env/Neon/dependency/index/schema/migration/source copy, không stage/commit/push; feat/admin-p0 HEAD 6b31a05 giữ nguyên.
  - EVIDENCE / LIMITS: snapshot gốc `scope/ADMIN-BE-08/start-20261030.json` SHA-256 2ea69fc72c4f3056f3916dde9afb4e82470c727994b4dc1f18a6a0835ed6edb3 còn nguyên, replay 7 path PASS. Logs trong OS TEMP `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-08-20261030/`: baseline-ratchet/node/db, red-unit, red-db (terminated harness run), red-db-repaired-harness, green-db, final-node (timeout), architecture-import-recheck, final-node-recheck, final-db. Final hash audit sau summary: final-hash-audit.json. Lỗi nền riêng: current-state merge markers trong HEAD đã đọc lại, lint 21 warnings từ runner hiện có quét lịch sử .agent-runs, MockTimers ExperimentalWarning và Git LF→CRLF warnings. Không khẳng định production performance hay BE-09 assembly từ query tests.
  - BLOCKERS: NONE task-local sau kiểm lại timeout. FOLLOW-UP: chủ repo review/commit/chấp nhận ADMIN-BE-08; BE-09 dùng cùng StatsPeriod để lắp jobs vào overview khi có lệnh riêng, lưu ý unknown job_type sẽ fail schema. CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01; sự kiện cần ghi: truy vấn nhóm jobs sẵn sàng cho BE-09, numeric/percentile/snapshot semantics và T21–T24 đã có SQL proof, chưa có route mới, overview chưa mở và DELIVERED không đổi.
- 2026-10-30: ACTIVE theo lệnh tường minh “bắt đầu ADMIN-BE-08”. Nhánh feat/admin-p0 HEAD 6b31a05; BE-07 ACCEPTED 8323838 và frozen pin đã đối chiếu. Dirty gốc duy nhất CLAUDE.md SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7 giữ nguyên. Snapshot trước sửa `scope/ADMIN-BE-08/start-20261030.json` trong OS TEMP ổn định C:/Users/ACER/AppData/Local/Temp, replay PASS 0 deltas exit 0; Docker 28.4.0. Logs OS TEMP `recut-admin-be-08-20261030`; supporting_changes=[] vì mọi path dự kiến đều allowed. Không .env/Neon/dependency/source copy/commit, không route hoặc DELIVERED mutation.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: chỉ truy vấn job kiểm thử độc lập, không đăng ký route, không khung rỗng.
