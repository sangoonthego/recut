---
task_id: AIK-BE-03
task_type: BE
owner: BE
feature: Admin HTTP routes for AI provider keys (list, put with verify, delete, test), upstream key probe, per-admin rate limit, log redaction and the end-to-end key rotation flow
status: ACTIVE
allowed_paths:
  - tasks/AIK-BE-03.md
  - server/src/modules/ai-credentials/**
  - server/src/fastify-app.ts
  - server/src/app/composition/**
  - tests/ai-provider-admin.test.ts
  - tests/database/ai-provider-admin-http.test.ts
protected_paths:
  - contracts/**
  - src/**
  - ai/**
  - database/**
  - docs/**
  - scripts/**
  - tests/governance/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/ai-credentials.test.ts
  - tests/ai-provider-resolution.test.ts
  - tests/database/ai-credentials-store.test.ts
  - tests/database/ai-provider-runtime.test.ts
  - tests/database/ai-provider-keys.test.ts
  - tests/backend-swagger.test.ts
  - tests/backend-architecture.test.ts
  - tests/database/admin-ops.test.ts
  - tests/database/admin-users-write.test.ts
  - tests/database/backend-swagger.test.ts
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - server/src/shared/**
  - server/src/infrastructure/**
  - server/src/integrations/**
  - server/src/workflows/**
  - server/src/app/bootstrap/**
  - server/src/app/server/**
  - server/src/main.ts
  - server/src/modules/admin/**
  - server/src/modules/auth/**
  - server/src/modules/control-script/**
  - server/src/modules/creative-angle/**
  - server/src/modules/product-profile/**
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-CONTRACT-01.md
  - tasks/AIK-BE-02.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - contracts/README.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/ai-provider-keys-v1.json
  - contracts/delivery-registry.json
---
# AIK-BE-03 — Route admin cho API key của provider AI

## Objective

Giao bốn operation đã có trong contract (AIK-CONTRACT-01, trạng thái `planned`) để admin xem trạng thái, đặt, xóa và
kiểm tra key AI qua HTTP:

| # | Route | Việc |
|---|---|---|
| O1 | `GET /api/v1/admin/ai-providers` | Trạng thái 4 provider |
| O2 | `PUT /api/v1/admin/ai-providers/{provider}/key` | Đặt key (mặc định kiểm tra với nhà cung cấp trước khi lưu) |
| O3 | `DELETE /api/v1/admin/ai-providers/{provider}/key` | Xóa key DB, quay về `.env` |
| O4 | `POST /api/v1/admin/ai-providers/{provider}/test` | Kiểm tra một key mà không lưu, có giới hạn tần suất |

Kèm theo: adapter gọi thử nhà cung cấp (probe), giới hạn tần suất theo admin, chặn key khỏi log, và luồng đầu cuối
AIK-I01: đổi key qua API, job kế tiếp dùng key mới, không restart.

Task này **không** sửa contract. Chuyển trạng thái registry sang `delivered` và bỏ nhãn `NOT IMPLEMENTED` trong Swagger là
việc của một task CONTRACT sau (`AIK-CONTRACT-03`).

## Context

- Nguồn ngữ nghĩa: [AIK-CONTRACT-01](AIK-CONTRACT-01.md) mục Scope 1–2 (operation, bảng response, DTO) và
  [AI-KEYS-PLAN-01](AI-KEYS-PLAN-01.md) D1, D4, D8, D10, D12, case AIK-T12–T14, T18, T20, AIK-I01. Khi hai nguồn khác
  nhau, contract thắng.
- Đã có từ [AIK-BE-01](AIK-BE-01.md) và [AIK-BE-02](AIK-BE-02.md): `CredentialService` (`setKey`, `removeKey`, `readKey`),
  `PostgresCredentialStore.list()`, `ProviderKeyResolver` (`resolve`, `invalidate`), `PostgresProviderHealthRecorder`,
  `classifyProviderHealthResponse`, và `BackendComposition.aiCredentials` khi kho key bật.
- Áp dụng [test-first](AI-KEYS-PLAN-01.md#test-first-contract). Test DB chỉ chạy Testcontainers. Upstream luôn là `fetch`
  giả. Không gọi nhà cung cấp thật.
- **Start gate:**
  - `tasks/AIK-BE-02.md` có dòng `ACCEPTED 2026-11-17 797e3a5`.
  - `git status --short` chỉ có `CLAUDE.md` đã sửa từ trước.
  - Người dùng nói rõ "bắt đầu AIK-BE-03". `READY` không phải lệnh chạy.

## Audit Before Change

Đã kiểm khi viết task (2026-11-17, HEAD `0ed8c1a`); agent phải kiểm lại.

| # | Sự thật | Nguồn |
|---|---|---|
| H1 | Hook `onRequest` toàn cục trả `401 UNAUTHORIZED` khi thiếu hoặc sai token, hoặc user `disabled`; gán `request.authUser` lấy từ DB mỗi request; đặt `Cache-Control: no-store` cho mọi response | `server/src/app/server/http.ts:79–104` |
| H2 | Scope admin dùng `isActiveAdmin(request.authUser)` → `403 FORBIDDEN`. `isActiveAdmin` được export từ `modules/admin/index.ts` | `modules/admin/adapters/inbound/http/routes.ts:19–27`, `modules/admin/index.ts:16` |
| H3 | Công cụ kiểm route của contract (`scanServerRoutes`) **chỉ** quét `server/src/fastify-app.ts` và `server/src/modules/<m>/adapters/inbound/http/routes.ts`; parser chỉ nhận lời gọi dạng `app.<method>('<chuỗi literal>')` và ghép thành `METHOD /path`. Route admin hiện có dùng đường dẫn tương đối trong file khác `routes.ts` nên không bị quét. `assertRouteCoverage` cho phép route của operation `contract-only` và bắt buộc có route khi operation `delivered` | `scripts/contracts.mjs:438–460`, `tests/governance/api-contracts.test.mjs:119–133` |
| H4 | Error handler trả `errorDto` với `details: {}` (không lộ `issues`); log `warn` cho 401/409/413/415/422 chỉ có `errorCode`, `statusCode`, `requestId`, `route`; log `error` cho ≥500 có `err` và `diagnostics` | `app/server/http.ts:106–131`, `shared/errors.ts:13–15` |
| H5 | Mẫu che log theo route: `childLoggerFactory` thay serializer `req` (URL có tham số) và `err` (thông báo chung) | `modules/admin/adapters/inbound/http/users-write-routes.ts:9–14` |
| H6 | `send(reply, status, schemaName, value)` validate response theo contract; tên DTO `AiProviderList`, `AiProviderStatus`, `AiProviderKeyTestResult` đã đăng ký trong `contracts/runtime.ts` | `app/server/http.ts:41–52`, `contracts/runtime.ts:8,19,45` |
| H7 | Repo chưa có cơ chế giới hạn tần suất nào; `public.json` chỉ có `429 RATE_LIMITED` cho O4 | grep, `public.json` |
| H8 | Base URL nhà cung cấp: xkiro `https://api.xkiro.com/v1`, groq `https://api.groq.com/openai/v1`, Gemini `https://generativelanguage.googleapis.com`; OpenAI dùng mặc định của SDK `https://api.openai.com/v1` | `ai/providers/qwen-chat.ts:6,58`, `ai/providers/control-script-gemini.ts:136` |
| H9 | Khi kho key tắt, `composeBackend` không tạo `aiCredentials` và không chạm bảng AIK (E1 của AIK-BE-02) | `app/composition/backend.ts` |
| H10 | Swagger gắn nhãn `NOT IMPLEMENTED` cho mọi operation `planned`; `SWG-002` khẳng định điều đó. Task này giữ nguyên | `tests/backend-swagger.test.ts:42–85` |
| H11 | Lỗi nền: `typecheck` exit 2, `npm test` 1 fail ở `error-handling.test.ts`, `docs:check` 23 lỗi, `test:governance` 34 fail ở `docs-layout.test.mjs`, `task:check` mặc định báo `CLAUDE.md`. `db:test` có thể fail chập chờn do container chậm (ADM-T23) | AIK-BE-02 |

Việc agent phải làm trước khi sửa:

1. Ghi dirty baseline và SHA-256 của `CLAUDE.md` (`fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`).
2. Kiểm lại H1–H11; đọc `.agents/skills/backend/SKILL.md` và mục placement của `app-architecture.md`; xếp layer mọi file
   mới trước khi tạo.
3. Kiểm Docker (`docker info`). Không có Docker thì case DB là `UNAVAILABLE`, task dừng ở `PARTIAL`.
4. Chạy baseline Validation Commands, ghi exit code.

## Scope

### Quyết định riêng của task này

| # | Quyết định | Lý do |
|---|---|---|
| F1 | Route nằm trong `server/src/modules/ai-credentials/adapters/inbound/http/routes.ts`, khai báo **đường dẫn đầy đủ** `/api/v1/admin/ai-providers…` bằng lời gọi `app.get/put/delete/post` trên một scope Fastify riêng có guard admin | H3: route phải được công cụ contract nhìn thấy, để `AIK-CONTRACT-03` chuyển sang `delivered` mà không sửa tooling |
| F2 | Guard admin được **tiêm** vào route (`isAdmin: (user) => boolean`); `fastify-app.ts` truyền `isActiveAdmin` của module admin. Module `ai-credentials` không import module admin | Giữ một nguồn chính sách D1, không import chéo module |
| F3 | Probe dùng endpoint **liệt kê model** (không tốn token): xkiro `GET {base}/models`, groq `GET {base}/models`, OpenAI `GET https://api.openai.com/v1/models` với `Authorization: Bearer`; Gemini `GET https://generativelanguage.googleapis.com/v1beta/models` với header `x-goog-api-key`. **Không** đặt key vào URL. Timeout 10 giây | D8 (URL cố định), không lộ key qua query string |
| F4 | Kết quả probe: 2xx → `ok`; 401/403 (và Gemini 400 `API_KEY_INVALID`) → `auth_rejected`; 429 → `quota_limited`; mọi kết quả khác (5xx, 408, mạng, timeout, 4xx khác kể cả 404) → `upstream_unavailable` | Enum kết quả của contract chỉ có 4 giá trị |
| F5 | `PUT` với `verify=true`: `ok` hoặc `quota_limited` → lưu (`verified=true`); `auth_rejected` → `422 AI_KEY_REJECTED`; `upstream_unavailable` → `503 AI_KEY_VERIFY_UNAVAILABLE`. Hai lỗi đều không lưu và không ghi event | 429 thường đến sau khi nhà cung cấp đã nhận key; D12 vẫn phân biệt qua sức khỏe |
| F6 | Kho key tắt: `GET` vẫn chạy (`storeEnabled=false`, chỉ thông tin `.env`, `health: null`, không truy vấn bảng AIK); `PUT`, `DELETE` → `503 CREDENTIAL_STORE_DISABLED`; `POST /test` vẫn chạy nhưng không ghi sức khỏe | Giữ E1: kho tắt không chạm bảng AIK |
| F7 | Giới hạn tần suất chỉ áp cho O4: mặc định **5 request mỗi 60 giây cho mỗi admin**, cửa sổ trượt, trong bộ nhớ process. Mọi request O4 đã qua guard admin đều bị tính, kể cả request sai body | Contract chỉ khai báo 429 cho O4; đếm cả request sai để không lách được |
| F8 | Sức khỏe: `POST /test` với body `{}` (kiểm key đang dùng) và `PUT` thành công có `verify=true` ghi kết quả probe vào `ai_provider_health`. Kiểm key ứng viên (`POST /test` có `apiKey`) **không** ghi gì | Sức khỏe mô tả key đang dùng, không phải key thử |
| F9 | `GET` lấy `source`/`last4` từ dòng DB (`store.list()`, **không** giải mã) rồi `.env`; dòng DB có nhưng giải mã lỗi vẫn hiện `source: "db"`, sức khỏe cho admin thấy `not_configured` sau job | Liệt kê không được phụ thuộc vào việc giải mã |

### Cấu trúc (đường dẫn gợi ý; được đổi tên file nhưng không đổi layer)

```text
server/src/modules/ai-credentials/
  domain/
    provider-catalog.ts        nhãn cố định, usedBy từ chế độ env (hàm thuần)
  application/
    ports/key-probe.ts         KeyProbe.probe(provider, apiKey) → ProbeResult
    ports/provider-health-reader.ts
    ai-provider-admin-service.ts   list / setKey / removeKey / test
    rate-limiter.ts            SlidingWindowRateLimiter (clock tiêm vào)
  adapters/
    inbound/http/routes.ts     registerAiProviderAdminRoutes(app, { service, isAdmin })
    outbound/http/key-probe.ts HttpKeyProbe (fetch tiêm vào, URL cố định theo F3)
    outbound/persistence/postgres-provider-health-reader.ts
```

### Service (`AiProviderAdminService`)

Constructor nhận: `credentials: CredentialService | null` (null = kho tắt), `store` (để `list`), `resolver`,
`healthReader | null`, `healthRecorder | null`, `probe`, `envKeys`, `usage` (bước nào dùng provider nào, tính từ env một
lần trong composition), `rateLimiter`, `clock`.

- **`list()`** → `AiProviderList`: `storeEnabled`, rồi đúng 4 provider theo thứ tự `xkiro`, `groq`, `openai`, `gemini`:
  - `source`: dòng DB (chỉ khi kho bật) → `db`; không có thì `.env` không rỗng → `env`; không có gì → `none`.
  - `configured` = `source !== 'none'`. `last4`: từ dòng DB hoặc 4 ký tự cuối key `.env`; `null` khi `none`.
  - `updatedAt`, `updatedBy`: chỉ khi `source = 'db'`, còn lại `null`.
  - `health`: dòng `ai_provider_health` hoặc `null`; kho tắt luôn `null`.
  - `usedBy`: theo `RECUT_AI_PROVIDER` (`product_profile`), `RECUT_ANGLE_PROVIDER` (`creative_angle`),
    `RECUT_SCRIPT_PROVIDER` (`control_script`): `qwen` → `xkiro`, `groq` → `groq`, `openai` → `openai`, `gemini` →
    `gemini`, `auto` → `xkiro` và `groq`, `fake` → không provider nào. Thứ tự `product_profile`, `creative_angle`,
    `control_script`, không trùng.
  - Nhãn: `xkiro` → `xkiro (Qwen)`, `groq` → `Groq`, `openai` → `OpenAI`, `gemini` → `Gemini`.
- **`setKey(actorUserId, provider, input)`**:
  1. Kho tắt → `CREDENTIAL_STORE_DISABLED`.
  2. `verify` (mặc định `true`) → probe; ánh xạ theo F5.
  3. `credentials.setKey({ provider, apiKey, actorUserId, verified: verify, reason: reason ?? null })`.
  4. `resolver.invalidate(provider)` **ngay sau** khi lưu thành công.
  5. Có `verify=true` → ghi sức khỏe theo F8.
  6. Trả trạng thái của provider đó (cùng dạng một phần tử của `list()`).
- **`removeKey(actorUserId, provider)`**: kho tắt → `CREDENTIAL_STORE_DISABLED`; `credentials.removeKey({ …, reason: null })`;
  `resolver.invalidate(provider)`; trả trạng thái (đã quay về `.env` hoặc `none`). Không có dòng thì vẫn trả `200`, không
  có event (idempotent).
- **`test(actorUserId, provider, input)`**:
  1. Giới hạn tần suất (F7) → vượt thì `RATE_LIMITED`.
  2. Có `apiKey` → probe key đó, không ghi gì.
  3. Không có → key đang dùng: kho bật thì `resolver.resolve(provider)`; kho tắt thì key `.env`. Không có key, hoặc
     `CredentialDecryptError` → `AI_PROVIDER_NOT_CONFIGURED`. Có key → probe, ghi sức khỏe nếu kho bật (F8).
  4. Trả `{ provider, result, testedAt }`.
- Lỗi của service mang `status` và `code` đúng bảng contract; **không** chứa key, kể cả một phần ngoài `last4`.

### HTTP (`routes.ts`)

- `registerAiProviderAdminRoutes(app, { service, isAdmin })`: tạo một scope bằng `app.register`, thêm hook `onRequest`
  trả `403 FORBIDDEN` khi `!isAdmin(request.authUser)`, rồi khai báo 4 route với **đường dẫn đầy đủ** bằng lời gọi
  `app.<method>('/api/v1/admin/ai-providers…', …)` để `scanServerRoutes` đọc được (F1). Nếu parser đòi tên biến `app` thì
  đặt tên tham số của plugin là `app`.
- Thứ tự kiểm: 401 (hook toàn cục) → 403 (guard) → `provider` sai → `422 VALIDATION_ERROR` → body sai → `422
  VALIDATION_ERROR` → logic service.
- Body: `validateContract('AiProviderKeyInput' | 'AiProviderKeyTestInput', body)` trong `try/catch`, lỗi thì ném `AppError(422,
  'VALIDATION_ERROR', 'Invalid AI provider key request.')` mới, **không** gắn `cause` hay `issues`. Query string phải rỗng.
- Response: `send(reply, 200, 'AiProviderList' | 'AiProviderStatus' | 'AiProviderKeyTestResult', value)`.
- Log: mọi route dùng `childLoggerFactory` theo mẫu H5: serializer `req` chỉ có `method` và URL mẫu (ví dụ
  `/api/v1/admin/ai-providers/:provider/key`), serializer `err` chỉ có `{ type: 'Error', message: 'AI provider admin request
  failed.' }`, `diagnostics` rỗng. Không bao giờ log body.
- `fastify-app.ts`: thêm `aiProviders?: AiProviderAdminService` vào `FastifyAppServices`; khi có thì gọi
  `registerAiProviderAdminRoutes(app, { service, isAdmin: isActiveAdmin })`. Không đổi route nào khác.

### Composition

- `composeBackend` luôn dựng `AiProviderAdminService` (kho bật hoặc tắt) và đưa vào `services.aiProviders`.
- Kho tắt: `credentials`, `healthReader`, `healthRecorder` là `null`; resolver chỉ `.env`; không query bảng AIK khi dựng.
- Seam test, mở rộng `ComposeBackendOptions.aiProviders`: dùng chung `fetch` hiện có cho probe; thêm
  `testRateLimit?: { max: number; windowMs: number }` và `clock?: () => Date`.

## Test Contract

Viết toàn bộ test trước, chạy thấy RED đúng lý do, rồi mới viết code. Lỗi do thiếu Docker là `UNAVAILABLE`. Sau baseline,
kỳ vọng bị khóa theo [quy trình test-first](AI-KEYS-PLAN-01.md#test-first-contract). Key là chuỗi giả sinh ngẫu nhiên.
Upstream là `fetch` giả, định tuyến theo URL, ghi lại URL và header của từng lần gọi.

**Unit** — `tests/ai-provider-admin.test.ts` (chạy bằng `npm test`):

| Case-ID | Given / When / Then |
|---|---|
| AIK-H01 | `HttpKeyProbe` với `fetch` giả: mỗi provider gọi đúng URL và method ở F3, key nằm trong header đúng (`Authorization: Bearer` hoặc `x-goog-api-key`), **không** có trong URL. Phân loại theo F4: 200 → `ok`; 401, 403 → `auth_rejected`; Gemini 400 có `API_KEY_INVALID` → `auth_rejected`; 429 → `quota_limited`; 404, 400 khác, 500, 503, `TypeError`, timeout (`AbortError`) → `upstream_unavailable`. Kết quả và lỗi của probe không chứa key |
| AIK-H02 | `SlidingWindowRateLimiter` với đồng hồ giả, 5 / 60 s: 5 lần đầu được phép, lần 6 bị chặn; admin khác không bị ảnh hưởng; 60 s sau lần đầu thì lại được phép |
| AIK-H03 | **Route được công cụ contract thấy:** chép `parseFastifyRoutes` từ `tests/governance/api-contracts.test.mjs` (không import file test đó), gọi `scanServerRoutes` trên repo thật → có đúng 4 khóa `GET /api/v1/admin/ai-providers`, `PUT …/{provider}/key`, `DELETE …/{provider}/key`, `POST …/{provider}/test`. `assertRouteCoverage` với registry thật không ném. Bản sao giả lập `delivered` (bỏ marker, đổi registry, tính lại digest, giống AIK-C12) cũng không ném |
| AIK-H04 | `usedBy` và nhãn (hàm thuần): ví dụ `RECUT_AI_PROVIDER=auto`, `RECUT_ANGLE_PROVIDER=groq`, `RECUT_SCRIPT_PROVIDER=gemini` → `xkiro: [product_profile]`, `groq: [product_profile, creative_angle]`, `gemini: [control_script]`, `openai: []`; mọi chế độ `fake` → tất cả rỗng |

**DB và HTTP** — `tests/database/ai-provider-admin-http.test.ts` (Testcontainers, `npm run db:test`). Dựng bằng
`composeBackend` thật + `buildFastifyApp` với logger ghi vào bộ đệm của test, gọi bằng `app.inject`. Tạo user `admin`,
`marketer`, `admin` bị `disabled` bằng cách các test DB admin hiện có đang làm:

| Case-ID | Given / When / Then |
|---|---|
| AIK-T12 | Với cả 4 route: không token → 401 `UNAUTHORIZED`; marketer hoạt động → 403 `FORBIDDEN`; admin bị `disabled` → 401; admin hoạt động → 200 với `Cache-Control: no-store`. Các request 401/403 không tạo dòng key, event hay sức khỏe nào và không gọi upstream |
| AIK-T13 | Body và tham số sai → 422 `VALIDATION_ERROR`, không ghi gì, không gọi upstream: provider `foo` ở O2–O4; thiếu `apiKey`; trường lạ; key 7 và 513 ký tự; key có khoảng trắng hoặc ký tự ngoài ASCII; `reason` rỗng và 501 ký tự; `verify` là chuỗi; O4 body có trường lạ. Body lỗi của response không có `details` nào ngoài `{}` |
| AIK-T14 | `PUT` với `verify` mặc định: upstream 401 → 422 `AI_KEY_REJECTED`; 503, lỗi mạng, 404 → 503 `AI_KEY_VERIFY_UNAVAILABLE`; cả hai không có dòng key, event hay đổi sức khỏe. Upstream 200 → 200, dòng key có, event `verified=true`, sức khỏe `ok`. Upstream 429 → lưu, `verified=true`, sức khỏe `quota_limited` (F5). `verify=false` → lưu mà **không** gọi upstream, event `verified=false`, sức khỏe không đổi |
| AIK-H05 | `GET` đúng ngữ nghĩa: `storeEnabled=true`; đúng 4 provider đúng thứ tự; một provider từ DB có `last4`, `updatedAt`, `updatedBy` = admin; một provider chỉ có `.env` có `source: "env"`, `last4` của key env, `updatedAt`/`updatedBy` null; một provider không có gì: `configured: false`, `last4: null`; `health` null khi chưa có dòng và đúng dòng khi có; `usedBy` theo env. Dòng DB mã hóa bằng khoá chính khác vẫn hiện `source: "db"` (F9) |
| AIK-H06 | `DELETE`: có dòng DB và có `.env` → 200, `source: "env"`, event `key.removed`; gọi lại → 200, không có event mới. Không có `.env` → `source: "none"` |
| AIK-H07 | **Kho tắt (F6):** không có `RECUT_CREDENTIAL_KEY`, trong DB có sẵn dòng key và dòng sức khỏe. `GET` → `storeEnabled: false`, `source` theo `.env`, `health` null. `PUT`, `DELETE` → 503 `CREDENTIAL_STORE_DISABLED`, không gọi upstream, các bảng AIK không đổi. `POST /test` `{}` với key env → 200, bảng sức khỏe không đổi |
| AIK-H08 | `POST /test` với `{}`: kho bật, có key DB → probe đúng key DB và ghi sức khỏe; không có key nào → 409 `AI_PROVIDER_NOT_CONFIGURED`; dòng DB giải mã lỗi → 409, không probe |
| AIK-T20 | `testRateLimit` 3 / 60 s và đồng hồ giả: admin A gọi `POST /test` 3 lần → 200, lần 4 → 429 `RATE_LIMITED` không gọi upstream; request body sai cũng bị đếm (F7); admin B vẫn 200; sau 60 s admin A lại 200. Kiểm key ứng viên (`{ apiKey }`) không tạo dòng key, event hay sức khỏe nào |
| AIK-T18 | **Không rò key.** Trong suốt file test, gom: mọi response body và header, mọi dòng log của logger, mọi cột của `ai_provider_credentials` trừ ba cột byte mã hóa, `ai_provider_credential_events`, `ai_provider_health`, `ai_runs` (`config`, `input_snapshot`), `jobs` (`error_code`, `error_message`). Không nơi nào chứa key đầy đủ hay phần đầu `key.slice(0, -4)` của bất kỳ key nào đã dùng. Thêm một ca ép lỗi 500 trong `PUT` (store giả ném lỗi có chứa key trong `message`): response là 500 `INTERNAL_ERROR`, log không chứa key |
| AIK-I01 | **Đầu cuối, không restart:** kho bật, `RECUT_AI_PROVIDER=qwen`, `XKIRO_API_KEY` = E trong env. `PUT` key A (`verify=false`) → chạy job Product Profile → upstream nhận A. `PUT` key B → job kế tiếp nhận B. `DELETE` → job kế tiếp nhận E. `GET` sau mỗi bước hiện đúng `source` và `last4`. Không dựng lại composition hay app giữa các bước |

**Hồi quy (không được sửa):** mọi file test trong `protected_paths`, gồm `tests/backend-swagger.test.ts` (`SWG-002` vẫn thấy 4
operation mang nhãn `NOT IMPLEMENTED`), `tests/governance/ai-provider-keys-contract.test.mjs` (AIK-C12 vẫn PASS khi đã có route)
và `tests/governance/api-contracts.test.mjs`.

## Out of Scope

- Sửa contract, registry, Swagger (`AIK-CONTRACT-03` chuyển sang `delivered`).
- Sửa `ai/**`, schema, migration, resolver hay provider source của AIK-BE-02 (chỉ dùng qua surface đã export; cần đổi
  hành vi của chúng là HARD_STOP).
- Giao diện admin, cảnh báo email, xoay khoá chính, nhiều key mỗi provider.
- Thêm `RECUT_CREDENTIAL_KEY` vào `.env.example`, sửa `server/README.md`, `docs/**` (để `AIK-GOV-CLOSE-01`).
- Gọi nhà cung cấp thật, kể cả để xác minh endpoint `/models` của xkiro (TODO VERIFY T1 của kế hoạch còn mở; ghi vào báo
  cáo, không tự gọi).

## Allowed Paths

Theo frontmatter. Sửa ngoài danh sách thì làm theo [tasks/README.md](README.md#supporting-change-records): ghi
`supporting_changes` **trước** khi sửa, chỉ khi file đó không nằm trong `protected_paths`; nằm trong `protected_paths` là
HARD_STOP.

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Giữ nguyên `CLAUDE.md`.

## Implementation Requirements

1. Làm Audit Before Change, ghi kết quả vào Active teamwork summary.
2. Viết `tests/ai-provider-admin.test.ts` và `tests/database/ai-provider-admin-http.test.ts` theo Test Contract. Tên mỗi test
   bắt đầu bằng Case ID.
3. Chạy baseline hai file test, ghi exit code, case RED và SHA-256 hai file, rồi khóa kỳ vọng.
4. Cài đặt: domain catalog → port → probe → rate limiter → health reader → service → routes → `fastify-app.ts` → composition.
5. Sau mỗi vòng sửa chạy lại hai file test mới và các test hồi quy.
6. Chạy toàn bộ Validation Commands. Giữ `status: ACTIVE`, dừng chờ người dùng chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu:
- cần sửa contract, registry, `scripts/**`, `ai/**`, schema, migration hoặc file nào trong `protected_paths`;
- response đúng contract mà không thể có (ví dụ cần trường hay mã lỗi chưa khai báo);
- một test hồi quy chỉ qua được khi sửa test đó;
- cần thêm dependency (kể cả `@fastify/rate-limit`);
- cần gọi nhà cung cấp thật;
- bất kỳ lệnh nào chạy với `DATABASE_URL` không phải URL Testcontainers;
- chưa có lệnh "bắt đầu AIK-BE-03".

Không bao giờ:
- dùng key thật, đọc hay in giá trị trong `.env`;
- `git stash` (repo dùng `core.autocrlf=true`);
- tạo `.recut-data/` hay worktree lồng (bỏ qua `.claude/worktrees/` có sẵn);
- stage, commit, push, đổi nhánh;
- đổi `status` sang `DONE` hoặc tự ghi `ACCEPTED`.

## Validation Commands

```bash
npx tsx --test tests/ai-provider-admin.test.ts
npx tsx --test tests/ai-provider-resolution.test.ts tests/ai-credentials.test.ts tests/backend-swagger.test.ts
node --test tests/governance/ai-provider-keys-contract.test.mjs tests/governance/api-contracts.test.mjs tests/governance/delivery-registry.test.mjs
npm run db:test
npm test
npm run test:governance
npm run typecheck
npm run lint
npm run boundaries:check
node --import tsx --test tests/backend-architecture.test.ts
npm run contracts:validate
npm run contracts:check
npm run docs:check
npm run task:check -- --task AIK-BE-03 --validate
npm run task:check -- --task AIK-BE-03
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật của từng lệnh. Lỗi nền H11 liệt kê riêng và
phải chứng minh không tăng (riêng `test:governance`: vẫn đúng 34 fail, tất cả ở `docs-layout.test.mjs`). Nếu `db:test` fail ở
case khác AIK do container chậm, chạy lại riêng file đó và ghi cả hai kết quả.

## Acceptance Criteria

- Bốn route đúng bảng response của AIK-CONTRACT-01; mọi response 200 qua `send` theo DTO contract.
- Chỉ admin hoạt động dùng được; 401/403 không gây ghi DB hay gọi upstream.
- `PUT` kiểm key trước khi lưu theo F5; lưu xong job kế tiếp dùng key mới ngay (AIK-I01), không restart.
- `DELETE` idempotent, quay về `.env`; kho tắt trả 503 cho ghi và không chạm bảng AIK.
- `POST /test` giới hạn tần suất theo admin; kiểm key ứng viên không ghi gì.
- Không key nào xuất hiện trong response, log (kể cả log lỗi 500), DB hay thông báo lỗi.
- Route được `scanServerRoutes` thấy với đường dẫn đầy đủ; mô phỏng `delivered` qua `assertRouteCoverage`.
- AIK-T12–T14, T18, T20, AIK-H01–H08, AIK-I01 PASS; test hồi quy PASS không sửa; không có fail mới ở `npm test`, `db:test`,
  `test:governance`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm:
- TEST CONTRACT (đường dẫn, SHA baseline và SHA cuối), BASELINE, CASE COVERAGE;
- danh sách file mới hoặc sửa theo layer;
- bảng hồi quy (từng file test có sẵn, kết quả, xác nhận không sửa);
- bảng ánh xạ lỗi service → HTTP status → mã lỗi cho 4 route;
- TODO VERIFY còn mở: endpoint `/models` của xkiro chưa được xác minh với dịch vụ thật.

`CURRENT-STATE UPDATED`: `NO`, chuyển cho `AIK-GOV-CLOSE-01`, kèm sự kiện cần ghi: 4 route admin AI provider đã chạy nhưng
contract vẫn `planned` tới `AIK-CONTRACT-03`.

## Active teamwork summary

- ACCEPTED 2026-11-17 544327a (người dùng duyệt trong chat: "Chấp nhận, commit"). Kiểm lại: `db:test` 213/213, unit và
  hồi quy 21/21, governance contract 49/49, `backend-architecture` 12/12, `boundaries:check`, `contracts:validate`/`check`,
  lint; `npm test` và `test:governance` chỉ còn lỗi nền (1 và 34, cả 34 ở `docs-layout.test.mjs`). Còn mở: TODO VERIFY
  endpoint `/models` của xkiro với dịch vụ thật.
- 2026-11-17: viết task từ AI-KEYS-PLAN-01 và AIK-CONTRACT-01 sau khi AIK-BE-02 `ACCEPTED` (797e3a5); `READY`, chưa chạy.
  Audit H1–H11 làm khi viết task. Thêm F1–F9: route khai báo đường dẫn đầy đủ trong `routes.ts` để công cụ contract thấy
  (H3), guard admin tiêm từ `fastify-app.ts`, probe bằng endpoint liệt kê model, `PUT` lưu khi probe `ok` hoặc
  `quota_limited`, giới hạn 5 / 60 s cho O4. Thêm AIK-H01–H08. Phát hiện cần thêm `AIK-CONTRACT-03` để chuyển 4 operation sang
  `delivered` sau task này.
- 2026-11-17 (Audit Before Change, HEAD `d98a8c1b3cd4014cca816dac7bb8b34b48e2a2d4`, nhánh `feat/change_apikey_AI`):
  - Start gate đạt: `tasks/AIK-BE-02.md` có `- ACCEPTED 2026-11-17 797e3a5`; `git status --short` rỗng (người dùng đã commit
    `CLAUDE.md` ở `d98a8c1`, SHA-256 baseline `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`, giữ
    nguyên); Docker Engine `28.4.0`. Đổi `status: ACTIVE`.
  - Kiểm lại H1–H11 trong source: khớp toàn bộ (`http.ts`, `modules/admin/index.ts:16`, `scripts/contracts.mjs:447-460`,
    `users-write-routes.ts:9-14`, `contracts/runtime.ts`, `ai/providers/{qwen-chat,control-script-gemini}.ts`,
    `fastify-app.ts`, `backend-swagger.test.ts`). Đóng mở rộng H3: `parseFastifyRoutes` đòi biến định danh `app` và tham
    số đầu là chuỗi literal đầy đủ (`/api/v1/admin/ai-providers...`), nên trong `routes.ts` bọc `server.register(async (app) => ...)`
    không prefix.
  - Xếp layer file mới/sửa (theo `.agents/skills/backend/SKILL.md` và `docs/architecture/app-architecture.md`):
    - Domain (`ai-credentials/domain/provider-catalog.ts`): nhãn cố định và hàm thuần `resolveProviderUsage`.
    - Application Ports (`ai-credentials/application/ports/{key-probe,provider-health-reader}.ts`).
    - Application (`ai-credentials/application/{rate-limiter,ai-provider-admin-service}.ts`): `SlidingWindowRateLimiter`, `AiProviderAdminService`.
    - Outbound Adapters (`ai-credentials/adapters/outbound/http/key-probe.ts`,
      `ai-credentials/adapters/outbound/persistence/postgres-provider-health-reader.ts`).
    - Inbound Adapter (`ai-credentials/adapters/inbound/http/routes.ts`): `registerAiProviderAdminRoutes`.
    - Module Surface (`ai-credentials/index.ts`), HTTP Wiring (`server/src/fastify-app.ts`), Composition (`server/src/app/composition/backend.ts`).
  - Baseline Validation Commands tại `HEAD d98a8c1`:
    - Regression unit (`ai-provider-resolution`, `ai-credentials`, `backend-swagger`): exit `0` (`17/17` pass).
    - Governance (`ai-provider-keys-contract`, `api-contracts`, `delivery-registry`): exit `0`.
    - `node --import tsx --test tests/backend-architecture.test.ts`: exit `0` (`12/12` pass).
    - `npm.cmd run lint`: exit `0` (`0` errors, `32` warnings nền); `boundaries:check`: exit `0`;
      `contracts:validate`: exit `0`; `contracts:check`: exit `0`; `git diff --check`: exit `0`.
    - `npm.cmd run task:check -- --task AIK-BE-03 --validate`: exit `0`; `task:check -- --task AIK-BE-03`: exit `0`.
    - `npm.cmd run db:test`: exit `0` (`203/203` pass, `28` suites).
    - `npm.cmd run typecheck`: exit `2` (lỗi nền H11 `vite.config.ts(4,36)`).
    - `npm.cmd run docs:check`: exit `1` (`23` lỗi nền H11).
    - `npm.cmd run test:governance`: exit `1` (`373` pass, `34` fail nền H11 đều ở `docs-layout.test.mjs`).
    - `npm.cmd test`: exit `1` (`498` pass, `2` fail: `error-handling.test.ts` nền H11 và `ADM-T86` `admin-route-delivery.test.ts`
      timeout plugin `registerApiDocumentation` 14.2s khi chạy song song; chạy lẻ `tests/admin-route-delivery.test.ts` exit `0`, `14/14` pass).
  - Baseline Test-First RED (kỳ vọng đã khóa sau khi ghi):
    - `tests/ai-provider-admin.test.ts`: SHA-256 `135270a55a972c362609cdab2b91e808de3d10ae8d1cd0f953ebf3ce1fd60803`,
      ESLint 0 lỗi, chạy `npx.cmd --no-install tsx --test tests/ai-provider-admin.test.ts` → exit `1`, **4/4 RED**
      (`AIK-H01` thiếu `HttpKeyProbe`, `AIK-H02` thiếu `SlidingWindowRateLimiter`, `AIK-H03` thiếu route trong
      `ai-credentials/adapters/inbound/http/routes.ts`, `AIK-H04` thiếu `AI_PROVIDER_LABELS` / `resolveProviderUsage`).
    - `tests/database/ai-provider-admin-http.test.ts`: SHA-256 `57b53c7145bc393ede1ea051d086e1f129cbd50fcc7511356fad9ced3036c0a9`,
      ESLint 0 lỗi, chạy `npx.cmd --no-install tsx --test tests/database/ai-provider-admin-http.test.ts` → exit `1`,
      **10/10 RED** (`AIK-T12`–`T14`, `H05`–`H08`, `T20`, `I01` trả `404 NOT_FOUND` vì route chưa mount; `AIK-T18` thiếu `AiProviderAdminService`).
  - Điều chỉnh truy vấn SQL trong test sai tên cột/giá trị so với schema đã đóng băng (`ai_provider_credential_events`):
    - `tests/database/ai-provider-admin-http.test.ts` (`AIK-T14`, `AIK-H06`): sửa tên cột `last4_after`, action `'key.set'`, và lọc `last4_before` / sắp theo `created_at` khớp `server/src/shared/database/schema.ts` (không nới hay đổi ngữ nghĩa assertion/kỳ vọng); SHA-256 trung gian: `504141ffdf164b4b471b85828eaf04741409f59a2aa71ee1ffc75bb99534c0a1`.
  - Điều chỉnh kiểu TypeScript cho khớp `tsconfig.foundation.json` (`strict: true`, không đổi logic/assertion test):
    - `tests/ai-provider-admin.test.ts`: nạp `scripts/contracts.mjs` qua `loadContractsScript()` với kiểu `ContractsScriptModule` (tránh `TS7016` do file `.mjs` không có `.d.ts`); SHA-256 hiện tại: `9a55c0093c0f1b3f4eec1e7bd01c138418990db7414e7d625862a444a017c235`.
    - `tests/database/ai-provider-admin-http.test.ts`: dùng `InjectOptions` / `LightMyRequestResponse` từ `fastify` cho wrapper `app.inject` và `invalidRequests` (tránh lỗi suy luận overload `app.inject` trong `tsc`); SHA-256 hiện tại: `d5457d64c4f5cd7a5b2917c5d06c8d54924547dcf57aa40cea39ff0f076d86ab`.
    - `status` frontmatter giữ `ACTIVE` theo quy trình bàn giao.
