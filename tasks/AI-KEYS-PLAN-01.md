---
task_id: AI-KEYS-PLAN-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Admin-managed AI provider API keys stored encrypted in the database with per-job hot resolution (specification and delivery plan)
status: ACTIVE
allowed_paths:
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-CONTRACT-01.md
  - tasks/AIK-CONTRACT-02.md
  - tasks/AIK-DB-01.md
  - tasks/AIK-BE-01.md
  - tasks/AIK-BE-02.md
  - tasks/AIK-BE-03.md
  - tasks/AIK-CONTRACT-03.md
  - tasks/AIK-DB-APPLY-01.md
  - tasks/AIK-GOV-CLOSE-01.md
  - tasks/AIK-SEED-01.md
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
  - contracts/frozen/admin-contract-v1.json
---

# AI-KEYS-PLAN-01 — Admin đổi API key của mô hình AI mà không cần sửa code hay restart

## Objective

Viết spec và kế hoạch giao việc cho tính năng: **admin dán API key mới trên giao diện, job AI kế tiếp
dùng key đó ngay, key được lưu mã hóa trong DB và không mất khi restart hay deploy lại.** Đây là task
lập kế hoạch chỉ ghi tài liệu. Nó không cấp quyền sửa code, contract, schema hay migration; mỗi phần
triển khai cần task riêng đúng owner (mục Delivery plan) và lệnh "bắt đầu <TASK-ID>" của người dùng.

## Context

- Ủy quyền: yêu cầu trực tiếp của người dùng trong chat ngày 2026-11-15: hệ thống tự đổi API key được
  thay vì mở code và chạy lại; chọn thiết kế "admin nhập trên giao diện" (không phải tự xoay vòng key);
  chọn phương án A (key mã hóa trong DB, mỗi job lấy key mới nhất); cho phép tạo file Markdown tạm trong
  quá trình làm và xóa hoặc giữ lại sau khi xong, chỉ cập nhật những file thật sự cần.
- Nhánh `feat/change_apikey_AI`, HEAD lúc viết `93edbaf`. Trạng thái mọi endpoint, bảng, mã lỗi và hàm
  trong spec này là **PROPOSED**. Không có gì ở đây tồn tại trong runtime.
- Nền tảng liên quan: module admin backend đã có route và `isActiveAdmin`; frontend admin **chưa có**
  (các task `ADMIN-FE-01…05` còn `READY`).
- Phạm vi hiện tại: **chỉ Backend** (người dùng xác nhận trong chat 2026-11-15). Admin thao tác qua API
  (Swagger UI hoặc HTTP client). Giao diện admin được hoãn; các phần FE trong spec giữ làm tham chiếu.
- Dirty baseline lúc viết: chỉ `CLAUDE.md` đã sửa từ trước (không thuộc task này, giữ nguyên).

## Audit Before Change

Sự thật đã đối chiếu trong source (**VERIFIED**):

| # | Sự thật | Nguồn |
|---|---|---|
| K1 | Provider được dựng **một lần** khi khởi động trong `composeBackend`; key bị đóng cứng cho tới khi restart | `server/src/app/composition/backend.ts` (dòng 80–103) |
| K2 | `QwenChatClient` tạo client OpenAI trong constructor; thiếu key thì ném `QwenChatError('configuration')` | `ai/providers/qwen-chat.ts` |
| K3 | Mọi provider chỉ nhận `apiKey` từ backend; `ai/` không đọc env, DB hay job | `ai/README.md`, `qwen-chat.ts` |
| K4 | Key đọc từ env: `XKIRO_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` (model: `RECUT_OPENAI_MODEL`, `RECUT_GEMINI_MODEL`) | `provider-factory.ts`, `creative-angle.ts`, `backend.ts` |
| K5 | Chế độ chọn provider nằm trong env: `RECUT_AI_PROVIDER` (Profile), `RECUT_ANGLE_PROVIDER`, `RECUT_SCRIPT_PROVIDER`; giá trị `auto` bật failover | như trên |
| K6 | Thiếu key thì **backend không khởi động** (các factory ném lỗi) | `provider-factory.ts:10,15,21`, `creative-angle.ts:39,44`, `backend.ts:60,65,72` |
| K7 | `dispatchProvider` chỉ chuyển route khi lỗi mang `providerUnavailable` và run đã được ghi; `auto` dựng route từ env | `shared/kernel/provider-route.ts`, `integrations/ai/model-route.ts` |
| K8 | Lỗi 401/403/404/408/409/429/5xx/timeout/bận được gắn `providerUnavailable`; 4xx khác là `configuration`, không retry | `qwen-chat.ts` (`withAvailability`, `jsonWithMetadata`) |
| K9 | Mã HTTP chi tiết nằm trong `QwenScriptDiagnostic` ở bộ nhớ; **không** được lưu vào `ai_runs` (chỉ có `error_code`, `status`, `provider`) | `qwen-chat.ts`, `schema.ts` (`ai_runs`) |
| K10 | `admin_audit_log` chỉ cho `action IN ('user.status_changed','user.role_changed')`, bắt buộc `reason` 10–500 ký tự, có `target_user_id`, và bị trigger chặn UPDATE/DELETE/TRUNCATE | `database/migrations/0006_007_admin_audit_log.sql` |
| K11 | Migration mới nhất là `0007_product_media.sql`; migration kế tiếp là `0008` | `database/migrations/` |
| K12 | `users.role` cho phép `marketer`, `reviewer`, `admin`; `isActiveAdmin` yêu cầu `role='admin'` và status khác `disabled` | `server/src/modules/admin/domain/identity.ts` |
| K13 | `contracts/frozen/admin-contract-v1.json` ghim các operation admin hiện có; thêm operation mới cần task CONTRACT và cập nhật kiểm kê trong test governance | `contracts/frozen/`, `tests/governance` |
| K14 | Kiểm tra tài liệu: Markdown ngoài danh sách cố định chỉ hợp lệ khi là `tasks/<ID>.md` có frontmatter hợp lệ và đúng một mục `## Active teamwork summary`; xóa task đang mở bị `docs:check` chặn | `scripts/check-docs.mjs` |

**TODO VERIFY** (task nhận việc phải xác nhận trước khi code):

