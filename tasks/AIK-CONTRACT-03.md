---
task_id: AIK-CONTRACT-03
task_type: CONTRACT
owner: SHARED
feature: Mark the four admin AI provider key operations of AIK-CONTRACT-01 delivered (remove contract-only markers, flip the registry entry, recompute marker-free digests)
status: READY
allowed_paths:
  - tasks/AIK-CONTRACT-03.md
  - contracts/openapi/public.json
  - contracts/delivery-registry.json
  - contracts/README.md
  - contracts/generated/public.ts
  - tests/governance/ai-provider-keys-contract.test.mjs
  - tests/governance/ai-provider-keys-delivery.test.mjs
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
  - tests/governance/api-contracts.test.mjs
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

- 2026-11-17: viết task theo dòng 5b của AI-KEYS-PLAN-01 sau khi AIK-BE-03 `ACCEPTED` (544327a); `READY`, chưa chạy. Theo tiền lệ
  `CONTRACT-ASSET-CONTENT-02` (`5831571`). Khác tiền lệ: test của AIK-CONTRACT-01 ghim cứng `planned` (A4–A6), nên task sửa có kiểm
  soát AIK-C11, C12, C15 sang kiểu chấp nhận cả hai trạng thái và thêm AIK-D01–D04 ghim trạng thái `delivered` so với mốc `4861f52`.
