---
task_id: ADMIN-FE-02
task_type: FE
owner: FE
feature: Admin overview dashboard page
status: READY
allowed_paths:
  - tasks/ADMIN-FE-02.md
  - src/features/admin/**
  - tests/frontend/admin-overview.test.tsx
protected_paths:
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - scripts/**
  - tests/*.test.ts
  - tests/database/**
  - tests/governance/**
  - tests/e2e/**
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
  - .agents/skills/frontend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---
# ADMIN-FE-02 — Trang Tổng quan

## Objective

Trang Tổng quan admin: bộ lọc kỳ, các thẻ số liệu và biểu đồ xu hướng theo ngày (F-STAT-01, F-STAT-02), đọc từ `overview` và `timeseries`.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-FE-01](ADMIN-FE-01.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-FE-02". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [frontend skill](../.agents/skills/frontend/SKILL.md), [design system](../docs/engineering/design-system.md) và mục kiến trúc FE trong [app-architecture](../docs/architecture/app-architecture.md). FE chỉ gọi API công khai; không chạm DB, AI nội bộ hay provider; server state ở TanStack Query, không sao chép sang Zustand.
3. Xem cách các feature hiện có tổ chức `api/ model/ pages/ queries/ index.ts` (ví dụ `src/features/creative-setup`), lớp HTTP/auth hiện có (`src/infrastructure/http/transport.ts`, `src/features/auth`) và cách test hiện có trong `tests/frontend/`. Dùng lại, không dựng lớp song song.
4. Dùng đúng operation và schema của contract đã duyệt; nếu API chưa chạy, test bằng mock tại tầng transport theo cách các feature khác đang làm.
5. Chạy baseline các lệnh ở Validation Commands trước khi sửa. Viết test trước và thấy RED có ý nghĩa.

## Scope

- Bộ lọc `24h|7d|30d`; nhóm user, project (phễu theo ảnh chụp hiện tại), job (tỷ lệ thành công, p50/p95, hàng đợi, kẹt, top mã lỗi, retry) và lần gọi AI (tách `simulated`/`real`/`unknown`, tỷ lệ lỗi, p50/p95).
- `null` hiển thị là "chưa có dữ liệu", không bao giờ là 0; hiển thị `sampleCount` ở số phân vị; ghi chú rằng phễu là ảnh chụp, không phải lịch sử.
- Không hiển thị token, chi phí, lưu trữ, winner, uplift hay kết quả A/B.
- Biểu đồ theo quy tắc của skill `dataviz`/design system của repo; đọc được ở chế độ sáng/tối.

## Test Contract (UI)

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T74 | Trạng thái trống, đang tải, lỗi 5xx của trang Tổng quan; `null` không hiện thành 0 | `tests/frontend/admin-overview.test.tsx` |
| ADM-T75 | Ở 375px: không tràn trang, bảng/biểu đồ cuộn trong khung | `tests/frontend/admin-overview.test.tsx` |
| ADM-T81 | Đổi kỳ lọc gọi lại API với `range` đúng và hiển thị dữ liệu mới | `tests/frontend/admin-overview.test.tsx` |

## Out of Scope

Các trang khác, thao tác ghi, thay đổi API.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; QA bố cục bằng browser pane ở desktop và 375px, ghi lại kết quả.

## Stop Conditions

HARD_STOP nếu: cần thêm field/endpoint ngoài contract đã duyệt; cần sửa `server/`, `contracts/`, `database/` hoặc `ai/`; cần cài dependency mới; cần chạm backend/DB thật hoặc shared-dev; mâu thuẫn trong ADMIN-PLAN-01; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx vitest run tests/frontend/admin-overview.test.tsx
npm run typecheck
npm run lint
npm run test:frontend
npm run build
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-FE-02 --validate
npm run task:check -- --task ADMIN-FE-02
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; QA hiển thị thật ở desktop và 375px được báo cáo (kể cả điều chưa kiểm).

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report).

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: cổng phụ thuộc; kiểm thử bằng mock transport.
