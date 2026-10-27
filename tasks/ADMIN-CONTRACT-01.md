---
task_id: ADMIN-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Admin P0 public contract (REVIEW then FROZEN), runtime DTO validation, role-based authorization semantics, error codes and operation inventory
status: READY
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

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; trạng thái `READY`, chưa chạy. Chờ người dùng
  nói rõ bắt đầu (vùng auth/security). Chưa sửa contract, schema hay code.
- 2026-10-27, sửa theo review kế hoạch chia task: (1) tách hai mốc M1 REVIEW / M2 FROZEN trong chính task, các task tiêu thụ yêu cầu
  FROZEN đúng revision/digest; (2) thêm `contracts/schemas/admin.json` và mở rộng `contracts/runtime.ts` để kiểm tra DTO admin lúc chạy
  (ADM-C08) vì `foundation.$defs` bị ghim và bảo vệ; (3) vòng đời route: nhóm `adminPlanned`, không dùng `x-recut-delivery`, ép route bằng
  `tests/admin-route-delivery.test.ts` của BE (ADM-C06, C07); (4) thêm ADM-C09 cho vòng đời manifest.
