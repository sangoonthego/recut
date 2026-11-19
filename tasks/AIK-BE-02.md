---
task_id: AIK-BE-02
task_type: BE
owner: BE
feature: Per-job AI provider key resolution (DB then env), provider sources for Product Profile, Creative Angle and Control Script, per-job auto routes, provider health recording and the D6 startup rule
status: ACTIVE
allowed_paths:
  - tasks/AIK-BE-02.md
  - server/src/modules/ai-credentials/**
  - server/src/shared/kernel/provider-source.ts
  - server/src/integrations/ai/**
  - server/src/workflows/generate-product-profile/service.ts
  - server/src/workflows/creative-angle/service.ts
  - server/src/modules/control-script/application/use-cases/control-script-service.ts
  - server/src/app/composition/**
  - tests/ai-provider-resolution.test.ts
  - tests/database/ai-provider-runtime.test.ts
protected_paths:
  - contracts/**
  - src/**
  - ai/**
  - database/**
  - docs/**
  - tests/governance/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/ai-credentials.test.ts
  - tests/database/ai-credentials-store.test.ts
  - tests/qwen-product-profile.test.ts
  - tests/creative-angle.test.ts
  - tests/backend-control-script-provider.test.ts
  - tests/backend-qwen-script-provider.test.ts
  - tests/groq-demo.test.ts
  - tests/job-regression.test.ts
  - tests/product-profile.test.ts
  - tests/backend-architecture.test.ts
  - tests/database/foundation.test.ts
  - tests/database/job-regression.test.ts
  - tests/database/auth.test.ts
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - server/src/shared/database/**
  - server/src/shared/persistence/**
  - server/src/shared/errors.ts
  - server/src/shared/kernel/provider-route.ts
  - server/src/shared/kernel/canonical-json.ts
  - server/src/infrastructure/**
  - server/src/app/bootstrap/**
  - server/src/app/server/**
  - server/src/fastify-app.ts
  - server/src/main.ts
  - server/src/modules/admin/**
  - server/src/modules/auth/**
  - server/src/modules/creative-angle/**
  - server/src/modules/product-profile/**
  - server/src/modules/control-script/domain/**
  - server/src/modules/control-script/adapters/**
  - server/src/modules/control-script/application/ports/**
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-BE-01.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - database/README.md
referenced_contracts:
  - contracts/schemas/ai-provider-keys-v1.json
  - contracts/README.md
---
# AIK-BE-02 — Mỗi job lấy key mới nhất (resolver, provider source, sức khỏe, luật khởi động)

## Objective

Nối module `ai-credentials` (đã có từ [AIK-BE-01](AIK-BE-01.md)) vào runtime, để **mỗi job AI lấy key hiện hành khi
bắt đầu** thay vì dùng key đóng cứng lúc khởi động. Cụ thể:

1. **`ProviderKeyResolver`:** key lấy từ DB trước, rồi `.env`, rồi "chưa cấu hình". Có cache TTL, single-flight và
   hàm làm mất hiệu lực cache.
2. **`ProviderSource<T>`:** Product Profile, Creative Angle và Control Script gọi `acquire()` mỗi job để có provider
   dùng key hiện hành. Chế độ `auto` tính danh sách route theo key có thật ở thời điểm job bắt đầu.
3. **Ghi sức khỏe** `ai_provider_health` theo kết quả HTTP của từng lần gọi nhà cung cấp.
4. **Luật khởi động D6:** thiếu `RECUT_CREDENTIAL_KEY` thì mọi thứ y như hôm nay; có khoá chính thì thiếu key không còn
   chặn khởi động, job fail với `AI_PROVIDER_NOT_CONFIGURED`.

Task này **không** thêm route HTTP, không đổi contract, không đổi schema. Route admin thuộc `AIK-BE-03`.

## Context

- Nguồn ngữ nghĩa: [AI-KEYS-PLAN-01](AI-KEYS-PLAN-01.md) — D4, D5, D6, D7, D12; mục "Hành vi backend" ý 2–7; case
  AIK-T05–T11.
- Đã có: module `server/src/modules/ai-credentials/` (`CredentialService.readKey`, `loadCredentialMasterKey`,
  `AesGcmCredentialCipher`, `PostgresCredentialStore`), bảng `ai_provider_health` (migration `0008`).
- Contract: `Error.code` của Job là chuỗi tự do; `AI_PROVIDER_NOT_CONFIGURED` đã được ghi trong `contracts/README.md`
  bởi AIK-CONTRACT-01. Task này **không** sửa contract (TODO VERIFY T3 của kế hoạch: đã đóng).
- Áp dụng [test-first](AI-KEYS-PLAN-01.md#test-first-contract). Test DB chỉ chạy Testcontainers; không chạm Neon.
  Upstream luôn là `fetch` giả; không gọi dịch vụ thật.
- **Start gate:**
  - `tasks/AIK-BE-01.md` có dòng `ACCEPTED 2026-11-16 f0910dc`.
  - `git status --short` chỉ có `CLAUDE.md` đã sửa từ trước.
  - Người dùng nói rõ "bắt đầu AIK-BE-02". `READY` không phải lệnh chạy.

## Audit Before Change

Đã kiểm khi viết task (2026-11-16, HEAD `ba7d2f0`); agent phải kiểm lại.

| # | Sự thật | Nguồn |
|---|---|---|
| R1 | `composeBackend(database, foundation, env, options)` dựng provider **một lần**: `productIntelligenceProvider(env)`, `creativeAngleProviderFactory(env)`, `environmentScriptProvider(env)`; chế độ `auto` dùng `modelRouteConfigs(step, env)`. Thiếu key thì ném lỗi ngay khi compose | `app/composition/backend.ts:55–103`, `integrations/ai/{provider-factory,creative-angle,model-route}.ts` |
| R2 | Ba service nhận **instance** provider cùng `route?: ProviderRoute<T>`; `processNext` gọi `dispatchProvider(this.provider, this.route, invoke)`. `route` chỉ có khi chế độ là `auto` | `workflows/generate-product-profile/service.ts:69–74,224`, `workflows/creative-angle/service.ts:9,57`, `modules/control-script/application/use-cases/control-script-service.ts:11–13,64` |
| R3 | `simulated` trong `JobAccepted` đọc đồng bộ `this.provider.descriptor.simulated` khi tạo job | cùng các file R2 (`startGeneration`, `generate`) |
| R4 | `this.route` còn được dùng như cờ "đang chạy auto": Product Profile kiểm `modelVersion` khi có route (dòng 238); Control Script tính thời hạn chung cho cả route (`remaining`) | `service.ts:238`, `control-script-service.ts:69` |
| R5 | `dispatchProvider` chỉ failover khi lỗi có `providerUnavailable === true` và run đã ghi | `shared/kernel/provider-route.ts` |
| R6 | Job fail với `retryable=true` thành `FAILED_RETRYABLE` (nếu còn lượt), người dùng gọi retry để chạy lại; worker chỉ nhận job `QUEUED` | `shared/persistence/postgresCreativeAngleRepository.ts:162–182,243–252`, tương tự Product Profile và Control Script |
| R7 | Cả bốn client đều nhận được `fetch`: `QwenChatConfig.fetch`, `GeminiControlScriptConfig.fetch`. Riêng `OpenAiProductIntelligenceProvider` (trong `server/src/integrations/ai/`, thuộc BE) **chưa** nhận `fetch` | `ai/providers/qwen-chat.ts:33–39`, `ai/providers/control-script-gemini.ts:111–115`, `integrations/ai/openai-product-intelligence.ts:35–46` |
| R8 | Mã HTTP chi tiết không đi qua được lớp capability (chỉ còn cờ `providerUnavailable`); vì vậy phân loại sức khỏe phải làm ở tầng `fetch` (TODO VERIFY T2 của kế hoạch: đóng theo hướng này, **không** sửa `ai/`) | `qwen-chat.ts:20–31,94–104` |
| R9 | `providersInFlight` trong `qwen-chat.ts` là biến cấp module theo tên provider, nên tạo instance mới không làm mất giới hạn một request mỗi provider | `qwen-chat.ts:7,70–72` |
| R10 | Các test hiện có khẳng định lỗi khởi động khi thiếu key, với env **không** có `RECUT_CREDENTIAL_KEY`: CS-GC-002, `qwen-product-profile.test.ts:39`, `creative-angle.test.ts:30`, `groq-demo.test.ts` (`modelRouteConfigs`). Nhiều test dựng service trực tiếp bằng instance provider | `tests/*.test.ts`, `tests/database/{foundation,job-regression,auth}.test.ts` |
| R11 | Test hiện có giả `fetch` bằng cách thay `globalThis.fetch` **sau** khi dựng provider | `tests/qwen-product-profile.test.ts:28–33` |
| R12 | Lỗi nền như B8 của AIK-BE-01: `typecheck` exit 2, `npm test` 1 fail ở `error-handling.test.ts`, `docs:check` 23 lỗi, `test:governance` 34 fail, `task:check` mặc định báo `CLAUDE.md`. `db:test` có thể fail chập chờn ở ADM-T23 do container khởi động chậm | AIK-BE-01 |

Việc agent phải làm trước khi sửa:

1. Ghi dirty baseline và SHA-256 của `CLAUDE.md` (`fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`).
2. Kiểm lại R1–R12; đọc `.agents/skills/backend/SKILL.md` và mục placement của `app-architecture.md`; xếp layer mọi
   file mới trước khi tạo.
3. Kiểm Docker (`docker info`). Không có Docker thì case DB là `UNAVAILABLE`, task dừng ở `PARTIAL`.
4. Chạy baseline Validation Commands, ghi exit code.

## Scope

### Quyết định riêng của task này (bổ sung D1–D12)

| # | Quyết định | Lý do |
|---|---|---|
| E1 | Khi **kho key tắt** (không có `RECUT_CREDENTIAL_KEY`): đi đúng đường code hiện tại. Không đọc hay ghi bất kỳ bảng AIK nào, không bọc `fetch`, không ghi sức khỏe | D6 "y như hôm nay"; Neon shared-dev có thể chưa có `0008`, nên deploy code này vẫn an toàn khi chưa bật |
| E2 | Khi có dòng key trong DB mà **giải mã thất bại** (đổi khoá chính, dữ liệu hỏng): fail kín. Job fail `AI_PROVIDER_NOT_CONFIGURED` (retryable), sức khỏe `not_configured`, **không** rơi về key `.env` | Admin đã chủ động đặt key DB; rơi về `.env` một cách im lặng sẽ che lỗi |
| E3 | Phân loại sức khỏe bằng cách **bọc `fetch`** truyền vào client, không đọc thông báo lỗi của capability | R8; không phải sửa `ai/` |
| E4 | Ghi sức khỏe là **best-effort**: lỗi ghi bị nuốt, không làm job fail, không đổi response trả cho SDK | Sức khỏe chỉ để admin xem |
| E5 | Constructor của ba service nhận **hoặc** instance (như cũ) **hoặc** `ProviderSource<T>`. Instance được bọc thành nguồn cố định | Giữ nguyên mọi test và lời gọi hiện có (R10) |
| E6 | Không sửa `dispatchProvider`. Service gọi `acquire()` rồi truyền `primary` và `route` dựng từ kết quả vào `dispatchProvider` như cũ | Giữ ngữ nghĩa failover đã được test |

### Resolver (`server/src/modules/ai-credentials/application/provider-key-resolver.ts`)

```ts
type ResolvedKey = { apiKey: string; source: 'db' | 'env' };
class ProviderKeyResolver {
  constructor(deps: {
    readStored: ((provider: AiProviderId) => Promise<{ apiKey: string } | null>) | null; // null = kho tắt
    envKeys: Partial<Record<AiProviderId, string>>;   // giá trị đã trim; composition đọc env, resolver thì không
    ttlMs?: number;                                  // mặc định 30000
    clock?: () => number;                            // mặc định Date.now
  });
  resolve(provider: AiProviderId): Promise<ResolvedKey | undefined>;
  invalidate(provider?: AiProviderId): void;         // không truyền thì xóa cả cache
}
```

- **Thứ tự (D4):** dòng DB có và giải mã được → `source: 'db'`. Không có dòng → key `.env` không rỗng → `'env'`. Không có
  gì → `undefined`. `readStored` là `null` → chỉ dùng `.env`, không bao giờ chạm DB.
- **Giải mã thất bại (E2):** `CredentialDecryptError` đi lên nguyên dạng; **không** rơi về `.env`.
- **Cache:** theo provider, gồm cả kết quả `undefined`. Hết `ttlMs` thì đọc lại. `invalidate` có hiệu lực ngay.
  Lỗi (DB, giải mã) **không** được cache.
- **Single-flight:** nhiều lời gọi `resolve` cùng provider khi chưa có cache dùng chung **một** lần `readStored`. Nếu
  `invalidate` xảy ra trong lúc đang đọc, kết quả của lần đọc cũ không được ghi vào cache.
- Plaintext chỉ nằm trong bộ nhớ. `util.inspect(resolver, { showHidden: true, depth: Infinity })` và
  `JSON.stringify(resolver)` không được chứa key (dùng trường `#private` hoặc closure).

### Provider source (`server/src/shared/kernel/provider-source.ts` và `server/src/integrations/ai/`)

```ts
// shared/kernel/provider-source.ts — chỉ kiểu và hàm thuần, không import module nào
interface ProviderSelection<T> { readonly primary: T; readonly backups: readonly T[]; readonly routed: boolean }
interface ProviderSource<T> { readonly simulated: boolean; acquire(): Promise<ProviderSelection<T>> }
class ProviderNotConfiguredError extends Error { readonly code = 'AI_PROVIDER_NOT_CONFIGURED'; readonly providers: readonly string[] }
function fixedProviderSource<T extends { descriptor: { simulated: boolean } }>(primary: T, backups?: readonly T[]): ProviderSource<T>;
function isProviderSource<T>(value: T | ProviderSource<T>): value is ProviderSource<T>;
```

- `routed` = chế độ env là `auto` (thay cho việc dùng `this.route` làm cờ, R4). Nguồn cố định: `routed` = có `backups`
  được truyền vào (giữ đúng hành vi cũ khi test truyền `route`).
- `simulated` biết ngay từ chế độ env (`fake` → `true`, còn lại `false`), **không** cần key, không chạm DB.
- `ProviderNotConfiguredError.message` chỉ nêu tên provider, không có key.

Hiện thực theo key (đặt trong `server/src/integrations/ai/`, ví dụ `provider-sources.ts`):

- Chế độ đơn (`qwen`, `groq`, `openai`, `gemini`): `acquire()` gọi `resolve` cho đúng provider id (`qwen` → `xkiro`).
  Không có key → ghi sức khỏe `not_configured` rồi ném `ProviderNotConfiguredError`. Có key → trả instance.
- Chế độ `auto` (D5): dựng route theo **đúng thứ tự** của `modelRouteConfigs` hiện tại, chỉ từ các provider có key
  ở thời điểm `acquire()`. Provider thiếu key bị bỏ qua và được ghi `not_configured`. Không còn route → ném
  `ProviderNotConfiguredError`. Tách logic thứ tự route ra một hàm nhận `{ xkiro?, groq? }` và trả mảng (có thể rỗng);
  `modelRouteConfigs(step, env)` giữ nguyên chữ ký và thông báo lỗi cũ (R10, `groq-demo.test.ts`).
- Chế độ `fake`: luôn trả provider giả, không resolve.
- **Tái dùng instance:** nguồn chỉ tạo client mới khi key của provider đó đổi. So bằng vân tay SHA-256 của key, chỉ giữ
  trong bộ nhớ, không log. Cùng key → trả **cùng** object.
- Model, `transport`, `RECUT_GEMINI_OUTPUT_MODE`, `timeoutMs`, `routed` vẫn lấy từ env và hằng như hôm nay (D5, D8).
  `descriptor` không phụ thuộc key, nên provenance và `inputDigest` không đổi.
- `OpenAiProductIntelligenceProvider` thêm tùy chọn `fetch?: typeof globalThis.fetch` truyền vào client OpenAI. Không
  truyền thì hành vi như cũ.

### Ba service

- Constructor nhận `provider: T | ProviderSource<T>` (E5). Tham số `route?: ProviderRoute<T>` cũ vẫn chấp nhận: khi là
  instance, `fixedProviderSource(provider, route?.backups)`, và `close` lấy từ `route`. Khi là nguồn, `close` truyền qua
  tham số tùy chọn mới (ví dụ `options.close`), composition cung cấp `closeUnavailableRun`.
- `startGeneration` / `generate`: `simulated` lấy từ `source.simulated` (R3).
- `processNext`: sau khi claim job và trước khi tạo `ai_run`, gọi `acquire()` **một lần** cho cả job (D7). Gọi
  `dispatchProvider(selection.primary, selection.routed ? { backups: selection.backups, close } : undefined, invoke)`.
  Mọi chỗ trước đây dùng `this.route` làm cờ (R4) chuyển sang `selection.routed`.
- `ProviderNotConfiguredError` từ `acquire()` → `fail(job, undefined, 'AI_PROVIDER_NOT_CONFIGURED', retryable: true, …)`.
  Không tạo `ai_run`, không gọi `fetch`, **không** rơi về `fake`. `CredentialDecryptError` xử lý giống hệt (E2).
  Lỗi khác từ `acquire()` (ví dụ DB lỗi) đi theo nhánh lỗi chung hiện có của từng service.

### Sức khỏe

- **Phân loại thuần** (`domain/`): đầu vào là kết quả của một lần `fetch`.

  | Kết quả | Trạng thái |
  |---|---|
  | HTTP 2xx | `ok` |
  | 401, 403 | `auth_rejected` |
  | 429 | `quota_limited` |
  | 408, mọi 5xx, `fetch` bị reject (mạng, `AbortError`, timeout) | `upstream_unavailable` |
  | Gemini 400 mà body JSON có `error.details[].reason === 'API_KEY_INVALID'` | `auth_rejected` |
  | 4xx khác (400, 404, 409, 422…) | **không ghi** |

  Lỗi do nội dung đầu ra sai (HTTP 2xx nhưng output không qua validate) vẫn là `ok`, vì key và nhà cung cấp hoạt động.
- **Bọc `fetch`** (`adapters/outbound/http/`): `createObservedFetch(provider, recorder, baseFetch?)`.
  - Không truyền `baseFetch` thì gọi `globalThis.fetch` **tại thời điểm gọi**, không bắt giữ lúc dựng (R11).
  - Trả nguyên `Response` hoặc ném lại nguyên lỗi của `baseFetch`. Đọc body Gemini 400 chỉ qua `response.clone()`;
    người gọi vẫn đọc được body. Chỉ lấy trường `reason`, không lưu, không log body.
  - Gọi `recorder` rồi mới trả kết quả; lỗi của `recorder` bị nuốt (E4).
- **Port và adapter Postgres:** `ProviderHealthRecorder.record(provider, state, at)`.
  - `ok` → `state='ok'`, `last_ok_at=at`, giữ nguyên `last_error_*`.
  - Trạng thái lỗi → `state`, `last_error_at=at`, `last_error_category=state`, giữ nguyên `last_ok_at`.
  - `updated_at=at`. Upsert theo `provider`; chỉ ghi đè khi `at >= updated_at` hiện có (bản ghi cũ đến muộn bị bỏ).
  - Không bao giờ ghi key, header, URL có query hay body.

### Composition và luật khởi động (D6)

- `composeBackend` đọc `RECUT_CREDENTIAL_KEY` qua `loadCredentialMasterKey`.
  - **Tắt (E1):** giữ nguyên đường code hiện tại, kể cả mọi thông báo lỗi khởi động. `BackendComposition.aiCredentials`
    là `undefined`.
  - **Khoá sai:** ném `CredentialConfigError` (không có giá trị khoá), backend không khởi động.
  - **Bật:** dựng `CredentialService` + `ProviderKeyResolver` + recorder Postgres + nguồn cho ba capability. Thiếu key
    **không** ném. Các lỗi cấu hình không phải key vẫn ném như cũ: giá trị `RECUT_*_PROVIDER` lạ, thiếu
    `RECUT_OPENAI_MODEL` / `RECUT_GEMINI_MODEL`, `RECUT_GEMINI_OUTPUT_MODE` sai.
  - Trả `aiCredentials: { service, resolver }` để `AIK-BE-03` dùng (gọi `resolver.invalidate` sau khi đặt hoặc xóa key).
- `ComposeBackendOptions` thêm seam cho test: `aiProviders?: { fetch?: typeof globalThis.fetch; ttlMs?: number }`.
- `options.controlScript.provider` (test seam có sẵn) vẫn thắng mọi thứ, như hôm nay.
- `composeBackend` không được truy vấn DB lúc dựng (giữ comment "Construct dependencies only").

## Test Contract

Viết toàn bộ test trước, chạy thấy RED đúng lý do, rồi mới viết code. Lỗi do thiếu Docker là `UNAVAILABLE`. Sau
baseline, kỳ vọng bị khóa theo [quy trình test-first](AI-KEYS-PLAN-01.md#test-first-contract). Key trong test là chuỗi giả
sinh ngẫu nhiên, khoá chính sinh bằng `randomBytes(32)`. Upstream là `fetch` giả, ghi lại header `Authorization` (hoặc
`x-goog-api-key` với Gemini) của từng lần gọi.

**Unit** — `tests/ai-provider-resolution.test.ts` (chạy bằng `npm test`):

| Case-ID | Given / When / Then |
|---|---|
| AIK-T05 | Resolver với `readStored` giả: có dòng DB và có `.env` → `{ source: 'db' }` với key DB. Xóa dòng DB, `invalidate` → `{ source: 'env' }`. Không có cả hai → `undefined`. `.env` chỉ có khoảng trắng → coi như không có. `readStored: null` → luôn dùng `.env` và `readStored` không bao giờ được gọi. `readStored` ném `CredentialDecryptError` khi có `.env` → lỗi đi lên, **không** trả key `.env` (E2) |
| AIK-T06 | Đồng hồ giả, `ttlMs` 30000: gọi hai lần trong TTL → `readStored` 1 lần; quá TTL → 2 lần. `invalidate('xkiro')` → lần sau đọc lại ngay, provider khác vẫn dùng cache. 10 `resolve` đồng thời khi chưa có cache → `readStored` đúng 1 lần, cả 10 nhận cùng kết quả. `readStored` ném lỗi → lần sau đọc lại (lỗi không được cache). `invalidate` trong lúc đang đọc → kết quả cũ không vào cache |
| AIK-T11 | Phân loại thuần và `createObservedFetch` với recorder giả: 200 → `ok`; 401, 403 → `auth_rejected`; 429 → `quota_limited`; 408, 500, 502, 503 → `upstream_unavailable`; `baseFetch` reject bằng `TypeError` và `AbortError` → `upstream_unavailable` và lỗi gốc được ném lại nguyên vẹn; 400, 404, 409, 422 → không gọi recorder; Gemini 400 có `reason: 'API_KEY_INVALID'` → `auth_rejected`, Gemini 400 khác → không ghi; người gọi vẫn đọc được body sau khi bị quan sát. Recorder ném lỗi → `Response` vẫn trả đúng. Không truyền `baseFetch` → gọi `globalThis.fetch` được thay **sau** khi dựng |
| AIK-T09 | `composeBackend` với DB giả (chỉ để dựng, không được gọi): (a) **không** có `RECUT_CREDENTIAL_KEY`, `RECUT_AI_PROVIDER=qwen` thiếu `XKIRO_API_KEY` → ném đúng thông báo cũ; tương tự `RECUT_ANGLE_PROVIDER=qwen`, `RECUT_SCRIPT_PROVIDER=groq` và `gemini`, và `RECUT_AI_PROVIDER=auto` không có key ("Automatic AI routing requires…"); `aiCredentials` không có. (b) Cùng các env đó **có** khoá chính hợp lệ → không ném, có 3 worker, có `aiCredentials`. (c) Khoá chính sai định dạng → `CredentialConfigError`, thông báo không chứa giá trị. (d) Có khoá chính, `RECUT_SCRIPT_PROVIDER=gemini` thiếu `RECUT_GEMINI_MODEL` → vẫn ném (D5). (e) Có khoá chính, chế độ `fake` → `simulated` true; chế độ `qwen` → `simulated` false mà không cần key |
| AIK-B05 | Nguồn theo key với resolver giả: hai `acquire()` cùng key → **cùng** object provider; đổi key → object mới; `fixedProviderSource(p)` → `primary === p`, `backups` rỗng, `routed` false; `fixedProviderSource(p, [b])` → `routed` true. Chế độ `auto`: chỉ `groq` có key → route chỉ gồm `groq` theo thứ tự cũ; cả hai có key → thứ tự giống hệt `modelRouteConfigs` với cùng hai key, cho cả `product`, `angle`, `script` |
| AIK-B06 | **Không rò key:** `message`, `stack`, `JSON.stringify`, `util.inspect` của `ProviderNotConfiguredError`, của lỗi từ `acquire()`, cùng `util.inspect(resolver, { showHidden: true, depth: Infinity })` sau khi đã cache key, và mọi đối số recorder giả nhận được, đều không chứa key |

**DB** — `tests/database/ai-provider-runtime.test.ts` (Testcontainers, `npm run db:test`). Dựng qua `composeBackend` thật
với `aiProviders.fetch` giả và chạy job bằng `workers[i].processNext()`; dữ liệu nền (user, project, product, setup)
dựng bằng service hoặc helper có sẵn trong các test DB khác:

| Case-ID | Given / When / Then |
|---|---|
| AIK-T07 | Khoá chính bật, `RECUT_AI_PROVIDER=auto`, chỉ có key `xkiro` A trong DB (không có `groq`). Route của job 1: xkiro flash → xkiro max. Upstream giả, ở lần gọi đầu: đặt key B qua `CredentialService.setKey`, gọi `resolver.invalidate('xkiro')`, rồi trả 503. Lần gọi thứ hai (backup, **cùng job**) phải mang key **A** (D7). Tạo job 2 → lần gọi đầu mang key **B**, không restart |
| AIK-T08 | Khoá chính bật, `RECUT_AI_PROVIDER=qwen`, không có key ở DB lẫn `.env`. `JobAccepted.simulated` false. Chạy job → `FAILED_RETRYABLE`, `error.code = AI_PROVIDER_NOT_CONFIGURED`; không có dòng `ai_runs` nào cho job; `fetch` không được gọi; không có provenance `simulated`. Sức khỏe `xkiro` là `not_configured`. Đặt key qua `setKey` + `invalidate`, retry job, chạy lại → upstream nhận đúng key và job `SUCCEEDED` (output giả hợp lệ, dùng lại fixture từ `tests/qwen-product-profile.test.ts` bằng cách sao chép, không import file test đó) |
| AIK-T10 | Khoá chính bật, `RECUT_ANGLE_PROVIDER=auto`. (a) Chỉ `groq` có key → mọi lần gọi đều đi `groq`; sức khỏe `xkiro` là `not_configured`. (b) Cả hai có key, route đầu trả 503 → run đầu đóng (`failed`), run thứ hai được tạo trên provider kế tiếp, như failover hiện tại. (c) Không key nào → `AI_PROVIDER_NOT_CONFIGURED`, không có `ai_runs`, `fetch` không được gọi |
| AIK-T11 (DB) | Qua job thật: upstream trả 401 → dòng `ai_provider_health` `auth_rejected` với `last_error_at`/`last_error_category`; lần sau trả 200 với output sai nội dung → job fail mã output như cũ nhưng sức khỏe `ok`, `last_ok_at` có, `last_error_*` **giữ nguyên**; 429 → `quota_limited`; 503 → `upstream_unavailable`. Gọi recorder trực tiếp với `at` cũ hơn `updated_at` hiện có → dòng không đổi |
| AIK-B07 | **Kho tắt (E1):** không có `RECUT_CREDENTIAL_KEY`, `RECUT_AI_PROVIDER=qwen`, `XKIRO_API_KEY` = key E trong env; trong DB **có** dòng key `xkiro` (ghi trước bằng một `CredentialService` dùng khoá chính khác). Chạy job → upstream nhận key **E**; bảng `ai_provider_health` vẫn rỗng; bảng credentials và events không đổi |
| AIK-B08 | **Giải mã thất bại (E2):** khoá chính bật nhưng dòng `xkiro` được mã hóa bằng khoá chính khác; `XKIRO_API_KEY` env có giá trị. Chạy job → `AI_PROVIDER_NOT_CONFIGURED`, retryable, `fetch` không được gọi (không rơi về env), sức khỏe `not_configured`. `errorMessage` của job và mọi cột `ai_provider_health` không chứa key nào |

**Hồi quy (không được sửa):** mọi file test liệt kê trong `protected_paths` phải PASS **mà không sửa một dòng**.

## Out of Scope

- Route admin, validate HTTP, redact log, giới hạn tần suất, verify key, AIK-T12–T14, T18, T20, AIK-I01 (`AIK-BE-03`).
- Sửa `ai/**`, contract, schema, migration, `dispatchProvider`.
- Thêm `RECUT_CREDENTIAL_KEY` vào `.env.example`, sửa `server/README.md` hay `docs/**` (ghi lại cho `AIK-GOV-CLOSE-01`).
- Đổi chế độ chọn provider, model hay base URL qua DB (D5, D8).
- Gọi dịch vụ AI thật; chạy bất cứ gì trên Neon.

## Allowed Paths

Theo frontmatter. Nếu cần sửa file ngoài danh sách (ví dụ một repository trong `shared/persistence/`), dừng lại: ghi
`supporting_changes` **trước** khi sửa theo [tasks/README.md](README.md#supporting-change-records) chỉ khi file đó không
nằm trong `protected_paths`; nếu nằm trong `protected_paths` thì là HARD_STOP.

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Giữ nguyên `CLAUDE.md`.

## Implementation Requirements

1. Làm Audit Before Change, ghi kết quả vào Active teamwork summary.
2. Viết `tests/ai-provider-resolution.test.ts` và `tests/database/ai-provider-runtime.test.ts` theo Test Contract. Tên
   mỗi test bắt đầu bằng Case ID.
3. Chạy baseline hai file test, ghi exit code, case RED và SHA-256 hai file, rồi khóa kỳ vọng.
4. Cài đặt theo thứ tự: phân loại sức khỏe và `createObservedFetch` → recorder Postgres → resolver → `provider-source.ts`
   → nguồn theo key và hàm route → ba service → composition.
5. Sau mỗi vòng sửa chạy lại hai file test mới **và** các test hồi quy trong `protected_paths`.
6. Chạy toàn bộ Validation Commands. Giữ `status: ACTIVE`, dừng chờ người dùng chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu:
- cần sửa `ai/**`, contract, schema, migration, `dispatchProvider` hoặc file nào trong `protected_paths`;
- một test hồi quy chỉ qua được khi sửa test đó;
- cần đổi `JobAccepted`, response công khai hay thêm route;
- cần thêm dependency;
- muốn rơi về `fake` hoặc về key `.env` khi giải mã thất bại để test qua;
- bất kỳ lệnh nào chạy với `DATABASE_URL` không phải URL Testcontainers;
- chưa có lệnh "bắt đầu AIK-BE-02".

Không bao giờ:
- dùng key thật, đọc hay in giá trị trong `.env`;
- `git stash` (repo dùng `core.autocrlf=true`);
- tạo `.recut-data/` hay worktree lồng (bỏ qua `.claude/worktrees/` có sẵn);
- stage, commit, push, đổi nhánh;
- đổi `status` sang `DONE` hoặc tự ghi `ACCEPTED`.

## Validation Commands

```bash
npx tsx --test tests/ai-provider-resolution.test.ts
npx tsx --test tests/qwen-product-profile.test.ts tests/creative-angle.test.ts tests/backend-control-script-provider.test.ts tests/backend-qwen-script-provider.test.ts tests/groq-demo.test.ts tests/job-regression.test.ts tests/product-profile.test.ts tests/ai-credentials.test.ts
npm run db:test
npm test
npm run typecheck
npm run lint
npm run boundaries:check
node --import tsx --test tests/backend-architecture.test.ts
npm run contracts:validate
npm run contracts:check
npm run docs:check
npm run task:check -- --task AIK-BE-02 --validate
npm run task:check -- --task AIK-BE-02
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật của từng lệnh. Lỗi nền R12 liệt kê
riêng và phải chứng minh không tăng. Nếu `db:test` fail ở case khác AIK do container chậm, chạy lại riêng file đó và ghi
cả hai kết quả; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi.

## Acceptance Criteria

- Kho key tắt: hành vi, thông báo lỗi khởi động và đường code y như trước; không chạm bảng AIK.
- Kho key bật: thiếu key không chặn khởi động; job fail `AI_PROVIDER_NOT_CONFIGURED`, không có `ai_run`, không rơi về
  `fake`; đặt key rồi retry thì chạy được, không restart.
- Mỗi job lấy key một lần khi bắt đầu; job đang chạy giữ key cũ kể cả ở route backup.
- `auto` bỏ route thiếu key, failover như cũ, không còn route thì `AI_PROVIDER_NOT_CONFIGURED`.
- Sức khỏe phân loại đúng bảng, best-effort, không ghi đè bằng bản ghi cũ.
- Không key nào xuất hiện trong lỗi, sức khỏe, job hay `util.inspect` của resolver.
- AIK-T05–T11, AIK-T11 (DB), AIK-B05–B08 PASS; mọi test hồi quy PASS không sửa; `npm test` và `db:test` không có fail mới.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm:
- TEST CONTRACT (đường dẫn, SHA baseline và SHA cuối), BASELINE, CASE COVERAGE;
- danh sách file mới hoặc sửa theo layer;
- bảng hồi quy: từng file test có sẵn, kết quả, xác nhận không sửa;
- cách service xử lý `ProviderNotConfiguredError` và `CredentialDecryptError`.

`CURRENT-STATE UPDATED`: `NO`, chuyển cho `AIK-GOV-CLOSE-01`, kèm sự kiện cần ghi: key AI được lấy theo từng job (DB rồi
env), luật khởi động D6, bảng sức khỏe được ghi; `RECUT_CREDENTIAL_KEY` cần thêm vào `.env.example` và `server/README.md`.

## Active teamwork summary

- ACCEPTED 2026-11-17 797e3a5 (người dùng duyệt trong chat: "Chấp nhận, commit"). Kiểm lại: unit và hồi quy 76/76,
  `db:test` 203/203 (gồm AIK-T07, T08, T10, T11 (DB), B07, B08), `backend-architecture` 12/12, `boundaries:check`, lint,
  `task:check --validate`. Ghi chú không chặn: ở chế độ `auto`, key `xkiro` giải mã lỗi làm cả job fail dù `groq` có key.
- 2026-11-16: viết task từ AI-KEYS-PLAN-01 sau khi AIK-BE-01 `ACCEPTED` (f0910dc); `READY`, chưa chạy. Audit R1–R12
  làm khi viết task. Đóng TODO VERIFY của kế hoạch: T2 (phân loại sức khỏe ở tầng `fetch`, không sửa `ai/`), T3 (mã lỗi
  Job là chuỗi tự do, đã ghi ở `contracts/README.md`), T4 (test khởi động hiện có đều chạy với kho tắt nên giữ nguyên).
  Thêm E1–E6 và AIK-B05–B08.
- 2026-11-17 (Audit Before Change, HEAD `41484db5fb202e1828fe6aa8a2ef54377a094bfc`, nhánh `feat/change_apikey_AI`):
  - Start gate đạt: `tasks/AIK-BE-01.md` có `- ACCEPTED 2026-11-16 f0910dc`; `git status --short` chỉ có ` M CLAUDE.md`
    (SHA-256 `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`, giữ nguyên); Docker Engine `28.4.0`.
  - Đã chụp snapshot phạm vi sạch tại `scope/AIK-BE-02/baseline-20261116.json` (exit `0`). Đổi `status: ACTIVE`.
  - Kiểm tra lại R1–R12 trên source: mọi đường dẫn/hành vi R1–R11 khớp. Bổ sung audit khi đọc test hồi quy:
    `tests/backend-architecture.test.ts:81-82`, `tests/backend-control-script-provider.test.ts:25-26` và
    `tests/backend-qwen-script-provider.test.ts:54` đọc `service.provider.descriptor` khi kho key tắt (E1); vì vậy
    ba service giữ nguyên trường `this.provider` theo đúng đối số truyền vào và dùng `this.source` (`ProviderSource<T>`)
    nội bộ, bảo toàn tương thích 100% khi nhận instance provider.
  - Xếp layer file mới/sửa (theo `.agents/skills/backend/SKILL.md` và `docs/architecture/app-architecture.md`):
    - Domain (`ai-credentials/domain/provider-health.ts`): phân loại thuần trạng thái HTTP/lỗi fetch.
    - Application Ports (`ai-credentials/application/ports/provider-health-recorder.ts`): interface `ProviderHealthRecorder`.
    - Application (`ai-credentials/application/provider-key-resolver.ts`): `ProviderKeyResolver`.
    - Outbound Adapters (`ai-credentials/adapters/outbound/http/observed-fetch.ts`,
      `ai-credentials/adapters/outbound/persistence/postgres-provider-health-recorder.ts`): `createObservedFetch`, `PostgresProviderHealthRecorder`.
    - Module Public Surface (`ai-credentials/index.ts`): export tường minh các symbol mới.
    - Shared Kernel (`server/src/shared/kernel/provider-source.ts`): thuần type + helper không import ngoài kernel.
    - Integration (`server/src/integrations/ai/{openai-product-intelligence.ts,model-route.ts,provider-sources.ts}`).
    - Application Services (`generate-product-profile/service.ts`, `creative-angle/service.ts`, `control-script-service.ts`).
    - Composition (`server/src/app/composition/backend.ts`).
  - Baseline Validation Commands (trước khi sửa/thêm test):
    - 8 file test hồi quy unit (`qwen-product-profile`, `creative-angle`, `backend-control-script-provider`,
      `backend-qwen-script-provider`, `groq-demo`, `job-regression`, `product-profile`, `ai-credentials`): exit `0` (`70/70` pass).
    - `node --import tsx --test tests/backend-architecture.test.ts`: exit `0` (`12/12` pass).
    - `npm.cmd run db:test`: exit `0` (`197/197` pass, 27 suites).
    - `npm.cmd test`: exit `1` (`493` pass, `1` fail nền R12 ở `tests/error-handling.test.ts`, `2` skip Cloudinary).
    - `npm.cmd run typecheck` & `tsc --noEmit -p tsconfig.foundation.json`: exit `2` (chỉ lỗi nền R12 `vite.config.ts(4,36)`).
    - `npm.cmd run lint`: exit `0` (`0` errors, `32` warnings nền); `boundaries:check`: exit `0`;
      `contracts:validate`: exit `0`; `contracts:check`: exit `0`; `git diff --check`: exit `0`;
      `docs:check`: exit `1` (`23` lỗi nền R12); `task:check --validate`: exit `0`; `task:check`: exit `1` (chỉ `CLAUDE.md`).
  - Baseline Test-First RED (kỳ vọng đã khóa sau khi ghi):
    - `tests/ai-provider-resolution.test.ts`: SHA-256 `017198e9f180c215ee427f888c4ceeb8e93ab816d0efea9c2873a9bf999c425b`,
      chạy `npx.cmd --no-install tsx --test tests/ai-provider-resolution.test.ts` → exit `1`, **6/6 RED**
      (`AIK-T05`, `AIK-T06`, `AIK-B06` thiếu `ProviderKeyResolver`; `AIK-T11` thiếu `createObservedFetch`;
      `AIK-T09` `composeBackend` vẫn đòi `XKIRO_API_KEY`; `AIK-B05` thiếu `shared/kernel/provider-source.ts`).
    - `tests/database/ai-provider-runtime.test.ts`: SHA-256 `1798ce00fdeb9b9754c1ea68bece7bc8bedb73988c385d89e3b0da216330a30f`,
      chạy `npx.cmd --no-install tsx --test tests/database/ai-provider-runtime.test.ts` → exit `1`, **5/6 RED**
      (`AIK-T07`, `AIK-T08`, `AIK-T10` fail startup thiếu key khi `RECUT_CREDENTIAL_KEY` bật; `AIK-T11 (DB)` thiếu
      `PostgresProviderHealthRecorder`; `AIK-B08` nhận `FAILED_FINAL`/`AI_PROVIDER_CONFIGURATION` thay vì
      `FAILED_RETRYABLE`/`AI_PROVIDER_NOT_CONFIGURED`) và **1/6 PASS** (`AIK-B07` kiểm bất biến E1 kho tắt).
  - Triển khai & chỉnh test sau khóa kỳ vọng:
    - Sửa nhỏ ở `tests/database/ai-provider-runtime.test.ts` (`1798ce00fdeb9b9754c1ea68bece7bc8bedb73988c385d89e3b0da216330a30f`
      → `55889526750b756ad934a2a1615973029386692feb04691e9f67af0e23abaf49`): đổi `let composition!` sang
      `const runtimeRef` + `const composition` trong `AIK-T07` để hết lỗi ESLint `prefer-const`; giữ nguyên toàn bộ kỳ vọng.
    - `tests/ai-provider-resolution.test.ts` giữ nguyên SHA-256 `017198e9f180c215ee427f888c4ceeb8e93ab816d0efea9c2873a9bf999c425b`.
    - Phát hiện biên lục giác: `control-script-service.ts` thuộc `application/` nên không được import trực tiếp từ
      `modules/ai-credentials` (`boundaries:check`). Đã đặt `isProviderUnavailableCredentialError` tại
      `shared/kernel/provider-source.ts` để cả ba service xử lý đồng nhất `ProviderNotConfiguredError` và `CredentialDecryptError`
      thành `FAILED_RETRYABLE` / `AI_PROVIDER_NOT_CONFIGURED` mà không vi phạm ranh giới module.
    - Trạng thái giữ nguyên `ACTIVE`, chờ kiểm chứng toàn phần trước khi dừng báo cáo.
