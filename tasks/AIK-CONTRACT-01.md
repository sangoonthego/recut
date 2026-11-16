---
task_id: AIK-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Public admin API contract for managing AI provider API keys (four planned operations, standalone schema, delivery registry entry)
status: READY
allowed_paths:
  - tasks/AIK-CONTRACT-01.md
  - contracts/openapi/public.json
  - contracts/schemas/ai-provider-keys-v1.json
  - contracts/delivery-registry.json
  - contracts/runtime.ts
  - contracts/README.md
  - scripts/contracts.mjs
  - tests/governance/ai-provider-keys-contract.test.mjs
  - tests/governance/api-contracts.test.mjs
  - tests/governance/control-script-contract.test.mjs
  - tests/governance/generation-context-export-contract.test.mjs
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - docs/**
  - contracts/frozen/**
  - contracts/openapi/internal-ai.json
  - contracts/generated/internal-ai.ts
  - contracts/schemas/foundation.json
  - contracts/schemas/admin.json
  - contracts/schemas/product-media-v1.json
  - contracts/schemas/generation-context-v1.json
  - contracts/schemas/generation-context-export-v1.json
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
  - tasks/AI-KEYS-PLAN-01.md
  - contracts/README.md
  - .agents/skills/api-contract/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/delivery-registry.json
  - contracts/frozen/admin-contract-v1.json
---

# AIK-CONTRACT-01 — Contract API admin quản lý API key của provider AI

## Objective

Thêm vào contract công khai **bốn operation admin** để xem trạng thái và đổi API key của provider AI, kèm
một file schema riêng chứa các DTO, đăng ký chúng là **planned (contract-only)** trong
`contracts/delivery-registry.json`. Task chỉ đổi contract và tooling contract; **không** viết route, DB hay
code backend. Backend sẽ giao các operation này ở `AIK-BE-03`, rồi một task CONTRACT sau chuyển trạng thái
sang `delivered`.

## Context

- Ủy quyền nguồn: [AI-KEYS-PLAN-01](AI-KEYS-PLAN-01.md) (người dùng chọn phương án A và phạm vi chỉ làm BE,
  2026-11-15). File này chỉ được chạy khi người dùng nói rõ "bắt đầu AIK-CONTRACT-01". `READY` nghĩa là đã
  chuẩn bị, không tự cấp lệnh.
- Làm theo [quy trình test-first](AI-KEYS-PLAN-01.md#test-first-contract): viết test governance trước,
  thấy RED đúng lý do, khóa test, rồi mới sửa contract cho tới khi mọi case PASS.
- Mẫu tham chiếu đang chạy tốt trong repo: `CONTRACT-ASSET-CONTENT-01` (một operation planned, test
  `tests/governance/asset-content-contract.test.mjs`) và `CONTRACT-PRODUCT-MEDIA-01` (file schema riêng
  `product-media-v1.json`, nhiều operation, component digest trong registry).
- Phụ thuộc: không có task nào phải xong trước. Các task sau phụ thuộc task này: `AIK-DB-01`, `AIK-BE-*`.

## Audit Before Change

Sự thật đã đối chiếu trong source (**VERIFIED** 2026-11-16, HEAD `93edbaf`):

| # | Sự thật | Nguồn |
|---|---|---|
| C1 | Operation mới được thêm theo hai bước: **planned** (có `x-recut-delivery: { taskId, status: "contract-only" }` và entry `status: "planned"` trong registry, không cần route) rồi **delivered** (bỏ marker, đổi registry sang `delivered`, bắt buộc có route) | `contracts/README.md#delivery-registry-and-operation-lifecycle-planned--delivered` |
| C2 | Registry lưu digest của từng operation (`contractDigest`, tính cả marker) và của từng component public. File schema riêng thì để `definitions: {}` và đăng ký component ở `components.public` | `contracts/delivery-registry.json`, `contracts/README.md` |
| C3 | `admin.json` và `admin-contract-v1.json` đã **FROZEN** (semantic digest bao toàn bộ schema). Không được thêm DTO vào `admin.json`; DTO mới phải ở file schema riêng | `contracts/README.md#admin-p0-frozen--admin-contract-01` |
| C4 | Operation admin hiện có dùng: tag `Admin`, `security: [{ bearerAuth: [] }]`, mô tả nhắc điều kiện `role = admin AND coalesce(status, active) = active`, các response lỗi `401 UNAUTHORIZED`, `403 FORBIDDEN`, `422 VALIDATION_ERROR`, `500 INTERNAL_ERROR`, khai báo bằng `x-recut-error-codes` | `public.json`, ví dụ `updateAdminUserRole` |
| C5 | Hình dạng lỗi chung là `foundation.json#/$defs/Error` với `code` là **chuỗi tự do** (không có enum). Mã lỗi mới chỉ cần khai báo trong `x-recut-error-codes`, không phải sửa `foundation.json` | `contracts/schemas/foundation.json` |
| C6 | `scripts/contracts.mjs` liệt kê **cứng** các file schema riêng để validate; file mới phải được thêm vào danh sách | `scripts/contracts.mjs` (hàm `runContracts`) |
| C6b | **Chặn path admin:** trong `publicOperationInventory`, mọi operation có path `/api/v1/me` hoặc bắt đầu bằng `/api/v1/admin/` bị buộc phải nằm trong `admin-contract-v1.json` và không có `x-recut-delivery`, nếu không thì ném `Unreviewed admin operation/digest`. Nhánh này chạy **trước** nhánh `delivery-registry` (`regExpected`). Bốn operation mới dưới `/api/v1/admin/ai-providers` sẽ bị chặn nếu không sửa hàm này | `scripts/contracts.mjs` dòng 385–389 và 394 |
| C6c | Test `ADM-C07` khẳng định path `/api/v1/admin/*` lạ (không được ghim) phải **fail closed** | `tests/governance/control-script-contract.test.mjs` |
| C7 | `contracts/runtime.ts` đăng ký schema bằng `ajv.addSchema` và `validateContract` dò tên DTO trong danh sách **cứng** các schema; tên trùng giữa hai schema bị ném lỗi | `contracts/runtime.ts` |
| C8 | Ba test governance tự dựng danh sách schema riêng và chạy trên `public.json` thật: `api-contracts.test.mjs`, `control-script-contract.test.mjs` (copy file sang thư mục tạm) và `generation-context-export-contract.test.mjs` (`GCE-TC-001` gọi `validateJsonSchemas` với mảng 3 schema viết cứng). `generation-context-contract.test.mjs` truyền mảng document rỗng nên không bị ảnh hưởng | `tests/governance/` |
| C9 | Kiểm kê operation hiện được **tính từ contract và registry**, không còn số cứng (commit `63c4774`) | `tests/backend-swagger.test.ts`, `delivery-registry.test.mjs` |
| C10 | `public.json` chưa có response `429` nào; mã `RATE_LIMITED` là mã mới | `public.json` |
| C11 | `ADMIN-CONTRACT-02` cho thấy **thiết kế DB logic** (`database/schema/recut-db-v1.sql`, `.dbml`) cũng là contract riêng; ba bảng mới của tính năng này cần một task CONTRACT DB riêng, **không** thuộc task này | `tasks/ADMIN-CONTRACT-02.md` |

TODO VERIFY trong lúc làm: (a) `validateJsonSchemas` có tự kiểm tra `additionalProperties: false` hay chỉ
compile; (b) Swagger UI ở `/docs` có hiển thị operation planned hay không (chỉ để ghi chú, không chặn task).

## Scope

### 1. Bốn operation (tất cả PROPOSED, `x-recut-delivery` = planned)

Tất cả: tag `Admin`, `security: [{ bearerAuth: [] }]`, chỉ admin hoạt động theo DB (như C4).
Response thành công có header `Cache-Control: no-store`. Không response nào chứa API key đầy đủ.

| # | Method và path | operationId | Body | Thành công |
|---|---|---|---|---|
| O1 | `GET /api/v1/admin/ai-providers` | `listAdminAiProviders` | không có | `200 AiProviderList` |
| O2 | `PUT /api/v1/admin/ai-providers/{provider}/key` | `putAdminAiProviderKey` | `AiProviderKeyInput` (bắt buộc) | `200 AiProviderStatus` |
| O3 | `DELETE /api/v1/admin/ai-providers/{provider}/key` | `deleteAdminAiProviderKey` | không có | `200 AiProviderStatus` |
| O4 | `POST /api/v1/admin/ai-providers/{provider}/test` | `testAdminAiProviderKey` | `AiProviderKeyTestInput` (bắt buộc, có thể là `{}`) | `200 AiProviderKeyTestResult` |

Tham số `provider` (O2–O4): `in: path`, `required: true`, schema
`../schemas/ai-provider-keys-v1.json#/$defs/AiProviderId`.

**Ngữ nghĩa từng operation** (ghi vào `description` của operation, BE phải tuân theo):

- **O1** trả đúng 4 provider theo thứ tự cố định `xkiro`, `groq`, `openai`, `gemini`, kèm `storeEnabled`
  (kho key DB có bật không, tức backend có `RECUT_CREDENTIAL_KEY` hợp lệ không).
- **O2** lưu key cho một provider, ghi đè key cũ trong DB. Khi `verify` là `true` (mặc định) backend gọi thử
  nhà cung cấp trước; bị từ chối thì trả `422 AI_KEY_REJECTED` và **không lưu**; không kiểm tra được thì
  `503 AI_KEY_VERIFY_UNAVAILABLE` và **không lưu**. Job bắt đầu sau khi lưu dùng key mới; job đang chạy
  giữ key cũ.
- **O3** xóa key trong DB của provider, quay về key trong `.env` nếu có. **Idempotent:** không có key trong
  DB thì vẫn trả `200` với trạng thái hiện tại và không ghi lịch sử.
- **O4** kiểm tra một key mà không lưu. Có `apiKey` trong body thì kiểm tra key đó; body `{}` thì kiểm tra key
  đang dùng (DB hoặc `.env`), không có key nào thì `409 AI_PROVIDER_NOT_CONFIGURED`. Kết quả từ chối, hết
  quota hay nhà cung cấp lỗi là **dữ liệu trả về `200`**, không phải lỗi HTTP. Bị giới hạn tần suất thì
  `429 RATE_LIMITED`. Gọi O4 có thể tốn một request rất nhỏ ở nhà cung cấp.

**Bảng response chính xác** (mọi lỗi dùng `foundation.json#/$defs/Error`, khai báo `x-recut-error-codes`):

| Status | O1 | O2 | O3 | O4 | Mã lỗi |
|---|---|---|---|---|---|
| 200 | ✓ | ✓ | ✓ | ✓ | — |
| 401 | ✓ | ✓ | ✓ | ✓ | `UNAUTHORIZED` |
| 403 | ✓ | ✓ | ✓ | ✓ | `FORBIDDEN` |
| 409 | — | — | — | ✓ | `AI_PROVIDER_NOT_CONFIGURED` |
| 422 | — | ✓ | ✓ | ✓ | O2: `VALIDATION_ERROR`, `AI_KEY_REJECTED`; O3, O4: `VALIDATION_ERROR` |
| 429 | — | — | — | ✓ | `RATE_LIMITED` |
| 500 | ✓ | ✓ | ✓ | ✓ | `INTERNAL_ERROR` |
| 503 | — | ✓ | ✓ | — | O2: `CREDENTIAL_STORE_DISABLED`, `AI_KEY_VERIFY_UNAVAILABLE`; O3: `CREDENTIAL_STORE_DISABLED` |

`provider` ngoài danh sách là `422 VALIDATION_ERROR` (giống cách các operation admin hiện có xử lý tham số
sai). Điều này **thay** chỗ ghi `404` trong bản kế hoạch; kế hoạch được cập nhật theo.

**Mã lỗi job mới:** `AI_PROVIDER_NOT_CONFIGURED` cũng là mã lỗi của Job khi chạy mà không có key (dùng
envelope `Error` có sẵn trong Job snapshot). Vì `Error.code` là chuỗi tự do (C5), task này **chỉ ghi nó vào
`contracts/README.md`**, không sửa schema Job.

### 2. File schema mới `contracts/schemas/ai-provider-keys-v1.json`

JSON Schema 2020-12, `title: "AiProviderKeysV1"`. Mọi object `additionalProperties: false`.
Chính xác 10 định nghĩa trong `$defs`:

```text
AiProviderId          string, enum ["xkiro","groq","openai","gemini"]
AiProviderKeySource   string, enum ["db","env","none"]
AiProviderStep        string, enum ["product_profile","creative_angle","control_script"]
AiProviderHealthState string, enum ["ok","auth_rejected","quota_limited","upstream_unavailable","not_configured"]

AiProviderHealth      object, required tất cả:
  state              AiProviderHealthState
  lastOkAt           string date-time | null
  lastErrorAt        string date-time | null
  lastErrorCategory  AiProviderHealthState | null

AiProviderStatus      object, required tất cả:
  provider    AiProviderId
  label       string 1..64
  configured  boolean                       -- true khi source khác "none"
  source      AiProviderKeySource
  last4       string, pattern ^[\x21-\x7E]{4}$ | null   -- null khi source = "none"
  updatedAt   string date-time | null       -- chỉ có khi source = "db"
  updatedBy   foundation Id | null          -- chỉ có khi source = "db"
  health      AiProviderHealth | null       -- null khi chưa từng gọi
  usedBy      array AiProviderStep, uniqueItems, 0..3 phần tử

AiProviderList        object, required tất cả:
  storeEnabled  boolean
  providers     array AiProviderStatus, minItems 4, maxItems 4

AiProviderKeyInput    object, required ["apiKey"]:
  apiKey   string 8..512, pattern ^[\x21-\x7E]+$ (ASCII in được, không khoảng trắng), writeOnly: true
  verify   boolean, default true
  reason   string 1..500

AiProviderKeyTestInput   object, không có trường bắt buộc:
  apiKey   giống AiProviderKeyInput.apiKey (writeOnly: true)

AiProviderKeyTestResult  object, required tất cả:
  provider  AiProviderId
  result    string, enum ["ok","auth_rejected","quota_limited","upstream_unavailable"]
  testedAt  string date-time
```

Các ràng buộc **giữa các trường** (ví dụ `configured` khớp `source`, `last4` null khi `none`) **không** ép
bằng JSON Schema; chúng là bất biến của BE, được ghi trong `description` và kiểm ở test BE.

Public OpenAPI chỉ tham chiếu bằng `$ref` tới file này, giống cách `product-media-v1.json` đang làm. Thêm
component projection trong `components.schemas` của `public.json` cho các DTO dùng trong request/response
(`AiProviderList`, `AiProviderStatus`, `AiProviderKeyInput`, `AiProviderKeyTestInput`, `AiProviderKeyTestResult`)
để registry ghi digest.

### 3. Delivery registry

Thêm đúng một entry:

```text
taskId: "AIK-CONTRACT-01"
status: "planned"
operations: 4 dòng { method, path, operationId, digest = contractDigest(operation) }
definitions: {}
components: { public: { <5 component ở trên>: digest }, internal: {} }
```

### 4. Tooling và tài liệu

- `scripts/contracts.mjs`: thêm `ai-provider-keys-v1.json` vào danh sách schema riêng được validate, in
  `ai-provider-keys-v1: validate passed (review candidate; not frozen)`.
- `scripts/contracts.mjs`, hàm `publicOperationInventory` (C6b): sửa điều kiện nhánh admin để một operation
  `/api/v1/admin/*` **có trong `delivery-registry.json`** (`regExpected`) và **không có** trong
  `admin-contract-v1.json` đi tiếp vào nhánh registry (`planned` hoặc `delivered`) thay vì bị chặn. Giữ nguyên:
  (a) operation có trong manifest admin vẫn bị kiểm như cũ (đúng digest, không có marker); (b) `/api/v1/me` vẫn
  chỉ thuộc manifest admin; (c) path `/api/v1/admin/*` không nằm trong **cả hai** nguồn vẫn ném
  `Unreviewed admin operation/digest` (fail closed, `ADM-C07` không đổi); (d) một key không được nằm trong cả
  manifest admin lẫn registry cùng lúc (ném lỗi trùng). Không sửa nhánh khác của hàm.
- Ba test governance ở C8: **chỉ thêm** file schema mới vào mảng hoặc danh sách copy, không sửa assertion nào.
- `contracts/runtime.ts`: đăng ký schema mới để BE có thể `validateContract('AiProviderKeyInput', …)`; thêm vào
  danh sách dò tên trong `validateContract` (tên trùng phải ném lỗi như hiện tại).
- `contracts/generated/public.ts`: chỉ sinh lại bằng `npm run contracts:generate`, không sửa tay.
- `contracts/README.md`: thêm một dòng vào bảng registry và một đoạn ngắn dưới mục delivery registry: tên
  bốn operation, file schema, trạng thái planned, mã lỗi Job `AI_PROVIDER_NOT_CONFIGURED`, và quy tắc
  "không response nào chứa key".

## Test Contract

Status: **DRAFT cho tới khi người dùng nói "bắt đầu AIK-CONTRACT-01"**; sau đó agent viết test trước, chạy
baseline, khóa, rồi mới sửa contract.

File test duy nhất: `tests/governance/ai-provider-keys-contract.test.mjs` (chạy bằng `node --test`, nằm trong
`npm run test:governance`). Mỗi test có tên bắt đầu bằng Case ID. Không gọi mạng, không cần DB.

| Case ID | Điều cần chứng minh | Baseline mong đợi |
|---|---|---|
| AIK-C01 | Bốn operation tồn tại đúng method, path, `operationId`; mỗi `operationId` duy nhất trong toàn tài liệu; tag `Admin`; path `/api/v1/admin/ai-providers/{provider}/key` chỉ khai báo `put` và `delete`, path `.../test` chỉ `post`, path danh sách chỉ `get` | RED (chưa có operation) |
| AIK-C02 | Mỗi operation có `security: [{ bearerAuth: [] }]`; O2–O4 có đúng một tham số `provider` (path, required, `$ref` tới `AiProviderId`); O1 không có tham số | RED |
| AIK-C03 | O1 và O3 không có `requestBody`; O2 có body bắt buộc `$ref AiProviderKeyInput`; O4 có body bắt buộc `$ref AiProviderKeyTestInput`; mọi body chỉ `application/json` | RED |
| AIK-C04 | Tập status code của từng operation khớp **chính xác** bảng response; mọi response lỗi `$ref` tới `foundation Error`; `x-recut-error-codes` khớp chính xác bảng | RED |
| AIK-C05 | Response `200` `$ref` đúng DTO; khai báo header `Cache-Control` có mô tả chứa `no-store` | RED |
| AIK-C06 | File schema tồn tại, `$schema` 2020-12, `$defs` có **đúng 10** tên như mục 2; mọi object `additionalProperties: false`; các enum khớp chính xác (kể cả thứ tự) | RED |
| AIK-C07 | **Không lộ bí mật:** duyệt đệ quy mọi schema mà response của 4 operation trỏ tới (kể cả `$ref` lồng), không có thuộc tính tên `apiKey`, `key`, `secret`, `ciphertext`, `iv`, `authTag`, `token`, `password`; `apiKey` chỉ xuất hiện trong hai DTO input và có `writeOnly: true` | RED |
| AIK-C08 | Ajv biên dịch `AiProviderKeyInput`: hợp lệ với `{ apiKey: "sk-test-12345678" }` và khi có `verify`, `reason`; **từ chối** khi thiếu `apiKey`, thêm trường lạ, key 7 ký tự, key 513 ký tự, key có khoảng trắng hoặc ký tự ngoài ASCII in được, `reason` rỗng hoặc 501 ký tự, `verify` không phải boolean | RED |
| AIK-C09 | Ajv biên dịch `AiProviderList` và `AiProviderStatus`: fixture hợp lệ (đủ 4 provider, có một provider `source: "none"` với `last4: null`, `health: null`) qua; từ chối 3 hoặc 5 provider, `source` lạ, `last4` dài 5, `usedBy` trùng phần tử, trường lạ | RED |
| AIK-C10 | `AiProviderKeyTestInput` chấp nhận `{}` và `{ apiKey }` hợp lệ; `AiProviderKeyTestResult` từ chối `result: "not_configured"` | RED |
| AIK-C11 | Registry có **đúng một** entry `AIK-CONTRACT-01`, `status: "planned"`, 4 operation với digest bằng `contractDigest` của operation thật, `definitions: {}`, digest của 5 component public khớp; mỗi operation mang `x-recut-delivery: { taskId: "AIK-CONTRACT-01", status: "contract-only" }` | RED |
| AIK-C12 | Kiểm kê: 4 operation nằm trong `contractOnly`, không nằm trong `implemented`; `assertRouteCoverage` qua khi **không** có route cho chúng (mẫu `ACC-TC-006`); bản sao giả lập trạng thái `delivered` đòi route (ném `Missing implemented route`) | RED |
| AIK-C13 | `contracts/runtime.ts`: `validateContract('AiProviderKeyInput', …)` chấp nhận input hợp lệ và ném lỗi với input sai; tên DTO mới không trùng tên nào trong `foundation.json`, `admin.json`, `product-media-v1.json`, `generation-context-export-v1.json` | RED |
| AIK-C14 | `scripts/contracts.mjs` validate được file schema mới: một bản sao hỏng (ví dụ `type: "strng"`) làm `validateJsonSchemas` ném lỗi | RED |
| AIK-C16 | **Cổng path admin (C6b):** trên bản sao giả lập (không đụng file thật): operation `/api/v1/admin/ai-providers…` có trong registry thì `publicOperationInventory` không ném lỗi và xếp vào `contractOnly`; thêm path `/api/v1/admin/unreviewed` không có trong cả manifest admin lẫn registry thì ném `Unreviewed admin operation/digest`; đưa cùng một key vào cả manifest admin và registry thì ném lỗi; operation trong manifest admin bị đổi digest vẫn ném lỗi như cũ. `ADM-C07` trong `control-script-contract.test.mjs` vẫn PASS | RED (hàm chưa cho phép nhánh registry cho path admin) |
| AIK-C15 | **Nguồn đóng băng không đổi:** `foundation.json`, `admin.json`, `product-media-v1.json`, `generation-context-v1.json`, `generation-context-export-v1.json`, `internal-ai.json` và toàn bộ `contracts/frozen/` giống hệt `HEAD` (mẫu `ACC-TC-007`); digest của mọi operation đã có trong `public.json` không đổi | GREEN ngay từ đầu (bảo vệ hồi quy) |

Ngoài file test mới, các lệnh sau phải **PASS** ở cuối (hồi quy): `npm run test:governance` (toàn bộ),
`npm test` (gồm `tests/backend-swagger.test.ts`), `npm run contracts:validate`, `npm run contracts:check`.

Quy tắc khóa test: sau baseline, không được sửa kỳ vọng, `skip`, `only` hay `todo`. Test sai so với spec này
thì ghi lý do vào Active teamwork summary; nếu việc sửa làm đổi ngữ nghĩa (tên, status, mã lỗi, ràng buộc)
thì **dừng và hỏi người dùng**.

## Out of Scope

- Route Fastify, use case, repository, mã hóa, resolver (thuộc `AIK-BE-*`).
- Thiết kế DB logic (`database/schema/**`), migration, Drizzle (thuộc task CONTRACT DB riêng và `AIK-DB-01`).
- Mọi thay đổi trong `admin.json`, `admin-contract-v1.json` hay bất kỳ file trong `contracts/frozen/`.
- Tạo manifest đóng băng mới: task dùng cơ chế planned/delivered của registry như `product-media-v1`, không
  đóng băng bằng manifest. Đóng băng chính thức (nếu cần) là task riêng.
- Chuyển trạng thái `delivered` (task CONTRACT sau khi `AIK-BE-03` giao route).
- Frontend và `src/**`.

## Allowed Paths

Như frontmatter `allowed_paths`, cộng `contracts/generated/public.ts` chỉ qua `npm run contracts:generate`.
Với `tests/governance/api-contracts.test.mjs`, `control-script-contract.test.mjs` và
`generation-context-export-contract.test.mjs` chỉ được **thêm file schema mới vào danh sách schema riêng** (C8);
không sửa assertion nào có sẵn.

## Protected Paths

Như frontmatter `protected_paths`; luôn thắng. Giữ nguyên thay đổi chưa commit không liên quan (`CLAUDE.md`).

## Implementation Requirements

Thứ tự bắt buộc:

1. Ghi dirty baseline (`git status --short`, hash các file sẽ sửa) vào Active teamwork summary.
2. Viết `tests/governance/ai-provider-keys-contract.test.mjs` với AIK-C01–C16.
3. Chạy `node --test tests/governance/ai-provider-keys-contract.test.mjs`; ghi exit code và danh sách case RED
   (C01–C14, C16) cùng case GREEN (C15). Lỗi môi trường ghi `UNAVAILABLE`, không tính là RED.
4. Tạo `contracts/schemas/ai-provider-keys-v1.json`.
5. Thêm 4 operation và 5 component projection vào `public.json`, mỗi operation có marker `x-recut-delivery`.
6. Cập nhật `scripts/contracts.mjs`, `contracts/runtime.ts`, hai file test hỗ trợ.
7. `npm run contracts:validate`, rồi `npm run contracts:generate`.
8. Tính digest bằng `contractDigest` (không gõ tay), thêm entry vào `delivery-registry.json`.
9. Lặp: chạy file test mới và các lệnh hồi quy, sửa contract (không sửa test) tới khi mọi case PASS.
10. Cập nhật `contracts/README.md`.
11. Báo cáo theo mẫu cuối file.

Ràng buộc: không thêm thư viện; JSON giữ format 2 dấu cách như file hiện có; mô tả operation bằng tiếng Anh
như các operation admin hiện có; không ghi ví dụ key thật trong contract hay test (chỉ chuỗi giả như
`sk-test-12345678`).

## Stop Conditions

HARD_STOP và hỏi người dùng: cần sửa file trong `protected_paths`; cần đổi digest của operation đã có; cần
đổi `foundation.json` (ví dụ muốn enum hóa `Error.code`); tooling đòi manifest đóng băng cho operation
planned; muốn đổi tên, status code, mã lỗi hay ràng buộc đã ghi ở mục Scope. Lỗi tooling thông thường thì
tự chẩn đoán và sửa trong phạm vi, tối đa ba vòng mỗi vấn đề.

## Validation Commands

```text
node --test tests/governance/ai-provider-keys-contract.test.mjs
npm run contracts:validate
npm run contracts:check
npm run test:governance
npm test
npm run typecheck
npm run boundaries:check
npm run docs:check
npm.cmd run task:check -- --task AIK-CONTRACT-01
git diff --check
```

`docs:check` hiện đã lỗi từ trước ở các file task khác (23 lỗi, không thuộc tính năng này); báo cáo chỉ cần
chứng minh **không có lỗi mới**. `task:check` sẽ báo `CLAUDE.md` nếu file đó vẫn còn sửa dở từ trước; ghi
đó là thay đổi có sẵn, không phải vi phạm của task.

## Acceptance Criteria

- AIK-C01–C16 đều PASS; các lệnh hồi quy ở trên PASS (hoặc lỗi có sẵn được chứng minh không đổi).
- `public.json` có đúng 4 operation mới mang marker planned; digest mọi operation cũ không đổi.
- `ai-provider-keys-v1.json` có đúng 10 định nghĩa; không response nào có thể chứa key.
- Registry có đúng một entry `planned` cho task này, digest khớp.
- `generated/public.ts` khớp kết quả sinh lại (`contracts:check` PASS).
- Không file nào ngoài `allowed_paths` và `generated_paths` bị sửa; hai test governance có sẵn chỉ đổi danh sách schema.
- Người dùng duyệt revision cuối (ghi commit vào Active teamwork summary dòng `ACCEPTED <ngày> <commit>`).

## Final Report Format

Dùng đủ các trường chuẩn trong `tasks/README.md`: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH
VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS,
FOLLOW-UP TASKS, CURRENT-STATE UPDATED. Thêm TEST CONTRACT (đường dẫn file test và hash), BASELINE (lệnh,
exit code, case RED/GREEN), CASE COVERAGE (AIK-C01–C16 → PASS/FAIL/NOT_RUN/UNAVAILABLE kèm lệnh) và danh sách
digest 4 operation và 5 component.

## Active teamwork summary

- 2026-11-16: task viết lần đầu theo yêu cầu người dùng, trạng thái `READY`, chưa bắt đầu. Hai điều chỉnh so
  với AI-KEYS-PLAN-01: dùng cơ chế planned của delivery registry thay vì manifest đóng băng mới (giống
  `product-media-v1`); `provider` sai trả `422 VALIDATION_ERROR` thay vì `404`, `DELETE` không có body và là
  idempotent. Phát hiện thêm: ba bảng mới cần một task CONTRACT cho thiết kế DB logic (C11).
- 2026-11-16, sửa sau review của người dùng: (1) `publicOperationInventory` chặn mọi path `/api/v1/admin/*`
  ngoài manifest admin trước nhánh registry; thêm C6b, C6c, yêu cầu sửa hàm (vẫn fail closed cho path lạ) và
  case AIK-C16; (2) `$defs` là 10 định nghĩa, không phải 9; (3) thêm
  `generation-context-export-contract.test.mjs` (`GCE-TC-001`) vào `allowed_paths` và C8.