- T1: xkiro có endpoint liệt kê model miễn phí để kiểm tra key không; nếu không thì dùng chat completion tối thiểu (`max_tokens` rất nhỏ).
- T2: `OpenAiProductIntelligenceProvider` và `GeminiControlScriptProvider` có phân loại mã HTTP tương đương `QwenChatError` hay không (quyết định mức hỗ trợ phân loại sức khỏe cho hai provider này).
- T3: mã lỗi job mới (`AI_PROVIDER_NOT_CONFIGURED`) có cần đăng ký trong `public.json` hay không.
- T4: nơi logger Fastify cấu hình redact; các test hiện tại có khẳng định lỗi khởi động khi thiếu key không (dự kiến có, xem luật tương thích ở D6).

## Scope

### Quyết định đã chốt (người dùng có thể sửa trước khi duyệt từng task)

| # | Quyết định | Lý do |
|---|---|---|
| D1 | Chỉ **admin** (`isActiveAdmin`) xem trạng thái và đổi key. Người dùng thường không thấy form | Key là bí mật dùng chung toàn hệ thống |
| D2 | Phạm vi provider: `xkiro` (Qwen), `groq`, `openai`, `gemini` — đúng bốn nơi code đang đọc key | Không thêm provider mới |
| D3 | **Một key hoạt động cho mỗi provider.** Không có nhiều key, không tự xoay vòng | Người dùng chọn thiết kế "admin đổi", giữ đơn giản |
| D4 | Thứ tự key: DB, rồi `.env`, rồi "chưa cấu hình". Có thể xóa key trong DB để quay về `.env` | Giữ cách chạy hiện tại làm mặc định |
| D5 | **Chế độ chọn provider vẫn ở env** (`RECUT_*_PROVIDER`, `*_MODEL`, `RECUT_GEMINI_OUTPUT_MODE`). Chỉ **key** chuyển vào DB | Chọn model là cấu hình triển khai, không phải bí mật |
| D6 | **Tương thích ngược:** nếu `RECUT_CREDENTIAL_KEY` (khoá mã hóa chính) không được đặt, kho key DB **bị tắt** và hành vi giống hệt hôm nay, kể cả việc từ chối khởi động khi thiếu key. Khi khoá chính có mặt, thiếu key lúc khởi động **không còn chặn khởi động**; job fail với `AI_PROVIDER_NOT_CONFIGURED` để admin thấy và xử lý | Không phá các test và quy trình hiện có |
| D7 | Mỗi job lấy key mới nhất khi **bắt đầu**; job đang chạy giữ key cũ tới khi xong | Đơn giản, dễ chứng minh đúng |
| D8 | Admin không đặt được base URL hay model qua giao diện | Loại bỏ nguy cơ SSRF và đổi hành vi ngoài ý muốn |
| D9 | Bản ghi lịch sử đổi key nằm trong bảng append-only **riêng**, **không** dùng `admin_audit_log` | K10: bảng đó khóa theo hai action về user và nằm trong contract đã đóng băng; mở rộng sẽ phá `admin-contract-v1` |
| D10 | Mặc định kiểm tra key (`verify`) **bật** khi lưu; admin có thể tắt có chủ đích | Tránh lưu key sai; test có tốn một request rất nhỏ |
| D11 | Không gửi cảnh báo email hay thông báo. Trạng thái sức khỏe hiển thị trên trang admin | Ngoài phạm vi, tránh thêm hạ tầng |
| D12 | Hết quota (429) và key hỏng (401/403) được **phân biệt** khi hiển thị | Admin cần biết có phải đổi key hay chờ |

### Mục tiêu và không phải mục tiêu

- **Mục tiêu:** đổi key trên giao diện, có hiệu lực cho job kế tiếp; bền qua restart; có lịch sử đổi; có
  trạng thái sức khỏe từng provider; không làm lộ key.
- **Không làm:** tự xoay vòng nhiều key; key theo người dùng; đổi base URL hay model qua UI; cảnh báo
  email; giao diện xoay khoá mã hóa chính; chạy gọi thật tốn tiền trong test (mọi test dùng upstream giả).
- **Anti-goal (coi là thất bại dù chạy được):** key đầy đủ xuất hiện trong response, log, audit, `ai_runs`,
  thông báo lỗi hay trình duyệt; hoặc hệ thống lặng lẽ rơi về `fake` khi thiếu key.

### Thiết kế dữ liệu (PROPOSED, migration `0008`)

Ba bảng mới, mọi thay đổi chỉ tiến về phía trước:

```text
ai_provider_credentials            -- tối đa một dòng cho mỗi provider
  provider      varchar(32) PK     CHECK IN ('xkiro','groq','openai','gemini')
  ciphertext    bytea NOT NULL
  iv            bytea NOT NULL     -- 12 byte, ngẫu nhiên mỗi lần ghi
  auth_tag      bytea NOT NULL     -- 16 byte
  key_version   integer NOT NULL   -- phiên bản khoá mã hóa chính, hiện là 1
  last4         varchar(4) NOT NULL
  revision      integer NOT NULL   -- tăng mỗi lần ghi, dùng để làm mới cache
  updated_by    uuid NOT NULL REFERENCES users(id) ON DELETE restrict
  created_at, updated_at  timestamptz NOT NULL

ai_provider_credential_events      -- append-only, mẫu trigger giống 0006
  id uuid PK
  provider      varchar(32) NOT NULL
  action        varchar(24) NOT NULL   CHECK IN ('key.set','key.removed')
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE restrict
  last4_before  varchar(4) NULL
  last4_after   varchar(4) NULL
  verified      boolean NOT NULL       -- key có được kiểm tra trước khi lưu không
  reason        text NULL              -- tối đa 500 ký tự
  created_at    timestamptz NOT NULL
  + trigger chặn UPDATE/DELETE/TRUNCATE, index (provider, created_at)

ai_provider_health                 -- một dòng cho mỗi provider, kể cả khi key đến từ .env
  provider            varchar(32) PK
  state               varchar(24) NOT NULL   CHECK IN ('ok','auth_rejected','quota_limited','upstream_unavailable','not_configured')
  last_ok_at          timestamptz NULL
  last_error_at       timestamptz NULL
  last_error_category varchar(32) NULL
  updated_at          timestamptz NOT NULL
```

Bảng sức khỏe cần có vì mã HTTP chi tiết không được lưu ở đâu cả (K9) và key từ `.env` cũng cần trạng thái.
Chỉ lưu **danh mục lỗi**, không lưu thân phản hồi của nhà cung cấp.

### Mã hóa (PROPOSED)

