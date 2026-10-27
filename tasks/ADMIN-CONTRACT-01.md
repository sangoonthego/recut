---
task_id: ADMIN-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Admin P0 public contract, role-based authorization semantics, error codes and audit-log logical schema
status: READY
allowed_paths:
  - tasks/ADMIN-CONTRACT-01.md
  - contracts/openapi/public.json
  - contracts/frozen/admin-contract-v1.json
  - contracts/generated/public.ts
  - contracts/README.md
  - scripts/contracts.mjs
  - tests/governance/control-script-contract.test.mjs
  - database/schema/recut-db-v1.sql
  - database/schema/recut-db-v1.dbml
protected_paths:
  - contracts/frozen/auth-contract-v1.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/control-script-cancellation-v1.1.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/openapi/internal-ai.json
  - contracts/generated/internal-ai.ts
  - contracts/schemas/foundation.json
  - server/**
  - src/**
  - ai/**
  - database/migrations/**
  - database/README.md
  - tests/database/**
  - scripts/db/**
  - docs/report/current-state.md
  - docs/assets/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: true
cross_layer_mutation: false
generated_paths:
  - contracts/generated/public.ts
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/ADMIN-PLAN-01.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - database/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/schemas/foundation.json
---

# ADMIN-CONTRACT-01 — Admin P0 public contract

## Objective

Dịch phần public-contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) thành nguồn contract chính thức, để
các task DB, BE và FE sau đó phụ thuộc vào một revision đã duyệt thay vì tự đặt endpoint:

1. Thêm `GET /api/v1/me` và 9 endpoint `/api/v1/admin/*` vào `contracts/openapi/public.json`, kèm DTO,
   tham số, phân trang và các response lỗi.
2. Định nghĩa ngữ nghĩa phân quyền theo role (predicate "admin hoạt động" D11, 403, kiểm tra lại actor
   D12) và các mã lỗi mới trong manifest đóng băng mới `contracts/frozen/admin-contract-v1.json`, là
   kế nhiệm cộng thêm của Auth v2.
3. Thêm bảng `admin_audit_log` vào logical schema (`database/schema/recut-db-v1.sql` và `.dbml`).
4. Sinh lại `contracts/generated/public.ts` và mở rộng kiểm tra contract để ghim manifest mới.

## Context

- Ủy quyền: người dùng duyệt ADMIN-PLAN-01 (commit `849b9ba`, nhánh `feat/admin-p0`) và yêu cầu chuẩn
  bị task này ngày 2026-10-27. Task ở trạng thái `READY`: đã chuẩn bị, **chưa chạy**. Phân quyền thuộc
  vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md), nên người dùng phải nói rõ "bắt đầu" trước
  khi chạy; trạng thái `READY` không thay cho lệnh đó.
- Nguồn ngữ nghĩa duy nhất: ADMIN-PLAN-01, các mục Scope (D1–D13, chức năng, thống kê, API, mã lỗi, DB-01)
  và Test Contract. Task này không thêm ý định sản phẩm mới.
- Public head hiện tại: Control Script MVP wire v1.2; Auth v2 đã FROZEN và không định nghĩa 403 hay role.
- Mọi bảng, endpoint, mã lỗi dưới đây là **PROPOSED** cho đến khi task này hoàn tất và được duyệt.

## Audit Before Change

Trước khi sửa, ghi lại trong báo cáo cuối:

1. Dirty baseline và hash nội dung của mọi path đang thay đổi (hiện có `CLAUDE.md` do người dùng sửa
   từ trước; phải giữ nguyên).
2. Quy ước sẵn có trong `public.json`: kiểu `operationId` (camelCase), thẻ `tags`, khối `security`,
   cách khai báo response lỗi (nhóm Control Script dùng 401/404/500 tường minh và schema `Error`), tham
   số dùng chung và cách đặt tên schema. Dùng đúng quy ước này, không tạo kiểu mới.
3. Cách `scripts/contracts.mjs` ghim manifest đóng băng và tính digest vận hành (`mvpManifestPath`,
   predecessor chain, "latest frozen successor wins"), và `tests/governance/control-script-contract.test.mjs`
   khẳng định gì. Mở rộng tối thiểu để ghim manifest mới, không làm yếu kiểm tra hiện có.
4. `contracts/schemas/foundation.json` định nghĩa `Error.code` là chuỗi không rỗng, không phải enum:
   mã lỗi mới không đòi sửa schema này (đã bảo vệ trong frontmatter).
5. Kết quả `npm run contracts:validate`, `contracts:check` và `test:governance` **trước** khi sửa, làm
   baseline. Ghi rõ các lỗi đã có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) để không
   coi là do task này.

## Scope

### 1. `contracts/openapi/public.json`

Thêm 10 operation theo bảng API của ADMIN-PLAN-01. Tên và thẻ đề xuất (có thể điều chỉnh theo quy ước
tìm thấy ở bước Audit, nhưng phải ghi lại lý do):

| Method | Đường dẫn | `operationId` | Tag |
|---|---|---|---|
| GET | `/api/v1/me` | `getMe` | Account |
| GET | `/api/v1/admin/stats/overview` | `getAdminOverview` | Admin |
| GET | `/api/v1/admin/stats/timeseries` | `getAdminTimeseries` | Admin |
| GET | `/api/v1/admin/users` | `listAdminUsers` | Admin |
| GET | `/api/v1/admin/users/{userId}` | `getAdminUser` | Admin |
| PATCH | `/api/v1/admin/users/{userId}/status` | `updateAdminUserStatus` | Admin |
| PATCH | `/api/v1/admin/users/{userId}/role` | `updateAdminUserRole` | Admin |
| GET | `/api/v1/admin/jobs` | `listAdminJobs` | Admin |
| GET | `/api/v1/admin/ai-runs` | `listAdminAiRuns` | Admin |
| GET | `/api/v1/admin/audit-log` | `listAdminAuditLog` | Admin |

Yêu cầu:

- Tất cả dùng `bearerAuth`. Response lỗi tường minh: 401, 403 (chỉ nhóm admin), 404 (khi có `{userId}`),
  409 (hai PATCH), 422, 500, mỗi lỗi dùng schema `Error` đã có.
- Schema: `Me`, `AdminUserRow`, `AdminUserDetail`, `StatusChange`, `RoleChange`, `AdminJobRow`,
  `AdminAiRunRow`, `AuditEntry`, `AdminOverview`, `AdminTimeseries` và trang `{ items, page, pageSize, total }`
  cho từng loại danh sách; enum cho `role`, `status`, `range` (`24h`, `7d`, `30d`), `metric`, `provenance`
  (`simulated`, `real`, `unknown`).
- Các trường nullable đúng như ADMIN-PLAN-01 (`capability`, `provider`, `model`, `status` của AI run,
  `waitMs`, `runMs`, `latencyMs`, `successRate`, `failureRate`, `retryRate` và `sampleCount`).
- `StatusChange.status` chỉ `active` hoặc `disabled`; `RoleChange.role` chỉ `marketer` hoặc `admin`
  (D1: `reviewer` bị từ chối bằng 422); `reason` có độ dài 10–500 (D8).
- Schema `AdminJobRow` và `AdminAiRunRow` **không** khai báo `payload`, `result`, `errorMessage`,
  `inputSnapshot`, `outputSnapshot`, `costMetadata` (D3). Kiểm tra bằng assertion trong test contract.
- Không sửa, không đổi tên, không đổi thứ tự hành vi của 26 operation hiện có (digest của chúng giữ
  nguyên).

### 2. `contracts/frozen/admin-contract-v1.json` (mới)

Manifest kế nhiệm cộng thêm của `auth-contract-v2` (ghi sha256 của v2 làm predecessor, không đổi byte của
v2). Chứa: revision, phạm vi (`ADMIN_P0_PUBLIC_WIRE`), digest ngữ nghĩa của 10 operation và schema liên
quan, quy tắc phân quyền (D1, D2, D7, D11, D12, D13), bảng mã lỗi mới và trạng thái vòng đời. Vòng đời:
task này đưa manifest tới **REVIEW**; chỉ chuyển **FROZEN** sau khi người dùng duyệt rõ ràng.

Mã lỗi mới (đặt trong manifest và bảng Error Contract của `contracts/README.md`):

| HTTP | Code | Ngữ nghĩa |
|---|---|---|
| 403 | `FORBIDDEN` | Người gọi không phải admin hoạt động |
| 409 | `SELF_MODIFICATION_FORBIDDEN` | Admin tự khóa hoặc tự đổi role |
| 409 | `LAST_ADMIN_PROTECTED` | Bất biến phòng thủ "còn ít nhất một admin hoạt động" (D13) |
| 409 | `ROLE_UNCHANGED` / `STATUS_UNCHANGED` | Giá trị mới trùng giá trị hiện tại |

### 3. `contracts/README.md`

Đăng ký manifest mới trong bảng registry, thêm các mã lỗi mới vào Error Contract, thêm mục ngắn mô tả
ngữ nghĩa admin (đọc role từ DB, không từ JWT; predicate D11; kiểm tra lại actor) trỏ về manifest. Chỉ
sửa phần liên quan, không sửa lại các mục Control Script hay Auth.

### 4. `database/schema/recut-db-v1.sql` và `.dbml`

Thêm đúng bảng `admin_audit_log` theo DB-01 của ADMIN-PLAN-01 (cột, CHECK, hai index), cùng ghi chú rằng
yêu cầu chỉ-thêm-dòng (trigger UPDATE/DELETE/TRUNCATE) là cơ chế vật lý thuộc migration của task DB, không
thuộc logical schema. Giữ nguyên 23 bảng hiện có.

### 5. `contracts/generated/public.ts`

Chỉ sinh bằng `npm run contracts:generate`, không sửa tay.

### 6. `scripts/contracts.mjs` và `tests/governance/control-script-contract.test.mjs`

Mở rộng tối thiểu để: ghim manifest `admin-contract-v1` với predecessor `auth-contract-v2`; xác minh 10
operation mới tồn tại với đúng method, đường dẫn, `bearerAuth` và response lỗi; xác minh các schema bị
cấm trường (D3); xác minh digest của 26 operation cũ không đổi. Test mới viết trước khi sửa nguồn và được
chạy để thấy RED đúng lý do (không phải lỗi cấu hình).

## Out of Scope

Mọi code `server/`, `src/`, `ai/`; migration, Drizzle schema, `scripts/db/**` và `tests/database/**` (task
`ADMIN-DB-01`); `docs/report/current-state.md` (đang có marker xung đột merge trong HEAD, cần task riêng);
`docs/assets/recut-db-v1.svg`; thay đổi bất kỳ manifest đóng băng nào đã có; `internal-ai.json`; token,
chi phí, lưu trữ, gói cước; Settings của người dùng; retry/cancel job của user khác; quyền của `reviewer`;
đóng băng (FROZEN) manifest khi chưa có duyệt của người dùng.

## Allowed Paths

Theo frontmatter (`allowed_paths` là đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ
cần thiết ngoài danh sách phải được ghi vào `supporting_changes` kèm lý do trước khi sửa, theo
[tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Đặc biệt: các manifest và nguồn đóng băng hoặc sinh tự động
hiện có giữ nguyên byte; `database/migrations/**` bất biến.

## Implementation Requirements

1. Bắt đầu bằng Audit Before Change; ghi dirty baseline và baseline các lệnh.
2. Viết test contract/governance trước, chạy để có RED có ý nghĩa, rồi mới sửa nguồn. Không viết lại kỳ
   vọng cho khớp với nguồn.
3. Sửa `public.json` → chạy `contracts:generate` → kiểm tra `contracts/generated/public.ts` chỉ đổi theo
   phần admin.
4. Tạo manifest ở trạng thái REVIEW; tính digest theo thuật toán đã dùng cho các manifest khác; không
   tự đánh dấu FROZEN.
5. Không tự thêm field, endpoint hay mã lỗi ngoài ADMIN-PLAN-01. Nếu spec thiếu hoặc mâu thuẫn, dừng và
   báo (Stop Conditions), không tự quyết.
6. Sau khi xác minh PASS, báo cáo `CURRENT-STATE UPDATED: NO` kèm lý do (nguồn đang có marker xung đột và
   được bảo vệ trong task này).

## Stop Conditions

HARD_STOP nếu: cần đổi byte của bất kỳ manifest đóng băng hiện có; digest của 26 operation cũ thay đổi;
cần thêm endpoint hoặc mã lỗi ngoài spec; phát hiện mâu thuẫn trong ADMIN-PLAN-01; cần sửa `server/`,
`src/`, `ai/`, migration hoặc `scripts/db/**`; cần chạm DB shared-dev; hoặc người dùng chưa nói rõ bắt đầu.
Lỗi nền đã có từ trước (xung đột `current-state.md` và bất kỳ lỗi nào thấy ở baseline) được ghi nhận,
không sửa trong task này.

## Validation Commands

```bash
npm run contracts:validate
npm run contracts:generate
npm run contracts:check
npm run test:governance
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-CONTRACT-01 --validate
npm run task:check -- --task ADMIN-CONTRACT-01
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Task chỉ
đổi contract và logical schema nên không có test hành vi runtime (N/A: không có code sản phẩm).

## Acceptance Criteria

- `public.json` có đúng 10 operation mới theo ADMIN-PLAN-01 và 26 operation cũ không đổi digest.
- DTO không chứa trường bị cấm ở D3; các trường nullable và `sampleCount` đúng spec.
- `admin-contract-v1.json` tồn tại ở trạng thái REVIEW, ghim predecessor `auth-contract-v2` đúng sha256,
  bảng mã lỗi và quy tắc phân quyền khớp spec; mọi manifest cũ giữ nguyên byte.
- `admin_audit_log` có trong logical schema `.sql` và `.dbml` đúng DB-01; vẫn 23 bảng cũ.
- `contracts/generated/public.ts` được sinh bằng lệnh, không sửa tay; `contracts:check` không báo lệch.
- Các test governance mới có RED ban đầu hợp lệ và GREEN sau khi sửa; không có kiểm tra bị làm yếu.
- `contracts:validate`, `contracts:check`, `boundaries:check`, `docs:check`, `task:check --validate`
  và `git diff --check` PASS; các lỗi nền từ trước được liệt kê riêng.
- Người dùng duyệt trước khi manifest chuyển sang FROZEN.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT / BASELINE / CASE COVERAGE cho phần
test governance và danh sách rõ các lỗi nền đã có từ trước.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; trạng thái `READY`, chưa chạy. Chờ người dùng
  nói rõ bắt đầu (vùng auth/security). Chưa sửa contract, schema hay code.
