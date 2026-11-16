---
task_id: AIK-CONTRACT-02
task_type: CONTRACT
owner: SHARED
feature: Logical DB design for admin-managed AI provider keys (ai_provider_credentials, ai_provider_credential_events, ai_provider_health)
status: FROZEN
allowed_paths:
  - tasks/AIK-CONTRACT-02.md
  - database/schema/recut-db-v1.sql
  - database/schema/recut-db-v1.dbml
  - tests/governance/ai-provider-keys-schema.test.mjs
  - tests/governance/admin-audit-schema.test.mjs
  - tasks/ADMIN-CONTRACT-02.md
  - tasks/AI-KEYS-PLAN-01.md
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - server/**
  - src/**
  - ai/**
  - database/migrations/**
  - tests/database/**
  - scripts/**
  - docs/architecture/**
  - docs/product/**
  - docs/engineering/**
  - docs/quality/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: true
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-CONTRACT-01.md
  - tasks/ADMIN-CONTRACT-02.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - database/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/ai-provider-keys-v1.json
---

# AIK-CONTRACT-02 — Thiết kế DB logic cho ba bảng quản lý API key

## Objective

Thêm ba bảng `ai_provider_credentials`, `ai_provider_credential_events` và `ai_provider_health` vào thiết kế DB
logic (`database/schema/recut-db-v1.sql` và `.dbml`), để `AIK-DB-01` viết migration `0008` và Drizzle dựa trên một
thiết kế đã duyệt. Task chỉ sửa thiết kế logic và test governance; **không** tạo migration, Drizzle, bảng vật lý,
trigger, và **không** chạm DB local hay Neon.

## Context

- Ủy quyền nguồn: [AI-KEYS-PLAN-01](AI-KEYS-PLAN-01.md) (mục "Thiết kế dữ liệu", D9, K9–K11) và
  [AIK-CONTRACT-01](AIK-CONTRACT-01.md) (`ACCEPTED 2026-11-16 a6fa3cd`; enum trạng thái sức khỏe phải khớp
  `AiProviderHealthState`). Chỉ chạy khi người dùng nói rõ "bắt đầu AIK-CONTRACT-02". `READY` không tự cấp lệnh.
- Mẫu tham chiếu: [ADMIN-CONTRACT-02](ADMIN-CONTRACT-02.md) (thêm `admin_audit_log` vào thiết kế logic, test
  `tests/governance/admin-audit-schema.test.mjs`, hai mốc M1/M2 với SHA-256 của hai file).
- Làm theo [quy trình test-first](AI-KEYS-PLAN-01.md#test-first-contract) và
  [schema local trước](AI-KEYS-PLAN-01.md#local-first-schema). Task này không cần DB nào; Docker chỉ cần từ `AIK-DB-01`.
- Phụ thuộc: AIK-CONTRACT-01 đã `ACCEPTED`. Task sau phụ thuộc task này: `AIK-DB-01` (phải trích hai SHA FROZEN).

## Audit Before Change

Sự thật đã đối chiếu (**VERIFIED** 2026-11-16, HEAD `a432d74`):

| # | Sự thật | Nguồn |
|---|---|---|
| S1 | Hai file thiết kế logic đều có **24 bảng**: 23 bảng cũ và `admin_audit_log` (đứng ngay sau `users`) | `database/schema/recut-db-v1.sql`, `.dbml` |
| S2 | SHA-256 baseline: SQL `b814e9bf89d0fe6e4db4894d99aceb1260ca5f43e552ba4e2a90fb98b56602d4`, DBML `8ffca37e4481338dc2f1b0e74e6f6045a4497f78bf6099c21b5f44ef2de48f17`. Hai SHA FROZEN của ADMIN-CONTRACT-02 (`4b377c6d…`, `93967ba7…`) đã bị `CONTRACT-PRODUCT-MEDIA-02` (`52e8056`) thay thế hợp lệ | `git log -- database/schema/` |
| S3 | Phong cách SQL: `CHECK` viết inline không đặt tên; FK khai báo ở cuối bằng `ALTER TABLE … ADD FOREIGN KEY … ON DELETE RESTRICT`; index bằng `CREATE INDEX "<tên>" ON …`; ghi chú bằng `COMMENT ON TABLE`. Yêu cầu vật lý (trigger append-only) chỉ ghi bằng comment `--`, không tạo trigger | phần `admin_audit_log` trong `.sql` |
| S4 | Phong cách DBML: khối `checks { … }` với biểu thức trong backtick, khối `indexes { … [name: '…'] }`, quan hệ bằng `Ref: a.col > b.col [delete: restrict]` ở cuối file, ghi chú vật lý bằng `//` | phần `admin_audit_log` trong `.dbml` |
| S5 | **Vướng:** `ADM-C13` trong `tests/governance/admin-audit-schema.test.mjs` (thuộc ADMIN-CONTRACT-02, FROZEN) khẳng định danh sách bảng sau khi bỏ `admin_audit_log` **bằng đúng** 23 bảng cũ, và tổng bằng 24. Thêm bất kỳ bảng nào cũng làm `ADM-C13` fail | test dòng 185–191 |
| S6 | `docs-layout.test.mjs` và `task-scope.test.mjs` chỉ kiểm tra sự tồn tại và ownership của hai file, không đọc nội dung | ADMIN-CONTRACT-02 mục Audit |
| S7 | `product-media-contract.test.mjs` đọc `.sql` nhưng chỉ kiểm tra phần `product_media` | dòng 28, 219 |
| S8 | Kiểm kê **vật lý** (`scripts/db/inspect.ts`, `tests/database/foundation.test.ts`, `tests/migration-artifacts.test.ts`) không đọc file logic; cập nhật chúng thuộc `AIK-DB-01` | ADMIN-CONTRACT-02 mục Audit |

## Scope

### D-S5 (ĐÃ DUYỆT): unfreeze có kiểm soát `ADM-C13`, thêm test, freeze lại

Không có cách nào thêm bảng mà giữ nguyên `ADM-C13`. Người dùng duyệt trong chat ngày 2026-11-16: *"ADM-C13 có thể
unfreeze chỉnh sửa, thêm testcase để phù hợp với DB mới, sau đó freeze lại và đừng quên cập nhật các tài liệu liên
quan về lần unfreeze này."* Phạm vi được duyệt, không rộng hơn:

1. **Unfreeze:** ghi vào Active teamwork summary của `tasks/ADMIN-CONTRACT-02.md` một mục *"Unfreeze có kiểm soát
   cho AIK-CONTRACT-02"* (ngày, câu duyệt nguyên văn, SHA-256 hiện tại của `admin-audit-schema.test.mjs`
   `4c867cc6eafc0e4e78fac2a7165a21145698ab182655f80b53d802ccdfcd2764`, phạm vi chỉ `ADM-C13` và test mới), đổi
   `status: FROZEN` → `ACTIVE`. Không sửa phần nào khác của task đó.
2. **Sửa `ADM-C13`:** tách logic thành một hàm kiểm tra danh sách bảng nhận nội dung nguồn làm tham số; danh sách hợp
   lệ là 23 bảng cũ (literal, giữ nguyên thứ tự) + `admin_audit_log` (đúng một lần) + **đúng ba** tên bảng AIK
   (literal), tổng 27. Đổi tên test thành
   `ADM-C13: independent HEAD oracle retains the same 23 old table names and adds only admin_audit_log and the three AIK-CONTRACT-02 tables`.
3. **Thêm test mới trong cùng file** để chứng minh test vẫn chặt (chạy trên bản sao giả lập, không sửa file thật):
   - `ADM-C14`: thêm một bảng lạ (ví dụ `unapproved_table`) vào bản sao SQL hoặc DBML thì hàm kiểm tra ném lỗi.
   - `ADM-C15`: bỏ một trong ba bảng AIK, hoặc nhân đôi `admin_audit_log`, hoặc đổi thứ tự hai bảng cũ thì hàm ném lỗi.
4. **Không sửa** `ADM-C10`–`ADM-C12` và danh sách 23 bảng cũ.
5. **Freeze lại** ở mốc M2 cùng với AIK-CONTRACT-02: chỉ khi người dùng duyệt tường minh SHA của SQL, DBML và
   `admin-audit-schema.test.mjs`. Khi đó ghi mục *"Freeze lại sau unfreeze AIK-CONTRACT-02"* với ba SHA mới vào
   `ADMIN-CONTRACT-02.md` và đổi lại `status: FROZEN`.

### Thiết kế ba bảng

Vị trí: ba bảng đặt **ngay sau `admin_audit_log`** và trước `projects`, theo thứ tự
`ai_provider_credentials`, `ai_provider_credential_events`, `ai_provider_health`, có một khối comment đầu nhóm.
Các cột `provider` dùng chung tập giá trị `('xkiro', 'groq', 'openai', 'gemini')`, khớp `AiProviderId`.

**1. `ai_provider_credentials`**: key đang dùng, tối đa một dòng mỗi provider.

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `provider` | `varchar(32)` | `PRIMARY KEY`; CHECK thuộc 4 giá trị provider |
| `ciphertext` | `bytea` | NOT NULL; CHECK `octet_length(ciphertext) > 0` |
| `iv` | `bytea` | NOT NULL; CHECK `octet_length(iv) = 12` |
| `auth_tag` | `bytea` | NOT NULL; CHECK `octet_length(auth_tag) = 16` |
| `key_version` | `integer` | NOT NULL; CHECK `key_version >= 1` |
| `last4` | `varchar(4)` | NOT NULL; CHECK `char_length(last4) = 4` |
| `revision` | `integer` | NOT NULL; CHECK `revision >= 1` |
| `updated_by` | `uuid` | NOT NULL; FK → `users.id` `ON DELETE RESTRICT` |
| `created_at` | `timestamptz` | NOT NULL |
| `updated_at` | `timestamptz` | NOT NULL |

Ghi chú bảng: key chỉ lưu dạng mã hóa AES-256-GCM; AAD = provider + key_version; khoá chính nằm trong env
`RECUT_CREDENTIAL_KEY`, không bao giờ trong DB.

**2. `ai_provider_credential_events`**: lịch sử đổi key, chỉ thêm dòng.

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | `uuid` | `PRIMARY KEY` |
| `provider` | `varchar(32)` | NOT NULL; CHECK thuộc 4 giá trị provider. **Không** FK tới `ai_provider_credentials` vì dòng key có thể bị xóa |
| `action` | `varchar(24)` | NOT NULL; CHECK `IN ('key.set', 'key.removed')` |
| `actor_user_id` | `uuid` | NOT NULL; FK → `users.id` `ON DELETE RESTRICT` |
| `last4_before` | `varchar(4)` | NULL; CHECK `last4_before IS NULL OR char_length(last4_before) = 4` |
| `last4_after` | `varchar(4)` | NULL; CHECK `last4_after IS NULL OR char_length(last4_after) = 4` |
| `verified` | `boolean` | NOT NULL |
| `reason` | `text` | NULL; CHECK `reason IS NULL OR char_length(reason) BETWEEN 1 AND 500` |
| `created_at` | `timestamptz` | NOT NULL |

CHECK giữa các cột: `(action = 'key.set') = (last4_after IS NOT NULL)` (lưu key thì có `last4_after`, xóa key thì
không), và `action <> 'key.removed' OR last4_before IS NOT NULL` (chỉ ghi `key.removed` khi thực sự có key bị xóa,
khớp O3 idempotent của AIK-CONTRACT-01). Ràng buộc `verified = false` khi `key.removed` để BE quyết định, không ép.

Index: `ai_provider_credential_events_provider_created_idx` trên `(provider, created_at)`.

Ghi chú vật lý (comment, không tạo trigger): bảng append-only; migration vật lý thêm trigger `BEFORE UPDATE OR
DELETE` mức dòng và `BEFORE TRUNCATE` mức câu lệnh, giống `admin_audit_log`.

**3. `ai_provider_health`**: tình trạng gần nhất, một dòng mỗi provider (có cả khi key từ `.env`).

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `provider` | `varchar(32)` | `PRIMARY KEY`; CHECK thuộc 4 giá trị provider |
| `state` | `varchar(24)` | NOT NULL; CHECK `IN ('ok', 'auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')` (đúng thứ tự `AiProviderHealthState`) |
| `last_ok_at` | `timestamptz` | NULL |
| `last_error_at` | `timestamptz` | NULL |
| `last_error_category` | `varchar(32)` | NULL; CHECK `last_error_category IS NULL OR last_error_category IN ('auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')` |
| `updated_at` | `timestamptz` | NOT NULL |

CHECK giữa các cột: `(last_error_at IS NULL) = (last_error_category IS NULL)`. DB **chặt hơn** contract công khai
(contract cho `lastErrorCategory` nhận cả `ok`); BE chỉ ghi giá trị lỗi thật, nên không mâu thuẫn. Không lưu thân
phản hồi hay mã HTTP thô của nhà cung cấp.

### Những gì không đổi

- 24 bảng hiện có giữ nguyên **từng byte**; chỉ thêm khối mới (bảng, index, comment, FK, Ref).
- Không đổi `admin_audit_log`; lịch sử đổi key **không** ghi vào đó (D9).

## Test Contract

File test mới: `tests/governance/ai-provider-keys-schema.test.mjs` (`node --test`, nằm trong `test:governance`).
Mỗi test bắt đầu bằng Case ID. Không cần DB, không gọi mạng. Oracle danh sách 24 bảng cũ phải lấy bằng
`git show a432d74:database/schema/recut-db-v1.sql` (và `.dbml`) **trước khi sửa** rồi viết literal vào test, không
suy ra từ file đã sửa.

| Case ID | Điều cần chứng minh | Baseline mong đợi |
|---|---|---|
| AIK-D01 | Cả `.sql` và `.dbml` có đúng một khai báo cho mỗi bảng `ai_provider_credentials`, `ai_provider_credential_events`, `ai_provider_health`, nằm liền nhau ngay sau `admin_audit_log` và trước `projects` | RED |
| AIK-D02 | Mỗi bảng có **đúng** tập cột như bảng thiết kế: tên, kiểu, NOT NULL, khóa chính (trong cả hai file); không thừa cột | RED |
| AIK-D03 | CHECK của từng bảng khớp **chính xác** tập biểu thức trong thiết kế (chuẩn hóa khoảng trắng và hoa thường như cách `ADM-C11` làm), kể cả CHECK giữa các cột; không thừa CHECK | RED |
| AIK-D04 | Tập giá trị provider giống nhau ở cả ba bảng và **bằng** enum `AiProviderId` đọc từ `contracts/schemas/ai-provider-keys-v1.json`; tập `state` bằng enum `AiProviderHealthState` (đúng thứ tự) | RED |
| AIK-D05 | Đúng hai FK mới, cả hai `ON DELETE RESTRICT` tới `users.id`: `ai_provider_credentials.updated_by`, `ai_provider_credential_events.actor_user_id` (SQL `ALTER TABLE`, DBML `Ref`); không có FK nào giữa ba bảng mới | RED |
| AIK-D06 | Đúng một index mới `ai_provider_credential_events_provider_created_idx` trên `(provider, created_at)` ở cả hai file; không index nào khác trên ba bảng (ngoài khóa chính) | RED |
| AIK-D07 | Ghi chú vật lý append-only cho bảng event có ở cả hai file (nhắc `BEFORE UPDATE OR DELETE` và `BEFORE TRUNCATE`); **không** có `CREATE TRIGGER` hay `CREATE FUNCTION` nào trong `.sql` | RED cho phần ghi chú |
| AIK-D08 | **Không lưu bí mật dạng thường:** không bảng mới nào có cột tên `api_key`, `key`, `secret`, `plaintext`, `token`; cột chứa key chỉ là `ciphertext` kiểu `bytea` | RED (bảng chưa có) |
| AIK-D09 | **24 bảng cũ nguyên byte:** cắt bỏ đúng các khối mới (bảng, comment nhóm, index, `COMMENT ON`, `ALTER TABLE`, `Ref`) thì nội dung còn lại bằng đúng byte của bản tại `a432d74` (chuẩn hóa CRLF/LF) | GREEN ngay từ đầu, rồi phải giữ GREEN |
| AIK-D10 | Tổng số bảng mỗi file là 27; danh sách bảng sau khi bỏ `admin_audit_log` và ba bảng AIK bằng đúng oracle 23 bảng cũ | RED |
| ADM-C13 (sửa theo D-S5) | Danh sách bảng = 23 cũ đúng thứ tự + `admin_audit_log` một lần + đúng ba bảng AIK; tổng 27 | GREEN trước khi sửa nguồn; RED sau khi thêm bảng (đúng lý do); GREEN sau khi sửa test |
| ADM-C14 (mới) | Bảng lạ trong bản sao SQL hoặc DBML làm hàm kiểm tra ném lỗi | RED (hàm chưa tồn tại) |
| ADM-C15 (mới) | Thiếu một bảng AIK, nhân đôi `admin_audit_log` hoặc đổi thứ tự bảng cũ trong bản sao làm hàm ném lỗi | RED (hàm chưa tồn tại) |

Thứ tự bắt buộc: unfreeze `ADMIN-CONTRACT-02` → viết AIK-D01–D10 → chạy baseline (D01–D08, D10 RED; D09 GREEN) →
sửa `.sql` → sửa `.dbml` → chạy `admin-audit-schema.test.mjs` thấy `ADM-C13` RED đúng lý do (bảng mới) → viết
`ADM-C14`, `ADM-C15` và thấy RED → sửa `ADM-C13` theo D-S5 → mọi case GREEN.
Sau baseline không được nới kỳ vọng; sai so với spec thì ghi lý do, đổi ngữ nghĩa thì dừng và hỏi.

## Out of Scope

Migration `0008`, Drizzle `schema.ts`, `scripts/db/**`, `tests/database/**`, toàn bộ `database/README.md`
(thuộc `AIK-DB-01`);
mọi thay đổi `contracts/**`; trigger hay function thật; chạy DB local hoặc Neon; `docs/assets/recut-db-v1.svg`
(ghi TODO cho task có quyền).

## Allowed Paths

Theo frontmatter, với giới hạn nội dung:

- `admin-audit-schema.test.mjs`: chỉ `ADM-C13` (tách hàm, đổi danh sách, đổi tên) và thêm `ADM-C14`, `ADM-C15`.
- `tasks/ADMIN-CONTRACT-02.md`: chỉ thêm mục unfreeze/freeze lại vào Active teamwork summary và đổi `status`.
- `tasks/AI-KEYS-PLAN-01.md`: chỉ thêm một dòng vào Active teamwork summary và trạng thái dòng 1b.
- `database/README.md`: **không** thuộc task này (`database/**` là owner BE, task CONTRACT không được sửa; xem
  entry M2). Câu về ba bảng AIK trong thiết kế logic giao cho `AIK-DB-01`.
- `docs/report/current-state.md`: chỉ sửa tại chỗ câu về `database/schema` logic (đoạn quanh dòng 105) và, nếu có,
  dòng trạng thái contract; ghi: 27 bảng logic, ba bảng AIK mới chưa có migration, ADMIN-CONTRACT-02 đã unfreeze và
  freeze lại cho `ADM-C13`. Không viết changelog, không đánh dấu gate chưa chạy là xong, không sửa đoạn khác.

## Protected Paths

Theo frontmatter; luôn thắng. Giữ nguyên `CLAUDE.md` (sửa dở từ trước, SHA
`fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`).

## Implementation Requirements

1. Ghi dirty baseline và SHA-256 của các file sẽ sửa vào Active teamwork summary.
2. Lấy oracle 24 bảng cũ từ `git show a432d74:…` cho cả hai file, viết literal vào test mới.
3. Viết AIK-D01–D10, chạy baseline, ghi exit code và case RED/GREEN.
4. Thêm khối mới vào `.sql`: ba `CREATE TABLE` sau `admin_audit_log`; `CREATE INDEX` cạnh index của
   `admin_audit_log`; `COMMENT ON TABLE` cho ba bảng; hai `ALTER TABLE … ADD FOREIGN KEY` cạnh FK của `admin_audit_log`.
5. Thêm khối tương ứng vào `.dbml`: ba `Table` sau `admin_audit_log`, khối `checks` và `indexes`, hai `Ref` cạnh
   `Ref` của `admin_audit_log`.
6. Chạy test mới, rồi `admin-audit-schema.test.mjs`; sửa `ADM-C13` theo D-S5 (chỉ khi người dùng đã đồng ý).
7. Lặp tới khi mọi case GREEN, chạy Validation Commands.
8. Cập nhật tài liệu theo giới hạn ở mục Allowed Paths (`current-state.md`, summary của
   `AI-KEYS-PLAN-01.md`).
9. **M1:** báo SHA-256 của `.sql`, `.dbml` và `admin-audit-schema.test.mjs`; giữ cả AIK-CONTRACT-02 và
   ADMIN-CONTRACT-02 ở `ACTIVE`, dừng chờ duyệt.
10. **M2:** chỉ khi người dùng duyệt tường minh đúng ba SHA: ghi approval vào cả hai task, đổi cả hai sang
    `status: FROZEN`, ghi mục "freeze lại" trong ADMIN-CONTRACT-02, chạy lại validation. Đổi bất kỳ file nào trong ba
    file sau M1 thì quay lại M1.

## Stop Conditions

HARD_STOP và hỏi người dùng: cần sửa `admin-audit-schema.test.mjs` ngoài `ADM-C13`–`C15`, hoặc sửa
`ADMIN-CONTRACT-02.md` ngoài summary và `status`; cần đổi bất kỳ bảng hiện có; cần sửa `contracts/**`,
migration, Drizzle hay code; thiết kế mâu thuẫn AIK-CONTRACT-01 (ví dụ enum lệch); cần tạo trigger thật.

## Validation Commands

```text
node --test tests/governance/ai-provider-keys-schema.test.mjs
node --test tests/governance/admin-audit-schema.test.mjs
node --test tests/governance/product-media-contract.test.mjs
npm run test:governance
npm run docs:check
npm.cmd run task:check -- --task AIK-CONTRACT-02 --validate
npm.cmd run task:check -- --task AIK-CONTRACT-02
git diff --check
```

Lỗi có sẵn đã chứng minh trên `HEAD` sạch (ghi lại, không tính là lỗi task): `docs-layout.test.mjs` 34 fail,
`docs:check` 23 lỗi, `task:check` báo `CLAUDE.md`. Báo cáo phải chứng minh không có lỗi mới.

## Acceptance Criteria

- Ba bảng có trong cả `.sql` và `.dbml` đúng thiết kế; tổng 27 bảng; 24 bảng cũ nguyên byte.
- AIK-D01–D10 và `ADM-C10`–`C15` GREEN; `test:governance` không thêm lỗi mới.
- Chỉ các file trong `allowed_paths` bị đổi, đúng giới hạn nội dung ở mục Allowed Paths.
- Tài liệu về lần unfreeze đầy đủ: `ADMIN-CONTRACT-02.md` (mục unfreeze và mục freeze lại), `AIK-CONTRACT-02.md`,
  `AI-KEYS-PLAN-01.md`, `database/README.md`, `docs/report/current-state.md`.
- M2: người dùng duyệt đúng ba SHA (SQL, DBML, `admin-audit-schema.test.mjs`); AIK-CONTRACT-02 và
  ADMIN-CONTRACT-02 cùng `FROZEN`. `AIK-DB-01` phải trích các SHA này.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), thêm TEST CONTRACT (đường dẫn, SHA), BASELINE, CASE COVERAGE
(AIK-D01–D10, ADM-C13–C15 → PASS/FAIL/NOT_RUN/UNAVAILABLE) và ba SHA (SQL, DBML, `admin-audit-schema.test.mjs`). `CURRENT-STATE UPDATED: NO` (chuyển
cho `AIK-GOV-CLOSE-01`), liệt kê sự kiện cần ghi: 27 bảng logic, ba bảng mới, append-only còn là yêu cầu vật lý
của `AIK-DB-01`, hai SHA FROZEN.

## Active teamwork summary

- 2026-11-16: task viết lần đầu, `READY`, chưa chạy. Phát hiện `ADM-C13` (test FROZEN của ADMIN-CONTRACT-02) khóa
  đúng 24 bảng nên mọi bảng mới đều làm nó fail; đề xuất D-S5 (sửa hẹp nhất) và chờ người dùng đồng ý. Thêm ràng
  buộc kích thước `iv`/`auth_tag`, `revision`/`key_version >= 1`, CHECK giữa các cột của bảng event và health so
  với AI-KEYS-PLAN-01.
- 2026-11-16: người dùng duyệt D-S5 theo hướng unfreeze có kiểm soát `ADM-C13`, thêm test (`ADM-C14`, `ADM-C15`),
  freeze lại ở M2 và cập nhật tài liệu về lần unfreeze. Mở `allowed_paths` cho `ADMIN-CONTRACT-02.md`,
  `AI-KEYS-PLAN-01.md`, `database/README.md`, `docs/report/current-state.md` với giới hạn nội dung cụ thể.
- 2026-11-16, bắt đầu thực thi (`HEAD 3d615a0`): chuyển `status: ACTIVE`. Dirty baseline (`git status --short`):
  chỉ `M CLAUDE.md` (pre-existing, SHA-256 `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`).
  SHA-256 trước khi sửa các file trong `allowed_paths`:
  `tasks/AIK-CONTRACT-02.md` `abbb6d823156e28bb290866dae14ab44ed984abac2134002c25b9c24db89cfe5`,
  `database/schema/recut-db-v1.sql` `b814e9bf89d0fe6e4db4894d99aceb1260ca5f43e552ba4e2a90fb98b56602d4` (LF tại `a432d74`: `36f7c03187521fda3e9798dd9cfe4ee9136c5e0352d56fd8007096c16b753726`),
  `database/schema/recut-db-v1.dbml` `8ffca37e4481338dc2f1b0e74e6f6045a4497f78bf6099c21b5f44ef2de48f17` (LF tại `a432d74`: `98fa5ded643b25e073c8737bf77c389241e66fe429f0ba21c92d398a31e190a1`),
  `tests/governance/admin-audit-schema.test.mjs` `4c867cc6eafc0e4e78fac2a7165a21145698ab182655f80b53d802ccdfcd2764`,
  `tasks/ADMIN-CONTRACT-02.md` `22da69b838b33e33a0e2f41689ef65f6a214683b099da5217c0ab9c387b002ed`,
  `tasks/AI-KEYS-PLAN-01.md` `2717f306233addb37aa779ff7f8ee8b9dc96242db3cd0466396d0dbec22a5e01`,
  `database/README.md` `5a54336bfddacf9ee14378c0ef0adb69e262b5c6c10bc26414223abc0c4486c4`,
  `docs/report/current-state.md` `fa124fcd9f3ef8eae281843f33f1a68e4038c39e881e5cf8f6abef443b9f9459`.
- 2026-11-16, baseline test-first (`tests/governance/ai-provider-keys-schema.test.mjs`, SHA-256 `28606b92c322c0d2b71820bd0e6bcb5aa9724b1a15e7fdf490c0b89179a95df1`):
  `node --test tests/governance/ai-provider-keys-schema.test.mjs` → `EXIT_CODE=1`: 9 RED (`AIK-D01`–`AIK-D08`, `AIK-D10`
  do chưa có 3 bảng mới; 24 !== 27), 1 GREEN (`AIK-D09`). Đã unfreeze có kiểm soát `ADMIN-CONTRACT-02` (`FROZEN` →
  `ACTIVE`, ghi nguyên văn câu duyệt và SHA `admin-audit-schema.test.mjs` `4c867cc6eafc0e4e78fac2a7165a21145698ab182655f80b53d802ccdfcd2764`). Khóa kỳ vọng `AIK-D01`–`D10`.
- 2026-11-16, sửa lỗi regex parser/stripper trong `ai-provider-keys-schema.test.mjs` (không đổi kỳ vọng hay ngữ
  nghĩa): mở `[a-z_]+` → `[a-z0-9_]+` để khớp tên cột có số (`last4`, `last4_before`, `last4_after`), và sửa
  stripper `AIK-D09` cắt kèm dòng trống phân tách của các câu lệnh mới để đối chiếu chính xác byte với `a432d74`.
  `AIK-D01`–`D10` đạt 10/10 PASS. Sau đó xác nhận `ADM-C13` RED đúng lý do thêm 3 bảng AIK.
- 2026-11-16, hoàn tất mốc M1 (giữ `AIK-CONTRACT-02` và `ADMIN-CONTRACT-02` ở `ACTIVE`, chưa tự freeze):
  viết `ADM-C14`–`C15` (RED trước khi sửa `ADM-C13`), sửa `ADM-C13` theo D-S5 (`assertLogicalTables`, 23 bảng cũ
  + `admin_audit_log` + 3 bảng AIK = 27), cập nhật giới hạn tài liệu (`database/README.md`,
  `docs/report/current-state.md`, `tasks/AI-KEYS-PLAN-01.md`). Ba SHA-256 mốc M1 chờ duyệt:
  SQL `be3657731686f6552e86eee06039d452381bd1e2832d41c22cc3d3ec1fa79211`,
  DBML `4dc1f73c98c2ae2ca35ab1d20d7f5127f1448de1015dc6677bdc0caa5ffc2783`,
  `tests/governance/admin-audit-schema.test.mjs` `d5597f3d6d6a401a6aca4da996ba25288d3a7827a06a9152c4f19581f82c56c0`.
  (`tests/governance/ai-provider-keys-schema.test.mjs` SHA-256 cuối `73a7aec9808c7e51cb64fcb8f5e4f73d6cd9c744c1092d46439c3c7c600d3a3b`).
- 2026-11-16, review M1 của chủ repo: `task:check` báo `database/README.md` là owner `BE`, task CONTRACT không được
  sửa (lỗi spec: path này không nên có trong `allowed_paths`). Hoàn lại `database/README.md` về `HEAD` (không còn
  thay đổi), bỏ khỏi `allowed_paths`; câu về ba bảng AIK trong README giao cho `AIK-DB-01`. Ba file SHA M1 không đổi.
- 2026-11-16, **M2 FROZEN**. Chủ repo duyệt trong chat: *"Bỏ README, duyệt M2"*. Ba SHA-256 được duyệt, giữ nguyên
  từ M1: SQL `be3657731686f6552e86eee06039d452381bd1e2832d41c22cc3d3ec1fa79211`,
  DBML `4dc1f73c98c2ae2ca35ab1d20d7f5127f1448de1015dc6677bdc0caa5ffc2783`,
  `tests/governance/admin-audit-schema.test.mjs` `d5597f3d6d6a401a6aca4da996ba25288d3a7827a06a9152c4f19581f82c56c0`
  (kèm `tests/governance/ai-provider-keys-schema.test.mjs` `73a7aec9808c7e51cb64fcb8f5e4f73d6cd9c744c1092d46439c3c7c600d3a3b`).
  `ADMIN-CONTRACT-02` freeze lại cùng lúc. `AIK-DB-01` phải trích đúng các SHA này; đổi bất kỳ file nào trong số đó
  cần task CONTRACT mới.