- AES-256-GCM, IV 12 byte ngẫu nhiên mỗi lần ghi, tag 16 byte.
- AAD = `provider` + `key_version`, để ciphertext của provider này không thể bị chép sang dòng provider khác.
- Khoá chính: `RECUT_CREDENTIAL_KEY` = 32 byte mã hóa base64. Sai độ dài hoặc không giải mã được thì lỗi
  rõ ràng, không đoán.
- Chỉ dùng module `node:crypto` có sẵn, **không cài thêm thư viện**.
- Giải mã chỉ xảy ra trong bộ nhớ của resolver. Plaintext không ghi ra log, DB, `ai_runs` hay audit.
- Mất khoá chính nghĩa là phải nhập lại key; xoay khoá chính nằm ngoài phạm vi (cột `key_version` để dành).

### Hành vi backend (PROPOSED)

1. **`CredentialStore` (port) và adapter Postgres:** `get`, `set` (kèm ghi event cùng một transaction),
   `remove`. Chỉ backend ghi các bảng này (đúng quy tắc DB).
2. **`ProviderKeyResolver`:** `resolve(provider)` trả `{ apiKey, source: 'db' | 'env' } | undefined`.
   Cache TTL ngắn (mặc định 30 giây) cùng single-flight; ghi hoặc xóa key làm mất hiệu lực cache ngay trong
   process. Triển khai nhiều process thì TTL là giới hạn trễ tối đa (mô hình hỗ trợ hiện tại là một worker
   mỗi database).
3. **`ProviderSource<T>` thay cho instance cố định:** `ProductProfileApplicationService`,
   `CreativeAngleApplicationService` và `ControlScriptService` hiện nhận một instance provider. Đổi sang nhận
   nguồn `acquire(): Promise<T>`; mỗi job gọi `acquire()` để có instance với key hiện hành. Nguồn tạo lại
   client chỉ khi key đổi (so sánh vân tay SHA-256 của key, chỉ giữ trong bộ nhớ). `dispatchProvider` chấp
   nhận nguồn này. `descriptor` của instance không phụ thuộc key nên provenance và `inputDigest` giữ nguyên.
4. **Chế độ `auto`:** danh sách route được tính **mỗi job** từ các provider thực sự có key; route thiếu key bị
   bỏ qua; không còn route nào thì ném `AI_PROVIDER_NOT_CONFIGURED`.
5. **Ghi sức khỏe:** sau mỗi lần gọi, resolver ghi `ai_provider_health`:
   thành công → `ok`; 401/403 → `auth_rejected`; 429 → `quota_limited`; 5xx/timeout/mạng/bận →
   `upstream_unavailable`; thiếu key → `not_configured`. Lỗi do **nội dung đầu ra sai** không đổi sức khỏe.
6. **Không đổi `ai/`:** không cần sửa mã trong `ai/` nếu T2 xác nhận phân loại lỗi đủ dùng. Nếu cần ping key
   tối thiểu cho OpenAI hoặc Gemini mà `ai/` chưa có, đó là một task AI riêng.
7. **Giữ nguyên** `fake` mặc định, hành vi retry job, `recoverInterruptedJobs`, ràng buộc một request mỗi
   provider (`providersInFlight`).

### API (PROPOSED, nhóm mới `/api/v1/admin/ai-providers`)

Tất cả yêu cầu bearer token và `isActiveAdmin` (401 khi thiếu token, 403 khi không phải admin hoạt động),
header `Cache-Control: no-store`. **Không endpoint nào trả key đầy đủ.**

| Thao tác | Request | Response |
|---|---|---|
| `GET /admin/ai-providers` | — | `storeEnabled` và danh sách 4 provider: `provider`, `label`, `configured`, `source` (`db`/`env`/`none`), `last4`, `updatedAt`, `updatedBy`, `health` (`state`, `lastOkAt`, `lastErrorAt`, `lastErrorCategory`), `usedBy` (các bước đang chọn provider này theo env) |
| `PUT /admin/ai-providers/{provider}/key` | `{ apiKey: string(1–512, không khoảng trắng), verify?: boolean = true, reason?: string(≤500) }` | trạng thái provider như trên. Lỗi: `422 AI_KEY_REJECTED` (nhà cung cấp từ chối), `503 AI_KEY_VERIFY_UNAVAILABLE` (không kiểm tra được, không lưu trừ khi `verify=false`), `503 CREDENTIAL_STORE_DISABLED` |
| `POST /admin/ai-providers/{provider}/test` | `{ apiKey?: string }` (không gửi thì kiểm tra key đang dùng) | `{ result: 'ok' | 'auth_rejected' | 'quota_limited' | 'upstream_unavailable' }`, giới hạn tần suất theo admin |
| `DELETE /admin/ai-providers/{provider}/key` | không có body; idempotent | trạng thái provider; quay về key `.env` nếu có |

Quy tắc chung: body dùng `additionalProperties: false`; `apiKey` bị **redact** khỏi log yêu cầu và log lỗi;
thông báo lỗi không lặp lại key; `provider` ngoài danh sách là `422 VALIDATION_ERROR`. Bảng status và mã
lỗi chính xác nằm trong [AIK-CONTRACT-01](AIK-CONTRACT-01.md). Các thay đổi này là CONTRACT mới (xem K13)
và cần cập nhật kiểm kê operation trong test governance.

### Giao diện (PROPOSED, **HOÃN**: ngoài phạm vi hiện tại chỉ làm BE)

Mục "AI providers" trong khu admin, mỗi provider một hàng:

```text
xkiro (Qwen)   ● Đang dùng DB   ····a3f9   Lỗi gần nhất: 429 hết quota (14:02)
               [ ô nhập key (che) ]  [Kiểm tra]  [Lưu]  [Quay về .env]
groq           ● Đang dùng .env  ····77c1   Hoạt động bình thường
openai         ○ Chưa cấu hình
gemini         ● Đang dùng DB   ····9b02   Key bị từ chối (401)  → cần đổi key
```

Yêu cầu: ô nhập là `type=password`, xóa sạch giá trị sau khi lưu hoặc rời trang, không lưu key vào
`localStorage`, state hay cache của Query; hiển thị trạng thái từ `GET`; phân biệt rõ "key hỏng" và "hết
quota"; thông báo khi kho key bị tắt (`storeEnabled=false`). FE chỉ dùng DTO sinh từ contract công khai.
Hiện chưa có shell admin ở frontend, nên task FE phụ thuộc `ADMIN-FE-01` hoặc chỉ định tuyến tối thiểu.

## Test Contract (kế thừa cho các task BE, FE, INT)

