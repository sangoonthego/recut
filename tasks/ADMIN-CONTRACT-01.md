---
task_id: ADMIN-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Admin P0 public contract (REVIEW then FROZEN), runtime DTO validation, role-based authorization semantics, error codes and operation inventory
status: FROZEN
allowed_paths:
  - tasks/ADMIN-CONTRACT-01.md
  - contracts/openapi/public.json
  - contracts/schemas/admin.json
  - contracts/runtime.ts
  - contracts/frozen/admin-contract-v1.json
  - contracts/generated/public.ts
  - contracts/README.md
  - scripts/contracts.mjs
  - tests/governance/control-script-contract.test.mjs
  - tests/governance/api-contracts.test.mjs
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
  - database/**
  - tests/*.test.ts
  - tests/database/**
  - tests/frontend/**
  - tests/e2e/**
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
các task DB, BE và FE sau đó phụ thuộc vào một **revision `FROZEN` đã duyệt** thay vì tự đặt endpoint:

1. Thêm `GET /api/v1/me` và 9 endpoint `/api/v1/admin/*` vào `contracts/openapi/public.json`, kèm tham số, phân trang
   và các response lỗi. DTO được định nghĩa trong `contracts/schemas/admin.json` và ánh xạ vào
   `components.schemas` bằng `$ref` (xem Scope mục 1).
2. Thêm cách kiểm tra DTO admin lúc chạy: mở rộng `contracts/runtime.ts` để `validateContract` nhận cả tên DTO admin
   (BE không phải tự tìm cách ở BE-02).
3. Định nghĩa ngữ nghĩa phân quyền theo role (predicate "admin hoạt động" D11, 403, kiểm tra lại actor
   D12) và các mã lỗi mới trong manifest `contracts/frozen/admin-contract-v1.json`, là kế nhiệm cộng thêm của Auth v2.
4. Sinh lại `contracts/generated/public.ts`.
5. Mở rộng kiểm tra contract/governance để ghim manifest mới, phân loại đúng 10 operation mới trong bộ kiểm kê
   operation (không để chú thích "contract-only" miễn kiểm tra route mãi mãi; xem [giao route](ADMIN-PLAN-01.md#route-delivery)),
   và không làm yếu kiểm tra hiện có.
6. Đi qua **hai mốc rõ ràng**: M1 tạo bản `REVIEW`, kiểm tra và trình người dùng; M2 chỉ sau khi người dùng duyệt đúng
   revision và digest mới chuyển `FROZEN`, cập nhật pin và chạy lại toàn bộ kiểm tra (Implementation Requirements).

Phần logical schema `admin_audit_log` được tách sang [ADMIN-CONTRACT-02](ADMIN-CONTRACT-02.md).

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
4. Cách `publicOperationInventory` trong `scripts/contracts.mjs` (hiện đòi `manifest.taskId === 'CS-CONTRACT-01'`) và
   `tests/governance/api-contracts.test.mjs` (kỳ vọng 21 operation triển khai + 5 contract-only, route khớp `fastify-app.ts`)
   phân loại operation. Thiết kế mở rộng tối thiểu theo tiền lệ `x-recut-delivery` của Control Script. Ghi lại các con số mới
   để ADMIN-BE-01 căn `tests/backend-swagger.test.ts`.
5. `contracts/schemas/foundation.json` định nghĩa `Error.code` là chuỗi không rỗng, không phải enum:
   mã lỗi mới không đòi sửa schema này (đã bảo vệ trong frontmatter).
   Đọc `contracts/runtime.ts` (chỉ `foundation.$defs`), `validateJsonSchemas` và đường sinh type (`openapiTS`) để xác nhận
   tệp `contracts/schemas/admin.json` được kiểm tra, sinh type và kiểm tra lúc chạy mà không đụng `foundation.json`; ghi kết luận trong báo cáo.
6. Kết quả `npm run contracts:validate`, `contracts:check` và `test:governance` **trước** khi sửa, làm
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
- Vị trí định nghĩa: các DTO nằm trong **`contracts/schemas/admin.json`** (`$defs`), và `public.json` ánh xạ bằng
  `components.schemas.<Tên>.$ref = "../schemas/admin.json#/$defs/<Tên>"`, đúng mẫu `ControlScript → foundation.json`. Lý do đã đối chiếu:
  `contracts/schemas/foundation.json` được bảo vệ và `validateControlScriptFreeze` ghim chính xác danh sách `$defs` của nó
  (`scripts/contracts.mjs`, `assertInventory(Object.keys(foundation.$defs), …)`), nên thêm DTO vào đó sẽ làm kiểm tra khung đóng băng lỗi. Tên DTO admin không được trùng tên trong `foundation.json`.
  Nếu `validateJsonSchemas` hoặc `contracts:generate` không xử lý được tệp schema thứ hai mà không phải sửa `foundation.json` hoặc phần Control Script → HARD_STOP, báo thay vì đổi phương án.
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
quan (kể cả digest từng `$defs` của `contracts/schemas/admin.json`), quy tắc phân quyền (D1, D2, D7, D11, D12, D13),
bảng mã lỗi mới, danh sách operation kèm `deliveredBy` (task BE giao route; dùng cho [giao route](ADMIN-PLAN-01.md#route-delivery)) và trạng thái vòng đời.

Vòng đời hai mốc ngay trong task này (không thêm file task):

- **M1 – REVIEW.** Manifest ở `status: "REVIEW"` với `revision`, `semanticDigest` và sha256 của byte manifest. Chạy mọi
  kiểm tra, báo cáo `revision`/digest và **dừng chờ người dùng duyệt**. Chưa task nào được dùng bản REVIEW.
- **M2 – FROZEN.** Chỉ sau khi người dùng duyệt *đúng revision và digest đã báo cáo*: đặt `status: "FROZEN"` kèm
  `approval { revision, semanticDigest, approvedAt }`, cập nhật mọi pin liên quan (trong `scripts/contracts.mjs` và test governance), chạy lại toàn bộ
  kiểm tra, ghi `revision` và sha256 của manifest `FROZEN` vào báo cáo cuối và đặt trạng thái task là `FROZEN`
  (trạng thái kết thúc hợp lệ của task CONTRACT theo [tasks/README.md](README.md#task-lifecycle)). Nếu nội dung đổi sau M1, quay lại M1 và xin duyệt lại.
- Mọi task tiêu thụ ([ADMIN-BE-01](ADMIN-BE-01.md), [ADMIN-FE-01](ADMIN-FE-01.md), …) yêu cầu manifest `FROZEN` đúng `revision` và digest
  trong báo cáo cuối này, theo [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate); bản `REVIEW` hoặc "đã duyệt miệng" không đủ.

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

### 4. `contracts/generated/public.ts`

Chỉ sinh bằng `npm run contracts:generate`, không sửa tay.

### 5. `contracts/runtime.ts` (kiểm tra DTO admin lúc chạy)

Hiện `validateContract(name)` chỉ nhận khóa của `foundation.$defs` (`contracts/runtime.ts`), nên DTO nằm trong `admin.json` chưa có cách kiểm tra ở biên. Mở rộng tối thiểu:
nạp `contracts/schemas/admin.json` vào cùng thể hiện Ajv (cấu hình giữ nguyên: không cắt trường, không ép kiểu), kiểu tên hợp lệ là hợp của khóa `foundation.$defs` và khóa `admin.$defs`,
tên không được trùng giữa hai tệp (kiểm tra bằng test), và chữ ký/kiểu của các helper `send` hiện có (`Parameters<typeof validateContract>[0]`) vẫn đúng. Không đổi hành vi với tên cũ.
BE chỉ *dùng* hàm này; sửa `runtime.ts` ngoài task này là HARD_STOP của task BE.

### 6. `scripts/contracts.mjs`, `tests/governance/control-script-contract.test.mjs`, `tests/governance/api-contracts.test.mjs`

Mở rộng tối thiểu để: ghim manifest `admin-contract-v1` với predecessor `auth-contract-v2`; xác minh 10
operation mới tồn tại với đúng method, đường dẫn, `bearerAuth` và response lỗi; xác minh các schema bị
cấm trường (D3); xác minh digest của 26 operation cũ không đổi; đăng ký `contracts/schemas/admin.json` cho `validateJsonSchemas`.

**Phân loại operation và vòng đời route.** Thêm nhóm thứ ba `adminPlanned` cho đúng 10 operation được manifest ghim (method, đường dẫn, `operationId`, digest). Kết quả hiện có
(`implemented` = 21, `contractOnly` = 5, tổng bằng toàn bộ operation) giữ nguyên cho phần cũ; các route admin do `modules/admin` đăng ký nên không phải literal trong `fastify-app.ts`.
Quy tắc đóng cửa miễn trừ (bên cạnh việc `x-recut-delivery` của Control Script là siêu dữ liệu lúc đóng băng):

- Operation admin **không** mang chú thích `x-recut-delivery`; sự miễn trừ duy nhất là *khỏi việc đếm literal trong `fastify-app.ts`*, và nó chỉ áp dụng cho operation nằm trong manifest với đúng digest.
- Việc route có mặt ở runtime được ép bởi `tests/admin-route-delivery.test.ts` do BE sở hữu (tạo ở [ADMIN-BE-01](ADMIN-BE-01.md), danh sách `DELIVERED` và cờ `COMPLETE`): từ thay đổi giao route, nó bắt buộc, và bỏ route làm test thất bại;
  [ADMIN-BE-10](ADMIN-BE-10.md) đặt `COMPLETE = true` để cả 10 operation bắt buộc vô điều kiện. Manifest ghi `routeEnforcement { testFile, completedBy }` và test governance chỉ khẳng định các trường này khớp, không đọc nội dung test BE.
- Op bất kỳ không nằm trong manifest Control Script hoặc manifest admin vẫn mặc định là `implemented` và vẫn bị đòi literal trong `fastify-app.ts`; op có tiền tố `/api/v1/admin/` hoặc `/api/v1/me` mà không được manifest ghim thì thất bại.

Số liệu kiểm kê mới được ghi vào báo cáo để ADMIN-BE-01 dùng. Test mới viết trước khi sửa nguồn và được chạy để thấy RED
đúng lý do (không phải lỗi cấu hình).

### Test Contract (governance)

| Case-ID | Kiểm tra |
|---|---|
| ADM-C01 | 10 operation mới có đúng method, đường dẫn, `operationId`, `bearerAuth` và response lỗi |
| ADM-C02 | Digest của 26 operation cũ không đổi |
| ADM-C03 | `AdminJobRow` và `AdminAiRunRow` không khai báo `payload`, `result`, `errorMessage`, `inputSnapshot`, `outputSnapshot`, `costMetadata` |
| ADM-C04 | Manifest `admin-contract-v1` ghim đúng sha256 của `auth-contract-v2`; byte các manifest cũ không đổi |
| ADM-C05 | `StatusChange.status` chỉ `active`/`disabled`; `RoleChange.role` chỉ `marketer`/`admin`; `reason` dài 10–500 |
| ADM-C06 | Bộ kiểm kê phân loại đúng 10 operation vào `adminPlanned` (digest và `operationId` khớp manifest), giữ nguyên 21 implemented + 5 contract-only và tổng bằng toàn bộ operation |
| ADM-C07 | Ca âm: op admin hoặc `/me` không được manifest ghim, op admin bị đổi digest/`operationId`, op admin mang `x-recut-delivery`, hoặc op được ghim bị xóa khỏi `public.json` → kiểm kê thất bại; op không ghim vẫn bị đòi literal route |
| ADM-C08 | Runtime: `validateContract` chấp nhận mẫu hợp lệ và từ chối mẫu sai của từng DTO admin (`Me`, `StatusChange`, `RoleChange`, trang danh sách…); tên cũ hoạt động như trước; hai tệp schema không trùng tên |
| ADM-C09 | Vòng đời manifest: REVIEW chỉ hợp lệ khi chưa có `approval`; FROZEN đòi `approval.revision` và `semanticDigest` khớp tính toán; sửa một operation hoặc `$defs` đã ghim sau FROZEN → thất bại |

## Out of Scope

Mọi code `server/`, `src/`, `ai/`; logical schema `admin_audit_log` ([ADMIN-CONTRACT-02](ADMIN-CONTRACT-02.md));
migration, Drizzle schema, `scripts/db/**` và `tests/database/**` ([ADMIN-DB-01](ADMIN-DB-01.md)); căn lại
`tests/backend-swagger.test.ts` (BE-owned, [ADMIN-BE-01](ADMIN-BE-01.md)); `docs/report/current-state.md` (đang có marker xung đột merge trong HEAD, cần task riêng);
`docs/assets/recut-db-v1.svg`; thay đổi bất kỳ manifest đóng băng nào đã có; `internal-ai.json`; sửa `contracts/schemas/foundation.json`; token,
chi phí, lưu trữ, gói cước; Settings của người dùng; retry/cancel job của user khác; quyền của `reviewer`;
tạo `tests/admin-route-delivery.test.ts` và danh sách giao route ([ADMIN-BE-01](ADMIN-BE-01.md), BE sở hữu);
đóng băng (FROZEN) manifest khi chưa có duyệt rõ ràng của người dùng cho đúng revision và digest.

## Allowed Paths

Theo frontmatter (`allowed_paths` là đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ
cần thiết ngoài danh sách phải được ghi vào `supporting_changes` kèm lý do trước khi sửa, theo
[tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Đặc biệt: các manifest và nguồn đóng băng hoặc sinh tự động
hiện có giữ nguyên byte; `database/**` (kể cả schema logical và migration) không thuộc task này.

## Implementation Requirements

1. Bắt đầu bằng Audit Before Change; ghi dirty baseline và baseline các lệnh.
2. Viết test contract/governance trước, chạy để có RED có ý nghĩa, rồi mới sửa nguồn. Không viết lại kỳ
   vọng cho khớp với nguồn.
3. Sửa `public.json` → chạy `contracts:generate` → kiểm tra `contracts/generated/public.ts` chỉ đổi theo
   phần admin.
4. **M1.** Tạo manifest ở trạng thái REVIEW; tính digest theo thuật toán đã dùng cho các manifest khác; không
   tự đánh dấu FROZEN. Sau khi mọi kiểm tra PASS, báo cáo trung gian gồm `revision`, `semanticDigest`, sha256 byte manifest,
   số liệu kiểm kê và các lệnh đã chạy, rồi **dừng** (trạng thái task vẫn `ACTIVE`) để người dùng duyệt.
5. Không tự thêm field, endpoint hay mã lỗi ngoài ADMIN-PLAN-01. Nếu spec thiếu hoặc mâu thuẫn, dừng và
   báo (Stop Conditions), không tự quyết.
6. **M2.** Khi người dùng duyệt đúng revision và digest ở M1: đặt FROZEN, cập nhật pin, chạy lại toàn bộ Validation Commands,
   ghi revision và sha256 `FROZEN` vào báo cáo cuối và đặt trạng thái task `FROZEN`. Không chuyển FROZEN nếu nội dung đã thay đổi sau M1.
7. Sau khi xác minh PASS, báo cáo `CURRENT-STATE UPDATED: NO` kèm lý do ("chuyển cho ADMIN-GOV-CLOSE-01"; nguồn đang có marker xung đột và
   được bảo vệ trong task này) và liệt kê sự kiện cần ghi (10 operation, manifest, số kiểm kê mới).

## Stop Conditions

HARD_STOP nếu: cần đổi byte của bất kỳ manifest đóng băng hiện có hoặc của `contracts/schemas/foundation.json`; digest của 26 operation cũ thay đổi;
người dùng chưa duyệt đúng revision/digest mà đã yêu cầu chuyển FROZEN;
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
đổi contract và test governance nên không có test hành vi runtime (N/A: không có code sản phẩm).

## Acceptance Criteria

- `public.json` có đúng 10 operation mới theo ADMIN-PLAN-01 và 26 operation cũ không đổi digest.
- DTO không chứa trường bị cấm ở D3; các trường nullable và `sampleCount` đúng spec.
- M1: `admin-contract-v1.json` ở REVIEW, ghim predecessor `auth-contract-v2` đúng sha256,
  bảng mã lỗi và quy tắc phân quyền khớp spec; mọi manifest cũ giữ nguyên byte; báo cáo trung gian có `revision` và digest.
- M2: sau duyệt đúng revision/digest, manifest ở `FROZEN` với `approval`, pin đã cập nhật, mọi kiểm tra chạy lại và PASS;
  báo cáo cuối ghi revision và sha256 `FROZEN` để các task BE/FE trích.
- DTO admin nằm trong `contracts/schemas/admin.json`, `validateContract` nhận chúng (ADM-C08) và `foundation.json` không đổi byte.
- Bộ kiểm kê operation công khai phân loại đúng 10 operation mới (ADM-C06, C07) và các con số mới được ghi vào báo cáo.
- Quy tắc giao route được ghi vào manifest và README (`routeEnforcement`), không có miễn trừ vô thời hạn.
- Điều đã biết trước: `tests/backend-swagger.test.ts` (kỳ vọng 26 operation) sẽ lỗi cho tới ADMIN-BE-01; ghi vào
  báo cáo, không sửa trong task này.
- `contracts/generated/public.ts` được sinh bằng lệnh, không sửa tay; `contracts:check` không báo lệch.
- Các test governance mới có RED ban đầu hợp lệ và GREEN sau khi sửa; không có kiểm tra bị làm yếu.
- `contracts:validate`, `contracts:check`, `boundaries:check`, `docs:check`, `task:check --validate`
  và `git diff --check` PASS; các lỗi nền từ trước được liệt kê riêng.
- Người dùng duyệt đúng revision và digest trước khi manifest chuyển sang FROZEN; task kết thúc ở `FROZEN`, không phải `DONE`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT / BASELINE / CASE COVERAGE cho phần
test governance và danh sách rõ các lỗi nền đã có từ trước.

## Active teamwork summary

- 2026-10-27 — M2 FROZEN hoàn tất sau approval đúng revision/digest của chủ repo. Task kết thúc `FROZEN` (CONTRACT readiness, không phải runtime delivery). Revision `admin-contract-v1-r1`; semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`; SHA-256 byte manifest FROZEN `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`; approval `{ revision: admin-contract-v1-r1, semanticDigest: 1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d, approvedAt: 2026-10-27T16:40:33.641Z }`. Bỏ approval và chiếu status về REVIEW khớp đúng SHA byte M1, chứng minh chỉ đổi metadata vòng đời; semanticDigest/wire/schema/runtime/generated không đổi sau M1. External pin và test pin cùng revision/digest/FROZEN; reviewer M2 độc lập không còn actionable issue.
  - VALIDATION M2: chạy lại `npm.cmd run contracts:validate`, `contracts:generate`, `contracts:check`, `test:governance` (240/240, 0 fail/skip/TODO), `boundaries:check`, `docs:check`, `task:check -- --task ADMIN-CONTRACT-01 --validate`, `git diff --check`: exit 0. `task:check -- --task ADMIN-CONTRACT-01` exit 1 chỉ do CLAUDE.md pre-existing, không sửa/đổi hash. M2 snapshot comparison `scope/ADMIN-CONTRACT-01/m2-20261027.json` exit 0, đúng 5 path vòng đời: README, admin manifest, verifier pin, governance lifecycle test, task record; snapshot tiếp tục M1 vẫn dùng để kiểm tra toàn bộ 10 path task-local. Docs warning: 91 effective Markdown / budget 32, excess 59. Test pin M2 RED trước chuyển status rồi GREEN; ADM-C01…C09 giữ đủ 11 test trong full governance. M1 Node 257/258/SWG-002 `36 !== 26` là bằng chứng lịch sử, không chạy lại npm test ở M2 vì không đổi runtime/wire; assertion thuộc ADMIN-BE-01 vẫn giữ nguyên.
  - FILES / SCOPE: M2 chỉ đổi 5 path nêu trên; tổng task-local 10 path giữ đúng allowed_paths. Không supporting_changes; không protected/out-of-scope mutation. Toàn bộ hash baseline legacy frozen/foundation/internal-ai/current-state/CLAUDE và ADMIN task khác giữ nguyên; feat/admin-p0/HEAD không đổi, không stage/commit/push/DB/dependency. Snapshot sandbox gốc vẫn unavailable, không phục dựng; snapshots tiếp tục/M2 và logs nằm ngoài repo trong OS TEMP ổn định. Không tạo task GOV hay test route BE.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01. Sự kiện cần ghi: 10 operation + 14 DTO admin; manifest kế nhiệm Auth v2 đã FROZEN theo approval đúng revision/digest; kiểm kê 21 implemented / 5 contractOnly / 10 adminPlanned / tổng 36; clarification measurement và enum sort bổ sung sau spec; revision `admin-contract-v1-r1`, semanticDigest và SHA-256 FROZEN nêu trên. Marker conflict của current-state là lỗi nền được giữ nguyên. Follow-up nhỏ nhất: ADMIN-BE-01 trích đúng frozen revision/digest từ báo cáo này, căn Swagger 26→36 và tạo route-delivery test trong task BE sau lệnh bắt đầu của chủ repo; không thực thi tiếp trong CONTRACT.
- 2026-10-27 — M2 được chủ repo duyệt tường minh trong chat: `duyệt ADMIN-CONTRACT-01 revision admin-contract-v1-r1 digest 1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`. Trước sửa M2, cả 10 hash file/manifest SHA/semanticDigest khớp record M1, mọi protected/pre-existing hash khớp; snapshot M2 riêng `scope/ADMIN-CONTRACT-01/m2-20261027.json` ở OS TEMP ổn định. Test pin M2 trước metadata FROZEN đã RED đúng khác biệt REVIEW/FROZEN (exit 1). Chỉ kích hoạt status/approval của manifest và pin/test/registry vòng đời; không đổi wire/schema/semanticDigest đã duyệt. Task giữ ACTIVE trong khi chạy lại toàn bộ Validation Commands, chỉ chuyển FROZEN sau xác minh cuối.
- 2026-10-27 — M1 REVIEW hoàn tất, task giữ `ACTIVE`, chờ duyệt đúng revision/digest; chưa có approval và chưa đạt dependency gate. Revision `admin-contract-v1-r1`; semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`; SHA-256 byte manifest REVIEW `3ff3e6684b8ae3e4d5383c163e4ef75ab4884a3da8ef8e4307c3dbcc2f9bd8c5`. Pin M1 chỉ giữ integrity của candidate, không phải human freeze approval. Sau M1, bất kỳ đổi nội dung manifest/source đã ghim nào cũng phải quay lại M1; M2 chỉ sau câu duyệt rõ ràng đúng revision/digest này.
  - Deliverable: 10 operation/14 DTO admin trong schema riêng, runtime Ajv dùng cùng cấu hình, types sinh bằng lệnh; manifest kế nhiệm Auth v2, authorization D1/D2/D7/D11/D12/D13, mã lỗi và `routeEnforcement` BE-owned. Kiểm kê 21 implemented / 5 contractOnly / 10 adminPlanned / tổng 36. Digest của 26 operation cũ `56b244588be9337b512773d20ad83d84462c42cd064333eefaf3326b41c65cc7` giữ nguyên. Toàn bộ hash frozen/foundation/internal-ai/current-state/CLAUDE và các task ADMIN khác khớp preservation audit; không DB, cài dependency, stage, commit, push hoặc đổi nhánh.
  - TEST CONTRACT / CASE COVERAGE: ADM-C01…C09 phủ bằng 11 test governance mới. TDD đầu: 8 RED đúng tính năng thiếu / 1 GREEN bảo toàn cũ, exit 1; nguồn sau đó GREEN 9/9. Ca root `$id` chưa bị pin được thêm và quan sát RED (`Missing expected exception`, exit 1), sửa bằng digest toàn schema rồi GREEN (exit 0). Final full governance trên candidate hiện tại 240/240, exit 0, 0 skip/TODO; reviewer độc lập không còn finding, kiểm chứng thêm 49 tên schema legacy compile và 26 operation cũ không drift. Không đổi oracle để khớp nguồn hoặc nới assertion/timeouts cũ.
  - VALIDATION cuối: `npm.cmd run contracts:validate`, `contracts:generate`, `contracts:check`, `test:governance`, `boundaries:check`, `docs:check`, `task:check -- --task ADMIN-CONTRACT-01 --validate`, `task:check -- --task ADMIN-CONTRACT-01 --baseline scope/ADMIN-CONTRACT-01/resume-20261027.json`, `typecheck`, `git diff --check`: exit 0. Scope theo snapshot tiếp tục đúng 10 path task-local. `task:check -- --task ADMIN-CONTRACT-01` exit 1 chỉ do `CLAUDE.md` pre-existing; không sửa nó. `docs:check` cảnh báo 91 Markdown/budget 32, excess 59. Lần generate đầu exit 1 vì Ajv chưa đăng ký admin.json, chưa sinh output; sau phần đăng ký schema được task cho phép, generate/validate/check đều exit 0. Internal generated bytes giữ nguyên; public generated diff chỉ thêm 1075 dòng.
  - BASELINE / lỗi tách riêng: baseline validate/check exit 0; governance sandbox exit 1 (196/229), OS TEMP ổn định exit 1 (228/229, Fastify auth registration ETIMEDOUT 15000 ms), final đã PASS mà không sửa timeout/assertion đó. Marker current-state có từ HEAD vẫn giữ nguyên. `npm.cmd test` bổ sung exit 1, 257/258: duy nhất SWG-002 tại `tests/backend-swagger.test.ts:39`, `36 !== 26`, là ảnh hưởng đã dự kiến phải giao ADMIN-BE-01, không phải lỗi nền pre-admin và không sửa trong CONTRACT. Logs/audit nằm ngoài repo trong OS TEMP `recut-admin-contract-01-20261027-local/`; snapshot sandbox gốc vẫn được ghi nhận unavailable, không phục dựng.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01, không tạo task GOV. Sự kiện cần ghi: 10 operation/14 DTO; manifest REVIEW rồi M2 FROZEN sau duyệt; kiểm kê 21/5/10/36; bổ sung sort sau spec và clarification measurement của chủ repo; revision ở trên. SHA-256 FROZEN chưa tồn tại, phải ghi từ báo cáo M2; không dùng SHA REVIEW thay cho FROZEN. Smallest follow-up: người dùng duyệt chính xác revision/digest để thực thi M2 trong task này; sau dependency gate mới tới ADMIN-BE-01.
- 2026-10-27: tiếp tục theo quyết định chủ repo trong chat: `waitMs/runMs/latencyMs` nullable ở mức cả cụm; khi có cụm thì `p50`, `p95` là number >= 0, `sampleCount` integer >= 1, cả ba required và không nullable. Không có mẫu thì cả cụm null (D10); câu Scope gộp sampleCount được đọc theo nghĩa này. Bổ sung wire sau spec đã được duyệt: users `sort` enum `createdAt_desc` (default), `createdAt_asc`, `email_asc`, `lastActivityAt_desc`; luôn thêm id làm tiêu chí phụ, lastActivityAt NULL cuối, giá trị khác 422. Chỉ ghi quyết định tại task này/contract, giữ nguyên ADMIN-PLAN-01. Đối chiếu preservation audit không có drift ngoài task record; tạo snapshot tiếp tục riêng `scope/ADMIN-CONTRACT-01/resume-20261027.json` trong OS TEMP Windows ổn định trước sửa nguồn, không thay thế snapshot sandbox đã mất. M1 REVIEW/M2 approval gate giữ nguyên.
- 2026-10-27: HARD_STOP trước TDD/M1 do wire spec cần quyết định của chủ repo: Scope mục 1 liệt kê `sampleCount` là nullable nhưng ADMIN-PLAN-01 chỉ đánh dấu cả cụm `waitMs/runMs/latencyMs` nullable; PLAN có `sort` trong API users nhưng chưa quy định miền giá trị/mặc định. Đã hỏi đúng hai quyết định trong chat; không tự chọn wire. Chưa sửa contract/schema/runtime/generated/manifest/test. Baseline `contracts:validate` và `contracts:check` exit 0; probe OS-temp xác nhận openapiTS và Ajv xử lý `$ref` sang schema thứ hai khi đăng ký, không đổi foundation/Control Script. `boundaries:check`, `docs:check`, `task:check --validate`, `git diff --check` exit 0; `task:check` exit 1 chỉ do `CLAUDE.md` dirty có từ trước. Snapshot gốc không còn truy cập được ở TEMP của lần gọi sau (ENOENT, exit 1); không tái tạo/ghi đè để giả làm baseline gốc. Governance baseline sandbox 196/229, exit 1 (lỗi Git/TEMP và timeout); chạy lại với OS TEMP Windows ổn định 228/229, exit 1, lỗi duy nhất `actual Fastify registration/auth covers implemented routes and never skips an old route` tại `tests/governance/api-contracts.test.mjs:97` (ETIMEDOUT, 15000 ms). Log và audit hash hiện tại riêng nằm ở OS TEMP `recut-admin-contract-01-20261027-local/`, không được coi là snapshot gốc. Kiểm kê giữ nguyên 21 implemented / 5 contractOnly / 0 adminPlanned / tổng 26; digest tập 26 operation hiện tại `56b244588be9337b512773d20ad83d84462c42cd064333eefaf3326b41c65cc7`. ADM-C01…C09 NOT_RUN; `contracts:generate` NOT_RUN (probe không thay lệnh này); M1 chưa có revision/semanticDigest/sha256. Byte protected được đối chiếu giữ nguyên; current-state giữ nguyên marker xung đột có từ HEAD. CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01; chưa có sự kiện admin mới, các sự kiện 10 operation/manifest/kiểm kê/revision và sha256 FROZEN chỉ có thể ghi sau M2.
- 2026-10-27: chủ repo ra lệnh tường minh "bắt đầu ADMIN-CONTRACT-01"; bắt đầu thực thi CONTRACT trên `feat/admin-p0`, chỉ đến M1 REVIEW rồi chờ duyệt đúng revision/digest. Baseline HEAD `bd5a9fe62ee1707e41c1769ce72eaae13c547bad`; Git ghi nhận `CLAUDE.md` dirty (SHA-256 `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`); các task ADMIN khác sạch so với HEAD và được lưu hash để bảo toàn. Snapshot `scope/ADMIN-CONTRACT-01/baseline-20261027.json` nằm trong OS temporary storage; không stage/commit/push, không sửa current-state.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; trạng thái `READY`, chưa chạy. Chờ người dùng
  nói rõ bắt đầu (vùng auth/security). Chưa sửa contract, schema hay code.
- 2026-10-27, sửa theo review kế hoạch chia task: (1) tách hai mốc M1 REVIEW / M2 FROZEN trong chính task, các task tiêu thụ yêu cầu
  FROZEN đúng revision/digest; (2) thêm `contracts/schemas/admin.json` và mở rộng `contracts/runtime.ts` để kiểm tra DTO admin lúc chạy
  (ADM-C08) vì `foundation.$defs` bị ghim và bảo vệ; (3) vòng đời route: nhóm `adminPlanned`, không dùng `x-recut-delivery`, ép route bằng
  `tests/admin-route-delivery.test.ts` của BE (ADM-C06, C07); (4) thêm ADM-C09 cho vòng đời manifest.
