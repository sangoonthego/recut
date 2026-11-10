---
task_id: ADMIN-PLAN-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Admin P0 specification (functions, statistics, API, tests, DB changes)
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-PLAN-01.md
  - tasks/ADMIN-CONTRACT-01.md
  - tasks/ADMIN-CONTRACT-02.md
  - tasks/ADMIN-DB-01.md
  - tasks/ADMIN-BE-01.md
  - tasks/ADMIN-BE-02.md
  - tasks/ADMIN-BE-03.md
  - tasks/ADMIN-BE-04.md
  - tasks/ADMIN-BE-05.md
  - tasks/ADMIN-BE-06.md
  - tasks/ADMIN-BE-07.md
  - tasks/ADMIN-BE-08.md
  - tasks/ADMIN-BE-09.md
  - tasks/ADMIN-BE-10.md
  - tasks/ADMIN-FE-01.md
  - tasks/ADMIN-FE-02.md
  - tasks/ADMIN-FE-03.md
  - tasks/ADMIN-FE-04.md
  - tasks/ADMIN-FE-05.md
  - tasks/ADMIN-INT-01.md
  - tasks/ADMIN-DB-APPLY-01.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - contracts/**
  - tests/**
  - scripts/**
  - docs/**
  - .agents/**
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
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - database/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/auth-contract-v2.json
---

# ADMIN-PLAN-01 — Admin P0 specification

## Objective

Viết spec cho khu vực quản trị P0 của ReCut: chức năng, thống kê, API công khai đề xuất, test case
và thay đổi DB. Đây là task lập kế hoạch chỉ ghi tài liệu; nó không cấp quyền sửa code, contract,
schema hay migration. Mỗi phần triển khai cần task riêng theo đúng owner (mục Delivery plan).

## Context

- Ủy quyền: yêu cầu trực tiếp của người dùng trong chat ngày 2026-10-27, "lập spec những chức năng,
  thống kê, api, những kiểm thử, những thay đổi trong cấu trúc DB", sau khi đã thống nhất bỏ
  gói cước trả phí và tạm bỏ thống kê token/chi phí.
- Spec bám theo source ở HEAD `a57faad` (nhánh `feat/control-script-be`); public contract đầu hiện tại
  là Control Script v1.2, auth contract là v2 (FROZEN, chưa định nghĩa phân quyền theo role).
- Trạng thái mọi endpoint, mã lỗi, bảng và script trong spec này: **PROPOSED**. Không có gì ở đây
  tồn tại trong runtime.

## Audit Before Change

Sự thật đã kiểm chứng trong source (VERIFIED), dùng làm nền cho spec:

| # | Sự thật | Nguồn |
|---|---|---|
| A1 | `users.role` cho phép NULL hoặc `marketer`, `reviewer`, `admin`; `users.status` cho phép NULL hoặc `active`, `disabled` | [schema.ts](../server/src/shared/database/schema.ts) |
| A2 | User mới luôn được tạo với role `marketer`, status `active` | [postgres-repository.ts](../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository.ts) (`findOrProvisionUser`) |
| A3 | Mỗi request đã nạp cả dòng user; auth chỉ chặn `status = 'disabled'`, NULL được coi là dùng được; request hiện chỉ giữ `ownerUserId` | [http.ts](../server/src/app/server/http.ts) (hook `onRequest`) |
| A4 | Không có code nào đọc `role` để cho phép hay chặn thao tác | tìm toàn bộ `server/src` |
| A5 | `public.json` không có endpoint `me`, users, settings hay admin | [public.json](../contracts/openapi/public.json) |
| A6 | Auth contract v2 chỉ có 401, 404, 409, 503; không có 403 | [auth-contract-v2.json](../contracts/frozen/auth-contract-v2.json) |
| A7 | Job types đang chạy: `PRODUCT_PROFILE`, `CREATIVE_ANGLE`, `CONTROL_SCRIPT`; status job: `QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED_RETRYABLE`, `FAILED_FINAL`, `CANCELLED` | [backend.ts](../server/src/app/composition/backend.ts), schema.ts |
| A8 | Mỗi attempt AI tạo một dòng `ai_runs`. `config.simulated` được ghi bởi Control Script ([beginRun](../server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts)) và Creative Angle ([postgresCreativeAngleRepository.ts:215](../server/src/shared/persistence/postgresCreativeAngleRepository.ts)); Product Profile chỉ ghi `configurationVersion`, không ghi `simulated` ([postgresProductProfileRepository.ts:361](../server/src/shared/persistence/postgresProductProfileRepository.ts)) |
| A9 | Không có code nào ghi bảng `assets` | tìm `insert(assets)` trong `server/src` |
| A10 | Các luồng runtime (Product Profile, Creative Angle, Control Script) không ghi `ai_runs.cost_metadata`; Foundation có hàm `completeAiRun(..., costMetadata?)` nhưng không có chỗ gọi; contract Control Script hoãn usage/cost/quota | [foundation repository](../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository.ts), [control-script-contract.md](../docs/product/control-script-contract.md) |
| A11 | Index sẵn có liên quan: `jobs(status, created_at)`, `jobs(project_id, status)`, `ai_runs(capability, created_at)`, `ai_runs(project_id)`, `projects(owner_user_id)` | [0000_001_foundation.sql](../database/migrations/0000_001_foundation.sql) |
| A12 | 6 migration hiện có không chứa trigger hay function nào | `database/migrations/*.sql` |
| A13 | Không code nào ghi `projects.status = 'SCRIPT_CONFIRMED'`: giá trị cao nhất được ghi là `ANGLE_SELECTED` (cột cho phép `SCRIPT_CONFIRMED` nhưng Control Script nằm ở bảng `scripts`, không đổi `projects.status`). Chưa có endpoint archive project | tìm ghi `projects.status` trong `server/src`, public.json |
| A14 | `jobs.started_at` bị ghi đè mỗi lần worker claim (ở cả ba luồng) nên là thời điểm của attempt cuối, không phải attempt đầu | [Product Profile:279](../server/src/shared/persistence/postgresProductProfileRepository.ts), [Creative Angle:190](../server/src/shared/persistence/postgresCreativeAngleRepository.ts), [Control Script:318](../server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts) |
| A15 | Kiểm tra DB hiện hành khẳng định đúng 23 bảng và 6 migration; `database/schema/**` (logical schema) thuộc phạm vi CONTRACT, `database/migrations/**` thuộc BE | [inspect.ts](../scripts/db/inspect.ts), [foundation.test.ts](../tests/database/foundation.test.ts), [ownership](../docs/architecture/app-architecture.md#path-ownership) |

TODO VERIFY: DB shared-dev đã áp đủ migration `0000`–`0005` hay chưa (spec đọc từ code, không truy vấn
DB thật); vai trò DB runtime của từng môi trường (xem DB-02); `docs/assets/recut-db-v1.svg` có phải tạo
lại cùng logical schema hay không.

## Scope

### Quyết định đã chốt (mặc định, người dùng có thể sửa trước khi duyệt)

| ID | Quyết định |
|---|---|
| D1 | Đổi quyền P0 chỉ giữa `marketer` và `admin`. `reviewer` giữ trong DB, ẩn trên UI, API từ chối gán |
| D2 | User không phải admin gọi `/api/v1/admin/*` nhận **403 `FORBIDDEN`** |
| D3 | Admin chỉ xem metadata và số liệu tổng hợp; không đọc nội dung project, snapshot, payload, result |
| D4 | Job "kẹt" = `RUNNING` và `started_at` cũ hơn 15 phút (hằng số cấu hình BE) |
| D5 | Không có retry/cancel job của user khác ở P0 |
| D6 | Không có thống kê token, chi phí, lưu trữ ở P0 (A9, A10) |
| D7 | Role NULL được coi là `marketer`; status NULL được coi là `active` (khớp A3) |
| D8 | Không xóa cứng user; mọi thao tác ghi của admin bắt buộc có lý do (10–500 ký tự) |
| D9 | Ngày được gom theo múi `Asia/Ho_Chi_Minh` (UTC+7); mốc thời gian trong API là ISO-8601 UTC |
| D10 | Giá trị không có dữ liệu trả `null`, không trả `0` (ví dụ tỷ lệ khi mẫu số bằng 0) |
| D11 | Một predicate duy nhất cho "admin hoạt động": `role = 'admin' AND coalesce(status, 'active') = 'active'`. Dùng giống hệt ở guard, truy vấn khóa/đếm admin, đích của CLI và mọi test. "User hoạt động" nói chung là `coalesce(status, 'active') = 'active'`; "bị khóa" là `status = 'disabled'` |
| D12 | Mọi thao tác ghi quản trị (đổi role, đổi status, CLI) được tuần tự hóa bằng một advisory lock giao dịch chung, lấy trước mọi khóa dòng user. Actor được đọc lại trong transaction sau khi giữ lock. Transaction này luôn mở ở `READ COMMITTED` tường minh, không phụ thuộc mặc định của phiên, để câu lệnh đọc sau khi giữ lock thấy dữ liệu đã commit trong lúc chờ |
| D13 | `LAST_ADMIN_PROTECTED` là kiểm tra bất biến phòng thủ: khi actor đã được kiểm tra lại là admin hoạt động và không được tự thao tác, ít nhất actor còn lại nên API không đạt được lỗi này; test ở tầng use-case. Có thể bỏ mã lỗi này nếu người duyệt không muốn giữ |
| D14 | `Sidebar` được gọi `GET /api/v1/me` để biết có hiện menu Quản trị hay không, trên mọi trang đã đăng nhập trừ trang demo. Kết quả được dùng chung qua một query TanStack duy nhất, không gọi lặp khi đã có kết quả và không sao chép sang Zustand |

### Chức năng

| ID | Nhóm | Chức năng |
|---|---|---|
| F-AUTH-01 | Phân quyền | `GET /api/v1/me` trả hồ sơ và role của người đang đăng nhập |
| F-AUTH-02 | Phân quyền | Guard BE cho mọi `/api/v1/admin/*`: người gọi thỏa predicate "admin hoạt động" (D11), đọc từ DB ở mỗi request, không đọc từ JWT. Với thao tác ghi, actor được kiểm tra lại trong transaction (D12): actor đã bị khóa nhận 401, actor đã hết là admin nhận 403 |
| F-AUTH-03 | Phân quyền | Script CLI `grant-first-admin` theo email hoặc id. Chỉ thành công khi **chưa có admin hoạt động nào** (D11); đích phải tồn tại (đã đăng nhập ít nhất một lần) và hoạt động theo D11. Dùng cùng advisory lock với API nên hai CLI hoặc CLI và API chạy đồng thời chỉ có một bên thành công. Đã có admin hoạt động, đích không tồn tại hoặc đang bị khóa thì thoát mã khác 0 và không đổi gì. Ghi audit với actor `system` trong cùng transaction; audit lỗi thì rollback cả việc cấp. CLI không mở khóa user |
| F-AUTH-04 | Phân quyền | FE: menu Quản trị và route `/app/admin/*` chỉ dành cho admin; BE vẫn là chốt chặn |
| F-STAT-01 | Thống kê | Trang Tổng quan với các chỉ số ở mục Thống kê, lọc `24h`, `7d`, `30d` |
| F-STAT-02 | Thống kê | Biểu đồ xu hướng theo ngày |
| F-USR-01 | User | Danh sách: tìm theo email hoặc tên, lọc role và status, sắp xếp theo ngày tạo, phân trang |
| F-USR-02 | User | Chi tiết: hồ sơ, role, status, ngày tạo, project theo trạng thái, số job, job lỗi, số lần gọi AI, hoạt động gần nhất, lịch sử quản trị của user đó |
| F-USR-03 | User | Khóa hoặc mở khóa tài khoản kèm lý do |
| F-USR-04 | User | Đổi role `marketer ↔ admin` kèm lý do |
| F-USR-05 | User | Luật an toàn: không tự khóa, không tự đổi role; luôn còn ít nhất một admin hoạt động (D11, D13); không đổi sang giá trị hiện tại |
| F-OPS-01 | Vận hành | Danh sách job toàn hệ thống, lọc theo loại, trạng thái, khoảng thời gian, user |
| F-OPS-02 | Vận hành | Danh sách lần gọi AI toàn hệ thống, lọc theo capability, provider, trạng thái, khoảng thời gian |
| F-AUD-01 | Nhật ký | Mọi thao tác ghi của admin ghi đúng một dòng `admin_audit_log` trong cùng transaction |
| F-AUD-02 | Nhật ký | Trang xem nhật ký, chỉ đọc, lọc theo admin, hành động, user bị tác động, thời gian |

### Thống kê

Kỳ thống kê `[from, to)` suy từ `range`. "Trong kỳ" luôn so với `created_at` trừ khi ghi khác.

| ID | Chỉ số | Định nghĩa |
|---|---|---|
| S-USR-01 | Tổng user | `count(users)` |
| S-USR-02 | User mới | `created_at` trong kỳ |
| S-USR-03 | User bị khóa | `status = 'disabled'` |
| S-USR-04 | User theo role | Gom theo `coalesce(role, 'marketer')` |
| S-USR-05 | User hoạt động | Số `projects.owner_user_id` khác nhau có ít nhất một job tạo trong kỳ |
| S-PRJ-01 | Tổng project, project mới | `count(projects)`; `created_at` trong kỳ |
| S-PRJ-02 | Project theo trạng thái | Gom theo `status` (NULL hiển thị là `UNKNOWN`). Đây là ảnh chụp hiện tại, không phải lịch sử chuyển bước. Hiện `SCRIPT_CONFIRMED` và các trạng thái sau nó luôn là 0 vì chưa có code nào ghi (A13) |
| S-JOB-01 | Job theo loại và trạng thái | Job tạo trong kỳ, gom theo `job_type` và **trạng thái hiện tại** của job |
| S-JOB-02 | Tỷ lệ thành công | `SUCCEEDED ÷ (SUCCEEDED + FAILED_FINAL)` trên job tạo trong kỳ; mẫu số 0 thì `null` |
| S-JOB-03 | Thời gian chờ p50/p95 | `started_at − created_at`, chỉ với job `attempt = 1` có `started_at ≥ created_at`; loại job retry vì `started_at` bị ghi đè mỗi lần claim (A14) nên sẽ tính cả thời gian chờ retry. Kèm `sampleCount` |
| S-JOB-04 | Thời gian chạy p50/p95 | Thời gian của **attempt cuối**: `completed_at − started_at`, chỉ job `SUCCEEDED` hoặc `FAILED_FINAL` có `completed_at ≥ started_at`. Kèm `sampleCount`. Không đo tổng thời gian qua các lần retry |
| S-JOB-05 | Đang chờ, đang chạy, kẹt | `QUEUED`; `RUNNING`; `RUNNING` và `started_at < now − 15 phút` (không phụ thuộc kỳ) |
| S-JOB-06 | Top mã lỗi | 5 `error_code` nhiều nhất trong job lỗi tạo trong kỳ |
| S-JOB-07 | Tỷ lệ retry | Job có `attempt > 1` ÷ job đã chạy (`attempt ≥ 1`) |
| S-AI-01 | Số AI runs | Số dòng `ai_runs` trong kỳ, gom theo `capability`, `provider`, `model`, `provenance`. Đây là số AI runs, chưa bảo đảm bằng số HTTP request thực sự đã gửi. `capability`, `provider`, `model`, `status` trong schema cho phép NULL: DTO trả `null` và nhóm NULL được gom riêng, không bị loại |
| S-AI-02 | Tỷ lệ lỗi | `failed ÷ (succeeded + failed)`; run `running` và `status` NULL **không** vào mẫu số, được trả riêng ở `running` và `unknownStatus`; mẫu số 0 thì `null` |
| S-AI-03 | Độ trễ AI p50/p95 | `latency_ms` không NULL, kèm `sampleCount` |
| S-AI-04 | Ba nhóm provenance | `config->>'simulated'` = `'true'` → `simulated`; `'false'` → `real`; thiếu hoặc NULL → `unknown`. NULL không bao giờ được coi là `real`. Hiện Product Profile luôn rơi vào `unknown` (A8). Tổng "thật" chỉ gồm nhóm `real` |
| S-TS-01 | Xu hướng theo ngày | `users_created`, `projects_created`, `jobs_created` theo ngày của `created_at`; `jobs_failed` = job `FAILED_FINAL` theo ngày của `completed_at` (ngày lỗi xảy ra), bỏ qua dòng thiếu `completed_at` |

Không hiển thị: token, chi phí, dung lượng lưu trữ, winner, uplift, kết quả A/B.

### API (PROPOSED)

Mọi endpoint cần `Authorization: Bearer`. Lỗi dùng schema `Error` hiện có. Danh sách có phân trang
dùng `page` (bắt đầu 1) và `pageSize` (mặc định 20, tối đa 100), trả `{ items, page, pageSize, total }`.

| Method | Đường dẫn | Mục đích | Quyền | Lỗi |
|---|---|---|---|---|
| GET | `/api/v1/me` | Hồ sơ người đang đăng nhập | Mọi user hợp lệ | 401 |
| GET | `/api/v1/admin/stats/overview?range=` | Toàn bộ chỉ số Tổng quan | admin | 401, 403, 422 |
| GET | `/api/v1/admin/stats/timeseries?metric=&range=` | Một chuỗi theo ngày | admin | 401, 403, 422 |
| GET | `/api/v1/admin/users?q=&role=&status=&sort=&page=&pageSize=` | Danh sách user | admin | 401, 403, 422 |
| GET | `/api/v1/admin/users/{userId}` | Chi tiết user và số liệu | admin | 401, 403, 404 |
| PATCH | `/api/v1/admin/users/{userId}/status` | Khóa hoặc mở khóa | admin | 401, 403, 404, 409, 422 |
| PATCH | `/api/v1/admin/users/{userId}/role` | Đổi role | admin | 401, 403, 404, 409, 422 |
| GET | `/api/v1/admin/jobs?type=&status=&userId=&from=&to=&page=&pageSize=` | Job toàn hệ thống | admin | 401, 403, 422 |
| GET | `/api/v1/admin/ai-runs?capability=&provider=&status=&from=&to=&page=&pageSize=` | Lần gọi AI toàn hệ thống | admin | 401, 403, 422 |
| GET | `/api/v1/admin/audit-log?actorId=&targetUserId=&action=&from=&to=&page=&pageSize=` | Nhật ký quản trị | admin | 401, 403, 422 |

Hình dạng dữ liệu chính:

```
Me            { id, email, fullName|null, avatarUrl|null, role: marketer|reviewer|admin, status: active|disabled }
AdminUserRow  { id, email, fullName|null, role, status, createdAt, lastActivityAt|null, projectCount }
AdminUserDetail = AdminUserRow + { projectsByStatus{}, jobs{ total, failed }, aiRuns{ total, failed } }
StatusChange  { status: active|disabled, reason }          -> 200 AdminUserRow
RoleChange    { role: marketer|admin, reason }             -> 200 AdminUserRow
AdminJobRow   { id, projectId, ownerUserId, jobType, status, stage|null, attempt, maxAttempts,
                errorCode|null, createdAt, startedAt|null, completedAt|null }
AdminAiRunRow { id, projectId, jobId|null, capability|null, provider|null, model|null, promptVersion|null,
                status|null, provenance: simulated|real|unknown, latencyMs|null, errorCode|null, createdAt, completedAt|null }
AuditEntry    { id, actorId|null, actorKind: user|system, action, targetUserId|null,
                before{}, after{}, reason, requestId|null, createdAt }
Overview      { range, from, to, generatedAt,
                users{ total, newInRange, disabled, activeInRange, byRole{} },
                projects{ total, newInRange, byStatus{} },
                jobs{ byType[{ jobType, byStatus{}, successRate|null,
                               waitMs{p50,p95,sampleCount}|null, runMs{p50,p95,sampleCount}|null }],
                      queued, running, stuck, topErrorCodes[{ code, count }], retryRate|null },
                aiRuns[{ capability|null, provider|null, model|null, provenance: simulated|real|unknown,
                         count, succeeded, failed, running, unknownStatus, failureRate|null,
                         latencyMs{p50,p95,sampleCount}|null }] }
Timeseries    { metric, range, points[{ date: YYYY-MM-DD, value }] }
```

`AdminJobRow` và `AdminAiRunRow` không bao giờ chứa `payload`, `result`, `error_message`,
`input_snapshot`, `output_snapshot`, `cost_metadata` (D3). `lastActivityAt` = `max(jobs.created_at)`
của các project thuộc user, không phải lần đăng nhập.

Mã lỗi mới (cần task CONTRACT):

| HTTP | Code | Khi nào |
|---|---|---|
| 403 | `FORBIDDEN` | Người gọi không phải admin |
| 409 | `SELF_MODIFICATION_FORBIDDEN` | Admin tự khóa hoặc tự đổi role |
| 409 | `LAST_ADMIN_PROTECTED` | Thao tác làm hệ thống không còn admin hoạt động (bất biến phòng thủ, D13) |
| 401 / 403 | `UNAUTHORIZED` / `FORBIDDEN` | Actor đã qua guard nhưng bị khóa hoặc bị hạ quyền trong lúc chờ transaction (D12) |
| 409 | `ROLE_UNCHANGED` / `STATUS_UNCHANGED` | Giá trị mới trùng giá trị hiện tại |
| 422 | `VALIDATION_ERROR` (đã có) | Tham số sai, role ngoài `marketer`/`admin`, lý do thiếu hoặc sai độ dài |

### Thay đổi cấu trúc DB

Kết luận: schema hiện tại đủ cho mọi chức năng đọc và cho khóa/đổi role. Chỉ thiếu nhật ký.

**DB-01 — bảng mới `admin_audit_log`** (migration mới `0006`, chỉ tiến, không sửa migration cũ):

```sql
CREATE TABLE admin_audit_log (
  id              uuid PRIMARY KEY,
  actor_user_id   uuid REFERENCES users(id) ON DELETE RESTRICT,   -- NULL khi actor_kind = 'system'
  actor_kind      varchar(16) NOT NULL CHECK (actor_kind IN ('user', 'system')),
  action          varchar(64) NOT NULL CHECK (action IN ('user.status_changed', 'user.role_changed')),
  target_user_id  uuid REFERENCES users(id) ON DELETE RESTRICT,
  before          jsonb NOT NULL,
  after           jsonb NOT NULL,
  reason          text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  request_id      varchar(128),
  created_at      timestamptz NOT NULL,
  CHECK ((actor_kind = 'user') = (actor_user_id IS NOT NULL))
);
CREATE INDEX admin_audit_log_created_at_idx ON admin_audit_log (created_at);
CREATE INDEX admin_audit_log_target_created_idx ON admin_audit_log (target_user_id, created_at);
```

**DB-02 — chỉ thêm dòng, bảo vệ tại DB (bắt buộc, không có phương án chỉ ở ứng dụng).** Migration
`0006` thêm hai trigger trên `admin_audit_log`: trigger mức dòng `BEFORE UPDATE OR DELETE` và trigger
mức câu lệnh `BEFORE TRUNCATE`, cùng gọi một function ném lỗi. Đây là mẫu mới (A12) nên cần DB authority
ghi nhận trong task DB. Test chạy bằng đúng vai trò DB mà runtime dùng (xem TODO VERIFY): `UPDATE`,
`DELETE` và `TRUNCATE` trực tiếp đều bị từ chối. Việc thu hồi quyền `UPDATE/DELETE/TRUNCATE` của vai trò
runtime ở từng môi trường là bước triển khai riêng, ngoài P0 và không thay thế trigger.

**DB-03 — không đổi:** không thêm bảng role/permission, không thêm cột vào `users`, không thêm bảng
thống kê, không ràng buộc "còn ít nhất một admin" ở DB (làm bằng advisory lock giao dịch và đếm theo
predicate D11 trong transaction, xem Luật nghiệp vụ).

**DB-04 — index thống kê:** không thêm ở P0. Khi dữ liệu lớn, đo bằng `EXPLAIN ANALYZE` rồi mới thêm;
ứng viên: `users(created_at)`, `projects(created_at)`, `jobs(job_type, created_at)`, `ai_runs(created_at)`.

**Phân chia phạm vi theo ownership (A15):**

- **Task CONTRACT** sở hữu thiết kế logical schema: cập nhật `database/schema/recut-db-v1.sql` và
  `recut-db-v1.dbml` (thêm `admin_audit_log`), cùng public API và mã lỗi.
- **Task DB (BE với DB authority)** sở hữu migration `0006` và journal `meta/`, Drizzle schema trong
  `server/src/shared/database/`, và các cập nhật kiểm tra hiện hành phải đổi theo: danh sách bảng trong
  `scripts/db/inspect.ts` (23 → 24) và `tests/database/foundation.test.ts` (24 bảng, 7 migration).
  Các cập nhật này kiểm tra chính xác bảng `admin_audit_log` và migration `0006` đã được phê duyệt,
  không nới thành "bất kỳ bảng nào"; ownership của `scripts/**` được xác nhận khi lập task DB.
- Các tài liệu nhắc "23 bảng" hoặc "6 migration" được đồng bộ bằng task có quyền tương ứng.

### Luật nghiệp vụ cho thao tác ghi

Áp dụng thống nhất cho đổi role, đổi status và CLI bootstrap:

1. Mở transaction và lấy **advisory lock giao dịch chung** (`pg_advisory_xact_lock` với một khóa hằng,
   chỉ dành cho quản trị user) trước mọi khóa dòng nào. Mọi thao tác ghi quản trị vì thế chạy tuần tự,
   không thể giữ chéo khóa dòng giữa hai transaction (không deadlock do thứ tự khóa).
2. Đọc lại actor trong transaction: bị khóa → 401; không còn là admin → 403 (D11, D12). Bước này
   áp dụng cho API; CLI không có actor.
3. Khóa dòng user đích (`FOR UPDATE`).
4. Kiểm tra theo thứ tự: tồn tại (404) → tự thao tác (409) → giá trị không đổi (409) → bất biến "còn
   ít nhất một admin hoạt động" sau thay đổi, đếm theo D11 (409, D13).
5. Cập nhật `users` (kể cả `updated_at`) và ghi `admin_audit_log` trong cùng transaction.
6. `before` và `after` chỉ chứa trường bị đổi, ví dụ `{ "role": "marketer" }` → `{ "role": "admin" }`.
7. Thay đổi có hiệu lực ngay ở request kế tiếp của user đích (A3), không cần thu hồi token.

Hệ quả đã chốt cho hai thao tác đồng thời (ví dụ A và B hạ quyền nhau): bên giữ lock trước thành công;
bên còn lại, sau khi đọc lại actor, nhận 403 (đã bị hạ quyền) hoặc 401 (đã bị khóa), không nhất thiết
409. Trạng thái cuối luôn còn đúng một admin hoạt động.

### Gợi ý cho người làm FE

Phần này tóm tắt hành vi backend đã giao (đến commit `93347ce`) để làm FE nhanh hơn. Đây là gợi ý, không thay đổi các quyết định D1–D14. Nếu có khác biệt thì `contracts/openapi/public.json` và `contracts/schemas/admin.json` thắng.

**Áp dụng cho mọi API admin**

| Chủ đề | Backend làm gì | Gợi ý cho FE |
|---|---|---|
| Lỗi | Body gồm `code`, `message`, `details`, `requestId`, `retryable`; `details` luôn là `{}` | Rẽ nhánh theo `code`, không theo `message` |
| 401 và 403 | Tài khoản bị khóa hoặc token sai: 401. Đã đăng nhập nhưng không phải admin: 403 | 401 đi theo luồng xác thực hiện có; 403 làm mới `/me` và về `/app`. Không gộp hai trường hợp |
| Query strict | Tham số lạ hoặc lặp trả 422. Giá trị rỗng của `role`, `status`, `page`, `type`, `userId` cũng trả 422 | Bỏ hẳn khóa khi bộ lọc trống, không gửi `key=` |
| Phân trang | `page` mặc định 1, `pageSize` mặc định 20, tối đa 100. Trang vượt cuối trả `items: []` với `total` vẫn đúng | Dùng `total` để tính số trang; khi `items` rỗng mà `total > 0` thì quay về trang hợp lệ |
| Thời gian | `from`, `to` phải là UTC đuôi `Z`, lọc theo `[from, to)`; `from >= to` trả 422 | Đổi ngày người dùng chọn sang UTC bằng `toISOString()`; không gửi `+07:00` |
| Giá trị `null` | Tỷ lệ và phân vị không có mẫu trả `null` (D10); `0` là số thật | Hiển thị `null` là "chưa có dữ liệu", không dùng `?? 0` |
| `job_type` lạ | Một dòng có `job_type` ngoài contract làm overview và các trang danh sách job có chứa dòng đó trả 500 an toàn | Hiện trạng thái lỗi có nút thử lại, không coi là mất quyền |

**ADMIN-FE-01**

- Dùng một hook `useMe` với một query key cho cả `Sidebar` và guard, để cả hai chỉ tốn một request (D14). Mặc định `staleTime` của app là 15 giây nên guard mount lại sẽ gọi lại; gợi ý đặt khoảng 5 phút và làm mới khi API admin trả 403.
- Tắt `useMe` trên `/app/projects/demo/*`, vì các test demo khẳng định không có request nào.
- Hai test R00 trong `tests/frontend/app-routing.test.tsx` trên `/app` và `/app/projects` cần bỏ qua đúng `/api/v1/me`. File này đã nằm trong `allowed_paths`.
- Khi đang tải `/me` hoặc `/me` lỗi 5xx thì không chuyển hướng, để admin tải lại trang không bị đẩy về `/app`.
- Ở chế độ supabase, `/me` lỗi 5xx làm `AuthenticatedAppShell` hiện màn lỗi cho cả app, do `src/api/client.ts` phát sự kiện `unavailable`. Đây là chính sách có sẵn, nằm ngoài phạm vi task này.
- `searchItems` trong `Sidebar` là hằng số cấp module; đừng để lộ mục Quản trị cho non-admin qua Ctrl+K.

**ADMIN-FE-02**

- Overview nhận đúng một tham số `range`; timeseries nhận `metric` và `range`, cả hai bắt buộc.
- `points` của timeseries là chuỗi thưa, chỉ có ngày có dữ liệu. Biểu đồ phải tự thêm các ngày thiếu với giá trị 0. `date` là `YYYY-MM-DD` theo UTC+7, nên dùng trực tiếp, đừng đổi múi giờ lần nữa.
- Kỳ là kỳ trượt: `24h` có tối đa 2 điểm, `7d` tối đa 8, `30d` tối đa 31. Ngày đầu và ngày cuối chỉ chứa một phần ngày, nên biểu đồ có thể tụt ở hai đầu dù dữ liệu đúng.
- `users.total`, `users.disabled`, `users.byRole`, `projects.total`, `projects.byStatus`, `jobs.queued`, `jobs.running`, `jobs.stuck` là ảnh chụp hiện tại, không đổi theo `range`. Nên ghi chú để người xem không hiểu nhầm.
- `byRole` luôn đủ ba khóa. `projects.byStatus`, `jobs.byType` và `byType[].byStatus` chỉ có nhóm tồn tại; `projects.byStatus` có thể có khóa `UNKNOWN`.
- `waitMs`, `runMs`, `successRate` nằm trong từng phần tử `jobs.byType`, không có số tổng. `aiRuns` có thể có `capability`, `provider`, `model` bằng `null`; hiển thị thành nhóm riêng, đừng bỏ.
- Tổng AI "thật" chỉ cộng nhóm `provenance = real`. `unknown` không bao giờ được tính là `real`.
- `generatedAt` bằng `to`.

**ADMIN-FE-03**

- `q` tìm một phần của email hoặc họ tên, không phân biệt hoa thường; `q` rỗng bị bỏ qua.
- `sort` nhận `createdAt_desc` (mặc định), `createdAt_asc`, `email_asc`, `lastActivityAt_desc`; `lastActivityAt` `null` xếp cuối.
- `role` và `status` trong DTO không bao giờ `null`, backend đã chuẩn hóa (D7). `fullName` và `lastActivityAt` có thể `null`.
- `userId` sai định dạng trả 422, user không tồn tại trả 404; nên có hai trạng thái khác nhau.

**ADMIN-FE-04**

- Body: `{ status, reason }` hoặc `{ role, reason }`, không có khóa nào khác. `reason` dài 10–500 ký tự.
- `role` chỉ nhận `marketer` hoặc `admin`; gán `reviewer` trả 422 (D1). User đang là `reviewer` vẫn hiển thị đúng role, chỉ không có lựa chọn gán.
- Lỗi 409 theo `code`: `SELF_MODIFICATION_FORBIDDEN`, `STATUS_UNCHANGED` hoặc `ROLE_UNCHANGED`, `LAST_ADMIN_PROTECTED`. Thứ tự backend kiểm tra: 404, tự thao tác, giá trị không đổi, còn admin cuối.
- So `me.id` với id của user đích để vô hiệu nút trên chính mình; backend vẫn chặn độc lập.
- Hai admin thao tác đồng thời có thể làm một bên nhận 401 hoặc 403 thay vì 409, nên phải xử lý được cả hai.
- Response 200 là `AdminUserRow`, không phải `AdminUserDetail`. Sau khi thành công nên invalidate cả danh sách và chi tiết thay vì ghép tay.

**ADMIN-FE-05**

- Jobs lọc theo `type`, `status`, `userId`, `from`, `to`. AI runs lọc theo `capability`, `provider`, `status`, `from`, `to`. Audit lọc theo `actorId`, `targetUserId`, `action` (`user.status_changed`, `user.role_changed`), `from`, `to`. Cả ba mới nhất trước.
- `capability`, `provider` so khớp chính xác và phân biệt hoa thường, không có tìm một phần. Nếu dùng ô nhập tự do, người dùng cần gõ đúng từng ký tự.
- Không lọc được AI run có `status` `null`; các dòng đó chỉ hiện khi không lọc `status`.
- `userId` không tồn tại trả danh sách rỗng, không phải 404.
- `before`, `after` của audit chỉ chứa trường bị đổi. `actorKind = system` đi cùng `actorId` `null`, nên phải hiển thị được dòng không có người thực hiện.

**Chạy và kiểm thử**

Mặc định test bằng mock transport (`tests/frontend/baseline-harness.tsx`), không cần backend hay Docker. Nếu cần backend thật, phải xác nhận `DATABASE_URL` trỏ tới DB local: `.env` có thể trỏ Neon shared-dev và migration `0006` chỉ được áp lên đó ở ADMIN-DB-APPLY-01. Liên hệ người làm BE để được hỗ trợ cấp admin đầu tiên.

## Test Contract (kế thừa cho task BE và FE)

Mỗi case viết thành test trước khi có code sản phẩm; Given/When/Then rút gọn.

**Phân quyền**

| ID | Given / When | Then |
|---|---|---|
| ADM-T01 | Không có token, gọi `/admin/*` | 401 `UNAUTHORIZED` |
| ADM-T02 | User `marketer` gọi `/admin/*` | 403 `FORBIDDEN` |
| ADM-T03 | User role NULL gọi `/admin/*` | 403 |
| ADM-T04 | Admin `disabled` gọi `/admin/*` | 401 (auth hiện có chặn trước guard) |
| ADM-T05 | Admin có status NULL gọi `/admin/*` | 200 (D7, D11) |
| ADM-T06 | User vừa được nâng lên admin gọi `/admin/*` ở request kế tiếp | 200, không cần token mới |
| ADM-T07 | Admin vừa bị hạ quyền gọi `/admin/*` | 403 |
| ADM-T08 | `GET /me` với user role NULL | `role = 'marketer'` |
| ADM-T09 | CLI cấp admin cho email chưa tồn tại | Thoát mã khác 0, không tạo user, không ghi audit |
| ADM-T10 | Chưa có admin hoạt động; CLI cấp cho user hoạt động | role `admin`, một dòng audit `actor_kind = 'system'` |
| ADM-T11 | CLI cấp cho user đang `disabled` | Thoát mã khác 0, không đổi gì, không audit |
| ADM-T12 | Đã có admin hoạt động (kể cả admin có status NULL); chạy CLI | Thoát mã khác 0, không đổi gì |
| ADM-T13 | Hai CLI cấp cho hai user khác nhau chạy đồng thời | Đúng một thành công; còn đúng một admin hoạt động |
| ADM-T14 | Ghi audit lỗi (giả lập) khi CLI cấp quyền | Rollback: role không đổi |
| ADM-T15 | Mọi admin đều `disabled`; CLI cấp cho user hoạt động | Thành công (không có admin hoạt động) |

**Thống kê** (dữ liệu mẫu cố định, đồng hồ cố định)

| ID | Given / When | Then |
|---|---|---|
| ADM-T20 | Chỉ có một admin fixture (người gọi), không có project, job, AI run | 200; `users.total = 1`, `byRole.admin = 1`; mọi số đếm khác bằng 0, tỷ lệ và phân vị `null`, mảng rỗng. Lớp truy vấn cũng được test trực tiếp trên DB hoàn toàn trống |
| ADM-T21 | Bộ dữ liệu mẫu | Mọi số đếm S-USR, S-PRJ, S-JOB-01 khớp từng giá trị |
| ADM-T22 | 3 `SUCCEEDED`, 1 `FAILED_FINAL`, 1 `FAILED_RETRYABLE` | `successRate = 0.75` |
| ADM-T23 | Job `attempt = 1` thiếu `started_at`; job retry (`attempt = 2`, tạo 09:00, claim lại 10:00); job có `completed_at < started_at` | Thời gian chờ chỉ gồm job `attempt = 1` hợp lệ; job retry không vào thời gian chờ nhưng vào thời gian chạy (attempt cuối); mốc âm bị loại; `sampleCount` đúng |
| ADM-T24 | Job `RUNNING` bắt đầu 16 phút trước và 14 phút trước | `stuck = 1` |
| ADM-T25 | AI run có `latency_ms` NULL | Bị loại khỏi p50/p95 và `sampleCount`, vẫn được đếm |
| ADM-T26 | AI run có `config.simulated` = `true`, `false` và thiếu | Vào ba nhóm `simulated`, `real`, `unknown`; run thiếu không bao giờ vào `real` |
| ADM-T31 | AI run `running`, status NULL, capability/provider/model NULL | Không vào mẫu số `failureRate`; được trả ở `running` và `unknownStatus`; nhóm NULL vẫn xuất hiện với giá trị `null` |
| ADM-T27 | Bản ghi ngay trước và ngay tại biên `from`/`to` | Biên dưới tính, biên trên không tính |
| ADM-T28 | Bản ghi lúc 23:30 UTC; job `FAILED_FINAL` tạo hôm trước, hoàn tất hôm nay | Gom vào ngày kế tiếp theo UTC+7; `jobs_failed` tính vào ngày `completed_at`, `jobs_created` vào ngày `created_at` |
| ADM-T29 | `range` hoặc `metric` không hợp lệ | 422 |
| ADM-T30 | User có job trong kỳ và user không có | `activeInRange` chỉ đếm user đầu |

**Quản lý user**

| ID | Given / When | Then |
|---|---|---|
| ADM-T40 | Tìm `q` theo một phần email, không phân biệt hoa thường | Đúng kết quả, `total` đúng |
| ADM-T41 | Lọc `role`, `status`; `pageSize = 101` | Lọc đúng; 422 cho `pageSize` vượt giới hạn |
| ADM-T42 | Chi tiết user không tồn tại | 404 |
| ADM-T43 | Admin khóa user `marketer` | 200, `status = 'disabled'`, một dòng audit; user đó nhận 401 ở request kế tiếp |
| ADM-T44 | Mở khóa | 200; user đăng nhập lại được |
| ADM-T45 | Admin tự khóa | 409 `SELF_MODIFICATION_FORBIDDEN`, không đổi gì, không audit |
| ADM-T46 | Hai admin hoạt động duy nhất đồng thời khóa nhau (xem T58 về cách dựng cạnh tranh) | Không deadlock; đúng một thành công; bên còn lại nhận 401 (đã bị khóa); còn đúng một admin hoạt động |
| ADM-T47 | Khóa user đã `disabled` | 409 `STATUS_UNCHANGED` |
| ADM-T48 | Lý do thiếu, 9 ký tự, 501 ký tự | 422 |

**Đổi quyền**

| ID | Given / When | Then |
|---|---|---|
| ADM-T50 | Admin đổi `marketer → admin` | 200; audit `before {role: marketer}`, `after {role: admin}`, đúng lý do |
| ADM-T51 | Admin A hạ admin B khi còn A | 200 |
| ADM-T52 | Hai admin A và B đồng thời hạ quyền nhau (xem T58) | Không deadlock; đúng một thành công; bên còn lại nhận 403 (đã bị hạ quyền); còn đúng một admin hoạt động |
| ADM-T53 | Admin tự đổi role | 409 `SELF_MODIFICATION_FORBIDDEN` |
| ADM-T54 | Gán `reviewer` hoặc giá trị lạ | 422 |
| ADM-T55 | Đổi sang role hiện tại | 409 `ROLE_UNCHANGED`, không audit |
| ADM-T56 | Ghi audit thất bại (lỗi giả lập) | Role không đổi (rollback) |
| ADM-T57 | Admin có status NULL cùng một admin khác; hạ admin khác | Admin NULL được đếm là hoạt động theo D11 nên thao tác được phép; guard và truy vấn khóa/đếm dùng cùng predicate |
| ADM-T58 | Cạnh tranh xác định bằng **hai connection thật**: connection 1 mở transaction, lấy advisory lock và báo hiệu; connection 2 gửi thao tác và được xác nhận đang chờ lock (qua `pg_locks`); connection 1 commit rồi connection 2 mới chạy tiếp | Kết quả khớp T46/T52, không phụ thuộc thời gian; lặp lại nhiều lần không flaky |
| ADM-T59 | Test tầng use-case với repository giả lập để actor qua kiểm tra lại nhưng không còn admin hoạt động sau thay đổi | `LAST_ADMIN_PROTECTED` (409), không đổi gì (D13) |

**Vận hành và nhật ký**

| ID | Given / When | Then |
|---|---|---|
| ADM-T60 | Lọc job theo `type`, `status`, `userId`, `from`, `to` | Đúng tập kết quả, sắp xếp mới nhất trước |
| ADM-T61 | Response job và AI run | Không có khóa `payload`, `result`, `errorMessage`, `inputSnapshot`, `outputSnapshot`, `costMetadata` |
| ADM-T62 | Nhật ký lọc theo `actorId`, `targetUserId`, `action` | Đúng, mới nhất trước |
| ADM-T63 | `UPDATE`, `DELETE` và `TRUNCATE` trực tiếp trên `admin_audit_log`, chạy bằng vai trò DB mà runtime dùng | Cả ba bị DB từ chối (DB-02); dữ liệu không đổi |
| ADM-T65 | Kiểm tra DB hiện hành sau migration `0006` | Đúng 24 bảng gồm `admin_audit_log`, đúng 7 migration; kiểm tra không chấp nhận bảng hoặc migration khác ngoài bản đã duyệt |
| ADM-T64 | Mỗi thao tác ghi thành công | Đúng một dòng audit; thao tác thất bại thì không có dòng nào |

**FE**

| ID | Given / When | Then |
|---|---|---|
| ADM-T70 | `marketer` mở `/app/admin` | Chuyển về `/app`, không có menu Quản trị |
| ADM-T71 | Hộp thoại đổi quyền | Lý do bắt buộc; nâng lên admin phải gõ lại email đúng mới bật nút xác nhận |
| ADM-T72 | Nút khóa hoặc đổi quyền trên chính mình | Bị vô hiệu kèm giải thích |
| ADM-T73 | API trả 403 khi đang ở trang admin | Làm mới `/me`, chuyển về `/app`, báo mất quyền |
| ADM-T74 | Trạng thái trống, đang tải, lỗi 5xx | Hiển thị đúng, không có số giả |
| ADM-T75 | Màn hình 375px | Bảng cuộn ngang trong khung, không tràn trang |

**Case-ID bổ sung sau review chia task**

| ID | Given / When | Then |
|---|---|---|
| ADM-T86 | Mỗi operation admin đã bàn giao (có trong `DELIVERED`) | Route tồn tại ở app thật và gọi không token trả 401 `UNAUTHORIZED` |
| ADM-T87 | Operation nằm trong `DELIVERED` nhưng route bị bỏ, hoặc `DELIVERED` có operation lạ | Checker giao route thất bại |
| ADM-T88 | `COMPLETE = true` | Cả 10 operation của manifest đều đăng ký; thiếu bất kỳ operation nào thì thất bại |
| ADM-T89 | API trả 401 khi đang thao tác ở trang admin | Đi theo luồng xác thực hiện có về `/auth` (kèm return path), không về `/app`, không báo mất quyền admin |
| ADM-T90 | Route admin đã giao (`DELIVERED`) gọi bằng người dùng đã xác thực không phải admin | 403 `FORBIDDEN` (`details: {}`), handler không chạy; kiểm tra trên app thật qua hook xác thực thật |
| ADM-T91 | Ca âm: route admin không có guard (trả 200, 404, 500 hoặc sai mã lỗi cho người dùng không phải admin) | Checker giao route thất bại |
| ADM-T92 | `GET /admin/users` với từng giá trị `sort` đã đóng băng (`createdAt_desc`, `createdAt_asc`, `email_asc`, `lastActivityAt_desc`), không truyền `sort`, và giá trị lạ | Mặc định `createdAt_desc`; `id` làm tiêu chí phụ tăng dần để phân trang ổn định; `lastActivityAt` NULL xếp cuối; `sort` lạ → 422 `VALIDATION_ERROR`; chứng minh ở cả HTTP lẫn SQL thật |
| ADM-C06 | Kiểm kê operation công khai | 10 operation vào nhóm `adminPlanned` (digest và `operationId` khớp manifest); 21 implemented + 5 contract-only giữ nguyên; tổng bằng toàn bộ operation |
| ADM-C07 | Op admin hoặc `/me` không được ghim, bị đổi digest, mang `x-recut-delivery`, hoặc op ghim bị xóa | Kiểm kê thất bại; op không ghim vẫn bị đòi literal route |
| ADM-C08 | DTO admin qua `validateContract` | Hợp lệ được chấp nhận, sai bị từ chối; tên cũ không đổi; hai tệp schema không trùng tên |
| ADM-C09 | Vòng đời manifest | REVIEW không có `approval`; FROZEN đòi `approval` khớp revision và digest; sửa phần đã ghim sau FROZEN thì thất bại |
| ADM-E05 | Harness E2E admin | Từ chối khi URL DB không phải DB do container harness tạo; provider là `fake` |
| ADM-E06 | Hai danh tính thật qua JWKS cục bộ | `GET /me` trả `admin` và `marketer` đúng danh tính; token sai nhận 401; không dùng dev token một-user |
| ADM-N01 | Áp `0006` lên Neon: xác minh đích | Project, branch, endpoint, database đúng đích đã ghi; không suy từ tên; sai hoặc không xác định thì dừng |
| ADM-N02 | Preflight chỉ đọc | Sáu dòng sổ cái khớp hash/thứ tự; 23 bảng khớp số liệu cơ sở; chưa có `admin_audit_log`, function, trigger; không phiên migrate khác |
| ADM-N03 | Nguồn migration | sha256 `0006` khớp báo cáo DB-01; migration và snapshot cũ không đổi; không thay đổi chưa commit dưới `database/migrations/**` |
| ADM-N04 | Áp dụng | Đúng một migration chờ, một lần, qua cơ chế repo với URL trực tiếp trong môi trường tiến trình; không thử lại mù; chỉ sau xác nhận ghi riêng |
| ADM-N05 | Bảng sau áp | 24 bảng; `admin_audit_log` khớp DDL đã duyệt (cột, kiểu, nullable, PK, 2 FK RESTRICT, CHECK, 2 index) |
| ADM-N06 | Trigger | Function và hai trigger (mức dòng `BEFORE UPDATE OR DELETE`, mức câu lệnh `BEFORE TRUNCATE`) tồn tại và bật; xác minh bằng danh mục, không ghi hay xóa trên shared-dev |
| ADM-N07 | Sổ cái | Bảy dòng; sáu dòng đầu y nguyên; dòng bảy là `0006` với hash của repo |
| ADM-N08 | Không tác dụng phụ | Bảng mới 0 dòng; số dòng bảng nghiệp vụ không đổi; không GRANT PUBLIC; production, `.env` không đổi; không lộ bí mật |
| ADM-N09 | `db:inspect` chỉ đọc | Exit 0 với kiểm kê 24 bảng, đúng đích đã xác minh |
| ADM-N10 | Preflight tương thích dữ liệu | Đã kiểm `job_type` và email theo contract; dòng lạ thì dừng chờ chủ repo, không sửa dữ liệu |
| ADM-N11 | Báo trước cho nhóm | Thông báo được trình ở preflight; xác nhận ghi nêu rõ đã gửi; có thông báo sau khi xong |
| ADM-N12 | Hướng dẫn sau khi pull code | `database/README.md` và `README.md` khớp bảng tổ hợp code và DB; có cảnh báo `db:migrate` trên Neon |

## Out of Scope

Gói cước và thanh toán; token, chi phí AI và quota; thống kê lưu trữ; retry/cancel job của user khác;
quản lý `patterns`; quyền của `reviewer`; xem nội dung project; luồng user tự xin nâng quyền;
lần đăng nhập cuối; Settings của người dùng (spec riêng); mọi thống kê winner, uplift, A/B.

## Allowed Paths

Chỉ `tasks/ADMIN-PLAN-01.md`.

## Protected Paths

Toàn bộ code, contract, DB, test, script và tài liệu khác theo frontmatter. Task này không cấp quyền
triển khai.

## Implementation Requirements

### Delivery plan (20 task nhỏ, mỗi task một owner, chạy tuần tự từng task)

Mỗi task có file riêng `tasks/<ID>.md` ở trạng thái `READY`. Chạy mỗi lần một task, theo thứ tự dưới đây; task chỉ
bắt đầu khi các task phụ thuộc đã đạt [cổng phụ thuộc](#dependency-gate) và người dùng nói rõ "bắt đầu <ID>". Ngôi sao (★) là vùng auth/security hoặc thay đổi bên ngoài khó hoàn tác như ghi vào DB dùng chung (HARD_STOP).
Phạm vi các file task con này là phạm vi tài liệu của chính task GOV này (frontmatter liệt kê chính xác 20 file); nó không mở quyền triển khai sản phẩm.

| # | Task | Loại / owner | Nội dung chính | Case-ID | Phụ thuộc (đã đạt cổng) |
|---|---|---|---|---|---|
| 1 | [ADMIN-CONTRACT-01](ADMIN-CONTRACT-01.md) ★ | CONTRACT | 10 operation, `contracts/schemas/admin.json`, validator runtime, manifest `admin-contract-v1` qua M1 `REVIEW` rồi M2 `FROZEN`, mã lỗi, sinh type, kiểm kê operation | ADM-C01–C09 | Spec duyệt |
| 2 | [ADMIN-BE-01](ADMIN-BE-01.md) | BE | Căn `tests/backend-swagger.test.ts`; tạo `tests/admin-route-delivery.test.ts` (danh sách giao route) | T66, T86–T88 | CONTRACT-01 |
| 3 | [ADMIN-CONTRACT-02](ADMIN-CONTRACT-02.md) | CONTRACT | Logical schema `admin_audit_log` (`.sql`, `.dbml`) | ADM-C10–C13 | không |
| 4 | [ADMIN-DB-01](ADMIN-DB-01.md) | BE (DB) | Migration `0006`, Drizzle, trigger chỉ-thêm-dòng, kiểm kê 24 bảng / 7 migration | T63, T65, D01–D04 | CONTRACT-02, BE-01 |
| 5 | [ADMIN-BE-02](ADMIN-BE-02.md) ★ | BE | `role` trong context, `GET /me`, guard admin, khung `registerAdminRoutes` | T01–T08, T76, T86 | BE-01 |
| 6 | [ADMIN-BE-03](ADMIN-BE-03.md) | BE | Audit repository, advisory lock chung, `GET /admin/audit-log`; siết ratchet giao route: route admin đã giao phải trả 403 cho người dùng không phải admin | T62, T67, T68, T77, T86, T90, T91 | DB-01, BE-02 |
| 7 | [ADMIN-BE-04](ADMIN-BE-04.md) | BE | Danh sách và chi tiết user (bốn kiểu `sort` đã đóng băng, mặc định `createdAt_desc`) | T40–T42, T69, T78, T86, T92 | BE-02 |
| 8 | [ADMIN-BE-05](ADMIN-BE-05.md) ★ | BE | Khóa/mở khóa và đổi role (lock, đọc lại actor, audit) | T43–T48, T50–T59, T64, T86 | BE-03, BE-04 |
| 9 | [ADMIN-BE-06](ADMIN-BE-06.md) ★ | BE | CLI `grant-first-admin` | T09–T15 | BE-03 |
| 10 | [ADMIN-BE-07](ADMIN-BE-07.md) | BE | Truy vấn user/project và endpoint `timeseries`; chưa mở overview | T20, T21, T27–T30, T86 | BE-02 |
| 11 | [ADMIN-BE-08](ADMIN-BE-08.md) | BE | Truy vấn thống kê job, kiểm thử độc lập; không đăng ký route | T21–T24 | BE-07 |
| 12 | [ADMIN-BE-09](ADMIN-BE-09.md) | BE | Truy vấn AI run, lắp ghép và đăng ký overview hoàn chỉnh từ bốn nhóm thật | T20, T21, T25, T26, T29, T31, T86 | BE-07, BE-08 |
| 13 | [ADMIN-BE-10](ADMIN-BE-10.md) | BE | Danh sách job và AI run; đóng danh sách giao route (`COMPLETE = true`) | T60, T61, T79, T88 | BE-02, BE-09 |
| 14 | [ADMIN-FE-01](ADMIN-FE-01.md) | FE | Client, `useMe`, route guard, menu, khung trang | T70, T73, T74, T80 | CONTRACT-01 |
| 15 | [ADMIN-FE-02](ADMIN-FE-02.md) | FE | Trang Tổng quan | T74, T75, T81 | FE-01 |
| 16 | [ADMIN-FE-03](ADMIN-FE-03.md) | FE | Danh sách và chi tiết user (chỉ đọc) | T74, T75, T82, T83 | FE-01 |
| 17 | [ADMIN-FE-04](ADMIN-FE-04.md) ★ | FE | Hộp thoại khóa/mở khóa và đổi role; 403 về `/app`, 401 về `/auth` | T71–T73, T84, T89 | FE-03 |
| 18 | [ADMIN-FE-05](ADMIN-FE-05.md) | FE | Trang Jobs, AI runs, Nhật ký (điền lịch sử vào chi tiết user) | T74, T75, T85 | FE-01, FE-03 |
| 19 | [ADMIN-INT-01](ADMIN-INT-01.md) ★ | INTEGRATION | E2E với harness riêng: DB do test sở hữu, hai danh tính thật, provider fake | E01–E06 | BE-05, BE-06, BE-09, BE-10, FE-02, FE-04, FE-05 |
| 20 | [ADMIN-DB-APPLY-01](ADMIN-DB-APPLY-01.md) ★ | INTEGRATION (ghi bên ngoài) | Áp migration `0006` lên Neon shared-dev sau khi xong phần admin: preflight chỉ đọc, xác nhận ghi riêng, áp một lần, xác minh danh mục chỉ đọc | ADM-N01–N12 | DB-01 (chủ repo bỏ điều kiện INT-01 ngày 2026-10-31) |

Ghi chú về thứ tự:

- BE-01 chạy ngay sau CONTRACT-01 và trước DB-01 để `npm test` không đỏ vì số operation khi các task sau chạy.
- Task FE kiểm thử bằng mock transport sau khi contract `FROZEN`; không buộc chờ BE cho tới ADMIN-INT-01 (lần tích hợp thật đầu tiên).
- Không bao giờ hai task cùng ghi một tập file. Không dùng worktree hay bản sao nguồn lồng trong ReCut (AGENTS cấm); chạy tuần tự trên cùng một checkout.
- Case-ID mới ngoài bảng Test Contract gốc (T66–T69, T76–T92, ADM-D01–D04, ADM-E01–E06, ADM-C01–C13, ADM-N01–N12) được định nghĩa trong
  chính file task tương ứng và tóm tắt ở mục "Case-ID bổ sung" của Test Contract; mỗi file ánh xạ Case-ID sang file test cụ thể.
- Phát hiện khi chia task: `tests/backend-swagger.test.ts` (BE) và `tests/governance/api-contracts.test.mjs` (GOV) ghim số operation công khai
  (26) và kiểm kê route; thêm 10 operation làm chúng lỗi, nên cần CONTRACT-01 mở rộng kiểm kê và BE-01 căn test BE.
- Overview (`GET /admin/stats/overview`) chỉ được đăng ký ở BE-09 khi đủ bốn nhóm số liệu thật; không bao giờ trả khung rỗng khi DB có dữ liệu (BE-07 và BE-08 chỉ giao truy vấn và endpoint timeseries).

Phân quyền thuộc vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): các task đánh ★ cần người dùng xác nhận rõ ràng trước khi chạy.

<a id="dependency-gate"></a>

#### Cổng phụ thuộc và đóng hạn

Vì sao không dùng `DONE`: `scripts/check-docs.mjs` chỉ nhận trạng thái kết thúc `DONE` cho ID đã được GOV rà lifecycle (`reviewedDoneTasks`, `reviewedClosures`);
mọi ID mới ở `DONE` bị báo "Additional task requires lifecycle review". Do đó `DONE` không là điều kiện phụ thuộc, và không đánh dấu `DONE` giả để qua phụ thuộc.
Cơ chế đã chọn: bàn giao dựa trên deliverable đã kiểm chứng và được người dùng chấp nhận; đóng hành chính xử lý riêng.

1. **Task CONTRACT** (CONTRACT-01, CONTRACT-02): đạt cổng khi kết thúc ở `FROZEN` (trạng thái hợp lệ của task CONTRACT) và task tiêu thụ trích đúng `revision` và digest trong báo cáo cuối.
   Với CONTRACT-01, M1 (`REVIEW`) chưa đủ; chỉ M2 sau khi người dùng duyệt đúng revision và digest.
2. **Task BE, FE, INT**: đạt cổng khi (a) báo cáo cuối nêu mọi tiêu chí chấp nhận đã đạt, kèm exit code thật của từng lệnh validation và các lỗi nền tách riêng; (b) người dùng nói rõ "chấp nhận <ID>"
   kèm commit; (c) task ghi một dòng `ACCEPTED <ngày> <commit>` vào Active teamwork summary của chính nó. File task giữ trạng thái `ACTIVE`, không đổi thành `DONE`.
3. `PARTIAL` hoặc `BLOCKED` không đạt cổng.
4. **Đóng hành chính (ngoài 20 task)**: sau ADMIN-INT-01, một task GOV riêng (đề xuất `ADMIN-GOV-CLOSE-01`, GOVERNANCE_POLICY, **chưa tạo**, cần người dùng duyệt) rà lifecycle để đưa các ID vào
   danh sách đã rà hoặc lưu giữ theo [chính sách lưu giữ](README.md#retention-and-lifecycle-cleanup-policy). Việc này không chặn bất kỳ task nào trong kế hoạch.
5. **`docs/report/current-state.md`**: mọi task admin bảo vệ `docs/**`, và chỉ thêm `allowed_paths` cho tệp này trong khi giữ `protected_paths: docs/**` thì vô tác dụng (protected thắng), nên không làm vậy.
   Marker xung đột merge đã có trong HEAD (docs:check không phát hiện) cần một task riêng sửa trước (đề xuất `DOC-CURRENT-STATE-REPAIR-01`, **chưa tạo**). Sau đó `ADMIN-GOV-CLOSE-01` cập nhật các mốc triển khai
   từ danh sách "sự kiện cần ghi" mà báo cáo cuối của từng task đã nêu (`CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01`). Đây là mặc định cần người dùng xác nhận; có thể giao cho người khác.

<a id="route-delivery"></a>

#### Giao route: khi nào route admin bắt buộc có ở runtime

- Lúc thiết kế, 10 operation được manifest `admin-contract-v1` ghim (nhóm `adminPlanned`) và được miễn duy nhất việc đếm literal route trong `fastify-app.ts`; chúng **không** mang `x-recut-delivery` và không có miễn trừ nào khỏi kiểm tra route runtime.
- Bắt buộc có route từ thay đổi của task giao nó, ghi trong `DELIVERED` của `tests/admin-route-delivery.test.ts` (BE-01 tạo; BE sở hữu): BE-02 (`GET /me`), BE-03 (`audit-log`), BE-04 (`users`, `users/{userId}`),
  BE-05 (hai `PATCH`), BE-07 (`timeseries`), BE-09 (`overview`), BE-10 (`jobs`, `ai-runs`). Mỗi phần tử phải tồn tại ở app thật và trả 401 khi không token (ADM-T86); bỏ route đã bàn giao làm test thất bại (ADM-T87).
- Từ BE-03, mỗi route đã giao dưới `/api/v1/admin/` còn phải trả 403 `FORBIDDEN` cho người dùng đã xác thực nhưng không phải admin, và handler không chạy (ADM-T90; ca âm ADM-T91). Lý do: guard của BE-02 chỉ bao các route đăng ký qua `registerAdminRoutes`,
  nên một route đăng ký thẳng trên app gốc sẽ không có guard mà ratchet cũ (chỉ kiểm tra tồn tại và 401) vẫn xanh. BE-03 sở hữu việc siết checker; BE-04…BE-10 hưởng tự động vì dùng chung `checkRouteDelivery`. `GET /me` không thuộc phạm vi này.
- BE-10 đặt `COMPLETE = true`: từ đó test khẳng định cả 10 operation của manifest (không còn danh sách để thu hẹp); thiếu bất kỳ operation nào thì thất bại (ADM-T88). Lật cờ về `false` hiện diện trong diff để rà soát.
- Governance (CONTRACT-01) chỉ ghim phân loại, digest và `routeEnforcement` của manifest (ADM-C06, C07); không đọc nội dung test BE.

## Stop Conditions

Dừng và hỏi nếu: cần sửa contract đã đóng băng ngoài task CONTRACT; cần chạy migration hoặc test
ghi dữ liệu trên DB shared-dev; phát hiện yêu cầu chạm quyền đọc nội dung project của user khác;
hoặc phạm vi khác với các quyết định D1–D10.

## Validation Commands

```bash
npm run docs:check
npm run task:check -- --task ADMIN-PLAN-01
git diff --check
```

Task chỉ ghi tài liệu, không có test hành vi (N/A: không có code sản phẩm).

## Acceptance Criteria

- Spec có đủ: chức năng, định nghĩa thống kê, API kèm mã lỗi, Test Contract có Case-ID, thay đổi DB,
  phạm vi ngoài, kế hoạch giao task.
- Mọi sự thật về source được ghi kèm nguồn; mọi đề xuất được ghi PROPOSED.
- `docs:check`, `task:check` và `git diff --check` PASS.
- Người dùng duyệt spec. Chưa duyệt thì task giữ `ACTIVE`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report).

## Active teamwork summary

- 2026-10-27: spec viết lần đầu từ trao đổi trong chat; chờ người dùng duyệt. Không sửa code,
  contract, DB hay `docs/report/current-state.md`.
- 2026-10-27, bản sửa 1 sau review chỉ đọc: tuần tự hóa bằng advisory lock chung và kiểm tra lại actor
  (D12, thay cách khóa chéo dễ deadlock); predicate admin hoạt động thống nhất (D11); DB-02 bắt buộc
  bảo vệ ở DB kèm TRUNCATE, bỏ phương án chỉ ở ứng dụng; CLI chỉ cấp khi chưa có admin hoạt động
  (F-AUTH-03, T09–T15); thời gian chờ chỉ tính `attempt = 1`, thời gian chạy là attempt cuối, kèm
  `sampleCount` (A14); ba nhóm provenance `simulated/real/unknown` và mẫu số `failureRate` loại
  `running` (A8); phạm vi DB chia lại giữa CONTRACT và DB, cập nhật kiểm tra 23 → 24 bảng (A15);
  chỉnh A10, A13, đường dẫn module, T20, `jobs_failed` theo `completed_at`. Một phát hiện thêm khi
  đối chiếu: không code nào ghi `projects.status = 'SCRIPT_CONFIRMED'` (A13). Ngoài phạm vi: `docs/report/current-state.md`
  đang có marker xung đột merge trong HEAD, cần task riêng.
- 2026-10-27, chia task: mục Delivery plan thay bằng 19 task nhỏ (CONTRACT-01/02, DB-01, BE-01…10, FE-01…05, INT-01),
  mỗi task có file `READY` riêng; chỉ đổi cách chia việc, không đổi ngữ nghĩa của spec (D1–D13, chức năng, API, test, DB).
- 2026-10-27, sửa theo review chia task (8 điểm): (1) CONTRACT-01 tách hai mốc `REVIEW` / `FROZEN`, task tiêu thụ yêu cầu `FROZEN` đúng revision và digest; (2) thay điều kiện `DONE` bằng cổng phụ thuộc
  `FROZEN`/`ACCEPTED` và giao đóng hành chính cho task GOV riêng chưa tạo; (3) BE-07 không mở overview, BE-08 chỉ truy vấn, BE-09 lắp ghép và đăng ký overview; (4) thêm `contracts/schemas/admin.json`,
  validator runtime (ADM-C08) và vòng đời giao route (`tests/admin-route-delivery.test.ts`, ADM-T86–T88, C06–C07, C09); (5) INT-01 có harness riêng (DB sở hữu, hai danh tính thật, provider fake, seed, teardown,
  build trước Playwright, spec `.e2e.ts` để runner mặc định không gom); (6) thêm phụ thuộc INT→FE-02 và FE-05→FE-03, tách 401 khỏi 403 ở FE-04 (ADM-T89), đưa BE-01 ngay sau CONTRACT-01 trước DB-01;
  (7) current-state: giao `DOC-CURRENT-STATE-REPAIR-01` (sửa marker) rồi `ADMIN-GOV-CLOSE-01` (cập nhật mốc), đều chưa tạo; (8) frontmatter của task này liệt kê chính xác 19 file task con.
  Ngữ nghĩa spec (D1–D13, chức năng, API, test, DB) không đổi.
- 2026-10-28, theo yêu cầu của chủ repo: thêm task thứ 20 `ADMIN-DB-APPLY-01` (áp migration `0006` lên Neon shared-dev sau khi xong phần admin, phụ thuộc DB-01 và INT-01, Case-ID ADM-N01–N09). Lệnh "bắt đầu" chỉ cấp preflight chỉ đọc;
  quyền ghi cần xác nhận riêng. DB-01 và các task BE vẫn chỉ dùng Testcontainers và không chạm Neon. Nên chạy trước `ADMIN-GOV-CLOSE-01` (chưa tạo). Frontmatter task này liệt kê chính xác 20 file task con; ngữ nghĩa spec không đổi.
- 2026-10-28, theo yêu cầu của chủ repo sau khi chấp nhận ADMIN-BE-02: thêm ADM-T90 và T91 (siết ratchet giao route: route admin đã giao phải trả 403 `FORBIDDEN` cho người dùng đã xác thực không phải admin, ca âm cho route thiếu guard) vào ADMIN-BE-03,
  vì guard của BE-02 chỉ bao route đăng ký qua `registerAdminRoutes`. Chỉ siết kiểm thử; không đổi ngữ nghĩa D1–D13, contract hay DB.
- 2026-10-28, theo yêu cầu của chủ repo sau khi chấp nhận ADMIN-BE-04: đồng bộ ADM-T92 (bốn kiểu `sort` của `GET /admin/users`, mặc định `createdAt_desc`, `id` phụ, NULL cuối, `sort` lạ → 422) vào bảng Case-ID bổ sung, danh sách Case-ID mới và hàng BE-04. T92 đã được thêm vào task record của BE-04 và chứng minh ở HTTP lẫn SQL; sort đã được duyệt ngày 2026-10-27 và nằm trong manifest `admin-contract-v1` (`postSpecOwnerDecisions.userSort`). Chỉ đồng bộ tài liệu; không đổi ngữ nghĩa D1–D13, contract hay DB.
- 2026-10-30, theo yêu cầu của chủ repo sau khi chấp nhận ADMIN-BE-06: D12 ghi rõ transaction của lock chung luôn mở ở `READ COMMITTED` tường minh. Giả định này trước đó chưa được ghi và chưa được ép: dưới mặc định phiên `REPEATABLE READ`, hai CLI đồng thời đã tạo hai admin hoạt động. Đã sửa trong helper ở commit `967bcb9`. Làm rõ cơ chế của D12, không đổi kết quả nghiệp vụ, contract hay DB.
- 2026-10-31, theo yêu cầu của chủ repo: thêm D14 (`Sidebar` được gọi `/me`, kết quả dùng chung) và mục "Gợi ý cho người làm FE", vì chủ repo chỉ làm BE và phần FE do người khác đảm nhận. Mục gợi ý chỉ tóm tắt hành vi backend đã giao; không đổi D1–D13, contract hay DB.
- 2026-10-31, theo yêu cầu của chủ repo: thêm ADM-N10–N12 cho ADMIN-DB-APPLY-01 (kiểm tra dữ liệu ở preflight, báo trước cho nhóm, hướng dẫn sau khi pull code). Không đổi D1–D14, contract hay DB.