Mọi test dùng upstream giả (`fetch` tiêm vào), **không gọi dịch vụ thật, không tốn tiền**. Trạng thái baseline
của mọi case: `NOT_RUN`.

| Case ID | Điều cần chứng minh | Cấp |
|---|---|---|
| AIK-T01 | Mã hóa rồi giải mã trả đúng key; mỗi lần ghi IV khác nhau | unit |
| AIK-T02 | Sửa ciphertext, IV hoặc tag thì giải mã thất bại, không trả dữ liệu rác | unit |
| AIK-T03 | Chép ciphertext của provider này sang dòng provider khác thì thất bại (AAD) | unit/DB |
| AIK-T04 | Khoá chính sai độ dài hoặc thiếu thì lỗi rõ ràng; thiếu khoá chính thì kho key tắt (D6) | unit |
| AIK-T05 | Thứ tự key: DB thắng `.env`; xóa DB thì quay về `.env`; không có gì thì `none` | unit |
| AIK-T06 | Cache: hết TTL thì đọc lại; `set`/`remove` làm mất hiệu lực ngay; gọi đồng thời chỉ đọc DB một lần | unit |
| AIK-T07 | Job bắt đầu **sau** khi đổi key dùng key mới; job đã bắt đầu giữ key cũ (D7) | BE integration |
| AIK-T08 | Thiếu key lúc chạy: job fail `AI_PROVIDER_NOT_CONFIGURED`, **không** rơi về `fake`; sau khi admin đặt key, retry thành công | BE integration |
| AIK-T09 | Khi kho key bật: backend khởi động được dù thiếu key; khi kho key tắt: hành vi khởi động y như hôm nay (D6) | BE |
| AIK-T10 | Chế độ `auto`: route thiếu key bị bỏ qua; còn route khác thì failover như cũ; không còn route thì `AI_PROVIDER_NOT_CONFIGURED` | BE integration |
| AIK-T11 | Phân loại sức khỏe: 401/403→`auth_rejected`, 429→`quota_limited`, 5xx/timeout/mạng→`upstream_unavailable`, thành công→`ok`; đầu ra sai nội dung không đổi sức khỏe | BE |
| AIK-T12 | Mọi route mới: 401 khi không token; 403 khi không phải admin hoạt động; admin hoạt động được qua | HTTP |
| AIK-T13 | Body sai (thừa trường, key rỗng, quá dài, có khoảng trắng, provider lạ) bị từ chối, không ghi gì | HTTP |
| AIK-T14 | `PUT` với `verify=true`: nhà cung cấp từ chối thì `422`, không lưu, không ghi event; không kiểm tra được thì `503`, không lưu | HTTP/DB |
| AIK-T15 | `PUT` thành công: có đúng một dòng key, một event `key.set` với `last4_before/after` đúng, trong cùng transaction; lỗi giữa chừng thì không có dòng nào | DB |
| AIK-T16 | `DELETE` xóa dòng key, ghi event `key.removed`, không sửa hay xóa event cũ | DB |
| AIK-T17 | Bảng event chặn UPDATE, DELETE, TRUNCATE (giống `admin_audit_log`) | DB |
| AIK-T18 | **Không rò key:** quét response của mọi route, log (kể cả log lỗi), dòng `ai_runs.config`/snapshot, event, thông báo lỗi và `GET` sau khi lưu; chỉ được thấy `last4` | HTTP/DB |
| AIK-T19 | Hai `PUT` đồng thời cùng provider: kết quả cuối nhất quán, `revision` tăng đúng, mỗi lần có event | DB |
| AIK-T20 | `POST /test` bị giới hạn tần suất theo admin; không ghi key khi chỉ kiểm tra ứng viên | HTTP |
| AIK-T21 | Migration `0008` chỉ thêm, không sửa migration cũ; kiểm kê bảng và migration cập nhật đúng; `db:test` qua trên DB cô lập | DB |
| AIK-F01 | Hiển thị đúng nguồn, `last4`, sức khỏe; phân biệt key hỏng và hết quota | FE |
| AIK-F02 | Lưu thành công thì ô nhập được xóa; lỗi `422/503` hiển thị thông báo rõ, giữ nguyên trạng thái cũ | FE |
| AIK-F03 | Key không xuất hiện trong `localStorage`, store, cache Query hay DOM sau khi lưu | FE |
| AIK-F04 | Người không phải admin không thấy mục này; `storeEnabled=false` hiển thị thông báo | FE |
| AIK-I01 | Luồng tích hợp: đặt key giả A, chạy job, đổi sang key B qua API, chạy job tiếp, upstream giả thấy đúng key mỗi lần; không cần restart | INT |

Các case `AIK-F01–F04` thuộc FE và **hoãn** cùng giao diện; `AIK-I01` chạy ở cấp HTTP và DB trong `AIK-BE-03`.

<a id="test-first-contract"></a>

### Quy trình test-first: test là hợp đồng (yêu cầu của người dùng 2026-11-16)

Mỗi task triển khai (`AIK-DB-01`, `AIK-BE-01…03`) làm đúng thứ tự sau:

1. **Viết test trước, chưa viết code sản phẩm.** Mỗi Case ID của task thành một test có tên bắt đầu bằng Case ID
   (ví dụ `AIK-T05 DB key thắng .env`). Test khẳng định kết quả quan sát được (response, dòng DB, lỗi), không
   khẳng định chi tiết cài đặt.
2. **Chạy baseline và ghi lại.** Test hành vi mới phải **RED** đúng lý do (thiếu hàm, thiếu route, sai kết quả),
   không phải lỗi cài đặt môi trường (lỗi môi trường ghi `UNAVAILABLE`). Ghi lệnh, exit code và danh sách
   case RED vào Active teamwork summary của task, kèm commit hoặc hash nội dung các file test.
3. **Khóa hợp đồng.** Từ đây agent **không được** sửa kỳ vọng, xóa, bỏ qua (`skip`, `only`, `todo`) hay nới
   test để cho qua. Chỉ được sửa test khi nó sai so với spec này (lỗi gõ, fixture sai môi trường), và phải ghi
   lý do; nếu sửa làm đổi ngữ nghĩa thì **dừng và hỏi người dùng**.
4. **Lặp cài đặt tới khi mọi case PASS.** Chạy lại toàn bộ test của task sau mỗi vòng sửa, kèm các test cũ bị
   ảnh hưởng (không được làm hỏng test có sẵn).
