---
task_id: AIK-DB-01
task_type: BE
owner: BE
feature: AI provider key physical migration 0008 (three tables, append-only triggers on the events table), Drizzle schema and DB inventory checks
status: READY
allowed_paths:
  - tasks/AIK-DB-01.md
  - database/migrations/0008_*.sql
  - database/migrations/meta/_journal.json
  - database/migrations/meta/0008_snapshot.json
  - database/README.md
  - server/src/shared/database/schema.ts
  - scripts/db/inspect.ts
  - tests/database/ai-provider-keys.test.ts
  - tests/database/foundation.test.ts
  - tests/database/admin-audit-log.test.ts
  - tests/database/control-script.test.ts
  - tests/database/product-media.test.ts
  - tests/migration-artifacts.test.ts
protected_paths:
  - contracts/**
  - src/**
  - ai/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/governance/**
  - docs/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - docker-compose.yml
  - database/schema/**
  - server/src/modules/**
  - server/src/workflows/**
  - server/src/app/**
  - server/src/integrations/**
  - server/src/fastify-app.ts
  - server/src/shared/database/migrate.ts
  - server/src/shared/database/client.ts
  - database/migrations/0000_001_foundation.sql
  - database/migrations/0001_002_product.sql
  - database/migrations/0002_003_creative.sql
  - database/migrations/0003_004_pattern_reasoning.sql
  - database/migrations/0004_005_controlled_variant.sql
  - database/migrations/0005_006_export.sql
  - database/migrations/0006_007_admin_audit_log.sql
  - database/migrations/0007_product_media.sql
  - database/migrations/meta/0000_snapshot.json
  - database/migrations/meta/0001_snapshot.json
  - database/migrations/meta/0002_snapshot.json
  - database/migrations/meta/0003_snapshot.json
  - database/migrations/meta/0004_snapshot.json
  - database/migrations/meta/0005_snapshot.json
  - database/migrations/meta/0006_snapshot.json
  - database/migrations/meta/0007_snapshot.json
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-CONTRACT-02.md
  - tasks/ADMIN-DB-01.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - database/README.md
referenced_contracts:
  - contracts/schemas/ai-provider-keys-v1.json
---
# AIK-DB-01 — Migration 0008: ba bảng key AI và trigger chỉ-thêm-dòng

## Objective

Tạo ba bảng `ai_provider_credentials`, `ai_provider_credential_events`, `ai_provider_health` trong DB thật bằng
một migration chỉ tiến `0008`, đúng thiết kế logic đã `FROZEN` ở [AIK-CONTRACT-02](AIK-CONTRACT-02.md). Thêm trigger
chặn `UPDATE`/`DELETE`/`TRUNCATE` trên bảng events. Cập nhật mọi kiểm kê DB từ 24 → 27 bảng và 8 → 9 migration.
Toàn bộ chạy trên Docker local; **không chạm Neon** (việc đó thuộc `AIK-DB-APPLY-01`).

Task này **không** viết code nghiệp vụ: không mã hóa, không repository, không route. Đó là việc của `AIK-BE-01..03`.

## Context

- Nguồn ngữ nghĩa: [AI-KEYS-PLAN-01](AI-KEYS-PLAN-01.md) (quyết định D1–D12, mục Thiết kế dữ liệu) và thiết kế logic
  FROZEN ở `database/schema/recut-db-v1.sql` (SHA-256 `be3657731686f6552e86eee06039d452381bd1e2832d41c22cc3d3ec1fa79211`)
  và `.dbml` (SHA-256 `4dc1f73c98c2ae2ca35ab1d20d7f5127f1448de1015dc6677bdc0caa5ffc2783`). Không thêm, bớt hay đổi
  cột, kiểu, ràng buộc so với hai file đó.
- Mẫu làm theo: [ADMIN-DB-01](ADMIN-DB-01.md) (migration `0006`, function + hai trigger, test Testcontainers). Đọc
  phần Active teamwork summary của nó để biết các bẫy đã gặp (splitter `--> statement-breakpoint`, vai trò runtime,
  test cũ khóa số migration).
- Áp dụng hai quy tắc của người dùng: [test-first](AI-KEYS-PLAN-01.md#test-first-contract) và
  [schema làm trên Docker local trước, Neon sau](AI-KEYS-PLAN-01.md#local-first-schema).
- **Start gate:** chỉ bắt đầu khi (1) AIK-CONTRACT-02 là `FROZEN` với đúng hai SHA trên và các thay đổi M2 của nó đã
  được commit; (2) AIK-CONTRACT-01 có dòng `ACCEPTED`; (3) người dùng nói rõ "bắt đầu AIK-DB-01". `READY` không phải
  lệnh chạy.

## Audit Before Change

Đã kiểm khi viết task (2026-11-16); agent phải kiểm lại.

| # | Sự thật | Nguồn |
|---|---|---|
| A1 | Migration mới nhất là `0007_product_media`; journal có 8 entry, `when` cuối `1794236780018`. Migration mới phải là idx 8, `when` lớn hơn | `database/migrations/meta/_journal.json` |
| A2 | Hiện có 24 bảng vật lý; snapshot mới nhất `0007_snapshot.json` có 24 bảng | `tests/migration-artifacts.test.ts` |
| A3 | `drizzle-orm` 0.45 **không có** kiểu `bytea` dựng sẵn trong `pg-core`. `schema.ts` đã dùng `customType` cho `vector`; dùng cùng cách cho `bytea` (dữ liệu `Buffer`) | `node_modules/drizzle-orm/pg-core/columns`, `schema.ts:24` |
| A4 | Mẫu trigger: một function `RAISE EXCEPTION` + trigger `BEFORE UPDATE OR DELETE … FOR EACH ROW` + trigger `BEFORE TRUNCATE … FOR EACH STATEMENT`, mỗi câu tách bởi `--> statement-breakpoint` | `database/migrations/0006_007_admin_audit_log.sql` |
| A5 | Các chỗ khóa cứng số bảng/migration: `scripts/db/inspect.ts` (danh sách 24 bảng); `tests/database/foundation.test.ts` (24 bảng, 8 migration); `tests/database/admin-audit-log.test.ts` (24, 8, và `rows.length` 8 sau nâng cấp); `tests/database/control-script.test.ts:239` (8); `tests/database/product-media.test.ts:124` (8); `tests/migration-artifacts.test.ts` (8 tag, snapshot mới nhất `0007` 24 bảng) | grep `__drizzle_migrations`, `BASE TABLE`, `0007_snapshot` |
| A6 | Server **không** tự chạy migration khi khởi động; chỉ `scripts/db/migrate.ts` (`npm run db:migrate`) gọi `migrateDatabase` | grep `migrateDatabase` trong `server/src` |
| A7 | `.env` có thể trỏ `DATABASE_URL` tới Neon shared-dev. `db:migrate`/`db:inspect` nạp `.env` qua `--env-file-if-exists`; biến đặt sẵn trong môi trường tiến trình được ưu tiên hơn `.env` | `package.json`, CLAUDE.md |
| A8 | Compose (`docker-compose.yml`) chỉ bind `127.0.0.1`, dùng volume tên `recut_postgres_data` và cần `POSTGRES_PASSWORD` | `docker-compose.yml` |
| A9 | Lỗi nền có sẵn trên `HEAD` sạch: `typecheck` exit 2 (thiếu package `vite-plugin-react-source-locator`); `docs:check` 23 lỗi ở FE-LANDING-LANGUAGE-01, GROQ-DEMO-01, TOOL-UI-INSPECT-01 và `src/features/landing-language/README.md`; `test:governance` 34 fail trong `docs-layout.test.mjs`; `task:check` mặc định báo `CLAUDE.md` | đã chứng minh ở AIK-CONTRACT-01/02 |

Việc agent phải làm trước khi sửa:

1. Ghi dirty baseline (`git status --short`) và SHA-256 của mọi file trong `allowed_paths` đang có, của 8 migration
   SQL cũ, 8 snapshot cũ và `CLAUDE.md` (`fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`).
2. Xác nhận hai SHA FROZEN ở mục Context khớp file trên đĩa. Lệch thì dừng.
3. Grep lại A5 (thêm `24`, `eight`, `0007`) để tìm chỗ khóa số mới phát sinh. Chỗ nào ngoài `allowed_paths` thì
   ghi `supporting_changes` **trước** khi sửa, theo [tasks/README.md](README.md#supporting-change-records).
4. Kiểm tra Docker đang chạy (`docker info`). Không có Docker thì mọi case DB là `UNAVAILABLE`, task dừng ở `PARTIAL`.
5. Chạy baseline Validation Commands và ghi exit code.

## Scope

- Thêm kiểu `bytea` và ba bảng vào Drizzle schema, đúng thiết kế vật lý dưới đây.
- Sinh migration `0008`, rà tay, thêm function và hai trigger cho bảng events; đồng bộ journal và snapshot.
- Cập nhật kiểm kê 27 bảng/9 migration (`inspect.ts`, các test ở A5) và `database/README.md`.
- Thêm `tests/database/ai-provider-keys.test.ts` chạy Testcontainers; chạy AIK-M09 trên Compose local.

### Thiết kế vật lý (phải khớp đúng)

Drizzle trong `server/src/shared/database/schema.ts`, đặt ngay sau `adminAuditLog`:

```ts
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
```

| Bảng | Cột (theo thứ tự) | Ràng buộc có tên |
|---|---|---|
| `ai_provider_credentials` | `provider varchar(32) PK`, `ciphertext bytea NOT NULL`, `iv bytea NOT NULL`, `auth_tag bytea NOT NULL`, `key_version integer NOT NULL`, `last4 varchar(4) NOT NULL`, `revision integer NOT NULL`, `updated_by uuid NOT NULL → users.id ON DELETE restrict`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL` | `_provider_check` (IN 4 provider), `_ciphertext_check` (`octet_length > 0`), `_iv_check` (`= 12`), `_auth_tag_check` (`= 16`), `_key_version_check` (`>= 1`), `_last4_check` (`char_length = 4`), `_revision_check` (`>= 1`) |
| `ai_provider_credential_events` | `id uuid PK`, `provider varchar(32) NOT NULL`, `action varchar(24) NOT NULL`, `actor_user_id uuid NOT NULL → users.id ON DELETE restrict`, `last4_before varchar(4)`, `last4_after varchar(4)`, `verified boolean NOT NULL`, `reason text`, `created_at timestamptz NOT NULL` | `_provider_check`, `_action_check` (IN `key.set`,`key.removed`), `_last4_before_check`, `_last4_after_check` (NULL hoặc dài 4), `_reason_check` (NULL hoặc 1–500), `_set_last4_check` (`(action = 'key.set') = (last4_after IS NOT NULL)`), `_removed_last4_check` (`action <> 'key.removed' OR last4_before IS NOT NULL`); index `ai_provider_credential_events_provider_created_idx` (`provider`, `created_at`) |
| `ai_provider_health` | `provider varchar(32) PK`, `state varchar(24) NOT NULL`, `last_ok_at timestamptz`, `last_error_at timestamptz`, `last_error_category varchar(32)`, `updated_at timestamptz NOT NULL` | `_provider_check`, `_state_check` (IN 5 state), `_error_category_check` (NULL hoặc IN 4 state lỗi), `_error_pair_check` (`(last_error_at IS NULL) = (last_error_category IS NULL)`) |

- Tên ràng buộc đầy đủ = tên bảng + hậu tố ở bảng trên (ví dụ `ai_provider_credentials_iv_check`). Tổng 18 CHECK.
- Thứ tự giá trị trong `IN (…)` giữ đúng như thiết kế logic: provider `xkiro, groq, openai, gemini`; state `ok,
  auth_rejected, quota_limited, upstream_unavailable, not_configured`.
- FK dùng tên mặc định Drizzle (`ai_provider_credentials_updated_by_users_id_fk`,
  `ai_provider_credential_events_actor_user_id_users_id_fk`). Không có FK giữa ba bảng mới. `ai_provider_health`
  không có FK.
- Không có index nào khác ngoài PK và index ở trên.
- Trigger, chỉ trên `ai_provider_credential_events`, thêm tay vào cuối migration theo mẫu A4: function
  `public.ai_provider_credential_events_reject_mutation()` (`RAISE EXCEPTION 'ai_provider_credential_events is
  append-only'`), trigger `ai_provider_credential_events_no_update_delete` và `ai_provider_credential_events_no_truncate`.
- **Không** đặt trigger trên `ai_provider_credentials` hay `ai_provider_health`: hai bảng này phải `UPDATE`/`DELETE`
  được (đổi key, xóa key, cập nhật sức khỏe).
- Migration sinh bằng `npm run db:generate -- --name=ai_provider_keys` (tag mong đợi `0008_ai_provider_keys`). Rà tay
  file sinh ra: chỉ được có `CREATE TABLE`, `ALTER TABLE … ADD CONSTRAINT … FOREIGN KEY` cho hai bảng mới,
  `CREATE INDEX`, rồi function và hai trigger thêm tay. Không có `ALTER`/`DROP` nào trên bảng cũ. Không dùng
  `drizzle-kit push`.

## Test Contract

Viết toàn bộ test trước, chạy thấy RED đúng lý do (bảng chưa có, 24 ≠ 27, 8 ≠ 9, thiếu tag/snapshot `0008`), rồi mới
sửa `schema.ts` và sinh migration. Lỗi do thiếu Docker là `UNAVAILABLE`, không tính RED. Sau baseline, kỳ vọng bị khóa
theo [quy trình test-first](AI-KEYS-PLAN-01.md#test-first-contract).

Test mới `tests/database/ai-provider-keys.test.ts` chạy Testcontainers (`pgvector/pgvector:0.8.6-pg18-bookworm`) và
dựng kết nối bằng đúng factory runtime (`databaseConfig` → `createDatabaseContext`) như
`tests/database/admin-audit-log.test.ts`.

| Case-ID | Given / When / Then | Test |
|---|---|---|
| AIK-M01 | DB PostgreSQL 18 mới; chạy `migrateDatabase` → đúng 9 migration, đúng 27 bảng gồm ba bảng mới; chạy lại lần hai không đổi gì | `ai-provider-keys.test.ts` |
| AIK-M02 | DB đã ở `0007` (journal 8 entry đầu, có sẵn một user) → áp `0008` → 9 dòng lịch sử, 8 dòng đầu giữ nguyên `hash` và `created_at`, user cũ còn | `ai-provider-keys.test.ts` |
| AIK-M03 | Cột, kiểu, `NOT NULL`, PK của ba bảng đọc từ `information_schema`/`pg_catalog` khớp **chính xác** bảng thiết kế (không thừa, không thiếu cột) | `ai-provider-keys.test.ts` |
| AIK-M04 | Mỗi CHECK chặn dữ liệu sai với mã `23514` và cho qua giá trị biên hợp lệ. Tối thiểu: provider lạ; `ciphertext` rỗng; `iv` 11/13 byte (12 qua); `auth_tag` 15/17 byte (16 qua); `key_version` 0; `revision` 0; `last4` 3/5 ký tự; action lạ; `key.set` thiếu `last4_after`; `key.removed` có `last4_after`; `key.removed` thiếu `last4_before`; `reason` rỗng và 501 ký tự (1 và 500 qua); state lạ; `last_error_at` có mà `last_error_category` không, và ngược lại. Có đúng 18 CHECK với đúng tên | `ai-provider-keys.test.ts` |
| AIK-M05 | Xóa user còn được tham chiếu bởi `ai_provider_credentials.updated_by` hoặc `ai_provider_credential_events.actor_user_id` bị chặn (`23503`). Đúng hai FK mới, cả hai `ON DELETE RESTRICT`, không FK nào giữa ba bảng mới | `ai-provider-keys.test.ts` |
| AIK-M06 | Ba bảng có đúng bốn index: ba index PK (`provider`, `id`, `provider`) và `ai_provider_credential_events_provider_created_idx` trên (`provider`, `created_at`), không unique | `ai-provider-keys.test.ts` |
| AIK-M07 | Ghi `Buffer` ngẫu nhiên vào `ciphertext`/`iv`/`auth_tag` qua Drizzle (`db.insert(aiProviderCredentials)`) rồi đọc lại được `Buffer` giống hệt từng byte | `ai-provider-keys.test.ts` |
| AIK-M08 | `ai_provider_credentials` và `ai_provider_health` vẫn `UPDATE` và `DELETE` bình thường (không bị trigger chặn) | `ai-provider-keys.test.ts` |
| AIK-T17 | Với vai trò kết nối runtime: `UPDATE`, `DELETE`, `TRUNCATE` trên `ai_provider_credential_events` đều bị DB từ chối, dữ liệu sau đó giống hệt trước; `INSERT` vẫn được | `ai-provider-keys.test.ts` |
| AIK-T21 | Kiểm kê: `scripts/db/inspect.ts` mong đợi đúng 27 bảng; `foundation.test.ts` khẳng định 27 bảng (danh sách chính xác) và 9 migration; journal có đúng 9 tag theo thứ tự, tag cuối `0008_ai_provider_keys`; snapshot `0008` có 27 bảng và `generateMigration(snapshot, schema)` trả `[]`; function của `0008` nằm trọn trong một statement sau splitter thật, có đúng hai `CREATE TRIGGER`; 8 file migration SQL cũ và 8 snapshot cũ giữ nguyên byte so với baseline | `foundation.test.ts`, `migration-artifacts.test.ts` |
| AIK-M09 | **Docker Compose local** (khác Testcontainers): với `DATABASE_URL` trỏ `127.0.0.1` đặt ngay trong lệnh, `db:migrate` áp `0008` lên DB Compose rồi `db:inspect` báo đúng 27 bảng | thủ công, xem mục dưới |

Các test cũ chỉ được căn **số**, không đổi ý nghĩa: `admin-audit-log.test.ts` (24 → 27 bảng; 8 → 9 migration, kể cả
`rows.length` sau nâng cấp từ `0005`), `control-script.test.ts:239` và `product-media.test.ts:124` (8 → 9). Mọi
assertion khác trong các file đó giữ nguyên. Test `ADM-D04` về snapshot `0006` (24 bảng) **không** đổi; test "latest
snapshot" chuyển từ `0007` sang `0008` (27 bảng).

### AIK-M09: Compose local, an toàn với Neon

Chạy được khi Docker có và người dùng cho biết DB Compose local dùng được (mật khẩu local người dùng tự đặt; agent
không đọc hay in giá trị trong `.env`). Trình tự:

1. `npm run db:up`, đợi healthcheck.
2. Đặt `DATABASE_URL` chỉ trong môi trường của lệnh, host bắt buộc là `127.0.0.1` hoặc `localhost`. Trước khi chạy,
   in ra **chỉ host và tên DB** (không in user, mật khẩu) để chứng minh không phải Neon.
3. `npm run db:inspect` trước (ghi kết quả), `npm run db:migrate`, rồi `npm run db:inspect` sau: 27 bảng.
4. Nếu lịch sử migration của DB local không khớp (ví dụ "ahead of or inconsistent"), **dừng và báo**. Không chạy
   `db:reset:local`, không xóa volume khi người dùng chưa đồng ý.

Nếu không chạy được thì ghi `NOT_RUN` kèm lý do. Task vẫn có thể báo các case khác PASS, nhưng `AIK-DB-APPLY-01`
(áp lên Neon) **không** được bắt đầu khi AIK-M09 chưa PASS, do agent hay người dùng tự chạy theo đúng trình tự trên.

## Out of Scope

Mã hóa AES-GCM, `CredentialStore`, repository, resolver, route, health writer, seed dữ liệu (thuộc `AIK-BE-01..03`);
mọi thay đổi `contracts/**`, `database/schema/**` (FROZEN), migration và snapshot `0000`–`0007`; chạy migration hay
bất kỳ lệnh nào lên Neon shared-dev (thuộc `AIK-DB-APPLY-01`); `docs/report/current-state.md` (chuyển cho
`AIK-GOV-CLOSE-01`); thu hồi quyền vai trò DB theo môi trường.

## Allowed Paths

Theo frontmatter, với giới hạn nội dung:

- `tests/database/admin-audit-log.test.ts`, `control-script.test.ts`, `product-media.test.ts`: chỉ đổi số bảng/
  migration và tiêu đề test chứa số đó.
- `tests/database/foundation.test.ts`: đổi `ADM-T65` sang 27 bảng/9 migration (thêm ba tên bảng vào danh sách chính
  xác) và thêm tên `AIK-T21` vào tiêu đề; không đổi case khác.
- `tests/migration-artifacts.test.ts`: thêm tag `0008`, đổi 8 → 9, thêm `0008_snapshot.json` vào test metadata Git,
  chuyển test snapshot mới nhất sang `0008`, thêm kiểm tra function/trigger của `0008`. Giữ nguyên test của `0006`.
- `database/README.md`: chỉ (1) số bảng ở đoạn mở đầu và dòng `db:inspect` (24 → 27); (2) câu về thiết kế logic ở
  mục Source hierarchy: ghi ba bảng AIK theo AIK-CONTRACT-02 và migration `0008`; (3) một mục ngắn "After pulling code
  that contains migration 0008": Compose local chạy `db:migrate` rồi `db:inspect`; trên Neon **không** migrate cho tới
  `AIK-DB-APPLY-01`, nên `db:inspect` trên Neon báo lệch 27 bảng là đúng dự kiến; `UPDATE`/`DELETE`/`TRUNCATE` trên
  bảng events bị từ chối là thiết kế. Không sửa các đoạn lịch sử (xác minh Neon cũ, 23/24 bảng ngày cũ).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Giữ nguyên `CLAUDE.md` (SHA ở mục Audit).

## Implementation Requirements

1. Làm Audit Before Change, ghi kết quả vào Active teamwork summary.
2. Viết `ai-provider-keys.test.ts` (AIK-M01–M08, AIK-T17) và sửa các test kiểm kê (AIK-T21) theo Test Contract.
3. Chạy baseline: `npm run db:test` và `npx tsx --test tests/migration-artifacts.test.ts`. Ghi exit code, case RED
   và SHA-256 các file test. Khóa kỳ vọng.
4. Thêm `bytea` và ba bảng vào `schema.ts`; sửa `scripts/db/inspect.ts` (27 bảng).
5. `npm run db:generate -- --name=ai_provider_keys`; rà file sinh ra theo mục Thiết kế vật lý; thêm tay function và
   hai trigger; xác nhận journal idx 8 có `when` lớn hơn entry trước và snapshot `0008` được tạo.
6. Lặp tới khi mọi case PASS; chạy toàn bộ Validation Commands.
7. Chạy AIK-M09 nếu đủ điều kiện, hoặc ghi `NOT_RUN` kèm lý do.
8. Cập nhật `database/README.md` theo giới hạn ở trên.
9. Ghi SHA-256 của file migration `0008`, `0008_snapshot.json` và journal vào Active teamwork summary để
   `AIK-DB-APPLY-01` so khớp. Giữ `status: ACTIVE`, dừng chờ người dùng chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu: cần đổi cột, kiểu, ràng buộc so với thiết kế FROZEN; cần sửa `contracts/**`, `database/schema/**`,
migration hay snapshot `0000`–`0007`, `migrate.ts`/`client.ts`; cần cài dependency; Drizzle sinh `ALTER`/`DROP` trên
bảng cũ hoặc sinh migration thay thế; trigger không chặn được với vai trò runtime (không được hạ xuống chặn ở ứng
dụng); bất kỳ lệnh nào sẽ chạy với `DATABASE_URL` không phải `127.0.0.1`/`localhost`/URL Testcontainers; DB Compose
local có lịch sử lệch; chưa có lệnh "bắt đầu AIK-DB-01". Không bao giờ: `drizzle-kit push`, `db:reset:local`, xóa
volume, `dev:server`, `test:e2e`, đọc hay in giá trị trong `.env`, `git stash` (repo dùng `core.autocrlf=true`, stash
đổi LF→CRLF), tạo `.recut-data/` hay worktree lồng.

## Validation Commands

```bash
npm run db:check
npm run db:test
npx tsx --test tests/migration-artifacts.test.ts
npm test
npm run typecheck
npm run lint
npm run boundaries:check
npm run contracts:validate
npm run contracts:check
npm run docs:check
npm run task:check -- --task AIK-DB-01 --validate
npm run task:check -- --task AIK-DB-01
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật của từng lệnh. Lỗi nền A9 liệt kê
riêng và phải chứng minh không tăng; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi.

## Acceptance Criteria

- `0008` chỉ thêm ba bảng, hai FK, một index, một function, hai trigger; migration và snapshot `0000`–`0007` giữ
  nguyên byte; journal 9 entry, snapshot `0008` khớp Drizzle schema.
- Cấu trúc ba bảng khớp đúng thiết kế FROZEN; 18 CHECK chặn đúng dữ liệu sai và cho qua giá trị biên.
- Bảng events chỉ thêm dòng, DB tự chặn; hai bảng còn lại sửa và xóa được.
- `bytea` đi vào và ra qua Drizzle nguyên vẹn (sẵn sàng cho `AIK-BE-01`).
- Mọi kiểm kê nói 27 bảng/9 migration và vẫn kiểm tra chính xác.
- AIK-M01–M08, AIK-T17, AIK-T21 PASS trên Testcontainers; AIK-M09 PASS hoặc ghi rõ `NOT_RUN`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT (đường dẫn, SHA), BASELINE, CASE COVERAGE (ghi
riêng AIK-M09), SHA-256 migration `0008`/snapshot/journal và tag, danh sách test cũ đã căn số.

`CURRENT-STATE UPDATED`: `NO`, chuyển cho `AIK-GOV-CLOSE-01`, kèm các sự kiện cần ghi: 27 bảng vật lý, 9 migration,
trigger append-only trên `ai_provider_credential_events`, chưa áp lên Neon.

## Active teamwork summary

- 2026-11-16: viết task từ AI-KEYS-PLAN-01 sau khi AIK-CONTRACT-02 `FROZEN`; `READY`, chưa chạy. Audit A1–A9 làm khi
  viết task. Chuyển AIK-T17 (trigger events) từ `AIK-BE-01` sang task này vì trigger nằm trong migration `0008`.
  Thêm AIK-M09 (Compose local) để giữ đúng quy tắc "Docker local trước, Neon sau" ngoài Testcontainers.
