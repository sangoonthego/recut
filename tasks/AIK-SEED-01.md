---
task_id: AIK-SEED-01
task_type: INTEGRATION
owner: SHARED
feature: Seed sample test data into Neon shared-dev through approved application paths (first admin, sample users, seed projects and jobs, fake AI key history) for manual testing of admin and AI key features
status: ACTIVE
allowed_paths:
  - tasks/AIK-SEED-01.md
  - database/README.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/schema/**
  - database/migrations/**
  - tests/**
  - scripts/**
  - docs/**
  - .agents/**
  - .github/**
  - AGENTS.md
  - CLAUDE.md
  - README.md
  - package.json
  - package-lock.json
  - compose.yaml
  - drizzle.config.ts
  - tsconfig*.json
  - .gitignore
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-DB-APPLY-01.md
  - tasks/ADMIN-DB-APPLY-01.md
  - tasks/AIK-BE-03.md
  - database/README.md
  - server/src/app/composition/backend.ts
  - server/src/modules/admin/adapters/inbound/cli/grant-first-admin.ts
  - server/src/modules/admin/application/use-cases/change-user.ts
  - server/src/modules/foundation/adapters/outbound/persistence/postgres-repository.ts
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/ai-provider-keys-v1.json
---
# AIK-SEED-01 — Dữ liệu mẫu trên Neon shared-dev để test tay

## Objective

Thêm một bộ dữ liệu mẫu nhỏ vào Neon **shared-dev**, để chủ repo test tay qua Swagger: 4 route key AI admin, các trang admin
(users, jobs, stats, audit) và luồng job AI theo key. Mọi dữ liệu đi qua **đường ghi của ứng dụng** (CLI `grant-first-admin`,
repository và service của backend), **không** dùng SQL ghi trực tiếp.

| # | Dữ liệu | Cách ghi |
|---|---|---|
| S1 | Dev owner `00000000-0000-4000-8000-000000000001` thành admin | CLI `grant-first-admin --id …` có sẵn |
| S2 | 3 user mẫu, `id` là UUID cố định, email `seed-aik-marketer-1`, `seed-aik-marketer-2`, `seed-aik-disabled-1` `@placeholder.recut.invalid` (xem S2 ở Scope B) | `PostgresFoundationRepository.findOrProvisionUser` |
| S3 | Tắt 1 user (`disabled`); **không** đổi role (xem E4) | `ChangeUserStatus` (ghi `admin_audit_log` thật) |
| S4 | 2 project `[SEED] …` kèm product, thuộc dev owner | `ProductProfileApplicationService` |
| S5 | 1 job Product Profile `SUCCEEDED` ở chế độ `fake` (`simulated: true`) | service + `processNext()` |
| S6 | 1 job Product Profile `FAILED_RETRYABLE` với `AI_PROVIDER_NOT_CONFIGURED` (chế độ `qwen`, kho key bật, không có key) | service + `processNext()` |
| S7 | Lịch sử key giả cho `openai`: đặt key A, đổi sang key B, xóa → 3 event, **không còn key nào hoạt động** | `AiProviderAdminService` với `verify: false` |

## Context

- **Ủy quyền:** chủ repo chọn trong chat ngày 2026-11-18: ghi thẳng shared-dev (thay vì branch riêng hay Docker local), phạm vi
  gồm route key AI admin, luồng job AI theo key, trang admin khác; key giả với `verify=false`. Đây là **ngoại lệ có chủ đích**
  với quy tắc trong `database/README.md` ("never run … mutation-capable checks on shared-dev"); ngoại lệ chỉ áp cho đúng
  S1–S7 của task này.
- **Đích:** project `tiny-pond-22967474`, branch `shared-dev` (`br-sweet-boat-b3p9u3p9`), endpoint `ep-noisy-snow-b36io6e9`,
  database `neondb`. Xác minh có thẩm quyền ở [AIK-DB-APPLY-01](AIK-DB-APPLY-01.md) qua `neon.branch_id`.
- **Trạng thái lúc xác minh 2026-11-18:** `users=1`, `projects=2`, `products=2`, `jobs=2`, `ai_runs=2`, `admin_audit_log=0`, ba
  bảng AIK rỗng. Chưa có admin.
- **Dữ liệu không xóa được:** `admin_audit_log` và `ai_provider_credential_events` chỉ cho thêm dòng (trigger), và user đã có dòng
  audit không xóa được (FK `RESTRICT`). Vì vậy S1, S2, S3, S7 nằm **vĩnh viễn** trên shared-dev. Chủ repo đã được báo điều này
  trước khi chọn.
- **Không còn key giả hoạt động sau S7:** key DB thắng key `.env`; nếu còn key giả, thành viên bật `RECUT_CREDENTIAL_KEY` sẽ bị
  job fail 401.
- **Khoá chính:** chủ repo tự đặt `RECUT_CREDENTIAL_KEY` trong `.env` trước bước ghi. Agent không đọc, không in, không tạo khoá.
- **Start gate:**
  - `tasks/AIK-GOV-CLOSE-01.md` có dòng `ACCEPTED 2026-11-18 3c93c50`.
  - `git status --short` rỗng.
  - Người dùng nói rõ "bắt đầu AIK-SEED-01". Lệnh này chỉ cấp quyền **preflight chỉ đọc**; ghi cần xác nhận riêng
    (Implementation Requirements, bước 3).

## Audit Before Change

Đã kiểm khi viết task (2026-11-18, HEAD `8d2d805`); agent phải kiểm lại.

| # | Sự thật | Nguồn |
|---|---|---|
| E1 | Auth chế độ dev chỉ có **một** token, ánh xạ tới owner `00000000-0000-4000-8000-000000000001`; bootstrap tạo user này với email `local-developer@recut.invalid` nếu chưa có | `infrastructure/config/runtime.ts:17–22`, `app/bootstrap/start-backend.ts:61–62,144–149` |
| E2 | `findOrProvisionUser({ subject, issuerEmail })` dùng `subject` làm `users.id` (kiểu `uuid`, nên `subject` **phải** là UUID) và `issuerEmail` làm email (mặc định `<subject>@placeholder.recut.invalid`); tạo user role `marketer`, status `active`; gọi lại với cùng subject trả user cũ (user `disabled` thì ném 401) | `modules/foundation/adapters/outbound/persistence/postgres-repository.ts:64–80` |
| E3 | CLI `grant-first-admin` **không** tự nạp `.env`; nhận `--id <uuid>` hoặc `--email`; in id user khi thành công; từ chối nếu đã có admin hoạt động | `modules/admin/adapters/inbound/cli/grant-first-admin.ts` |
| E4 | `ChangeUserRole` / `ChangeUserStatus.execute({ actorId, targetUserId, requestId, value, reason })` chạy trong khóa governance, ghi `admin_audit_log`; `reason` 10–500 ký tự. `ChangeUserRole` và contract `RoleChange` chỉ nhận `marketer \| admin`: **không** có đường ứng dụng nào đặt `reviewer`, nên task không đổi role và **cấm** ép kiểu ở runtime | `modules/admin/application/use-cases/change-user.ts`, `ports/user-writer.ts`, `contracts/schemas/admin.json` `RoleChange`, migration `0006` |
| E5 | `composeBackend(database, foundation, env, options)` nhận `env` truyền vào; `options.aiProviders.fetch` thay `fetch` của mọi client AI và probe; `services.aiProviders` có `setKey`, `removeKey`, `list` | `app/composition/backend.ts` |
| E6 | `processNext()` nhận job `QUEUED` **cũ nhất** cùng loại trên toàn DB, không lọc theo owner | `workflows/generate-product-profile/service.ts`, repository |
| E7 | Backend `main.ts` / `dev:server` tạo dev owner và chạy recovery cho mọi job; **không** dùng trong task này | `database/README.md`, `app/bootstrap/start-backend.ts` |

Việc agent phải làm trước bất kỳ thao tác ghi nào:

1. Dirty baseline (`git status --short` rỗng), SHA-256 `database/README.md`.
2. Kiểm lại E1–E7 bằng đọc mã.
3. **Preflight chỉ đọc** bằng script ngoài repo theo mẫu AIK-DB-APPLY-01 (chặn host `ep-noisy-snow-b36io6e9…neon.tech`,
   `default_transaction_read_only=on`, `BEGIN READ ONLY … ROLLBACK`, chỉ in số đếm, id, trạng thái; không in email ngoài hai
   email cố định `local-developer@recut.invalid` và `…@placeholder.recut.invalid` của chính task):
   - `neon.branch_id` phải là `br-sweet-boat-b3p9u3p9`.
   - Số dòng từng bảng nghiệp vụ.
   - User `00000000-0000-4000-8000-000000000001` có tồn tại không, role và status; số user có role `admin` và status khác `disabled`.
   - Số job theo `job_type` và `status`; **số job `QUEUED` hoặc `RUNNING`** (bất kỳ ai).
   - User `seed-aik-*` và project tên bắt đầu `[SEED]` đã có chưa (để biết đây là lần chạy lại).
   - Số phiên khác và khóa advisory.
4. Kiểm `.env` **mà không đọc giá trị**: chỉ xác nhận biến `RECUT_CREDENTIAL_KEY` có mặt bằng cách gọi
   `loadCredentialMasterKey(process.env.RECUT_CREDENTIAL_KEY)` trong script và in `present` / `absent` / `invalid`.

## Scope

### A. Preflight (chỉ đọc) và dừng

Kết thúc bằng bản tóm tắt trình chủ repo: kết quả preflight; danh sách chính xác S1–S7 sẽ làm (bỏ mục nào đã có); bản thông báo
nhóm **phần 1** soạn sẵn (thời điểm, dữ liệu sẽ thêm, dữ liệu vĩnh viễn, yêu cầu không chạy job hay `dev:server` trên shared-dev
trong lúc seed). Agent **không** tự gửi. Dừng chờ xác nhận ghi.

### B. Ghi (chỉ sau xác nhận riêng)

Mọi script đặt ngoài repo, chạy từ gốc repo bằng `node --env-file-if-exists=.env --import tsx <script>`, có chặn host như preflight.

1. **S1 — admin:** nếu dev owner chưa là admin và chưa có admin hoạt động nào khác, chạy
   `node --env-file-if-exists=.env --import tsx server/src/modules/admin/adapters/inbound/cli/grant-first-admin.ts --id 00000000-0000-4000-8000-000000000001`
   đúng **một** lần, sau khi script chặn host xác nhận đích. Đã có admin khác → bỏ S1, báo lại, không đổi gì.
2. **Script seed** (một file, mọi bước kiểm trạng thái trước khi ghi để **chạy lại là không làm gì**):
   - Dựng `database` bằng `databaseConfig` + `createDatabaseContext`, `foundation` bằng `createFoundationRepository`.
   - Gọi `composeBackend(database, foundation, env, { aiProviders: { fetch: noNetwork } })` với `env` **tự dựng**, không truyền
     `process.env`: chỉ gồm `RECUT_CREDENTIAL_KEY` lấy từ tiến trình, chế độ provider cần cho từng bước, và **không** có biến
     `*_API_KEY` nào. `noNetwork` ném lỗi ngay nếu bị gọi; bị gọi là HARD_STOP.
   - **S2:** `findOrProvisionUser({ subject, issuerEmail })` cho 3 user, UUID cố định để chạy lại vẫn idempotent:
     - `00000000-0000-4000-8000-00000a1c5e01` / `seed-aik-marketer-1@placeholder.recut.invalid`
     - `00000000-0000-4000-8000-00000a1c5e02` / `seed-aik-marketer-2@placeholder.recut.invalid`
     - `00000000-0000-4000-8000-00000a1c5e03` / `seed-aik-disabled-1@placeholder.recut.invalid`

     Kiểm tồn tại bằng truy vấn chỉ đọc theo `id` trước khi gọi (user đã `disabled` thì `findOrProvisionUser` ném 401, nên bỏ qua).
   - **S3:** với actor là dev owner (admin), `ChangeUserStatus` đưa `...5e03` sang `disabled`,
     `reason` = `AIK-SEED-01 sample data for manual admin testing`. Bỏ qua nếu đã `disabled`. **Không** gọi `ChangeUserRole`.
   - **S4:** 2 project tên `[SEED] Serum demo` và `[SEED] Sunscreen demo` (idempotency key `aik-seed-project-1`, `-2`), mỗi
     project một product hợp lệ theo contract (dữ liệu lấy từ fixture trong `tests/`, chép sang, không import file test).
   - **S5 / S6:** ngay trước mỗi `processNext()`, đọc lại số job `QUEUED` của `PRODUCT_PROFILE`; phải đúng bằng 1 và là job vừa tạo,
     nếu không thì **dừng** (không xử lý job của người khác).
     - S5: composition với `RECUT_AI_PROVIDER=fake`, `startGeneration` cho project 1 (idempotency `aik-seed-job-fake`), `processNext()`
       → `SUCCEEDED`, provenance `simulated: true`.
     - S6: composition với `RECUT_AI_PROVIDER=qwen`, kho key bật, không có key `xkiro` ở DB lẫn env, `startGeneration` cho project 2
       (idempotency `aik-seed-job-nokey`), `processNext()` → `FAILED_RETRYABLE`, `AI_PROVIDER_NOT_CONFIGURED`, không có `ai_run`.
   - **S7:** `services.aiProviders.setKey(adminId, 'openai', { apiKey: <giả A>, verify: false, reason })`, rồi key giả B, rồi
     `removeKey`. Key giả sinh ngẫu nhiên dạng `sk-seed-<hex>`, **không** in. Bỏ qua S7 nếu đã có event với `reason` của task.
     Cuối bước: `ai_provider_credentials` **không** có dòng nào.
   - Không bao giờ gọi dispatcher, `recoverInterruptedJobs`, `dev:server` hay route HTTP thật.
3. Lỗi giữa chừng: dừng, đọc trạng thái chỉ đọc, báo chính xác; **không** thử lại mù, không sửa dữ liệu bằng SQL.

### C. Xác minh (chỉ đọc) và ghi nhận

1. So số dòng trước/sau: chỉ tăng đúng các bảng và đúng số dòng của S1–S7; mọi dòng có sẵn không đổi (đếm và `max(updated_at)`
   của bảng không thuộc seed).
2. `npm run db:inspect` exit 0, 27 bảng.
3. Route admin chạy được: dựng `buildFastifyApp` trên composition chỉ đọc (phiên `read_only`, không worker), `inject` với token dev
   tới `GET /api/v1/admin/users`, `/admin/jobs`, `/admin/ai-runs`, `/admin/audit-log`, `/admin/ai-providers`,
   `/admin/stats/overview` (`/admin/stats/timeseries` với tham số hợp lệ theo contract);
   mọi response 200 và qua `send` theo contract. Không gọi route ghi.
4. `database/README.md`, đoạn "Neon shared development database": thêm 2–3 câu: shared-dev có dữ liệu mẫu từ AIK-SEED-01 (ngày),
   nhận diện bằng tên `[SEED]` và email `seed-aik-*@placeholder.recut.invalid`; dev owner là admin; các dòng audit và event là vĩnh
   viễn. Sửa câu "No business data was seeded" cho đúng. Không sửa phần khác.
5. Soạn thông báo nhóm **phần 2** (đã xong, cách nhận diện dữ liệu mẫu, admin là dev owner, nhắc không chạy `dev:server` khi người
   khác có job đang chờ).

## Test Contract

Task dữ liệu hạ tầng, không đổi hành vi: không có test sản phẩm mới. Bằng chứng là kết quả truy vấn chỉ đọc trước/sau.

| Case-ID | Kiểm tra | Bằng chứng |
|---|---|---|
| AIK-S01 | Đích là `br-sweet-boat-b3p9u3p9`, xác minh trước preflight và ngay trước bước ghi | `neon.branch_id` |
| AIK-S02 | Preflight trước mọi ghi; không có job `QUEUED`/`RUNNING` của người khác; xác nhận ghi riêng của chủ repo có trong summary | Báo cáo preflight, câu xác nhận |
| AIK-S03 | Dev owner là admin; đúng một dòng audit cho S1 (nếu S1 chạy) | Truy vấn chỉ đọc |
| AIK-S04 | 3 user `seed-aik-*` đúng UUID: 2 `marketer`/`active`, 1 `marketer`/`disabled`; đúng 1 dòng audit `user.status_changed` cho S3 với đúng `reason`; không có dòng `user.role_changed` | Truy vấn chỉ đọc |
| AIK-S05 | 2 project `[SEED]` kèm product, thuộc dev owner | Truy vấn chỉ đọc |
| AIK-S06 | Job S5 `SUCCEEDED`, `simulated: true`; job S6 `FAILED_RETRYABLE` với `AI_PROVIDER_NOT_CONFIGURED`, không có `ai_run`; không job nào khác đổi trạng thái | So trước/sau |
| AIK-S07 | 3 event `openai` (`key.set`, `key.set`, `key.removed`), `verified=false`; `ai_provider_credentials` rỗng; không event nào chứa key | Truy vấn chỉ đọc |
| AIK-S08 | Không request mạng nào tới nhà cung cấp AI (`noNetwork` không bị gọi); không dispatcher hay recovery chạy | Log script |
| AIK-S09 | Chạy lại script seed lần hai: không thêm dòng nào | So số dòng sau lần hai |
| AIK-S10 | Các route admin `GET` trả 200 theo contract trên dữ liệu mới | `inject` chỉ đọc |
| AIK-S11 | Không lộ bí mật: không URL, mật khẩu, khoá chính hay key giả trong báo cáo, log, file; `.env` không đổi | Kiểm tra thủ công |
| AIK-S12 | `database/README.md` ghi đúng dữ liệu mẫu, không còn câu "No business data was seeded" sai | Đọc lại, `docs:check` |

## Out of Scope

- SQL ghi trực tiếp, `drizzle-kit push`, xóa hay sửa dữ liệu có sẵn, xóa dữ liệu mẫu sau khi seed.
- Gọi nhà cung cấp AI thật, kể cả với key giả; job lỗi 401 (chủ repo tự làm qua Swagger nếu muốn).
- Đặt key thật; tạo hay đổi `RECUT_CREDENTIAL_KEY`.
- Chạy `dev:server`, `test:e2e`, `db:test`, `db:migrate`, `db:reset:local` trên shared-dev.
- Branch production; Neon API; cài công cụ.
- Sửa code, test, script trong repo; sửa `docs/report/current-state.md` (ghi nhận sau nếu cần, qua task tài liệu riêng).

## Allowed Paths

Theo frontmatter: file task và một đoạn trong `database/README.md`. Script và log đặt trong thư mục tạm của hệ điều hành ngoài repo.

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Audit Before Change và preflight chỉ đọc; ghi kết quả vào Active teamwork summary.
2. Trình bản tóm tắt Scope A và **dừng**. Lệnh "bắt đầu" không thay cho bước 3.
3. Chỉ ghi khi chủ repo xác nhận đúng câu, ví dụ: "Xác nhận cho phép seed AIK-SEED-01 lên Neon shared-dev (br-sweet-boat-b3p9u3p9):
   S1–S7, đã gửi thông báo phần 1, đã đặt RECUT_CREDENTIAL_KEY". Quyền ghi chỉ cho đúng S1–S7 trên đúng đích.
4. Xác minh lại đích ngay trước khi ghi; chạy S1, rồi script seed một lần.
5. Scope C; chạy script seed lần hai để chứng minh AIK-S09.
6. Chạy Validation Commands. Giữ `status: ACTIVE`, dừng chờ chủ repo chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu:
- đích không phải `br-sweet-boat-b3p9u3p9` hoặc host khác `ep-noisy-snow-b36io6e9…neon.tech`;
- có job `QUEUED`/`RUNNING` của người khác, hoặc trước `processNext()` số job chờ khác 1;
- đã có admin hoạt động khác dev owner (bỏ S1, báo; không tự đổi role người khác);
- `RECUT_CREDENTIAL_KEY` vắng hoặc sai định dạng khi tới S6–S7;
- `noNetwork` bị gọi, hoặc bất kỳ bước nào cần gọi mạng ra ngoài Neon;
- cần SQL ghi trực tiếp, cần sửa code hay script trong repo, cần chạm production;
- chưa có xác nhận ghi riêng, hoặc chưa có lệnh "bắt đầu AIK-SEED-01".

Không bao giờ: đọc hay in giá trị trong `.env`; in key giả hay khoá chính; `git stash`; tạo `.recut-data/` hay worktree lồng; stage,
commit, push, đổi nhánh; đổi `status` sang `DONE` hay tự ghi `ACCEPTED`; tự gửi thông báo nhóm.

## Validation Commands

```bash
npm run db:inspect
npm run docs:check
npm run task:check -- --task AIK-SEED-01 --validate
npm run task:check -- --task AIK-SEED-01
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật. Lỗi nền `docs:check`: 23 lỗi ở FE-LANDING-LANGUAGE-01,
GROQ-DEMO-01, TOOL-UI-INSPECT-01, `src/features/landing-language/README.md`; chứng minh không tăng.

## Acceptance Criteria

- Preflight chỉ đọc trước mọi ghi; có xác nhận ghi riêng; đích đúng shared-dev.
- S1–S7 có đúng như bảng Objective, qua đường ghi của ứng dụng; không job, user hay project có sẵn nào bị đổi.
- Không còn key giả hoạt động; không request nào tới nhà cung cấp AI; chạy lại không thêm dữ liệu.
- Route admin `GET` trả dữ liệu mới đúng contract; `database/README.md` ghi đúng; có bản thông báo nhóm hai phần.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm bảng số dòng trước/sau từng bảng, danh sách S1–S7 (làm / bỏ qua / lý do), kết quả
AIK-S01–S12 và hai phần thông báo nhóm. Kết thúc bằng các cờ: `AIK_SEED_01_STATUS`, `SHARED_DEV_WRITES_PERFORMED`,
`EXISTING_ROWS_CHANGED` (phải `NO`), `ACTIVE_FAKE_KEYS_REMAINING` (phải `0`), `PROVIDER_CALLS_MADE` (phải `NO`).

`CURRENT-STATE UPDATED`: `NO`, kèm sự kiện cần ghi nếu chủ repo muốn (shared-dev có dữ liệu mẫu AIK-SEED-01, dev owner là admin).

## Active teamwork summary

- ACCEPTED 2026-11-18 297fd2f (người dùng duyệt trong chat: "Chấp nhận, commit"). Reviewer kiểm lại bằng truy vấn chỉ đọc riêng trên
  `br-sweet-boat-b3p9u3p9`: 4 user đúng UUID/role/status; 2 dòng audit (S1 `system` role marketer→admin, S3 `user.status_changed`);
  2 project `[SEED]`; job fake `SUCCEEDED` + 1 `ai_run`, job nokey `FAILED_RETRYABLE` `AI_PROVIDER_NOT_CONFIGURED` không `ai_run`;
  `ai_provider_credentials=0`, 3 event `openai` `verified=false`, không chuỗi `sk-` nào; dòng có sẵn giữ nguyên `updated_at`. Ngoài spec
  nhưng đúng hành vi ứng dụng: 1 dòng `ai_provider_health` `xkiro` `not_configured` (do S6, dòng sửa được); `key.removed` có
  `reason = null` vì `removeKey` luôn truyền `null`. Thông báo nhóm phần 2 do chủ repo gửi.
- 2026-11-18: viết task theo yêu cầu chủ repo ("thêm dữ liệu mẫu vào DB neon để có thể test") và ba lựa chọn trong chat: ghi thẳng
  shared-dev, phạm vi route key AI + luồng job + trang admin khác, key giả `verify=false`. `READY`, chưa chạy, chưa chạm Neon.
  Thiết kế: chỉ dùng đường ghi của ứng dụng; preflight chỉ đọc rồi dừng chờ xác nhận ghi riêng; `env` tự dựng và `fetch` chặn mạng để
  không gọi nhà cung cấp; kiểm hàng đợi trước mỗi `processNext()`; không để lại key giả hoạt động; script chạy lại không thêm dữ liệu.
- 2026-11-18 (Phần 1 — Start gate, Audit Before Change & Preflight chỉ đọc, nhánh `feat/change_apikey_AI`, `HEAD eb431dd`):
  - Start gate đạt: `tasks/AIK-GOV-CLOSE-01.md` có `- ACCEPTED 2026-11-18 3c93c50`; `git status --short` rỗng; người dùng lệnh
    `bắt đầu AIK-SEED-01` (CHỈ cấp quyền preflight chỉ đọc). Đổi frontmatter `status: READY` → `ACTIVE`.
  - SHA-256 baseline trên đĩa trước khi sửa:
    - `database/README.md`: `bcbf7e3d24a9eea6c116ff4e5e60d6e36fc1428db8609657e0076b96321aa949`
    - `tasks/AIK-SEED-01.md`: `48a4a3cc134b0b1159fa9a8ed8a92b3c5871b2584cbb9ccf1985d00e2bab137c`
  - Kiểm lại E1–E7 bằng đọc mã:
    - E1 (`runtime.ts:17-22`, `start-backend.ts:61-62,144-149`): khớp (`00000000-0000-4000-8000-000000000001`, `local-developer@recut.invalid`).
    - E2 (`postgres-repository.ts:64-81`, `schema.ts:32`): `findOrProvisionUser({ subject, issuerEmail })` tạo user `role: 'marketer'`, `status: 'active'`, gọi lại trả user cũ. **Lưu ý:** cột `users.id` là kiểu `uuid`, nên `subject` phải là UUID hợp lệ và truyền `issuerEmail` dạng `seed-aik-*@placeholder.recut.invalid`.
    - E3 (`grant-first-admin.ts` CLI + use case): không tự nạp `.env`, nhận `--id`/`--email`, in id, từ chối nếu đã có admin hoạt động (`>= 1`).
    - E4 (`change-user.ts:52`, `ports/user-writer.ts:4`, `contracts/schemas/admin.json:273-276`): chạy trong khóa governance và ghi `admin_audit_log` (`reason` 10–500 ký tự). **Lưu ý:** `ChangeUserRole` và `RoleChange` trong contract chỉ cho `'marketer' | 'admin'` (không có `'reviewer'`), trong khi `users_role_check` DB và `AdminUserRow`/`AuditEntry` chấp nhận `'reviewer'` — cần chủ repo chốt trước Phần 2 nếu muốn đổi sang `'reviewer'` (runtime cast) hay giữ/bỏ đổi role.
    - E5 (`backend.ts:108-252`): khớp (`composeBackend` nhận `env` truyền vào, `options.aiProviders.fetch`, `services.aiProviders`).
    - E6 (`generate-product-profile/service.ts:221-271`, `postgresProductProfileRepository.ts:270-283`): khớp (`claimNextProductProfileJob` lấy job `PRODUCT_PROFILE` `QUEUED` cũ nhất toàn DB).
    - E7 (`start-backend.ts:144-166`): khớp (không dùng `main.ts` / `dev:server` / `recoverInterruptedJobs`).
  - Preflight chỉ đọc (`C:\Users\ACER\AppData\Local\Temp\recut-aik-seed-01\preflight.mts`, exit `0`, `default_transaction_read_only=on`, `BEGIN READ ONLY … ROLLBACK`):
    - Đích: `neon.project_id = tiny-pond-22967474`, `neon.branch_id = br-sweet-boat-b3p9u3p9`, `neon.endpoint_id = ep-noisy-snow-b36io6e9`, `database = neondb`, PostgreSQL 18.7, `27` bảng `public`, `9` migration `drizzle.__drizzle_migrations`.
    - `RECUT_CREDENTIAL_KEY`: **`absent`** (`loadCredentialMasterKey` trả `undefined` — cần chủ repo đặt vào `.env` trước Phần 2).
    - Số dòng hiện có: `users=1`, `projects=2`, `products=2`, `product_sources=2`, `product_profile_versions=2`, `creative_setup_versions=2`, `jobs=2` (đều `PRODUCT_PROFILE` / `SUCCEEDED`), `ai_runs=2`; 19 bảng còn lại đều `0` (`admin_audit_log=0`, 3 bảng AIK đều `0`).
    - Dev owner `00000000-0000-4000-8000-000000000001`: tồn tại, `email` khớp `local-developer@recut.invalid`, `role = marketer`, `status = active`. `activeAdminCount = 0`.
    - `queuedOrRunningJobsTotal = 0`; `existingSeedUsers = 0`; `existingSeedProjects = 0`; `existingSeedCredentialEventsCount = 0`.
    - Phiên khác: `total = 9`, `active = 0`; `advisoryLocksCount = 0`.
  - Cổng offline: `npm.cmd run db:check` exit `0`; `npm.cmd run task:check -- --task AIK-SEED-01 --validate` exit `0`. Dừng ở Scope A chờ xác nhận ghi riêng của chủ repo.
- 2026-11-18 (Sửa spec sau preflight, trước xác nhận ghi — chủ repo/reviewer): hai phát hiện E2, E4 của agent đúng.
  - E2: `users.id` là `uuid` → S2 dùng 3 UUID cố định `00000000-0000-4000-8000-00000a1c5e01..03` kèm `issuerEmail`.
  - E4: `ChangeUserRole` chỉ nhận `marketer | admin` → **bỏ** đổi role; không ép kiểu runtime. User thứ hai đổi tên thành
    `seed-aik-marketer-2`. S3 chỉ còn `ChangeUserStatus` → **1** dòng `admin_audit_log` cho S3 (tổng 2 dòng audit, tính cả S1).
  - Reviewer kiểm lại preflight bằng truy vấn chỉ đọc riêng: số liệu khớp; `RECUT_CREDENTIAL_KEY` nay `present`.
- 2026-11-18 (Phần 2 — Ghi dữ liệu mẫu theo xác nhận riêng và xác minh Scope C):
  - Xác nhận ghi của chủ repo trong chat: `"Xác nhận cho phép seed AIK-SEED-01 lên Neon shared-dev (br-sweet-boat-b3p9u3p9): S1–S7, đã gửi thông báo phần 1, đã đặt RECUT_CREDENTIAL_KEY"` (đã kiểm đọc lại spec mới, `S3` không gọi `ChangeUserRole`, không ép kiểu).
  - Pre-write verify ngay trước khi ghi (`prewrite-verify.mts`, `default_transaction_read_only=on`, exit `0`): `neon.branch_id = br-sweet-boat-b3p9u3p9`, `project_id = tiny-pond-22967474`, `endpoint_id = ep-noisy-snow-b36io6e9`, `RECUT_CREDENTIAL_KEY = present`, `activeAdmins = 0`, `queuedOrRunningJobs = 0`.
  - **S1:** `grant-first-admin.ts --id 00000000-0000-4000-8000-000000000001` chạy đúng 1 lần → exit `0`, in `00000000-0000-4000-8000-000000000001`.
  - **S2–S7 (`seed.mts` lần 1, exit `0`, `env` tự dựng không có `*_API_KEY`, `noNetwork` làm `fetch`):**
    - S2: tạo 3 user `00000000-0000-4000-8000-00000a1c5e01` (`seed-aik-marketer-1@placeholder.recut.invalid`), `...5e02` (`seed-aik-marketer-2@placeholder.recut.invalid`), `...5e03` (`seed-aik-disabled-1@placeholder.recut.invalid`), đều `marketer`/`active`.
    - S3: `ChangeUserStatus` đưa `...5e03` sang `disabled` (`reason = AIK-SEED-01 sample data for manual admin testing`); không gọi `ChangeUserRole`.
    - S4: tạo `[SEED] Serum demo` (`c6ad00e3-4d19-4209-99ff-c7dafa6372c6`, product `ef0bb798-c460-47fd-be90-e299d1c268d6`) và `[SEED] Sunscreen demo` (`80039e0b-b39c-43b3-b56a-7aba17b07986`, product `659cd138-31a2-436a-aebc-abb5949655d6`).
    - S5: job `7f924f22-9907-47de-9b93-6ce46c71cb62` (`fake`, `simulated: true`); kiểm hàng đợi trước `processNext()` có đúng 1 job `QUEUED` là job này → `SUCCEEDED`, 1 `product_profile_versions` (`v1`), 1 `ai_runs`.
    - S6: job `cfbffeea-d924-4ddf-8131-82806f55086f` (`qwen`, kho bật, không key); kiểm hàng đợi trước `processNext()` có đúng 1 job `QUEUED` là job này → `FAILED_RETRYABLE` (`AI_PROVIDER_NOT_CONFIGURED`), `0` `ai_runs`, `ai_provider_health` ghi `xkiro = not_configured`.
    - S7: `AiProviderAdminService` cho `openai` (`verify: false`): đặt key giả A (`last4=bd1e`) → đổi key giả B (`last4=b825`) → xóa key → `3` event (`key.set`, `key.set`, `key.removed`), `ai_provider_credentials = 0` dòng.
    - `noNetworkCalls = 0`. Không dùng dispatcher hay `recoverInterruptedJobs`.
  - **Scope C & AIK-S09:**
    - `verify-after-seed.mts` sau lần 1 (exit `0`): tổng tăng đúng `users` 1→4, `admin_audit_log` 0→2, `projects` 2→4, `products` 2→4, `product_sources` 2→4, `product_profile_versions` 2→3, `jobs` 2→4, `ai_runs` 2→3, `ai_provider_credential_events` 0→3, `ai_provider_health` 0→1 (`ai_provider_credentials` vẫn `0`); các bản ghi có sẵn giữ nguyên `max(updated_at)`/`max(created_at)` ngày `2026-10-08`; không có chuỗi key giả trong `ai_provider_credential_events`.
    - Chạy lại `seed.mts` lần 2 (exit `0`): toàn bộ S2–S7 đều `skipped_*`, `noNetworkCalls = 0`; `verify-after-seed.mts` sau lần 2 (exit `0`) xác nhận số dòng y hệt sau lần 1 (`AIK-S09` PASS).
    - `admin-get-inject.mts` (`default_transaction_read_only=on`, không worker, exit `0`): 7 route `GET /api/v1/admin/{users,jobs,ai-runs,audit-log,ai-providers,stats/overview?range=24h,stats/timeseries?metric=jobs_created&range=24h}` đều trả HTTP `200` qua `send`, `networkCalls = 0`.
    - Cập nhật đoạn `"Neon shared development database"` trong `database/README.md` (bỏ `"No business data was seeded"`, ghi rõ dữ liệu mẫu `AIK-SEED-01`), soạn thông báo nhóm phần 2, giữ `status: ACTIVE` chờ chủ repo chấp nhận và commit.