5. **Định nghĩa xong:** mọi Case ID của task `PASS` cùng các cổng kiểm tra trong Validation Commands. Case nào
   `NOT_RUN` hoặc `UNAVAILABLE` thì task chỉ được báo `PARTIAL`, không báo xong.

<a id="local-first-schema"></a>

### Thay đổi schema: Docker local trước, Neon sau (yêu cầu của người dùng 2026-11-16)

- `AIK-DB-01` và mọi task BE **chỉ** chạy migration và test DB trên PostgreSQL local: `npm run db:up` (Compose,
  cần Docker) và `npm run db:test` (Testcontainers). Khi chạy `db:migrate` local phải đặt `DATABASE_URL` trỏ rõ
  tới DB local **ngay trong lệnh**, vì `.env` có thể đang trỏ Neon shared-dev.
- Chỉ khi `AIK-DB-01` đến `AIK-BE-03` đều đạt (mọi Case ID PASS trên local) mới chuyển sang `AIK-DB-APPLY-01`
  để áp `0008` lên Neon, theo mẫu `ADMIN-DB-APPLY-01`, và chỉ sau khi người dùng xác nhận đích Neon trong chat.
- Không chạy `db:test`, `db:reset:local`, `dev:server` hay E2E lên Neon trong bất kỳ bước nào.

Mỗi task BE viết test theo Case ID trước khi code và ghi baseline; thất bại do cài đặt môi trường là
`UNAVAILABLE`, không phải RED hành vi. Không sửa kỳ vọng cho vừa với code.

## Out of Scope

- Bất cứ thay đổi ngoài tài liệu trong chính task này.
- Tự xoay vòng nhiều key, key theo người dùng, giao diện xoay khoá mã hóa chính, đổi base URL hay model qua UI.
- Gửi cảnh báo qua email hay kênh khác.
- Mọi việc Frontend (giao diện admin, `AIK-F01–F04`) trong phạm vi hiện tại.
- Gọi dịch vụ AI thật hoặc tốn tiền (trừ khi người dùng ủy quyền mới và rõ ràng cho một lần kiểm tra thủ công).
- Áp migration lên DB shared-dev (Neon) trước khi mọi test local PASS, hoặc ngoài task `AIK-DB-APPLY-01`.
- Sửa `docs/report/current-state.md` trong task này (xem mục Document retention).

## Allowed Paths

`tasks/AI-KEYS-PLAN-01.md` và các file task con trong frontmatter; mỗi file con chỉ được tạo khi người dùng yêu cầu.

## Protected Paths

Toàn bộ mã nguồn, contract, DB, test, script, `docs/**`, `AGENTS.md`, `CLAUDE.md`, `.env*`, `package*.json`.
`protected_paths` luôn thắng. Giữ nguyên các thay đổi chưa commit không liên quan (hiện chỉ có `CLAUDE.md`).

## Implementation Requirements

### Delivery plan (8 task trong phạm vi BE, FE hoãn; mỗi task một owner, chạy tuần tự từng task)

