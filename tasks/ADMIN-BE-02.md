---
task_id: ADMIN-BE-02
task_type: BE
owner: BE
feature: Admin identity - role in request context, GET /me and admin guard
status: READY
allowed_paths:
  - tasks/ADMIN-BE-02.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/app/server/http.ts
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - server/src/shared/errors.ts
  - tests/admin-auth.test.ts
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
# ADMIN-BE-02 — Identity, GET /me và guard admin

## Objective

Đưa `role` và `status` vào context của request, thêm predicate thuần "admin hoạt động" (D11) và vai trò hiệu lực (NULL → `marketer`), triển khai `GET /api/v1/me` và guard cho mọi `/api/v1/admin/*` (403 `FORBIDDEN`), cùng khung `registerAdminRoutes` nối vào composition theo tiền lệ Control Script.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-01](ADMIN-BE-01.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-02". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file. Task này nằm trong vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): ngoài điều kiện bắt đầu chung, người dùng phải xác nhận rõ đã duyệt phần phân quyền trước khi chạy.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Đọc hook `onRequest` trong `server/src/app/server/http.ts`: hiện chỉ giữ `ownerUserId`, còn `findOrProvisionUser` đã trả cả dòng user. Xác định kiểu `UserProvisioner` và đường test (`tests/auth.test.ts`) để mở rộng tối thiểu, không đổi hành vi hiện có.
7. Quyết định fail-closed: khi không có repository user (chế độ test/dev đơn giản), role không xác định phải bị coi là không phải admin.

## Scope

- Xác nhận ngay từ Audit rằng `validateContract` (`contracts/runtime.ts`, đã mở rộng ở ADMIN-CONTRACT-01, ADM-C08) nhận tên DTO `Me` và các DTO admin khác; trả `Me` qua helper `send` có kiểm tra schema. Nếu không nhận → HARD_STOP, báo task CONTRACT, không tự đổi `runtime.ts`.
- Giao route: đăng ký `GET /api/v1/me` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Domain: `effectiveRole(role)` và `isActiveAdmin(user)` = `role = admin` và `coalesce(status,active) = active` (D11), thuần, không phụ thuộc framework.
- Context request mang `role` và `status`; không đọc role từ JWT hay `user_metadata`.
- `GET /api/v1/me` trả đúng DTO `Me` của contract; role NULL hiển thị `marketer`.
- Guard cho prefix `/api/v1/admin/`: không phải admin hoạt động → 403 `FORBIDDEN`; user `disabled` vẫn bị auth hiện có chặn 401 trước guard.
- Khung `registerAdminRoutes(app, services)` trong `modules/admin/adapters/inbound/http`, nối vào `fastify-app.ts` và `composition/backend.ts` chỉ khi dịch vụ admin được cung cấp (như Control Script); chưa thêm route admin nào ngoài `/me`.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T01 | Không token gọi `/admin/*` → 401 | `tests/admin-auth.test.ts` |
| ADM-T02 | `marketer` gọi `/admin/*` → 403 `FORBIDDEN` | `tests/admin-auth.test.ts` |
| ADM-T03 | Role NULL gọi `/admin/*` → 403 | `tests/admin-auth.test.ts` |
| ADM-T04 | Admin `disabled` → 401 | `tests/admin-auth.test.ts` |
| ADM-T05 | Admin có status NULL → 200 | `tests/admin-auth.test.ts` |
| ADM-T06 | User vừa được nâng lên admin gọi ở request kế tiếp → 200 | `tests/admin-auth.test.ts` |
| ADM-T07 | Admin vừa bị hạ quyền → 403 | `tests/admin-auth.test.ts` |
| ADM-T08 | `GET /me` với role NULL → `role = marketer` | `tests/admin-auth.test.ts` |
| ADM-T76 | Không có repository user (role không xác định) → fail-closed 403, không bao giờ cho qua | `tests/admin-auth.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |

## Out of Scope

Mọi route admin ngoài `/me` (các task BE sau), thay đổi DB, FE, CLI, sửa hành vi auth hiện có (401/404/409/503).

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test T01–T08, T76 trước (dùng route thử trong test để kiểm guard nếu chưa có route admin thật) và thấy RED.
2. Giữ nguyên toàn bộ test `tests/auth.test.ts` và `tests/backend-architecture.test.ts` ở trạng thái GREEN.
3. Thêm mã lỗi `FORBIDDEN` bằng cơ chế `AppError` hiện có; không đổi schema `Error`.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-auth.test.ts
npx tsx --test tests/auth.test.ts tests/backend-architecture.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-02 --validate
npm run task:check -- --task ADMIN-BE-02
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case ở bảng trên GREEN sau RED hợp lệ; test auth và kiến trúc hiện có không hồi quy.
- Role đọc từ DB mỗi request, không từ token; fail-closed khi thiếu thông tin role.
- `GET /me` khớp DTO `Me`; guard trả 403 `FORBIDDEN` theo contract.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`; xác nhận validator DTO `Me` ngay từ Audit.
