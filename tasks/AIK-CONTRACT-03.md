---
task_id: AIK-CONTRACT-03
task_type: CONTRACT
owner: SHARED
feature: Mark the four admin AI provider key operations of AIK-CONTRACT-01 delivered (remove contract-only markers, flip the registry entry, recompute marker-free digests)
status: ACTIVE
allowed_paths:
  - tasks/AIK-CONTRACT-03.md
  - contracts/openapi/public.json
  - contracts/delivery-registry.json
  - contracts/README.md
  - contracts/generated/public.ts
  - tests/governance/ai-provider-keys-contract.test.mjs
  - tests/governance/ai-provider-keys-delivery.test.mjs
  - tests/governance/api-contracts.test.mjs
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - docs/**
  - scripts/**
  - contracts/frozen/**
  - contracts/schemas/**
  - contracts/openapi/internal-ai.json
  - contracts/generated/internal-ai.ts
  - contracts/runtime.ts
  - tests/governance/delivery-registry.test.mjs
  - tests/governance/asset-content-contract.test.mjs
  - tests/governance/control-script-contract.test.mjs
  - tests/governance/generation-context-export-contract.test.mjs
  - tests/governance/docs-layout.test.mjs
  - tests/backend-swagger.test.ts
  - tests/ai-provider-admin.test.ts
  - tests/database/**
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
  - tasks/AIK-CONTRACT-01.md
  - tasks/AIK-BE-03.md
  - contracts/README.md
  - .agents/skills/api-contract/SKILL.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/delivery-registry.json
  - contracts/schemas/ai-provider-keys-v1.json
---
# AIK-CONTRACT-03 — Chuyển 4 operation key AI sang `delivered`

## Objective

`AIK-BE-03` (`ACCEPTED` 544327a) đã giao route cho bốn operation mà [AIK-CONTRACT-01](AIK-CONTRACT-01.md) đăng ký ở trạng thái
`planned`:

| operationId | Method và path |
|---|---|
| `listAdminAiProviders` | `GET /api/v1/admin/ai-providers` |
| `putAdminAiProviderKey` | `PUT /api/v1/admin/ai-providers/{provider}/key` |
| `deleteAdminAiProviderKey` | `DELETE /api/v1/admin/ai-providers/{provider}/key` |
| `testAdminAiProviderKey` | `POST /api/v1/admin/ai-providers/{provider}/test` |

Task này làm đúng bước "delivered" của vòng đời registry, theo mẫu `CONTRACT-ASSET-CONTENT-02` (commit `5831571`):

1. Bỏ marker `x-recut-delivery` khỏi 4 operation trong `contracts/openapi/public.json`.
2. Đổi entry `AIK-CONTRACT-01` trong `contracts/delivery-registry.json` từ `planned` sang `delivered`, tính lại digest của 4
   operation (bản đã bỏ marker). Giữ nguyên `taskId`, không xóa hay tạo entry mới.
3. Cập nhật đoạn mô tả trong `contracts/README.md`.

Kết quả: 4 operation được tính là `implemented`, công cụ contract **bắt buộc** có route, và Swagger không còn nhãn
`[NOT IMPLEMENTED]`. Không đổi ngữ nghĩa nào của operation hay DTO.

## Context

- Vòng đời: `contracts/README.md` mục "Delivery registry and operation lifecycle: planned → delivered", ý 2.
- Tiền lệ: `CONTRACT-ASSET-CONTENT-02` (commit `5831571`) chỉ sửa `public.json` (bỏ 4 dòng marker),
  `delivery-registry.json` (đổi `status` và digest), `README.md`. Test của tiền lệ (`asset-content-contract.test.mjs`) viết
  theo kiểu chấp nhận cả hai trạng thái nên không phải sửa.
- Test của AIK-CONTRACT-01 thì **ghim cứng** trạng thái `planned`, nên phải sửa có kiểm soát (mục Audit, A4–A6).
- Áp dụng [test-first](AI-KEYS-PLAN-01.md#test-first-contract): viết test mới và sửa test cũ trước, thấy RED đúng lý do, khóa,
  rồi mới sửa contract.
- **Start gate:**
  - `tasks/AIK-BE-03.md` có dòng `ACCEPTED 2026-11-17 544327a`.
  - `git status --short` rỗng.
  - Người dùng nói rõ "bắt đầu AIK-CONTRACT-03". `READY` không phải lệnh chạy.

## Audit Before Change

Đã kiểm khi viết task (2026-11-17, HEAD `4861f52`); agent phải kiểm lại.

| # | Sự thật | Nguồn |
|---|---|---|
| A1 | Entry `AIK-CONTRACT-01` là entry duy nhất còn `planned`; ba entry khác đã `delivered` | `contracts/delivery-registry.json` |
| A2 | `assertRouteCoverage` bắt buộc có route cho mọi operation `implemented`; `scanServerRoutes` đã thấy đúng 4 route AIK với đường dẫn đầy đủ (AIK-H03 PASS ở AIK-BE-03) | `scripts/contracts.mjs:438–460`, `server/src/modules/ai-credentials/adapters/inbound/http/routes.ts` |
| A3 | Swagger thêm `[NOT IMPLEMENTED]` vào `summary` **chỉ** dựa trên marker `contract-only`; `SWG-002` tự tính số operation từ registry và đòi operation `delivered` không có nhãn | `server/src/app/server/swagger.ts:19`, `tests/backend-swagger.test.ts:42–85` |
| A4 | `AIK-C11` ghim `entry.status === 'planned'` và marker `contract-only` trên 4 operation | `tests/governance/ai-provider-keys-contract.test.mjs:460–489` |
| A5 | `AIK-C12` ghim 4 operation nằm trong `contractOnly`, không nằm trong `implemented` | cùng file, dòng 491–527 |
| A6 | `AIK-C15` so digest của **mọi** operation trong `public.json` với `HEAD`; bỏ marker làm đổi digest của 4 operation AIK nên C15 sẽ fail trong lúc thay đổi chưa commit | cùng file, dòng 680–713 |
| A7 | `api-contracts.test.mjs` (dòng 135–161), `delivery-registry.test.mjs` và `asset-content-contract.test.mjs` tự tính số lượng từ registry, không ghim AIK; `AIK-H03` (BE) giả lập `delivered` bằng bản sao nên vẫn chạy sau khi đổi thật | các file đó |
| A8 | Lớp sinh type (`contracts/generated/public.ts`) không chứa marker; tiền lệ không phải sinh lại | commit `5831571` |
| A9 | `contracts/README.md` dòng 206 viết 4 operation là `planned` | `contracts/README.md` |
| A10 | Lỗi nền: `typecheck` exit 2, `npm test` 1 fail ở `error-handling.test.ts`, `docs:check` 23 lỗi, `test:governance` 34 fail đều ở `docs-layout.test.mjs` | AIK-BE-03 |

Việc agent phải làm trước khi sửa:

1. Ghi dirty baseline (`git status --short` phải rỗng) và SHA-256 của mọi file trong `allowed_paths` đang có.
2. Kiểm lại A1–A10; đọc `.agents/skills/api-contract/SKILL.md` và mục delivery registry của `contracts/README.md`.
3. Chạy baseline Validation Commands, ghi exit code.

## Scope

### 1. `contracts/openapi/public.json`

- Với đúng 4 operation ở bảng Objective: xóa khóa `x-recut-delivery`. **Không** đổi gì khác trong operation (summary,
  description, parameters, requestBody, responses, `x-recut-error-codes`, tags, security).
- Không chạm operation, component hay path nào khác. Giữ format JSON 2 dấu cách như hiện có.

### 2. `contracts/delivery-registry.json`

- Entry `taskId: "AIK-CONTRACT-01"`: `status` từ `"planned"` thành `"delivered"`.
- `digest` của từng operation = `contractDigest(operation đã bỏ marker)`, tính bằng hàm trong `scripts/contracts.mjs`, không gõ tay.
- Giữ nguyên `operations` (method, path, operationId, thứ tự), `definitions: {}`, `components` (5 digest public không đổi vì
  component không đổi).

### 3. `contracts/README.md`

- Sửa đoạn dưới mục delivery registry (dòng 206): bốn operation đã `delivered` qua `AIK-CONTRACT-03` khi `AIK-BE-03` giao route.
  Giữ nguyên các câu về file schema, mã lỗi Job `AI_PROVIDER_NOT_CONFIGURED` và quy tắc "không response nào chứa key".
- Bảng registry (nếu có cột trạng thái) đổi cho khớp.

### 4. Test

**Sửa** `tests/governance/ai-provider-keys-contract.test.mjs` — chỉ ba test, theo kiểu chấp nhận cả hai trạng thái của tiền lệ
`ACC-TC-005/006`; không sửa test nào khác trong file:

| Case | Ngữ nghĩa mới |
|---|---|
| AIK-C11 | `entry.status` thuộc `['planned', 'delivered']`. `planned` → mỗi operation có marker `{ taskId: 'AIK-CONTRACT-01', status: 'contract-only' }`; `delivered` → không có marker. Trong cả hai trường hợp `regOp.digest === contractDigest(liveOp)`. Các kiểm tra còn lại (một entry, `definitions`, `components`, `operationId`) giữ nguyên |
| AIK-C12 | `planned` → 4 khóa nằm trong `contractOnly`; `delivered` → nằm trong `implemented` và có trong route quét được. `assertRouteCoverage` với route thật không ném trong cả hai trạng thái. Phần mô phỏng (bỏ route thì ném `Missing implemented route`) giữ nguyên |
| AIK-C15 | Với 4 operation AIK: so sánh sau khi **bỏ `x-recut-delivery` ở cả hai phía** (HEAD và bản đang sửa) phải bằng nhau. Mọi operation khác: digest bằng HEAD như cũ. Kiểm tra file đóng băng giữ nguyên |

**Thêm** `tests/governance/ai-provider-keys-delivery.test.mjs` (`node --test`, trong `npm run test:governance`). Mốc so sánh là
commit `4861f52` (HEAD lúc viết task, trước mọi thay đổi), đọc bằng `git show 4861f52:<path>`, không dùng `HEAD`:

| Case-ID | Điều cần chứng minh | Baseline mong đợi |
|---|---|---|
| AIK-D01 | Registry có đúng một entry `AIK-CONTRACT-01`, `status: "delivered"`; 4 operation giữ method, path, `operationId` và thứ tự như ở `4861f52`; digest mỗi operation bằng `contractDigest` của operation thật trong `public.json`; `definitions` và `components` giống hệt `4861f52` | RED |
| AIK-D02 | 4 operation không còn `x-recut-delivery`; mỗi operation **bằng chính xác** bản ở `4861f52` sau khi bỏ khóa `x-recut-delivery` (deep equal) | RED |
| AIK-D03 | `publicOperationInventory`: 4 khóa nằm trong `implemented`, không nằm trong `contractOnly`. `assertRouteCoverage` với `scanServerRoutes` thật không ném; bỏ bất kỳ một route AIK nào thì ném `Missing implemented route` | RED |
| AIK-D04 | **Không đổi gì khác:** mọi operation không thuộc AIK có digest bằng `4861f52`; mọi component trong `public.json` bằng `4861f52`; `contracts/schemas/**`, `contracts/frozen/**`, `internal-ai.json`, `runtime.ts`, `generated/internal-ai.ts` giống hệt `4861f52` (so nội dung đã chuẩn hóa CRLF); không còn entry `planned` nào trong registry | RED (vì còn entry `planned`) |

**Mở phạm vi (người dùng duyệt 2026-11-17):** trong `tests/governance/api-contracts.test.mjs` chỉ được thêm `aiProviders: {}`
vào đối tượng service giả của `buildFastifyApp` (dòng 177, test "actual Fastify registration/auth covers implemented routes
and never skips an old route"), theo tiền lệ commit `a2a5090` đã thêm `generationContext: {}` ở đúng dòng này. Không sửa dòng
hay assertion nào khác trong file.

Parser route trong D03: chép `parseFastifyRoutes` từ `tests/governance/api-contracts.test.mjs` (không import file test đó).

## Out of Scope

- Đổi bất kỳ ngữ nghĩa nào của operation, DTO, mã lỗi hay status code.
- Sửa code backend, Swagger (`swagger.ts`), tooling (`scripts/**`), schema hay manifest đóng băng.
- Đóng băng 4 operation bằng manifest mới (registry `delivered` là đủ, như tiền lệ).
- Sửa `docs/report/current-state.md` (để `AIK-GOV-CLOSE-01`).

## Allowed Paths

Theo frontmatter. `contracts/generated/public.ts` chỉ thay đổi qua `npm run contracts:generate`; nếu sinh lại không đổi gì thì
không đụng tới.

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Làm Audit Before Change, ghi kết quả vào Active teamwork summary.
2. Viết `tests/governance/ai-provider-keys-delivery.test.mjs` (AIK-D01–D04) và sửa AIK-C11, C12, C15 theo mục 4.
3. Chạy baseline: `node --test tests/governance/ai-provider-keys-delivery.test.mjs tests/governance/ai-provider-keys-contract.test.mjs`.
   Mong đợi: D01–D04 RED; C11, C12, C15 đã sửa vẫn PASS ở trạng thái `planned`; mọi case C khác PASS. Ghi exit code, danh sách
   case và SHA-256 hai file, rồi khóa kỳ vọng.
4. Bỏ marker trong `public.json`, chạy `npm run contracts:validate`.
5. Tính digest bằng `contractDigest`, sửa registry.
6. `npm run contracts:generate`, rồi `npm run contracts:check`.
7. Sửa `contracts/README.md`.
8. Chạy toàn bộ Validation Commands. Giữ `status: ACTIVE`, dừng chờ người dùng chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu:
- cần sửa file trong `protected_paths`, kể cả `scripts/contracts.mjs` hay `swagger.ts`;
- một operation không phải AIK đổi digest, hoặc một component đổi;
- `assertRouteCoverage` báo thiếu route AIK (nghĩa là backend chưa giao đủ);
- một test hồi quy chỉ qua được khi sửa test đó;
- muốn sửa test nào khác ngoài AIK-C11, C12, C15 trong file test cũ;
- chưa có lệnh "bắt đầu AIK-CONTRACT-03".

Không bao giờ:
- `git stash` (repo dùng `core.autocrlf=true`);
- tạo `.recut-data/` hay worktree lồng (bỏ qua `.claude/worktrees/` có sẵn);
- stage, commit, push, đổi nhánh;
- đổi `status` sang `DONE` hoặc tự ghi `ACCEPTED`.

## Validation Commands

```bash
node --test tests/governance/ai-provider-keys-delivery.test.mjs tests/governance/ai-provider-keys-contract.test.mjs
node --test tests/governance/api-contracts.test.mjs tests/governance/delivery-registry.test.mjs tests/governance/asset-content-contract.test.mjs
npx tsx --test tests/backend-swagger.test.ts tests/ai-provider-admin.test.ts
npm run contracts:validate
npm run contracts:check
npm run test:governance
npm test
npm run typecheck
npm run boundaries:check
npm run docs:check
npm run task:check -- --task AIK-CONTRACT-03 --validate
npm run task:check -- --task AIK-CONTRACT-03
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật. Lỗi nền A10 liệt kê riêng và phải chứng minh
không tăng (`test:governance` vẫn đúng 34 fail, tất cả ở `docs-layout.test.mjs`). Không cần `db:test`: task không đổi code hay DB.

## Acceptance Criteria

- 4 operation không còn marker; entry `AIK-CONTRACT-01` là `delivered` với digest đúng; registry không còn entry `planned`.
- Không operation, component, schema hay manifest nào khác đổi so với `4861f52`.
- `SWG-002` PASS và 4 operation không còn nhãn `[NOT IMPLEMENTED]`; `assertRouteCoverage` đòi và tìm thấy đủ 4 route.
- AIK-D01–D04 và AIK-C01–C16 (C11, C12, C15 đã sửa) PASS; các test hồi quy PASS không sửa.
- `contracts:validate`, `contracts:check` PASS; không lỗi mới ở `npm test`, `test:governance`, `docs:check`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm:
- TEST CONTRACT (đường dẫn, SHA baseline và SHA cuối của hai file test), BASELINE, CASE COVERAGE;
- diff của AIK-C11, C12, C15 (trước và sau);
- 4 digest operation cũ (`planned`) và mới (`delivered`).

`CURRENT-STATE UPDATED`: `NO`, chuyển cho `AIK-GOV-CLOSE-01`, kèm sự kiện cần ghi: 4 operation key AI đã `delivered`.

## Active teamwork summary

- ACCEPTED 2026-11-18 b370141 (người dùng duyệt trong chat: "Chấp nhận, commit"). Kiểm lại: AIK-C/D 20/20,
  `api-contracts` + `delivery-registry` + `asset-content-contract` 40/40 (một lần timeout 15 s do `tsx` khởi động lạnh, chạy lại
  pass hai lần), `backend-swagger` + `ai-provider-admin` 9/9, `contracts:validate`/`check`, `boundaries:check`; `test:governance`
  và `npm test` chỉ còn lỗi nền (34 ở `docs-layout.test.mjs` và 1).
- 2026-11-17, **gỡ HARD_STOP theo quyết định người dùng** ("Đồng ý mở phạm vi"): agent dừng đúng vì
  `api-contracts.test.mjs:166` báo `Missing implemented route: /api/v1/admin/ai-providers` sau khi 4 operation thành
  `delivered`; nguyên nhân là service giả ở dòng 177 không truyền `aiProviders` nên `fastify-app.ts` không đăng ký route AIK.
  Chuyển `tests/governance/api-contracts.test.mjs` từ `protected_paths` sang `allowed_paths`, chỉ cho thêm `aiProviders: {}`
  ở dòng 177 (tiền lệ `a2a5090`). Test vẫn đòi mỗi route trả `401 UNAUTHORIZED` khi không có token. Lỗi do spec bỏ sót test
  này, không phải lỗi của agent.
- 2026-11-17: viết task theo dòng 5b của AI-KEYS-PLAN-01 sau khi AIK-BE-03 `ACCEPTED` (544327a); `READY`, chưa chạy. Theo tiền lệ
  `CONTRACT-ASSET-CONTENT-02` (`5831571`). Khác tiền lệ: test của AIK-CONTRACT-01 ghim cứng `planned` (A4–A6), nên task sửa có kiểm
  soát AIK-C11, C12, C15 sang kiểu chấp nhận cả hai trạng thái và thêm AIK-D01–D04 ghim trạng thái `delivered` so với mốc `4861f52`.
- 2026-11-17 (Audit Before Change, HEAD `d281ee23315073769f3f4ce85cb5b3549763f85f`, nhánh `feat/change_apikey_AI`):
  - Start gate đạt: `tasks/AIK-BE-03.md` có dòng `ACCEPTED 2026-11-17 544327a`; `git status --short` rỗng; người dùng lệnh
    `bắt đầu AIK-CONTRACT-03`. Chuyển frontmatter `status: READY` → `ACTIVE`.
  - SHA-256 trước khi sửa các file trong `allowed_paths`:
    - `tasks/AIK-CONTRACT-03.md`: `c0613c180190a8298a372d9cf401613e3c279e99456f58c033304aeeeb1549a1`
    - `contracts/openapi/public.json`: `c91ed25874e848d13fcbdd0677435375d54ef8f3792fe49ad336cc1dce19c973`
    - `contracts/delivery-registry.json`: `e8605e108683dfafb3eea8a49c7a03fe0d9e2edf48d3b56d72b87d702b9005f2`
    - `contracts/README.md`: `e8ecaa70cad46551c7c61100da8b9fa7a2a9b744b7c9242a43185ac4115e4f63`
    - `contracts/generated/public.ts`: `2465738fa6b4c76d01280ad83d8ea51797490adc68cd8f594f01919ff91a802b`
    - `tests/governance/ai-provider-keys-contract.test.mjs`: `92558907aed0160524876fcf914909887d0d704f8accb2c0c4fe6a70a555db19`
    - `tests/governance/ai-provider-keys-delivery.test.mjs`: chưa tồn tại.
  - Kiểm lại A1–A10 trong source: khớp A1–A9 (`AIK-CONTRACT-01` là entry `planned` duy nhất trong `delivery-registry.json`;
    `scanServerRoutes` / `ai-credentials/adapters/inbound/http/routes.ts` khai báo đủ 4 route đường dẫn đầy đủ; `swagger.ts:17-20`
    chỉ gắn `[NOT IMPLEMENTED]` khi `status === 'contract-only'` và chưa có route; `AIK-C11`, `C12`, `C15` ghim `planned` / HEAD;
    `contracts/generated/public.ts` có `0` xuất hiện `x-recut-delivery`; `contracts/README.md` dòng 206 ghi 4 operation là `planned`).
  - Baseline Validation Commands tại `HEAD d281ee2`:
    - `node --test tests/governance/ai-provider-keys-contract.test.mjs`: exit `0` (`16/16` pass). (`ai-provider-keys-delivery.test.mjs` chưa có.)
    - `node --test tests/governance/api-contracts.test.mjs tests/governance/delivery-registry.test.mjs tests/governance/asset-content-contract.test.mjs`: lần 1 exit `1` (`39/40` pass, 1 timeout `ETIMEDOUT` 15s ở `api-contracts.test.mjs:166` khi `tsx` khởi động lạnh); chạy lại `exit 0` (`40/40` pass).
    - `npx.cmd tsx --test tests/backend-swagger.test.ts tests/ai-provider-admin.test.ts`: exit `0` (`9/9` pass).
    - `npm.cmd run contracts:validate`: exit `0`; `npm.cmd run contracts:check`: exit `0`; `npm.cmd run boundaries:check`: exit `0`.
    - `npm.cmd run task:check -- --task AIK-CONTRACT-03 --validate`: exit `0`; `npm.cmd run task:check -- --task AIK-CONTRACT-03`: exit `0`; `git diff --check`: exit `0`.
    - Lỗi nền A10 trên `HEAD d281ee2`:
      - `npm.cmd run test:governance`: exit `1` (`373` pass, `34` fail, toàn bộ 34 fail ở `tests/governance/docs-layout.test.mjs`).
      - `npm.cmd test`: exit `1` (`503` pass, `1` fail ở `tests/error-handling.test.ts` thiếu `vite-plugin-react-source-locator`, `2` skipped).
      - `npm.cmd run typecheck`: exit `2` (`vite.config.ts(4,36): error TS2307: Cannot find module 'vite-plugin-react-source-locator'`).
      - `npm.cmd run docs:check`: exit `1` (`24` dòng lỗi nền ở `src/features/landing-language/README.md`, `tasks/FE-LANDING-LANGUAGE-01.md`, `tasks/GROQ-DEMO-01.md`, `tasks/TOOL-UI-INSPECT-01.md`).
  - Baseline Test-First (`node --test tests/governance/ai-provider-keys-delivery.test.mjs tests/governance/ai-provider-keys-contract.test.mjs`, kỳ vọng khóa từ đây):
    - `tests/governance/ai-provider-keys-delivery.test.mjs`: SHA-256 `aaba1afa3f1ef9040a71fbb9724b5b3229d327f98ef92f261b3af208719d25df`.
    - `tests/governance/ai-provider-keys-contract.test.mjs` (đã sửa chỉ AIK-C11, C12, C15): SHA-256 `61ab39b0775eedf99f177c750c1d79d1da2240d84cc42452b0899aa0f4a61ba5`.
    - Kết quả chạy baseline: exit `1` (`20` tests: `16` PASS, `4` RED).
      - `AIK-C01`–`AIK-C16`: `16/16` PASS ở trạng thái `planned` (gồm cả `AIK-C11`, `C12`, `C15` đã sửa).
      - `AIK-D01`: RED (`expected 'delivered', actual 'planned'`).
      - `AIK-D02`: RED (`Delivered operation must not keep x-recut-delivery: GET /api/v1/admin/ai-providers`).
      - `AIK-D03`: RED (`GET /api/v1/admin/ai-providers must be in implemented`).
      - `AIK-D04`: RED (`No planned entry may remain in delivery-registry.json`).
  - Thực thi chuyển `delivered` (bước 4–7):
    - Bỏ `x-recut-delivery` ở đúng 4 operation AIK trong `contracts/openapi/public.json` (SHA-256 `81ca32dec0c820bed92aa0b9a5fe11d41f5fbd223bb42a273b58bc001f7391ed`). Trước khi sửa registry, `contracts:validate` thoát `1` với `Frozen/baseline operation drift: GET /api/v1/admin/ai-providers` (đúng kỳ vọng trước bước 5).
    - Tính 4 digest mới bằng `contractDigest` của `scripts/contracts.mjs`, đổi entry `AIK-CONTRACT-01` sang `delivered` trong `contracts/delivery-registry.json` (SHA-256 `9c3ef99cdb4b869e367359316e8c67ba9f47aa63713a3ebff08a62ded586d35e`):
      - `GET /api/v1/admin/ai-providers` (`listAdminAiProviders`): `2b6002bc5fe88f3845815a2af5b4e4bf9e3e50242f650d102ad49bef9ddef6a4` → `faf5fb7c56437a738989663942d8e6058300e62268a0be71a400c4dced1163d5`
      - `PUT /api/v1/admin/ai-providers/{provider}/key` (`putAdminAiProviderKey`): `5e5b23125dae73cbe10cb3cccb34c29512318224dc4127d93cb419df10b34a1b` → `9b103dd8716b9b35c765dce3c6b00c6b09027140a053e61f7283d89c253c0931`
      - `DELETE /api/v1/admin/ai-providers/{provider}/key` (`deleteAdminAiProviderKey`): `84ad1aabce7fbbb36597373b9365b3a91e9d858d052426a90d70814a3d310b5f` → `bfceaca3688a5a283b2945d31f0a724c693d993ef1f8ab48499ebbe3b453fb27`
      - `POST /api/v1/admin/ai-providers/{provider}/test` (`testAdminAiProviderKey`): `30b2c23860fafadacc081a46ab3e55eea66fb126b32c2b98b20eaf6951698902` → `14e6cdf1f51277fddad3ea82327e8da835c7c415aabd4e1685783dcee43daa1d`
    - `contracts:validate` exit `0`, `contracts:generate` exit `0`, `contracts:check` exit `0`; `contracts/generated/public.ts` không đổi (SHA-256 giữ nguyên `2465738fa6b4c76d01280ad83d8ea51797490adc68cd8f594f01919ff91a802b`).
    - Sửa đoạn mô tả dòng 206 trong `contracts/README.md` (SHA-256 `4ce31322d4fbe35f4cd21361a9b061524c83eebbf079542ab3f540b9d7ac30a6`).
  - Kiểm tra bước 8 và điểm dừng **HARD_STOP**:
    - `node --test tests/governance/ai-provider-keys-delivery.test.mjs tests/governance/ai-provider-keys-contract.test.mjs`: exit `0` (`20/20` PASS: `AIK-C01`–`C16` + `AIK-D01`–`D04`).
    - `node --test tests/governance/delivery-registry.test.mjs tests/governance/asset-content-contract.test.mjs`: exit `0` (`25/25` PASS).
    - `npx.cmd tsx --test tests/backend-swagger.test.ts tests/ai-provider-admin.test.ts`: exit `0` (`9/9` PASS, gồm `SWG-002` và `AIK-H03`).
    - `contracts:validate`: exit `0`; `contracts:check`: exit `0`; `boundaries:check`: exit `0`; `task:check --validate`: exit `0`; `task:check`: exit `0`; `git diff --check`: exit `0`.
    - `npm.cmd test`: exit `1` (`503` pass, `1` fail nền A10 `error-handling.test.ts`, `2` skipped); `typecheck`: exit `2` (nền A10); `docs:check`: exit `1` (`24` dòng lỗi nền A10).
    - **HARD_STOP ở `tests/governance/api-contracts.test.mjs:166-198`** (`actual Fastify registration/auth covers implemented routes and never skips an old route`, làm `test:governance` thành `35` fail: `34` nền `docs-layout` + `1` mới ở `api-contracts.test.mjs:166`):
      - Nguyên nhân: `api-contracts.test.mjs:177` gọi `buildFastifyApp({ productProfile: {}, creativeSetup: {}, creativeAngle: {}, productMedia: {}, generationContext: {} }, new Map(), false)` mà chưa truyền `aiProviders: {}` (`server/src/fastify-app.ts:72` chỉ gọi `registerAiProviderAdminRoutes` khi `aiProvidersService` có mặt, giống tiền lệ `a2a50900` phải thêm `generationContext: {}` khi `getGenerationContext` chuyển sang `delivered`).
      - Khi 4 operation AIK chuyển từ `contractOnly` sang `implemented`, `api-contracts.test.mjs:184` ném `AssertionError [ERR_ASSERTION]: Missing implemented route: /api/v1/admin/ai-providers`.
      - Vì `tests/governance/api-contracts.test.mjs` và `server/**` nằm trong `protected_paths` (và `Stop Conditions` cấm sửa test hồi quy / file trong `protected_paths`), dừng ở `ACTIVE` để chờ quyết định của người dùng; không sửa `api-contracts.test.mjs` hay `fastify-app.ts`.
  - Tiếp tục sau khi mở phạm vi (2026-11-17):
    - Sửa đúng dòng 177 của `tests/governance/api-contracts.test.mjs` (thêm `aiProviders: {}` vào đối tượng service giả của `buildFastifyApp`), không sửa dòng hay assertion nào khác:
      - SHA-256 trước: `7da3ae4c72713cc5d2ebb4a630c22912463e0dd9e5c4c21d25149db16c83204f`
      - SHA-256 sau: `4075f28f759974e8400477ea2aeee3db27a3a3f92295c050c7b03029c215c4cc`
    - Chạy `node --test tests/governance/api-contracts.test.mjs`: exit `0` (`15/15` PASS, gồm test `actual Fastify registration/auth covers implemented routes and never skips an old route` xác nhận các route implemented đều đã đăng ký và trả `401 UNAUTHORIZED` khi thiếu token).
    - Xác nhận toàn bộ Validation Commands sau khi mở phạm vi (giữ `status: ACTIVE`, chờ người dùng chấp nhận và commit):
      - `ai-provider-keys-delivery` + `ai-provider-keys-contract`: exit `0` (`20/20` PASS: `AIK-C01`–`C16` + `AIK-D01`–`D04`).
      - `api-contracts` + `delivery-registry` + `asset-content-contract`: exit `0` (`40/40` PASS, không cần sửa `delivery-registry`/`asset-content-contract`).
      - `backend-swagger` + `ai-provider-admin`: exit `0` (`9/9` PASS, gồm `SWG-002` và `AIK-H03`).
      - `contracts:validate`, `contracts:check`, `boundaries:check`, `task:check --validate`, `task:check` (`7` path thuộc `allowed_paths`), `git diff --check`: đều exit `0`.
      - Lỗi nền A10 không đổi: `test:governance` exit `1` (`377` pass, đúng `34` fail đều ở `docs-layout.test.mjs`); `npm test` exit `1` (`503` pass, `1` fail ở `error-handling.test.ts`, `2` skipped); `typecheck` exit `2`; `docs:check` exit `1` (`24` dòng lỗi nền).
