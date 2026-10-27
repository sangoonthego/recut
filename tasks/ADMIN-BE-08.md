---
task_id: ADMIN-BE-08
task_type: BE
owner: BE
feature: Admin statistics part 2 - job statistic queries (assembled into the overview by ADMIN-BE-09)
status: READY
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

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: chỉ truy vấn job kiểm thử độc lập, không đăng ký route, không khung rỗng.