Mọi task triển khai tuân theo [quy trình test-first](#test-first-contract) và [schema local trước](#local-first-schema).

Mọi task dưới đây **chưa tạo**. Mỗi task chỉ được tạo thành `tasks/<ID>.md` và bắt đầu khi người dùng nói rõ
"bắt đầu <ID>". `READY` không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.

| # | Task (đề xuất) | Owner | Việc chính | Phụ thuộc |
|---|---|---|---|---|
| 1 | [`AIK-CONTRACT-01`](AIK-CONTRACT-01.md) (đã viết, `READY`) | CONTRACT | 4 operation planned trong `public.json`, schema riêng `ai-provider-keys-v1.json`, entry registry, sinh lại type | Duyệt spec này |
| 1b | [`AIK-CONTRACT-02`](AIK-CONTRACT-02.md) (`FROZEN`) | CONTRACT | Thêm ba bảng vào thiết kế DB logic `database/schema/recut-db-v1.sql` và `.dbml`, kèm test governance (mẫu `ADMIN-CONTRACT-02`) | Duyệt spec này |
| 2 | [`AIK-DB-01`](AIK-DB-01.md) (`ACCEPTED` 084ce80) | DB/BE | Migration `0008`, `schema.ts`, `scripts/db/inspect.ts`, `database/README.md`, test DB và kiểm kê | 1 và 1b |
| 3 | [`AIK-BE-01`](AIK-BE-01.md) (`ACCEPTED` f0910dc) | BE | Module mã hóa, `CredentialStore` và adapter Postgres, event append-only. Test AIK-T01–T04, T15, T16, T19 (T17 chuyển sang `AIK-DB-01`) | 2 |
| 4 | [`AIK-BE-02`](AIK-BE-02.md) (`ACCEPTED` 797e3a5) | BE | `ProviderKeyResolver`, `ProviderSource`, sửa ba service và `dispatchProvider`, route `auto` tính theo job, ghi sức khỏe, luật khởi động (D6). Test AIK-T05–T11 | 3 |
| 5 | [`AIK-BE-03`](AIK-BE-03.md) (`ACCEPTED` 544327a) | BE | Route admin, validate, redact log, giới hạn tần suất, verify key. Test AIK-T12–T14, T18, T20 và luồng HTTP + DB đầu cuối AIK-I01 (DB cục bộ, upstream giả) | 4 |
| 5b | [`AIK-CONTRACT-03`](AIK-CONTRACT-03.md) (`ACCEPTED` b370141) | CONTRACT | Chuyển 4 operation của AIK-CONTRACT-01 sang `delivered` (bỏ marker `contract-only`, đổi registry, tính lại digest), bỏ nhãn `NOT IMPLEMENTED` trong Swagger | 5 |
| 6 | [`AIK-DB-APPLY-01`](AIK-DB-APPLY-01.md) (`ACCEPTED` b0e1d7d) | DB/BE | `0007`/`0008` đã bị áp nhầm lên Neon child branch (sự cố ghi ở `AIK-DB-01`): xác minh chỉ đọc lịch sử migration và hash, `db:inspect` 27 bảng, xác nhận nhánh nào khác (shared-dev) còn cần áp; không chạy test hay worker trên Neon | 5 và người dùng xác nhận đích Neon |
| 7 | [`AIK-GOV-CLOSE-01`](AIK-GOV-CLOSE-01.md) (`ACCEPTED` 3c93c50) | INTEGRATION/GOV | Rà lifecycle, cập nhật tài liệu sống, chốt vòng đời (xem Document retention) | 6 |
| — | `AIK-FE-01` (**hoãn**) | FE | Mục "AI providers" trong khu admin, test AIK-F01–F04. Chỉ làm khi có yêu cầu mới; phụ thuộc 5 và `ADMIN-FE-01` hoặc tuyến tối thiểu đã duyệt | 5 |

Trong lúc chưa có giao diện, admin gọi API qua Swagger UI hoặc HTTP client với bearer token của tài khoản admin.

Cổng phụ thuộc: task CONTRACT cần `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE, FE và INT cần
báo cáo đạt toàn bộ tiêu chí và dòng `ACCEPTED <ngày> <commit>` trong Active teamwork summary của chính task đó.
Không đánh dấu `DONE` giả để qua phụ thuộc.

### Bảo mật (HARD_STOP nếu vi phạm)

Theo `AGENTS.md`, auth, bảo mật và bí mật là vùng HARD_STOP. Mọi task triển khai phải:

- Không đưa key hay khoá chính vào log, ảnh chụp, báo cáo, test fixture thật hay tin nhắn chat.
- Dùng key giả có dạng rõ ràng trong test; không dùng key thật.
- Không in biến môi trường chứa bí mật khi chạy lệnh kiểm tra.
- Không chạy `db:migrate`, `db:reset:local`, `dev:server` hay `test:e2e` trên DB đang trỏ tới Neon shared-dev khi
  chưa xác nhận đích cục bộ hoặc được ủy quyền.
- Giả định mô hình đe dọa: lộ bản sao DB không đủ để đọc key (cần khoá chính); tài khoản admin bị chiếm có thể thay
  key nhưng mọi thay đổi đều để lại event append-only; endpoint kiểm tra bị lạm dụng bị giới hạn tần suất.

### Document retention (xử lý file Markdown tạm)

- Người dùng cho phép tạo file Markdown tạm trong quá trình làm. Chỉ dùng tên hợp lệ `tasks/<ID>.md`; Markdown
  ở chỗ khác bị `docs:check` từ chối (K14). Ngân sách 32 file đã bị vượt từ trước (chỉ cảnh báo, không lỗi).
- Task đang mở (`READY`, `ACTIVE`, `PARTIAL`, `BLOCKED`, `FROZEN`) **không được xóa tay**; `docs:check` chặn. Xóa
  hoặc lưu giữ chỉ qua rà lifecycle trong `AIK-GOV-CLOSE-01`, theo
  [chính sách lưu giữ](README.md#retention-and-lifecycle-cleanup-policy).
- Khi xong, chỉ **cập nhật tại chỗ** những tài liệu thật sự mô tả sự thật mới: `docs/report/current-state.md`,
  `database/README.md` (bảng và migration `0008`), `server/README.md` (resolver và luật khởi động mới) và
  `contracts/README.md` (nhóm operation mới). Không tạo thêm tài liệu mới.
- File kế hoạch này là bản **tạm**: sau khi các task đóng, giữ hoặc gỡ theo kết quả rà lifecycle, và nội dung
  còn giá trị được gộp vào các tài liệu thường trực ở trên.

## Stop Conditions

HARD_STOP, hỏi người dùng đúng quyết định mới: thay đổi hành vi contract đã đóng băng; sửa migration đã nhận;
áp migration hoặc chạy worker lên DB shared-dev; lưu hay in key thật; chạm hai owner trong một task thường;
thêm thư viện; hoặc phát hiện thiết kế này không đủ an toàn. Các bất ngờ khác phân loại AUTO_RESOLVE hoặc
SELF_EXPAND_WITHIN_TASK theo `tasks/README.md`.

## Validation Commands

Task này chỉ ghi tài liệu: `npm run docs:check`; `npm run task:check -- --task AI-KEYS-PLAN-01`; `git diff --check`.
(Trên Windows PowerShell dùng `npm.cmd` nếu cờ bị mất.) Các task triển khai chọn thêm `npm run typecheck`,
`npm test`, `npm run db:test`, `npm run test:frontend`, `npm run contracts:validate`, `npm run contracts:check`,
`npm run boundaries:check` theo phạm vi thực tế.

## Acceptance Criteria

- File này qua `docs:check` và `task:check`, không sửa file nào khác.
- Người dùng duyệt (hoặc sửa) các quyết định D1–D12 trước khi tạo task CONTRACT đầu tiên.
- Mọi phần PROPOSED và TODO VERIFY được nêu rõ; không có gì ghi là đã triển khai.
- Không đánh dấu hoàn thành bất kỳ cổng nào chưa chạy.

## Final Report Format

Dùng đủ các trường chuẩn trong `tasks/README.md`: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH
VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS,
FOLLOW-UP TASKS và CURRENT-STATE UPDATED (NO: task chỉ ghi tài liệu).

## Active teamwork summary

- 2026-11-15: spec viết lần đầu từ trao đổi trong chat; chờ người dùng duyệt. Không sửa code, contract, DB hay
  `docs/report/current-state.md`. Hai điều khác với bản thiết kế nêu trong chat: (1) lịch sử đổi key dùng bảng
  append-only riêng thay vì `admin_audit_log` (K10, D9); (2) thêm bảng `ai_provider_health` vì mã HTTP chi tiết
  không được lưu ở đâu (K9).
- 2026-11-15, thu hẹp phạm vi: người dùng chỉ làm BE. Bỏ `AIK-INT-01` (gộp luồng đầu cuối AIK-I01 vào
  `AIK-BE-03`), hoãn `AIK-FE-01` và AIK-F01–F04; còn 6 task. Ngữ nghĩa D1–D12, dữ liệu, API không đổi.
- 2026-11-16, quy trình làm việc theo yêu cầu người dùng: test là hợp đồng (viết test trước, khóa kỳ vọng, lặp
  tới khi mọi Case ID PASS); schema làm trên Docker local trước, thêm `AIK-DB-APPLY-01` để áp lên Neon sau khi
  test local PASS. Còn 7 task.
- 2026-11-16, viết `AIK-CONTRACT-01` (`READY`): dùng cơ chế planned của delivery registry thay manifest đóng
  băng; `provider` sai là `422`; `DELETE` không body, idempotent. Thêm `AIK-CONTRACT-02` cho thiết kế DB logic
  (mẫu `ADMIN-CONTRACT-02`). Còn 8 task.
- 2026-11-16, `AIK-CONTRACT-02` `FROZEN` (cùng `ADMIN-CONTRACT-02` freeze lại sau unfreeze D-S5 cho `ADM-C13`–`C15`):
  thiết kế DB logic có 27 bảng, SHA SQL `be365773…`, DBML `4dc1f73c…`, `admin-audit-schema.test.mjs` `d5597f3d…`
  (đủ SHA trong task). Câu về ba bảng AIK trong `database/README.md` chuyển sang `AIK-DB-01`; migration `0008` chưa tạo.
- 2026-11-16, viết `AIK-DB-01` (`READY`): migration `0008_ai_provider_keys`, kiểu `bytea` bằng `customType`, trigger
  chỉ trên bảng events; case AIK-M01–M09, AIK-T17 (chuyển từ `AIK-BE-01`), AIK-T21. AIK-M09 chạy trên Compose local và
  là điều kiện trước `AIK-DB-APPLY-01`.
- 2026-11-16, `AIK-DB-01` `ACCEPTED` (084ce80): migration `0008_ai_provider_keys`, 27 bảng, AIK-M09 PASS trên Compose local.
  Sự cố: `0007`/`0008` bị áp nhầm lên Neon child branch `ep-noisy-snow` trước kế hoạch; không rollback, `AIK-DB-APPLY-01`
  chuyển thành xác minh. Còn `AIK-BE-01..03`, `AIK-DB-APPLY-01`, `AIK-GOV-CLOSE-01`.
- 2026-11-16, viết `AIK-BE-01` (`READY`): module mới `server/src/modules/ai-credentials/` (khoá chính, AES-256-GCM,
  `CredentialStore` Postgres có khóa advisory theo provider, `CredentialService`), chưa nối vào runtime. Case AIK-T01–T04,
  T15, T16, T19 và thêm AIK-B01–B04.
- 2026-11-16, `AIK-BE-01` `ACCEPTED` (f0910dc): module `ai-credentials` với 12 case PASS trên Compose local; chưa nối
  vào runtime. Còn `AIK-BE-02`, `AIK-BE-03`, `AIK-DB-APPLY-01`, `AIK-GOV-CLOSE-01`.
- 2026-11-16, viết `AIK-BE-02` (`READY`): resolver DB rồi env có cache và single-flight, `ProviderSource` cho ba
  service (vẫn nhận instance như cũ), route `auto` theo job, sức khỏe ghi qua `fetch` bọc, luật D6. Đóng TODO VERIFY
  T2–T4. Thêm E1–E6 (kho tắt đi đúng đường code cũ; giải mã lỗi thì fail kín, không rơi về env) và AIK-B05–B08.
- 2026-11-17, `AIK-BE-02` `ACCEPTED` (797e3a5): key AI lấy theo từng job, 12 case PASS trên Testcontainers, test hồi quy
  không sửa. Còn `AIK-BE-03`, `AIK-DB-APPLY-01`, `AIK-GOV-CLOSE-01`.
- 2026-11-17, viết `AIK-BE-03` (`READY`): 4 route admin khai báo đường dẫn đầy đủ trong `routes.ts` để công cụ contract
  thấy, probe bằng endpoint liệt kê model, giới hạn 5 / 60 s cho `POST /test`, luồng đầu cuối AIK-I01. Thêm dòng 5b
  `AIK-CONTRACT-03` (chuyển sang `delivered`), vì AIK-CONTRACT-01 giao việc đó cho "một task CONTRACT sau" mà kế hoạch chưa có.
- 2026-11-17, `AIK-BE-03` `ACCEPTED` (544327a): 4 route admin chạy sau guard admin, 14 case PASS; contract vẫn `planned`.
  Còn `AIK-CONTRACT-03`, `AIK-DB-APPLY-01`, `AIK-GOV-CLOSE-01`; TODO VERIFY T1 (`/models` của xkiro) còn mở.
- 2026-11-17, viết `AIK-CONTRACT-03` (`READY`): bỏ marker, đổi registry sang `delivered` theo tiền lệ
  `CONTRACT-ASSET-CONTENT-02`; sửa có kiểm soát AIK-C11, C12, C15 (đang ghim `planned`) và thêm AIK-D01–D04 so với mốc `4861f52`.
- 2026-11-18, `AIK-CONTRACT-03` `ACCEPTED` (b370141): 4 operation `delivered`, registry không còn entry `planned`. Mở phạm vi
  một dòng ở `api-contracts.test.mjs:177` (`aiProviders: {}`, tiền lệ `a2a5090`) vì spec bỏ sót test này. Còn `AIK-DB-APPLY-01`,
  `AIK-GOV-CLOSE-01`.
- 2026-11-18, viết `AIK-DB-APPLY-01` (`READY`, chỉ đọc): ADMIN-DB-APPLY-01 ghi endpoint `ep-noisy-snow-b36io6e9` thuộc
  `shared-dev`, trái với `current-state.md` (branch con). Bước đầu là xác định danh tính có thẩm quyền; nếu là shared-dev thì
  `0007`/`0008` đã ở trên DB dùng chung từ 2026-11-16 và cần báo nhóm. Áp lên shared-dev (nếu đích là branch con) là task riêng.
- 2026-11-18, `AIK-DB-APPLY-01` `ACCEPTED` (b0e1d7d): đích `.env` **là shared-dev** (`neon.branch_id = br-sweet-boat-b3p9u3p9`),
  đã có `0007`/`0008` từ 2026-11-16, 27 bảng, 9 migration, không ghi gì lên Neon. Không cần áp thêm; chủ repo cần gửi thông báo nhóm.
  `current-state.md` còn gọi đích là branch con, sửa ở `AIK-GOV-CLOSE-01`. Còn `AIK-GOV-CLOSE-01`.
- 2026-11-18, viết `AIK-GOV-CLOSE-01` (`READY`, `INTEGRATION`/`GOV`): cập nhật `current-state.md`, `database/README.md`,
  `.env.example`, `CLAUDE.md` và plan. Giữ cả bộ task AIK ở `ACTIVE` (checker từ chối `DONE` chưa qua lifecycle review); không sửa
  `server/README.md` vì đang đúng giới hạn độ dài.

### Nhật ký đóng tính năng (AIK-GOV-CLOSE-01, 2026-11-18)

- **Các task và commit đã chốt trước khi đóng** (thực tế trong repo từ `AIK-CONTRACT-01` đến `AIK-DB-APPLY-01` gồm 8 task — 7 dòng `ACCEPTED` và 1 task `FROZEN` tại commit `03e2dd3`; cộng `AI-KEYS-PLAN-01` đầu vào `47ea446` và `AIK-GOV-CLOSE-01` `9b8e0f9` là 10 file `tasks/AI*.md`):
  - [`AIK-CONTRACT-01`](AIK-CONTRACT-01.md): `ACCEPTED 2026-11-16 a6fa3cd` (ghi nhận tại `a432d74`) — 4 operation `planned`, schema `ai-provider-keys-v1.json`, entry `delivery-registry.json`, case `AIK-C01`–`C16`.
  - [`AIK-CONTRACT-02`](AIK-CONTRACT-02.md): `FROZEN` (2026-11-16 M2 duyệt trong chat, commit `03e2dd3`; giữ `FROZEN`, không có dòng `ACCEPTED`) — 3 bảng AIK trong `recut-db-v1.sql`/`.dbml` (27 bảng logic), unfreeze/freeze lại `ADMIN-CONTRACT-02` cho `ADM-C13`–`C15`, case `AIK-D01`–`D10`.
  - [`AIK-DB-01`](AIK-DB-01.md): `ACCEPTED 2026-11-16 084ce80` (ghi nhận tại `6f28f12`) — migration `0008_ai_provider_keys`, `schema.ts`, trigger append-only trên `ai_provider_credential_events`, 27 bảng / 9 migration, case `AIK-M01`–`M09`, `T17`, `T21`.
  - [`AIK-BE-01`](AIK-BE-01.md): `ACCEPTED 2026-11-16 f0910dc` (ghi nhận tại `ba7d2f0`) — module `ai-credentials` (AES-256-GCM, `loadCredentialMasterKey`, `PostgresCredentialStore`, `CredentialService`), case `AIK-T01`–`T04`, `T15`, `T16`, `T19`, `B01`–`B04`.
  - [`AIK-BE-02`](AIK-BE-02.md): `ACCEPTED 2026-11-17 797e3a5` (ghi nhận tại `0ed8c1a`) — `ProviderKeyResolver`, `ProviderSource<T>`, route `auto` theo job, ghi `ai_provider_health`, luật khởi động D6, case `AIK-T05`–`T11`, `B05`–`B08`.
  - [`AIK-BE-03`](AIK-BE-03.md): `ACCEPTED 2026-11-17 544327a` (ghi nhận tại `4861f52`) — 4 route admin `/api/v1/admin/ai-providers…`, `HttpKeyProbe` (`/models`), `SlidingWindowRateLimiter`, redact log, case `AIK-T12`–`T14`, `T18`, `T20`, `H01`–`H08`, `I01`.
  - [`AIK-CONTRACT-03`](AIK-CONTRACT-03.md): `ACCEPTED 2026-11-18 b370141` (ghi nhận tại `a2c51cd`) — bỏ marker `x-recut-delivery`, chuyển entry `AIK-CONTRACT-01` sang `delivered` với digest mới, case `AIK-D01`–`D04`.
  - [`AIK-DB-APPLY-01`](AIK-DB-APPLY-01.md): `ACCEPTED 2026-11-18 b0e1d7d` (ghi nhận tại `5f4b067`) — xác minh chỉ đọc có thẩm quyền rằng `.env` trỏ Neon `shared-dev` (`br-sweet-boat-b3p9u3p9`, `ep-noisy-snow-b36io6e9`), đã có `0007`/`0008` từ 2026-11-16 (`xmin 35841`), 9 migration, 27 bảng, 3 bảng AIK rỗng.
  - [`AIK-GOV-CLOSE-01`](AIK-GOV-CLOSE-01.md): `ACTIVE` (đang thực thi tại `HEAD 9b8e0f9`, cập nhật tài liệu sống và nhật ký đóng).
- **Quyết định vòng đời:** giữ toàn bộ bộ file (`AI-KEYS-PLAN-01.md` và các task `AIK-*` ở `status: ACTIVE` kèm dòng `ACCEPTED`; riêng `AIK-CONTRACT-02` giữ `status: FROZEN`), **không** đổi sang `DONE` và **không** xóa file nào. Lý do: `scripts/check-docs.mjs` từ chối `DONE` nếu ID chưa qua lifecycle review (`reviewedDoneTasks`/`reviewedClosures`), từ chối xóa task `READY`/`ACTIVE`/`PARTIAL`/`BLOCKED`/`FROZEN` đang có trong `HEAD`, và `AIK-CONTRACT-02` là nguồn `FROZEN` của thiết kế DB logic.
- **Việc còn mở:** (1) chủ repo gửi thông báo nhóm về Neon `shared-dev` (`0007`/`0008` đã có từ 2026-11-16, nếu chưa gửi); (2) TODO VERIFY T1 — xác minh endpoint `/models` của xkiro với nhà cung cấp thật (cần ủy quyền gọi thật riêng); (3) `AIK-FE-01` (giao diện admin, case `AIK-F01`–`F04`) tiếp tục hoãn; (4) lifecycle review riêng cho bộ task AIK (đề xuất `AIK-LIFECYCLE-REVIEW-01`) là tùy chọn.
- **Trạng thái kế hoạch:** giữ `status: ACTIVE`.
- 2026-11-18, `AIK-GOV-CLOSE-01` `ACCEPTED` (3c93c50): tài liệu sống đã cập nhật, tính năng đóng. Sửa nhãn loại task ở dòng 7
  (`GOVERNANCE_POLICY` → `INTEGRATION/GOV`, khớp frontmatter). Việc còn mở giữ nguyên như mục trên; thêm: test đăng ký Fastify trong
  `api-contracts.test.mjs` timeout 15 s ngẫu nhiên khi `tsx` khởi động lạnh (ba lần trong tính năng), cần task tooling riêng nếu muốn sửa.
- 2026-11-18, viết `AIK-SEED-01` (`READY`, ngoài 7 dòng của Delivery plan): theo yêu cầu chủ repo, seed dữ liệu mẫu lên Neon
  shared-dev qua đường ghi của ứng dụng (admin đầu tiên, 3 user mẫu, 2 project `[SEED]`, 2 job, lịch sử key giả `openai` không còn
  key hoạt động). Ngoại lệ có chủ đích với quy tắc cấm ghi để test trên shared-dev; preflight chỉ đọc rồi chờ xác nhận ghi riêng.
- 2026-11-18, `AIK-SEED-01` `ACCEPTED` (297fd2f): shared-dev có dữ liệu mẫu (dev owner là admin, 3 user `seed-aik-*`, 2 project
  `[SEED]`, 2 job mẫu, 3 event key giả `openai`, 0 key hoạt động); spec sửa trước khi ghi (UUID cho S2, bỏ đổi role ở S3).
