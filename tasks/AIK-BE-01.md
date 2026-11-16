---
task_id: AIK-BE-01
task_type: BE
owner: BE
feature: AI provider key encryption (AES-256-GCM), CredentialStore port and transactional Postgres adapter with append-only key events
status: ACTIVE
allowed_paths:
  - tasks/AIK-BE-01.md
  - server/src/modules/ai-credentials/**
  - tests/ai-credentials.test.ts
  - tests/database/ai-credentials-store.test.ts
protected_paths:
  - contracts/**
  - src/**
  - ai/**
  - database/**
  - docs/**
  - tests/governance/**
  - tests/frontend/**
  - tests/e2e/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - server/src/shared/**
  - server/src/infrastructure/**
  - server/src/app/**
  - server/src/workflows/**
  - server/src/integrations/**
  - server/src/fastify-app.ts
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
  - tasks/AIK-DB-01.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - database/README.md
referenced_contracts:
  - contracts/schemas/ai-provider-keys-v1.json
---
# AIK-BE-01 — Mã hóa key AI và kho key (CredentialStore)

## Objective

Tạo module backend mới `server/src/modules/ai-credentials/` có ba phần:

1. **Mã hóa:** AES-256-GCM bằng `node:crypto`, với khoá chính lấy từ giá trị của biến `RECUT_CREDENTIAL_KEY`.
2. **Kho key:** port `CredentialStore` cùng adapter Postgres. Adapter ghi `ai_provider_credentials` và event
   `ai_provider_credential_events` trong **cùng một transaction**, tuần tự hóa theo từng provider.
3. **Service ứng dụng:** ghép mã hóa với kho key, cho phép đặt, xóa và đọc (giải mã) key của một provider.

Task này **chưa nối** module vào ứng dụng: không sửa composition, provider, route hay env. Việc đó thuộc `AIK-BE-02`
(resolver, luật khởi động) và `AIK-BE-03` (route admin). Kết quả là một module độc lập, được chứng minh bằng test unit
và test DB thật.

## Context

- Nguồn ngữ nghĩa: [AI-KEYS-PLAN-01](AI-KEYS-PLAN-01.md), gồm D1–D12, mục "Mã hóa (PROPOSED)", mục "Hành vi backend" ý 1
  và các case AIK-T01–T04, T15, T16, T19.
- Bảng đã có thật từ [AIK-DB-01](AIK-DB-01.md) (`ACCEPTED` 084ce80, migration `0008_ai_provider_keys`). Drizzle
  schema: `aiProviderCredentials`, `aiProviderCredentialEvents` trong `server/src/shared/database/schema.ts` (file này
  **protected**, chỉ import). Ràng buộc DB (18 CHECK, FK RESTRICT, trigger append-only trên events) là lưới an toàn
  cuối; module phải kiểm tra trước để lỗi rõ ràng, không dựa vào lỗi DB.
- Contract: `contracts/schemas/ai-provider-keys-v1.json`.
  - `AiProviderId`: `xkiro`, `groq`, `openai`, `gemini`.
  - `apiKey`: 8–512 ký tự ASCII in được (`^[\x21-\x7E]+$`).
  - `reason`: 1–500 ký tự.
  - Module dùng đúng các giới hạn này.
- Áp dụng [test-first](AI-KEYS-PLAN-01.md#test-first-contract). Test DB chỉ chạy Testcontainers (Docker local); không
  chạm Neon dưới bất kỳ hình thức nào.
- **Start gate:**
  - AIK-DB-01 có dòng `ACCEPTED`.
  - `git status --short` chỉ có `CLAUDE.md` đã sửa từ trước.
  - Người dùng nói rõ "bắt đầu AIK-BE-01". `READY` không phải lệnh chạy.

## Audit Before Change

Đã kiểm khi viết task (2026-11-16); agent phải kiểm lại.

| # | Sự thật | Nguồn |
|---|---|---|
| B1 | Module hexagonal mẫu: `server/src/modules/admin/` có `domain/`, `application/{ports,use-cases}/`, `adapters/{inbound,outbound}/`, `index.ts` export tường minh (không `export *`) | `server/README.md`, `modules/admin/index.ts` |
| B2 | Mẫu transaction có khóa advisory: `withAdminGovernanceLock` dùng `pg_advisory_xact_lock` trong `database.transaction(…, { isolationLevel: 'read committed' })` | `modules/admin/adapters/outbound/persistence/governance-lock.ts` |
| B3 | Kiểu DB: `RecutDatabase` từ `server/src/infrastructure/database/client` (adapter admin import đường này) | `postgres-user-writer.ts` |
| B4 | Cột `bytea` qua Drizzle trả `Buffer` nguyên byte (AIK-M07 PASS) | `tests/database/ai-provider-keys.test.ts` |
| B5 | Ràng buộc DB: `iv` đúng 12 byte, `auth_tag` 16, `ciphertext` > 0, `key_version >= 1`, `revision >= 1`, `last4` dài 4; event `key.set` bắt buộc `last4_after`; `key.removed` bắt buộc `last4_before` và cấm `last4_after`; `reason` NULL hoặc 1–500 | `database/migrations/0008_ai_provider_keys.sql` |
| B6 | `npm test` chạy `tests/*.test.ts`; `npm run db:test` chạy `tests/database/*.test.ts` qua Testcontainers, tuần tự | `package.json` |
| B7 | Dựng kết nối test DB bằng factory runtime (`databaseConfig` → `createDatabaseContext`), xóa `DATABASE_URL` kế thừa, image `pgvector/pgvector:0.8.6-pg18-bookworm` | `tests/database/ai-provider-keys.test.ts` |
| B8 | Lỗi nền trên HEAD sạch: `typecheck` exit 2 (thiếu `vite-plugin-react-source-locator`); `npm test` 1 fail ở `tests/error-handling.test.ts` cùng lý do; `docs:check` 23 lỗi ở FE-LANDING-LANGUAGE-01, GROQ-DEMO-01, TOOL-UI-INSPECT-01, `src/features/landing-language/README.md`; `test:governance` 34 fail ở `docs-layout.test.mjs`; `task:check` mặc định báo `CLAUDE.md` | AIK-DB-01 baseline |

Việc agent phải làm trước khi sửa:

1. Ghi dirty baseline và SHA-256 của `CLAUDE.md` (`fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`).
2. Kiểm lại B1–B8. Đọc `.agents/skills/backend/SKILL.md` và mục placement của
   `docs/architecture/app-architecture.md`. Xếp từng file mới vào đúng layer trước khi tạo.
3. Kiểm Docker (`docker info`). Không có Docker thì case DB là `UNAVAILABLE`, task dừng ở `PARTIAL`.
4. Chạy baseline Validation Commands, ghi exit code.

## Scope

### Cấu trúc module (đường dẫn gợi ý; được đổi tên file nhưng không đổi layer)

```text
server/src/modules/ai-credentials/
  domain/
    provider-id.ts          AI_PROVIDER_IDS, isAiProviderId()
    api-key.ts              validateApiKey(), last4Of()  (8–512, ^[\x21-\x7E]+$)
    errors.ts               CredentialConfigError, CredentialDecryptError, InvalidCredentialInputError
  application/
    ports/credential-cipher.ts   CredentialCipher, EncryptedCredential
    ports/credential-store.ts    CredentialStore, StoredCredential, SetCredentialCommand, RemoveCredentialCommand
    credential-service.ts        CredentialService (set / remove / read)
  adapters/outbound/
    crypto/master-key.ts         loadCredentialMasterKey(value)
    crypto/aes-gcm-cipher.ts     AesGcmCredentialCipher implements CredentialCipher
    persistence/postgres-credential-store.ts   PostgresCredentialStore implements CredentialStore
  index.ts                  export tường minh, không export-all, không tạo kết nối khi import
```

Quy tắc layer theo [backend guide](../server/README.md):
- `domain/` không import Drizzle, Fastify, `node:crypto` hay DTO sinh từ contract.
- `application/` chỉ phụ thuộc port và domain.
- `node:crypto` và Drizzle chỉ nằm trong `adapters/outbound/`.

### Khoá chính (`loadCredentialMasterKey(value: string | undefined)`)

- **Hàm thuần**, nhận giá trị chứ **không** đọc `process.env`. AIK-BE-02 sẽ gọi nó từ composition.
- `undefined`, rỗng hoặc chỉ khoảng trắng → trả `undefined` (kho key **tắt**, D6).
- Có giá trị → bỏ khoảng trắng hai đầu. Giá trị phải là base64 chuẩn: decode rồi encode lại phải ra đúng chuỗi đã
  trim, và decode ra **đúng 32 byte**. Trả `Buffer` 32 byte.
- Sai định dạng hoặc sai độ dài → ném `CredentialConfigError`. Thông báo nêu tên `RECUT_CREDENTIAL_KEY` và lý do
  (ví dụ "must decode to 32 bytes"), **không** chứa giá trị hay một phần giá trị.

### Mã hóa (`AesGcmCredentialCipher`)

- Constructor nhận `Buffer` 32 byte. Sai độ dài thì ném `CredentialConfigError`.
- `KEY_VERSION = 1`. Cột `key_version` để dành cho việc xoay khoá chính sau này, nằm ngoài phạm vi.
- `encrypt(provider, plaintext)` → `{ ciphertext, iv, authTag, keyVersion }`:
  - `iv` là 12 byte ngẫu nhiên mới **mỗi lần**, `authTag` 16 byte;
  - AAD = UTF-8 của `` `${provider}:${keyVersion}` ``, ví dụ `xkiro:1`.
- `decrypt(provider, encrypted)` → chuỗi plaintext. Mọi trường hợp tag sai, ciphertext/IV bị sửa, provider (AAD) không
  khớp, `keyVersion` lạ hoặc `iv`/`authTag` sai độ dài đều ném `CredentialDecryptError`.
  - Thông báo lỗi chung chung ("credential could not be decrypted") và chỉ có `provider`.
  - Không có byte ciphertext hay plaintext nào trong thông báo hoặc thuộc tính lỗi.
  - Lỗi gốc của `node:crypto` không được gắn làm `cause`.
- Không bao giờ log. Không cache plaintext.

### Kho key (`CredentialStore` và `PostgresCredentialStore`)

```ts
interface StoredCredential {
  provider: AiProviderId; ciphertext: Buffer; iv: Buffer; authTag: Buffer; keyVersion: number;
  last4: string; revision: number; updatedBy: string; createdAt: Date; updatedAt: Date;
}
interface SetCredentialCommand {
  provider: AiProviderId; encrypted: EncryptedCredential; last4: string;
  actorUserId: string; verified: boolean; reason: string | null; now: Date;
}
interface RemoveCredentialCommand { provider: AiProviderId; actorUserId: string; reason: string | null; now: Date }
interface CredentialStore {
  get(provider: AiProviderId): Promise<StoredCredential | null>;
  list(): Promise<StoredCredential[]>;                       // theo thứ tự AI_PROVIDER_IDS
  set(command: SetCredentialCommand): Promise<StoredCredential>;
  remove(command: RemoveCredentialCommand): Promise<{ removed: boolean; previousLast4: string | null }>;
}
```

**`set`**, một transaction `read committed`:
1. Lấy khóa `pg_advisory_xact_lock(namespace, providerIndex)` dạng hai số `int4`. `namespace` là một hằng riêng cho
   key AI (ví dụ `0x52414b59`, ASCII "RAKY"), **không** dùng `ADMIN_GOVERNANCE_LOCK`. `providerIndex` là vị trí của
   provider trong `AI_PROVIDER_IDS`. Ghi hằng và cách tính trong code.
2. Đọc dòng hiện tại của provider.
3. Nếu chưa có dòng: insert với `revision = 1`, `created_at = updated_at = now`. Nếu đã có: update ciphertext, iv,
   authTag, keyVersion, last4, `updated_by`, `updated_at = now`, `revision = cũ + 1`, giữ nguyên `created_at`.
4. Insert một event:
   - `id` là UUID mới;
   - `action = 'key.set'`, `last4_before` = last4 cũ hoặc `null`, `last4_after` = last4 mới;
   - `verified` và `reason` lấy từ lệnh, `created_at = now`.
5. Trả dòng sau khi ghi. Lỗi ở bất kỳ bước nào thì rollback toàn bộ.

**`remove`**, cùng khóa và transaction:
- Có dòng: xóa dòng, rồi insert event `key.removed` với `last4_before` = last4 cũ và `last4_after = null`. Trả
  `{ removed: true, previousLast4 }`.
- Không có dòng: **không** ghi event (CHECK của DB cấm `key.removed` thiếu `last4_before`). Trả
  `{ removed: false, previousLast4: null }`. Đây là hành vi idempotent theo AIK-CONTRACT-01.

Quy tắc chung của kho key:
- Kho key không bao giờ nhận hay trả plaintext.
- Không `UPDATE`/`DELETE` bảng events.
- Không ghi `ai_provider_health`; việc đó thuộc AIK-BE-02.

### Service (`CredentialService`)

Constructor nhận `CredentialCipher`, `CredentialStore` và `clock: () => Date`.

- `setKey({ provider, apiKey, actorUserId, verified, reason })`:
  - validate `provider`, `apiKey` (8–512, ASCII in được), `reason` (null hoặc 1–500) → lỗi
    `InvalidCredentialInputError`;
  - encrypt rồi gọi `store.set`;
  - trả **metadata** gồm `provider`, `last4`, `revision`, `updatedBy`, `updatedAt`; **không** trả plaintext hay byte
    mã hóa.
- `removeKey({ provider, actorUserId, reason })`: validate, rồi gọi `store.remove`.
- `readKey(provider)`: `store.get`, rồi decrypt. Trả `{ apiKey, last4, revision }` hoặc `null` khi không có dòng.
  Lỗi giải mã đi lên dưới dạng `CredentialDecryptError`. AIK-BE-02 sẽ dùng hàm này.
- `InvalidCredentialInputError` không chứa giá trị `apiKey`.

## Test Contract

Viết toàn bộ test trước, chạy thấy RED đúng lý do (module chưa có), rồi mới viết code. Lỗi do thiếu Docker là
`UNAVAILABLE`, không tính RED. Sau baseline, kỳ vọng bị khóa theo [quy trình test-first](AI-KEYS-PLAN-01.md#test-first-contract).
Mọi key trong test là chuỗi giả sinh ngẫu nhiên, **không** dùng key thật.

**Unit** — `tests/ai-credentials.test.ts` (chạy bằng `npm test`):

| Case-ID | Given / When / Then |
|---|---|
| AIK-T01 | Mã hóa rồi giải mã cùng provider trả đúng plaintext, kể cả key dài 8 và 512 ký tự. Hai lần mã hóa cùng plaintext cho hai `iv` khác nhau và hai `ciphertext` khác nhau; `iv` dài 12, `authTag` 16, `keyVersion` 1 |
| AIK-T02 | Đổi một bit bất kỳ trong `ciphertext`, `iv` hoặc `authTag`, hoặc cắt ngắn chúng → `CredentialDecryptError`, không trả chuỗi nào |
| AIK-T03 | Dữ liệu mã hóa cho `xkiro` đem giải mã với `groq` → `CredentialDecryptError` (AAD); đổi `keyVersion` sang 2 cũng lỗi |
| AIK-T04 | `loadCredentialMasterKey`: `undefined`, `''`, `'   '` → `undefined`; base64 hợp lệ 32 byte (có khoảng trắng hai đầu) → `Buffer` 32 byte; 16 byte, 33 byte, ký tự không phải base64 → `CredentialConfigError` có chữ `RECUT_CREDENTIAL_KEY` và không chứa giá trị đầu vào. Constructor cipher với `Buffer` 31 byte → `CredentialConfigError`. Giải mã bằng khoá chính khác → `CredentialDecryptError` |
| AIK-B01 | Validate đầu vào của service: `apiKey` 7 và 513 ký tự, có khoảng trắng, có ký tự ngoài ASCII; provider lạ; `reason` rỗng và 501 ký tự → `InvalidCredentialInputError` và store giả **không** được gọi. `last4Of` trả 4 ký tự cuối |
| AIK-B02 | **Không rò key:** `message`, `stack`, `JSON.stringify` và `util.inspect` của mọi lỗi ở AIK-T02–T04 và AIK-B01, cùng kết quả của `setKey`, đều không chứa plaintext key hay base64 của khoá chính |

**DB** — `tests/database/ai-credentials-store.test.ts` (Testcontainers, `npm run db:test`, dựng kết nối như B7):

| Case-ID | Given / When / Then |
|---|---|
| AIK-T15 | `setKey` lần đầu cho `xkiro`: đúng 1 dòng `ai_provider_credentials` (`revision` 1, `key_version` 1, `last4` đúng, `updated_by` = actor) và đúng 1 event `key.set` (`last4_before` null, `last4_after` đúng, `verified`/`reason` đúng). Lần hai bằng key khác: `revision` 2, `created_at` giữ nguyên, `updated_at` đổi, event mới có `last4_before` = last4 cũ. **Rollback:** trong container của test, tạo tạm một trigger làm `INSERT` vào bảng events ném lỗi, gọi `setKey` → bị từ chối, dòng key và số event giữ nguyên như trước (cả khi provider chưa có dòng lẫn khi đã có); xóa trigger tạm sau case |
| AIK-T16 | `removeKey` khi có dòng: dòng bị xóa, 1 event `key.removed` với `last4_before` đúng và `last4_after` null; mọi event cũ giữ nguyên từng cột. `removeKey` lần nữa: `{ removed: false }` và **không** có event mới. Sau khi xóa, `readKey` trả `null` |
| AIK-T19 | Song song: (a) provider chưa có dòng, `Promise.all` hai `setKey` với key A và B → `revision` cuối 2, đúng 2 event `key.set`, một event có `last4_before` null, event kia có `last4_before` = `last4_after` của event đầu; last4 cuối bằng `last4_after` của event sau. (b) 5 `setKey` song song trên provider đã có dòng, mỗi key có `last4` khác nhau → `revision` tăng đúng 5; 5 event mới tạo thành **một chuỗi duy nhất**: chuỗi bắt đầu từ last4 trước đó, mỗi `last4_before` khớp `last4_after` của đúng một event trước, không phân nhánh, không event nào mất, và kết thúc ở last4 cuối của dòng key. (c) `setKey` và `removeKey` song song không làm lỗi CHECK hay deadlock |
| AIK-T03 (DB) | Ghi key cho `xkiro` và `groq`; dùng SQL trong test chép `ciphertext`/`iv`/`auth_tag` của `xkiro` sang dòng `groq` (`UPDATE` trực tiếp, được phép vì bảng này không append-only); `readKey('groq')` → `CredentialDecryptError` |
| AIK-B03 | Sau `setKey`: `readKey` trả đúng plaintext. Trong mọi cột của dòng key (kể cả `ciphertext` dạng byte) và mọi cột của event, **không** chứa plaintext key; event chỉ có `last4` |
| AIK-B04 | Thứ tự `list()` theo `AI_PROVIDER_IDS`, chỉ gồm provider có dòng. `setKey` với `actorUserId` không tồn tại → bị từ chối (FK), không có dòng hay event nào được ghi |

## Out of Scope

- `ProviderKeyResolver`, cache, `ProviderSource`, sửa provider hoặc service AI, luật khởi động D6 khi chạy thật, ghi
  `ai_provider_health` (thuộc AIK-BE-02).
- Route admin, verify key với nhà cung cấp, rate limit, redact log HTTP (thuộc AIK-BE-03).
- Nối vào `app/composition`, thêm biến vào `.env.example`, sửa `server/src/shared/database/schema.ts`, migration,
  contract.
- Xoay khoá chính, nhiều phiên bản key.
- Gọi dịch vụ AI thật.

## Allowed Paths

Theo frontmatter. Mọi code nằm trong `server/src/modules/ai-credentials/**`. Nếu cần sửa file ngoài danh sách (ví dụ
`backend-architecture.test.ts` đòi đăng ký module), ghi `supporting_changes` **trước** khi sửa, theo
[tasks/README.md](README.md#supporting-change-records), rồi báo trong báo cáo cuối.

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Giữ nguyên `CLAUDE.md`.

## Implementation Requirements

1. Làm Audit Before Change, ghi kết quả vào Active teamwork summary.
2. Viết `tests/ai-credentials.test.ts` và `tests/database/ai-credentials-store.test.ts` theo Test Contract. Tên mỗi
   test bắt đầu bằng Case ID.
3. Chạy baseline:
   - `npx tsx --test tests/ai-credentials.test.ts`;
   - `npx tsx --test tests/database/ai-credentials-store.test.ts`.
   Ghi exit code, các case RED và SHA-256 hai file test, rồi khóa kỳ vọng.
4. Cài đặt domain → port → adapter crypto → adapter Postgres → service → `index.ts`.
5. Lặp tới khi mọi case PASS; chạy toàn bộ Validation Commands.
6. Giữ `status: ACTIVE`, dừng chờ người dùng chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu:
- cần đổi schema, migration, contract hoặc `server/src/shared/**`;
- cần nối module vào composition hay route để test qua được;
- cần cài dependency (chỉ được dùng `node:crypto` có sẵn);
- muốn hạ yêu cầu khóa hay transaction để test song song qua được;
- bất kỳ lệnh nào sẽ chạy với `DATABASE_URL` không phải URL Testcontainers;
- chưa có lệnh "bắt đầu AIK-BE-01".

Không bao giờ:
- dùng key thật, đọc hay in giá trị trong `.env`;
- `git stash` (repo dùng `core.autocrlf=true`);
- tạo `.recut-data/` hay worktree lồng (bỏ qua `.claude/worktrees/` có sẵn);
- stage, commit, push, đổi nhánh;
- đổi `status` sang `DONE` hoặc tự ghi `ACCEPTED`.

## Validation Commands

```bash
npx tsx --test tests/ai-credentials.test.ts
npm run db:test
npm test
npm run typecheck
npm run lint
npm run boundaries:check
node --import tsx --test tests/backend-architecture.test.ts
npm run contracts:validate
npm run contracts:check
npm run docs:check
npm run task:check -- --task AIK-BE-01 --validate
npm run task:check -- --task AIK-BE-01
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật của từng lệnh. Lỗi nền B8 liệt kê
riêng và phải chứng minh không tăng; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi.

## Acceptance Criteria

- Module `ai-credentials` đúng layer, `boundaries:check` và `backend-architecture` PASS, `index.ts` không tạo kết nối
  khi import.
- AES-256-GCM dùng IV mới mỗi lần ghi và AAD theo provider; mọi kiểu dữ liệu bị sửa đều làm giải mã thất bại rõ ràng.
- Khoá chính thiếu thì kho tắt; khoá sai thì lỗi rõ ràng, không lộ giá trị.
- `set`/`remove` ghi key và event trong cùng transaction, tuần tự theo provider; song song không mất event, không sai
  `revision`.
- Không plaintext key nào xuất hiện trong DB, event, lỗi hay kết quả trả về.
- AIK-T01–T04, AIK-T03 (DB), T15, T16, T19, AIK-B01–B04 PASS; `npm test` và `db:test` không có fail mới.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm:
- TEST CONTRACT (đường dẫn, SHA baseline và SHA cuối), BASELINE, CASE COVERAGE;
- danh sách file mới theo layer;
- cách tính khóa advisory.

`CURRENT-STATE UPDATED`: `NO`, chuyển cho `AIK-GOV-CLOSE-01`, kèm sự kiện cần ghi: module `ai-credentials` có mã hóa
và kho key, chưa được nối vào runtime.

## Active teamwork summary

- ACCEPTED 2026-11-16 f0910dc (người dùng duyệt trong chat: "Chấp nhận, commit"). Kiểm lại: unit 6/6, `db:test`
  pass (ADM-T23 fail một lần do container chậm, chạy lại pass), `boundaries:check`, lint, tsc foundation, `task:check --validate`.
- 2026-11-16: viết task từ AI-KEYS-PLAN-01 sau khi AIK-DB-01 `ACCEPTED` (084ce80); `READY`, chưa chạy. Audit B1–B8
  làm khi viết task. Thêm AIK-B01–B04 (validate đầu vào, không rò key, nội dung DB, thứ tự và FK) bổ sung cho
  AIK-T01–T04, T15, T16, T19. `removeKey` khi không có dòng không ghi event, vì CHECK của DB cấm `key.removed` thiếu
  `last4_before`.
- 2026-11-16: người dùng ra lệnh `bắt đầu AIK-BE-01`; chuyển `status: ACTIVE` trên nhánh `feat/change_apikey_AI`, `HEAD 97c1d332d97bfe1f82f45ad25ed70cf4c7bafccb`.
  - **Start gate:** `tasks/AIK-DB-01.md` có dòng `ACCEPTED 2026-11-16 084ce80`; `git status --short` chỉ có ` M CLAUDE.md` (pre-existing, SHA-256 `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`); Docker Engine chạy (`28.4.0`). Không đọc/sửa `CLAUDE.md` hay `.env`. Đã chụp scope snapshot sạch tại `scope/AIK-BE-01/baseline-20261116.json` (exit 0).
  - **Kiểm lại B1–B8 & xếp layer (`backend/SKILL.md`, `app-architecture.md#placement-and-imports`):**
    - B1–B7 xác nhận khớp source (`modules/admin/index.ts`, `governance-lock.ts`, `postgres-user-writer.ts`, `schema.ts`, `0008_ai_provider_keys.sql`, `package.json`, `ai-provider-keys.test.ts`).
    - Xếp layer module `server/src/modules/ai-credentials/`:
      - `domain/`: `provider-id.ts`, `api-key.ts`, `errors.ts` (thuần TS, không import `node:crypto`/Drizzle/Fastify/DTO sinh).
      - `application/`: `ports/credential-cipher.ts`, `ports/credential-store.ts`, `credential-service.ts` (chỉ phụ thuộc `domain/` và `ports/`).
      - `adapters/outbound/`: `crypto/master-key.ts`, `crypto/aes-gcm-cipher.ts`, `persistence/postgres-credential-store.ts`.
      - `index.ts`: export tường minh, không `export *`, không side-effect kết nối.
  - **Baseline Validation Commands trên clean HEAD (`97c1d33`):** `npm.cmd run lint` exit 0 (0 errors, 32 warnings), `boundaries:check` exit 0, `backend-architecture.test.ts` exit 0 (12/12), `contracts:validate` exit 0, `contracts:check` exit 0, `task:check --validate` exit 0, `git diff --check` exit 0; lỗi nền B8: `typecheck` exit 2 (thiếu `vite-plugin-react-source-locator`), `npm.cmd test` exit 1 (490 tests: 487 pass, 1 fail `tests/error-handling.test.ts`, 2 skipped), `docs:check` exit 1 (23 lỗi tại FE-LANDING-LANGUAGE-01, GROQ-DEMO-01, TOOL-UI-INSPECT-01, `src/features/landing-language/README.md`), `task:check` mặc định exit 1 (`CLAUDE.md`).
- 2026-11-16, **Test-first baseline (khóa kỳ vọng trước khi viết module):**
  - `tests/ai-credentials.test.ts` (SHA-256 `be7de2eeeb8b1531797647d30523ecee1b235e515aee4655e56979c807df788d`): `npx.cmd --no-install tsx --test tests/ai-credentials.test.ts` → `EXIT_CODE=1`, 6/6 RED (`AIK-T01`, `AIK-T02`, `AIK-T03`, `AIK-T04`, `AIK-B01`, `AIK-B02` — `Missing module server/src/modules/ai-credentials/index.ts`).
  - `tests/database/ai-credentials-store.test.ts` (SHA-256 `b1e079591028c70b88ae7fef3e946dd6c4b8fa580cb4ce7070b04f7389199dfc`): `npx.cmd --no-install tsx --test tests/database/ai-credentials-store.test.ts` → `EXIT_CODE=1`, 6/6 RED (`AIK-T15`, `AIK-T16`, `AIK-T19`, `AIK-T03 (DB)`, `AIK-B03`, `AIK-B04` — `Missing module server/src/modules/ai-credentials/index.ts`, Testcontainers PostgreSQL 18 đã khởi tạo và migrate sạch). Kỳ vọng đã khóa.
- 2026-11-16, **Triển khai module `server/src/modules/ai-credentials/`:**
  - `domain/`: `errors.ts` (`CredentialConfigError`, `CredentialDecryptError`, `InvalidCredentialInputError`), `provider-id.ts` (`AI_PROVIDER_IDS`, `isAiProviderId`, `providerIndexOf`), `api-key.ts` (`validateProviderId`, `validateApiKey`, `last4Of`, `validateReason`, `validateActorUserId`).
  - `application/`: `ports/credential-cipher.ts`, `ports/credential-store.ts`, `credential-service.ts` (`CredentialService`: `setKey`, `removeKey`, `readKey`).
  - `adapters/outbound/`: `crypto/master-key.ts` (`loadCredentialMasterKey` thuần, không đọc `process.env`), `crypto/aes-gcm-cipher.ts` (`AesGcmCredentialCipher` với `KEY_VERSION = 1`, `iv` 12 byte ngẫu nhiên, `authTag` 16 byte, AAD UTF-8 `${provider}:${keyVersion}`, catch lỗi crypto không gắn `cause`), `persistence/postgres-credential-store.ts` (`PostgresCredentialStore`: `get`, `list` theo thứ tự `AI_PROVIDER_IDS`, `set`/`remove` trong `read committed` transaction giữ khóa `pg_advisory_xact_lock(AI_CREDENTIAL_LOCK_NAMESPACE::int4, providerIndexOf(provider)::int4)` với `AI_CREDENTIAL_LOCK_NAMESPACE = 0x52414b59` ASCII `"RAKY"`, `toSafePersistenceError` gỡ `DrizzleQueryError` để tránh in `params:` chứa byte mã hóa trong message và giữ `code`/`message` Postgres).
  - `index.ts`: export tường minh toàn bộ surface, không `export *`, không side-effect kết nối.
  - Sửa kỹ thuật phi ngữ nghĩa trong `tests/database/ai-credentials-store.test.ts` (không đổi kỳ vọng): (1) ở `AIK-B03`, lọc `seenEventIds` trước khi gọi `setKey` để kiểm `last4_after` của event mới sinh giữa bảng events append-only; (2) ở `AIK-T15`, sao chép `Buffer.from(...)` cho snapshot rollback thay vì `structuredClone` (Node biến `Buffer` thành `Uint8Array`). SHA-256 cuối: `tests/ai-credentials.test.ts` giữ nguyên `be7de2eeeb8b1531797647d30523ecee1b235e515aee4655e56979c807df788d`; `tests/database/ai-credentials-store.test.ts` `74bf2647f27c251fcd25495dc68d6113c97df0427f7a094a43cd5fa2223d4337`.
  - Giữ `status: ACTIVE`, chưa nối vào composition/route/provider, chờ người dùng chấp nhận kèm commit.
