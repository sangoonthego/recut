---
task_id: AIK-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Public admin API contract for managing AI provider API keys (four planned operations, standalone schema, delivery registry entry)
status: ACTIVE
allowed_paths:
  - tasks/AIK-CONTRACT-01.md
  - contracts/openapi/public.json
  - contracts/schemas/ai-provider-keys-v1.json
  - contracts/delivery-registry.json
  - contracts/runtime.ts
  - contracts/README.md
  - contracts/generated/public.ts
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

Status: **ACTIVE** (người dùng xác nhận "commit và bắt đầu AIK-CONTRACT-01" ngày 2026-11-16, HEAD `47ea446`); viết test trước, chạy baseline, khóa, rồi mới sửa contract.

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
- 2026-11-16, bắt đầu thực thi (`HEAD 47ea446`): chuyển `status: ACTIVE`. Dirty baseline (`git status --short`):
  chỉ `M CLAUDE.md` (pre-existing, `sha256: fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`).
  SHA-256 trước khi sửa: `contracts/openapi/public.json` `649046d31676d222589d583724301a8ca11c4c1bc48a2cac5a4ee9924cd1bc37`,
  `contracts/delivery-registry.json` `4f25f1ab7fb889b6c32d30da2c7ee7f594cd7ad46d07767424004c9e4842635e`,
  `contracts/runtime.ts` `1aa5eff7a3905908ea324fa4e371c652d8ee98773db42ed9a48599fdddc9fd1e`,
  `contracts/README.md` `5a2bd2380c6695da8e0e7848fce876c1ee8f4e96351184540593a7af69f929f6`,
  `contracts/generated/public.ts` `597f7bb4f587c26ed57f5677587e45672d49d9d4e34dc91b2ce6305b689db7b8`,
  `scripts/contracts.mjs` `06fc4bd8a8cb372dde5e64ddf89de5889491b121e9459d73e1a27e93fc55ee5e`,
  `tests/governance/api-contracts.test.mjs` `f0774274390953a61cb2f9fd9b43ff89ab26ab3646f060b5ee139819ed8b0bc4`,
  `tests/governance/control-script-contract.test.mjs` `6c7b3e39c35b734662dd4b1707edde8ef2339bd5ace3271795f7564a587c029f`,
  `tests/governance/generation-context-export-contract.test.mjs` `8b2335d75368939d4b9c4716ee122c74a2e43c7c947bafcec34094a7ed9adff6`.
- 2026-11-16, baseline test-first (`tests/governance/ai-provider-keys-contract.test.mjs`, SHA-256 `993fa3038d1ba980220cfdb76484fa883f0a336978b59a387ce2acbb188c029a`):
  lệnh `node --test tests/governance/ai-provider-keys-contract.test.mjs` thoát với `EXIT_CODE=1`: 15 RED
  (`AIK-C01`–`AIK-C14`, `AIK-C16` do chưa có schema/operation/nhánh registry cho `/api/v1/admin/*`), 1 GREEN (`AIK-C15`).
  Khóa test contract trước khi sửa contract và tooling.
- 2026-11-16, sửa helper `resolveRef` trong `AIK-C07` (không đổi kỳ vọng hay ngữ nghĩa): thêm nhánh nhận
  `$ref` tương đối cùng thư mục `foundation.json#/$defs/...` (như `updatedBy` trong `ai-provider-keys-v1.json`)
  bên cạnh `../schemas/foundation.json#/$defs/...`.
- 2026-11-16, đồng bộ metadata (`AUTO_RESOLVE`): thêm `contracts/generated/public.ts` vào `allowed_paths`
  (cùng với `generated_paths`, theo mẫu `ADMIN-CONTRACT-01` / `PROJECT-LIST-CONTRACT-01`) để `check-task-scope.mjs`
  nhận đúng đường dẫn sinh tự động.
- 2026-11-16, hoàn tất triển khai contract & tooling (chờ người dùng duyệt revision cuối):
  `ai-provider-keys-contract.test.mjs` (SHA-256 cuối `0e5993e15b9b9d879ef9f6a84bb5dcadd499047b111b59019c654def36dc2773`)
  16/16 PASS (`AIK-C01`–`AIK-C16`); 6 suite governance contract & registry 119/119 PASS; `contracts:validate`,
  `contracts:generate`, `contracts:check`, `boundaries:check`, `task:check --validate`, `git diff --check` PASS;
  `backend-swagger` 5/5, `admin-route-delivery` 14/14, `auth-config` 3/3 PASS; lỗi có sẵn ở repo (`vite-plugin-react-source-locator`
  trong `typecheck` và `error-handling.test.ts`; `GROQ-DEMO-01`/23 lỗi cũ trong `docs:check` và `docs-layout.test.mjs`;
  `CLAUDE.md` trong `task:check`) không thuộc phạm vi task này. Digest 4 operation (`planned`):
  `listAdminAiProviders` `2b6002bc5fe88f3845815a2af5b4e4bf9e3e50242f650d102ad49bef9ddef6a4`,
  `putAdminAiProviderKey` `5e5b23125dae73cbe10cb3cccb34c29512318224dc4127d93cb419df10b34a1b`,
  `deleteAdminAiProviderKey` `84ad1aabce7fbbb36597373b9365b3a91e9d858d052426a90d70814a3d310b5f`,
  `testAdminAiProviderKey` `30b2c23860fafadacc081a46ab3e55eea66fb126b32c2b98b20eaf6951698902`;
  5 component public: `AiProviderList` `720f803cb13d9969e54f8cebab42fed3adb85835163d5699322d5b42adec671d`,
  `AiProviderStatus` `1d3a8bf4fd24fcc9e6efb68c809ff3f9400159ec1837db75b8687b3380cb9a4e`,
  `AiProviderKeyInput` `9a5e7881b45feb95fb37378608387405095181608c5955846dec8b39f2546fb9`,
  `AiProviderKeyTestInput` `ab62c843b8a060950a7fcd588484988c9a4abf3d8d652de2f15dfbea7b2c27c2`,
  `AiProviderKeyTestResult` `ac4f684b6722a6e36b07c1b6ee1000c80aa0fafedea72a345bb1f100b550e2e7`.
- 2026-11-16, sửa sau review độc lập: điều kiện nhánh admin trong `publicOperationInventory` cho phép một entry
  registry nhận `/api/v1/me`, trái với yêu cầu (b) ở mục Tooling. Thêm assertion vào AIK-C16 (registry không được
  nhận operation mới trên `/api/v1/me`); chạy thấy RED (`Missing expected exception`), sửa điều kiện thành
  `adminExpected || path === '/api/v1/me' || (!regExpected && path.startsWith('/api/v1/admin/'))`, chạy lại
  16/16 PASS. Đây là bổ sung kiểm tra cho yêu cầu đã có trong spec, không đổi kỳ vọng cũ. SHA-256 file test mới
  `92558907aed0160524876fcf914909887d0d704f8accb2c0c4fe6a70a555db19`. Kiểm lại: `contracts:validate`,
  `contracts:check`, `boundaries:check`, 7 suite contract/registry 166/166, `backend-swagger` +
  `admin-route-delivery` 19/19, `git diff --check` đều PASS; digest 4 operation và 5 component không đổi.
  Lỗi có sẵn đã chứng minh trên `HEAD` sạch: `docs-layout.test.mjs` 34 fail, `typecheck` exit 2; `npm test`
  toàn bộ 485 PASS, 1 fail (`error-handling.test.ts`, thiếu package `vite-plugin-react-source-locator`).
- ACCEPTED 2026-11-16 a6fa3cd (người dùng duyệt trong chat: "Sửa rồi duyệt").
