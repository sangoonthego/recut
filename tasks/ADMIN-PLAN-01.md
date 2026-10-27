---
task_id: ADMIN-PLAN-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Admin P0 specification (functions, statistics, API, tests, DB changes)
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-PLAN-01.md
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
| D12 | Mọi thao tác ghi quản trị (đổi role, đổi status, CLI) được tuần tự hóa bằng một advisory lock giao dịch chung, lấy trước mọi khóa dòng user. Actor được đọc lại trong transaction sau khi giữ lock |
| D13 | `LAST_ADMIN_PROTECTED` là kiểm tra bất biến phòng thủ: khi actor đã được kiểm tra lại là admin hoạt động và không được tự thao tác, ít nhất actor còn lại nên API không đạt được lỗi này; test ở tầng use-case. Có thể bỏ mã lỗi này nếu người duyệt không muốn giữ |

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

### Delivery plan (mỗi bước là một task riêng, cần duyệt riêng)

| Thứ tự | Task đề xuất | Loại | Nội dung | Phụ thuộc |
|---|---|---|---|---|
| 1 | ADMIN-CONTRACT-01 | CONTRACT | Kế nhiệm auth v2: phân quyền theo role, 403 và các mã 409; thêm `/me` và 9 endpoint admin vào `public.json`, schema dữ liệu; **logical schema `database/schema/recut-db-v1.sql` và `.dbml` thêm `admin_audit_log`** (A15); `contracts:generate` | Spec được duyệt |
| 2 | ADMIN-DB-01 | BE (DB authority) | Migration `0006` (DB-01, DB-02 gồm trigger UPDATE/DELETE/TRUNCATE); journal `meta/`; Drizzle schema trong `server/src/shared/database/`; cập nhật `scripts/db/inspect.ts` và `tests/database/foundation.test.ts` (24 bảng, 7 migration); test DB cô lập T63, T65 | 1 (logical schema đã duyệt) |
| 3 | ADMIN-BE-01 | BE | Module `server/src/modules/admin/` theo layout domain / application / adapters; giữ `role` trong request context; guard; truy vấn thống kê; quản lý user; advisory lock và kiểm tra lại actor; audit; CLI `grant-first-admin`; Test Contract ADM-T01–T59, T60–T65 | 1, 2 |
| 4 | ADMIN-FE-01 | FE | `src/features/admin/` (api, model, pages, queries); route guard; các trang Tổng quan, Người dùng, Chi tiết, Jobs, AI runs, Nhật ký; ADM-T70–T75 | 1, 3 |

Phân quyền thuộc vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): task 1 và 3 cần
duyệt rõ ràng của con người trước khi chạy.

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
