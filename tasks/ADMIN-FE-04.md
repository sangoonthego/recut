---
task_id: ADMIN-FE-04
task_type: FE
owner: FE
feature: Admin user actions - status and role change dialogs
status: READY
allowed_paths:
  - tasks/ADMIN-FE-04.md
  - src/features/admin/**
  - tests/frontend/admin-user-actions.test.tsx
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
# ADMIN-FE-04 — Hộp thoại khóa/mở khóa và đổi role

## Objective

Thao tác ghi trên trang chi tiết user: khóa/mở khóa và đổi role `marketer ↔ admin` qua hộp thoại có lý do bắt buộc (F-USR-03, F-USR-04, F-USR-05 phía UI).

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-FE-03](ADMIN-FE-03.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-FE-04". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file. Task này nằm trong vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): ngoài điều kiện bắt đầu chung, người dùng phải xác nhận rõ đã duyệt phần phân quyền trước khi chạy.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [frontend skill](../.agents/skills/frontend/SKILL.md), [design system](../docs/engineering/design-system.md) và mục kiến trúc FE trong [app-architecture](../docs/architecture/app-architecture.md). FE chỉ gọi API công khai; không chạm DB, AI nội bộ hay provider; server state ở TanStack Query, không sao chép sang Zustand.
3. Xem cách các feature hiện có tổ chức `api/ model/ pages/ queries/ index.ts` (ví dụ `src/features/creative-setup`), lớp HTTP/auth hiện có (`src/infrastructure/http/transport.ts`, `src/features/auth`) và cách test hiện có trong `tests/frontend/`. Dùng lại, không dựng lớp song song.
4. Dùng đúng operation và schema của contract đã duyệt; nếu API chưa chạy, test bằng mock tại tầng transport theo cách các feature khác đang làm.
5. Chạy baseline các lệnh ở Validation Commands trước khi sửa. Viết test trước và thấy RED có ý nghĩa.

## Scope

- Hộp thoại có ô lý do 10–500 ký tự bắt buộc; nâng lên admin phải gõ lại đúng email của user mới bật nút xác nhận.
- Nút bị vô hiệu kèm giải thích khi đích là chính mình; BE vẫn là chốt chặn độc lập.
- Xử lý lỗi theo mã: 409 `SELF_MODIFICATION_FORBIDDEN`, `LAST_ADMIN_PROTECTED`, `ROLE_UNCHANGED`/`STATUS_UNCHANGED`, 422, 403 (làm mới `/me`, chuyển về `/app`); 401 đi theo luồng xác thực hiện có (`src/api/client.ts`, `AppRouter` chuyển về `/auth?return=...`), không gộp với 403 và không chuyển về `/app`.
- Sau thành công làm mới dữ liệu user và danh sách liên quan bằng invalidate TanStack Query; không tự dựng lại state ở Zustand.

## Test Contract (UI)

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T71 | Hộp thoại đổi quyền: lý do bắt buộc; nâng lên admin phải gõ lại email đúng mới bật xác nhận | `tests/frontend/admin-user-actions.test.tsx` |
| ADM-T72 | Nút khóa/đổi quyền trên chính mình bị vô hiệu kèm giải thích | `tests/frontend/admin-user-actions.test.tsx` |
| ADM-T73 | API trả 403 trong lúc thao tác → làm mới `/me`, chuyển về `/app`, báo mất quyền | `tests/frontend/admin-user-actions.test.tsx` |
| ADM-T89 | API trả 401 trong lúc thao tác → đi theo luồng xác thực hiện có về `/auth` (kèm return path), không về `/app`, không báo "mất quyền admin" | `tests/frontend/admin-user-actions.test.tsx` |
| ADM-T84 | Mỗi mã lỗi 409/422 hiển thị thông báo đúng và không đóng hộp thoại mất dữ liệu đã nhập | `tests/frontend/admin-user-actions.test.tsx` |

## Out of Scope

Trang khác, hành vi BE, retry/cancel job, tự xin nâng quyền.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; hộp thoại truy cập được bằng bàn phím và có nhãn cho trình đọc màn hình.

## Stop Conditions

HARD_STOP nếu: cần thêm field/endpoint ngoài contract đã duyệt; cần sửa `server/`, `contracts/`, `database/` hoặc `ai/`; cần cài dependency mới; cần chạm backend/DB thật hoặc shared-dev; mâu thuẫn trong ADMIN-PLAN-01; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx vitest run tests/frontend/admin-user-actions.test.tsx
npm run typecheck
npm run lint
npm run test:frontend
npm run build
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-FE-04 --validate
npm run task:check -- --task ADMIN-FE-04
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; không có đường nào gửi thao tác ghi thiếu lý do.
- QA hiển thị hộp thoại ở desktop và 375px được báo cáo.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report).

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: tách 401 (luồng `/auth` hiện có, ADM-T89) khỏi 403 (về `/app`, ADM-T73).
