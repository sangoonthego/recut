---
task_id: ADMIN-FE-01
task_type: FE
owner: FE
feature: Admin frontend foundation - API client, current-user query, route guard, navigation and shell
status: READY
allowed_paths:
  - tasks/ADMIN-FE-01.md
  - src/features/admin/**
  - src/app/router/AppRouter.tsx
  - src/layout/Sidebar.tsx
  - tests/frontend/admin-foundation.test.tsx
  - tests/frontend/app-routing.test.tsx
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
# ADMIN-FE-01 — Nền tảng FE admin: client, useMe, guard, menu và khung

## Objective

Dựng nền cho khu vực `/app/admin`: client API admin, query `useMe`, route guard, mục menu chỉ hiện với admin và khung layout/trạng thái dùng chung. BE vẫn là chốt chặn thật; guard FE chỉ để trải nghiệm.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-CONTRACT-01](ADMIN-CONTRACT-01.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-FE-01". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [frontend skill](../.agents/skills/frontend/SKILL.md), [design system](../docs/engineering/design-system.md) và mục kiến trúc FE trong [app-architecture](../docs/architecture/app-architecture.md). FE chỉ gọi API công khai; không chạm DB, AI nội bộ hay provider; server state ở TanStack Query, không sao chép sang Zustand.
3. Xem cách các feature hiện có tổ chức `api/ model/ pages/ queries/ index.ts` (ví dụ `src/features/creative-setup`), lớp HTTP/auth hiện có (`src/infrastructure/http/transport.ts`, `src/features/auth`) và cách test hiện có trong `tests/frontend/`. Dùng lại, không dựng lớp song song.
4. Dùng đúng operation và schema của contract đã duyệt; nếu API chưa chạy, test bằng mock tại tầng transport theo cách các feature khác đang làm.
5. Chạy baseline các lệnh ở Validation Commands trước khi sửa. Viết test trước và thấy RED có ý nghĩa.

## Scope

- `src/features/admin/{api,model,queries,pages,index.ts}` theo cấu trúc feature hiện có; client dùng lớp transport/auth sẵn có, không dựng lớp song song.
- `useMe` (TanStack Query): lấy `GET /api/v1/me`; role NULL do BE đã chuẩn hóa thành `marketer`.
- Guard `/app/admin/*`: không phải admin → chuyển về `/app`; menu Quản trị chỉ hiện với admin.
- Khi API admin trả 403: làm mới `useMe`, chuyển về `/app` và báo mất quyền.
- Khung trang admin với trạng thái đang tải, trống, lỗi 5xx dùng chung; các trang cụ thể thêm ở task sau.

## Test Contract (UI)

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T70 | `marketer` mở `/app/admin` → chuyển về `/app`, không có menu Quản trị | `tests/frontend/admin-foundation.test.tsx` |
| ADM-T73 | API trả 403 khi đang ở trang admin → làm mới `/me`, chuyển về `/app`, báo mất quyền | `tests/frontend/admin-foundation.test.tsx` |
| ADM-T74 | Khung hiển thị đúng trạng thái đang tải, trống, lỗi 5xx; không có số giả | `tests/frontend/admin-foundation.test.tsx` |
| ADM-T80 | Admin thấy menu và vào được `/app/admin` | `tests/frontend/admin-foundation.test.tsx` |

## Out of Scope

Các trang cụ thể (Tổng quan, Người dùng, Jobs, Nhật ký), thao tác ghi, sửa BE/contract.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; mock tầng transport như các feature khác.
2. Không đưa dữ liệu server vào Zustand.

## Stop Conditions

HARD_STOP nếu: cần thêm field/endpoint ngoài contract đã duyệt; cần sửa `server/`, `contracts/`, `database/` hoặc `ai/`; cần cài dependency mới; cần chạm backend/DB thật hoặc shared-dev; mâu thuẫn trong ADMIN-PLAN-01; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx vitest run tests/frontend/admin-foundation.test.tsx
npm run typecheck
npm run lint
npm run test:frontend
npm run build
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-FE-01 --validate
npm run task:check -- --task ADMIN-FE-01
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN sau RED hợp lệ; không hồi quy test routing/auth hiện có.
- Render ở 375px không tràn trang (kiểm tra bằng browser pane, ghi lại cách kiểm).

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report).

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-31: chủ repo chốt Sidebar được gọi API lấy thông tin tài khoản và kết quả được dùng chung để tránh request lặp. Vì vậy thêm `tests/frontend/app-routing.test.tsx` vào `allowed_paths`, chỉ để hai test R00 trên `/app` và `/app/projects` bỏ qua đúng `/api/v1/me`; test trang demo vẫn khẳng định không có request.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: cổng phụ thuộc; FE kiểm thử bằng mock transport sau khi contract FROZEN, không bắt buộc chờ BE.
