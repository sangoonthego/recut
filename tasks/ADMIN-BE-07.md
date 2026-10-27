---
task_id: ADMIN-BE-07
task_type: BE
owner: BE
feature: Admin statistics part 1 - user and project statistic queries and the timeseries endpoint
status: READY
allowed_paths:
  - tasks/ADMIN-BE-07.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - tests/admin-stats-core.test.ts
  - tests/database/admin-stats-core.test.ts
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
# ADMIN-BE-07 — Thống kê: truy vấn user, project và endpoint timeseries

## Objective

Triển khai các truy vấn thống kê user và project (S-USR, S-PRJ) và endpoint hoàn chỉnh `GET /api/v1/admin/stats/timeseries` (S-TS-01) với kỳ `[from, to)`, múi UTC+7 và đồng hồ tiêm được để test cố định. `GET /api/v1/admin/stats/overview` **chưa** được mở ở task này: nó chỉ được đăng ký ở [ADMIN-BE-09](ADMIN-BE-09.md) khi cả bốn nhóm (`users`, `projects`, `jobs`, `aiRuns`) đều tính từ dữ liệu thật, để không có response đúng schema nhưng sai nghĩa (jobs/AI rỗng khi DB đã có dữ liệu).

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-02](ADMIN-BE-02.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-07". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.

## Scope

- Giao route: đăng ký `GET /api/v1/admin/stats/timeseries` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Use case/truy vấn `UserStats` và `ProjectStats` (tầng application/outbound), được ADMIN-BE-09 tái sử dụng khi lắp ráp overview; không đăng ký route overview và không để khung rỗng; `range` = `24h|7d|30d` và `metric` sai → 422 ở timeseries.
- `users`: total, newInRange, disabled (`status = disabled`), byRole (NULL → `marketer`), activeInRange (S-USR-05).
- `projects`: total, newInRange, byStatus (NULL → `UNKNOWN`); ghi chú: `SCRIPT_CONFIRMED` và sau đó luôn 0 vì chưa có code ghi.
- Timeseries: `users_created`, `projects_created`, `jobs_created` theo ngày `created_at`; `jobs_failed` theo ngày `completed_at` của job `FAILED_FINAL` (bỏ dòng thiếu `completed_at`); gom ngày theo `Asia/Ho_Chi_Minh`; metric sai → 422.
- Ngoài phạm vi task: nhóm `jobs` ([ADMIN-BE-08](ADMIN-BE-08.md)), nhóm `aiRuns` và việc đăng ký overview ([ADMIN-BE-09](ADMIN-BE-09.md)).

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T20 | Ở tầng truy vấn user/project trên DB chỉ có admin fixture: số đếm đúng, mảng rỗng; timeseries trả mảng rỗng hợp lệ; (kiểm tra cả overview ở [ADMIN-BE-09](ADMIN-BE-09.md)) | `tests/database/admin-stats-core.test.ts` |
| ADM-T21 | Số đếm user và project khớp từng giá trị trên bộ dữ liệu mẫu (phần job ở BE-08, ghép overview ở BE-09) | `tests/database/admin-stats-core.test.ts` |
| ADM-T27 | Biên `from` tính, biên `to` không tính | `tests/database/admin-stats-core.test.ts` |
| ADM-T28 | Bản ghi 23:30 UTC vào ngày kế tiếp theo UTC+7; `jobs_failed` theo `completed_at`, `jobs_created` theo `created_at` | `tests/database/admin-stats-core.test.ts` |
| ADM-T29 | `range` hoặc `metric` không hợp lệ → 422 | `tests/admin-stats-core.test.ts` |
| ADM-T30 | `activeInRange` chỉ đếm user có job trong kỳ | `tests/database/admin-stats-core.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |

## Out of Scope

Đăng ký endpoint overview, nhóm `jobs` và `aiRuns`, danh sách job/AI run, FE, thống kê token/chi phí/lưu trữ.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Đồng hồ tiêm được; không dùng `Date.now()` trực tiếp trong truy vấn.
2. Viết test trước; truy vấn chạy trên Testcontainers.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-stats-core.test.ts
npx tsx --test tests/database/admin-stats-core.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-07 --validate
npm run task:check -- --task ADMIN-BE-07
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; DTO timeseries khớp `AdminTimeseries`; truy vấn user/project trả đúng cấu trúc của `AdminOverview.users`/`projects`; thiếu dữ liệu trả `null` thay vì 0 ở tỷ lệ.
- `GET /api/v1/admin/stats/overview` chưa được đăng ký; chỉ timeseries nằm trong `DELIVERED`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: không mở overview; chỉ truy vấn user/project và endpoint timeseries hoàn chỉnh.
