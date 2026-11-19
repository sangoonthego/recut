---
task_id: AIK-DB-01
task_type: BE
owner: BE
feature: AI provider key physical migration 0008 (three tables, append-only triggers on the events table), Drizzle schema and DB inventory checks
status: ACTIVE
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

- ACCEPTED 2026-11-16 084ce80 (người dùng duyệt trong chat: "Chấp nhận, commit"). Mọi Case ID PASS: AIK-M01–M08,
  AIK-T17, AIK-T21 trên Testcontainers (`db:test` 191/191, `migration-artifacts` 11/11, kiểm lại độc lập) và AIK-M09
  trên Compose local. SHA `0008_ai_provider_keys.sql` (LF) `6fe829f4785dfee1fabc893d770d6995c650cd664c8bee297876d7a34b4a8e5e`.
  Task giữ `ACTIVE`, không đổi `DONE`. `0007`/`0008` đã có trên Neon child branch do sự cố (xem entry sự cố).
- 2026-11-16: viết task từ AI-KEYS-PLAN-01 sau khi AIK-CONTRACT-02 `FROZEN`; `READY`, chưa chạy. Audit A1–A9 làm khi
  viết task. Chuyển AIK-T17 (trigger events) từ `AIK-BE-01` sang task này vì trigger nằm trong migration `0008`.
  Thêm AIK-M09 (Compose local) để giữ đúng quy tắc "Docker local trước, Neon sau" ngoài Testcontainers.
- 2026-11-16: người dùng ra lệnh `bắt đầu AIK-DB-01`; chuyển `status: ACTIVE` trên nhánh `feat/change_apikey_AI`, `HEAD 3bc6424452b109a5bc094d479732b613ecd1`.
  - **Start gate:** `AIK-CONTRACT-02` `FROZEN` với đúng SHA-256 trên đĩa (`recut-db-v1.sql` `be3657731686f6552e86eee06039d452381bd1e2832d41c22cc3d3ec1fa79211`, `recut-db-v1.dbml` `4dc1f73c98c2ae2ca35ab1d20d7f5127f1448de1015dc6677bdc0caa5ffc2783`); `AIK-CONTRACT-01` có `ACCEPTED 2026-11-16 a6fa3cd`. Dirty baseline (`git status --short`): chỉ ` M CLAUDE.md` (pre-existing, SHA-256 `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`). Không đọc/sửa `CLAUDE.md` hay `.env`. Docker Engine đang chạy (`docker info` → `28.4.0`). Đã chụp scope snapshot sạch tại OS temp `scope/AIK-DB-01/baseline-20261116.json` (exit 0).
  - **Kiểm lại A1–A9:** A1 (`_journal.json` 8 entry, `when` cuối `1794236780018`, `0007_product_media`), A2 (24 bảng trong `0007_snapshot.json`), A3 (`node_modules/drizzle-orm/pg-core/columns` không có `bytea`, `schema.ts:24` dùng `customType`), A4 (`0006` dùng `CREATE FUNCTION ... $$` + 2 trigger tách `--> statement-breakpoint`), A5 (grep xác nhận không có chỗ khóa số 24/8/0007 nào khác ngoài `allowed_paths` và `ai-provider-keys-schema.test.mjs`), A6 (chỉ `migrate.ts` định nghĩa `migrateDatabase`, server không auto-migrate), A7 (không đọc/nạp `.env`), A8 (file Compose trên đĩa là `compose.yaml` — lưu ý A8 trong bảng ghi `docker-compose.yml` — bind `127.0.0.1`, volume `recut_postgres_data`), A9 (clean HEAD: `db:check` 0, `migration-artifacts` 0 [9/9], `lint` 0 [32 warn], `boundaries:check` 0, `contracts:validate` 0, `contracts:check` 0, `task:check --validate` 0, `git diff --check` 0; lỗi nền có sẵn: `typecheck` exit 2 [thiếu `vite-plugin-react-source-locator`], `docs:check` exit 1 [FE-LANDING-LANGUAGE-01, GROQ-DEMO-01, TOOL-UI-INSPECT-01, `src/features/landing-language/README.md`], `test:governance` exit 1 [373 pass / 34 fail ở `docs-layout.test.mjs`], `npm test` exit 1 [485 pass / 1 fail `tests/error-handling.test.ts` / 2 skipped], `task:check` mặc định exit 1 do `CLAUDE.md`).
  - **SHA-256 baseline trên đĩa (trước khi sửa):** `tasks/AIK-DB-01.md` `27e2787761a21f86020850e709c0f12070a75b3e5bedb5f4d79ab28ac1ef577a`, `_journal.json` `97e3b50f0c56b86289b660b95ed04d800a3f9382a1a5ff9f6c9a612614058eef`, `database/README.md` `5a54336bfddacf9ee14378c0ef0adb69e262b5c6c10bc26414223abc0c4486c4`, `server/src/shared/database/schema.ts` `7fb91fcfa6d18ee7839e2fc35184fc6b4ac97cd62a12dec2553b3453b70ebef9`, `scripts/db/inspect.ts` `2d54107ddbd391c68c5750f33680c8899b878bf8db48e211ac10e1a32c5113b3`, `tests/database/foundation.test.ts` `bb9230cc2e08acd03002b7ab27b1672ed8054b08e3a9560159bb71fda39b2550`, `tests/database/admin-audit-log.test.ts` `fb2709c6b3d0551ba5e4feb9812888f43e8afba1e7a27b95f676ffaaaa485f0d`, `tests/database/control-script.test.ts` `219a373a46de131b72666b571cb3f7cc1724764394065bc7d81be5ecef4daf06`, `tests/database/product-media.test.ts` `268acc2b31dfcfd3b01b02d7e5cc81a6f6eec4b2152508f61877824cc8b9eddc`, `tests/migration-artifacts.test.ts` `c2d693f24861b1da75c6b29e1d1df363511081f2e66ad6b72196bcc38013d388`.
  - **SHA-256 8 migration SQL cũ (trên đĩa / LF blob HEAD):** `0000` `4ea94d648c501842f4f3c1846b9344ad880870af2b378f23ceb6e5b288b49e8f` / `2223c7b1693de09389dfa5e72e064c7abb04643e99e453260668164817a76d1f`, `0001` `66245c34a460dddde8d61bf748b720767e11b627834a124c2208d5c7b808804e` / `6bdbc6bab33a1aca992c8ea9721b0f0a9f989b3f233c95c6797c4ec41b8bcba9`, `0002` `be7ba22b5bd0cb09befbd9fb2bf7f1517d2941ba5535627af288d9f6a14f3cc2` / `8f457ced182539e510083c2740bb07982bc19f758d3e0921a461e44ef0d218d8`, `0003` `474872724d3cd75c1ba973ec6b2953518e96dbf87f5b2b4e1fedb5fb78f1ff8f` / `cf4b7bb981512b3b26ee4799ddcc73d03a5b1b3f447b15dec73be02ef1c10e21`, `0004` `c9cc53715e00c010e707f7421c9fe091bb45d2ec7fd1834a8423d19bfcf151b6` / `da733da7d75dc62b61b5431b467fa5527cbcc688ea83c2726278f8a6205dab9e`, `0005` `3f300d4ad6d8c4aa63d231417dbdf4348819377c8d248ca4e452b1dde1189bbe` / `3666623b19a3cd158671a3b7a3990cdb5de442b5433683aec4812601124dd6f5`, `0006` `b96902f0205c7ba9e89aaefdfcd6367b5cc576b0f1ff5e1df7d6015f847a0514` / `339c36d677ff7f0f4ed92bec3e034b24b0a13c7a7034413ca65c14be17732815`, `0007` `fa87e09d077d8c3255ba9cfa34fde2f51125986be8d6e24cac5f6a3d125bcfd7` / `a8d3f2d2126a0f2005384a5d98c63e3a4d552cf17c70aa68f90f093b2130ea99`.
  - **SHA-256 8 snapshot cũ (trên đĩa / LF blob HEAD):** `0000` `9aa627c0d05104bac456d6f3169ed4102d82f995db94e88dfbd9e069c37675e5` / `2e66d84f6ba9eb6a088ef1f4afa81e0b1ae113be476e6e6d9a86a0bc6a41f87d`, `0001` `e2e8b01a987f849db4cc5aa698f748eb935c50bcd1374ef62a90ff75f6064de1` / `04a9fb4148cc5e38b751a3c2c199da014f250200dea8248209dd0f376af31e98`, `0002` `d24d5022525adcfadd5b121ac57ab025922d2bd9647767ea9b566d7f3514f1f9` / `7d13618fee4421ec8aa9d08128dbbd8d10ad4b68597d7ba8939c56799abcd605`, `0003` `8da043e4a6214a604ac23dc0b3160401ad3923afa4c70909e16d7acd5b4c9603` / `54b950f9f8128035ccdd84e2234881a5f2799ecc2fd056ae409c53229d4ffe1c`, `0004` `b925b735ed6df13850d11063ce547bc78f1f1465d195847eea178d6bcf8851fe` / `64bb35d537eed70bf13a343c3f016b9d8dba87500d3263f1d2fd74c25bb81470`, `0005` `a5e6154d2da57283d133f86ae636a4f7d55da9a6cc3d19ecb827c9743c30cb50` / `37a5c56dc01daa21c2655014090247a8d7e0a7e66c844984c799018e09e509a7`, `0006` `d57d45bfb41bc24cca33705957db322c020ef6ec27b0bdf68f29aebc0f96557b` / `bb9d18667ab373d3a3edb5d93ae07fc42b5163b76ea8a6586303119d32d78c1c`, `0007` `c9f7fa0021adb745472a0b8d425b064a42140cb4a07ab4a2dfc034002ef4100d` / `e9c3f41c4c844c817d83983b63e73860db3af7940b75794b91c9be2fdc1919b2`.
- 2026-11-16, **Test-first baseline (khóa kỳ vọng trước khi sửa code sản phẩm):**
  - SHA-256 các file test trước baseline: `tests/database/ai-provider-keys.test.ts` `b7214dc05feec4db550764b9a7d503220c28b722db903c88c618ec7224d41d63`, `tests/database/foundation.test.ts` `9558b6f453d47d22f82d8c24b416a8492b94e758fbf37d57651c89f3f97d9307`, `tests/database/admin-audit-log.test.ts` `d0dcaaaed65cabe4e2eb8b551e7093bb092c3dc8f1eb53ffc7cbb5245c6332ff`, `tests/database/control-script.test.ts` `39ba902018835b63bd14276b9ea6e0dcae13c3b286ad84fd03a8d6a2be9642d4`, `tests/database/product-media.test.ts` `e9bab9ae1861783356e0f055dd398cda8c6d18f70e0e5190f515f643aa502bf0`, `tests/migration-artifacts.test.ts` `3bb5a33e0b4bc43a9583c44ead5e8110b74bf85b433d56a21c8275eb8d865db4`.
  - Lưu ý kỹ thuật khi viết test theo PostgreSQL 18 thật (không đổi ngữ nghĩa FROZEN): ở `AIK-M05`, `ON DELETE RESTRICT` trong PostgreSQL trả SQLSTATE `23001` (`restrict_violation`, giống `admin-audit-log.test.ts:131` và `foundation.test.ts:138`) khi `DELETE FROM users`, còn `23503` (`foreign_key_violation`) xảy ra khi `INSERT` tham chiếu user không tồn tại (test kiểm cả hai cùng `confdeltype = 'r'`); ở `AIK-M04`, chuỗi 5 ký tự trên `varchar(4)` (`last4`, `last4_before`, `last4_after`) bị chặn bởi `22001` (`string_data_right_truncation`), còn chuỗi 3 ký tự bị chặn bởi `23514`.
  - `npx.cmd --no-install tsx --test tests/migration-artifacts.test.ts` → `EXIT_CODE=1`: 11 tests, 7 pass / 4 RED (`AIK-T21 / ADM-D04` thiếu tag `0008_ai_provider_keys`, `AIK-T21` `ENOENT` `0008_snapshot.json`, `AIK-T21` thiếu migration `0008_ai_provider_keys`, `AIK-T21` `inspect.ts` 24 ≠ 27 bảng).
  - `npm.cmd run db:test` → `EXIT_CODE=1`: 191 tests (26 suites), 177 pass / 14 RED: 9/9 case trong `ai-provider-keys.test.ts` (`AIK-M01` 24≠27 bảng, `AIK-M02` thiếu bảng mới sau nâng cấp từ `0007`, `AIK-M03` thiếu cột, `AIK-M04` 0≠18 CHECK, `AIK-M05` 0≠2 FK, `AIK-M06` 0≠4 index, `AIK-M07` thiếu `aiProviderCredentials` trong `schema.ts`, `AIK-M08` `relation "ai_provider_credentials" does not exist`, `AIK-T17` thiếu `ai_provider_credential_events`) và 5 case kiểm kê (`admin-audit-log.test.ts` 2 RED `ADM-D01` 24≠27 / 8≠9, `control-script.test.ts` 1 RED `CONTROL` 8≠9, `foundation.test.ts` 1 RED `ADM-T65 / AIK-T21` 24≠27, `product-media.test.ts` 1 RED `PMD-DB-001` 8≠9). Kỳ vọng đã khóa.
- 2026-11-16, **Triển khai & đồng bộ kiểm kê:**
  - `server/src/shared/database/schema.ts`: thêm `bytea` bằng `customType<{ data: Buffer; driverData: Buffer }>`, thêm ba bảng `aiProviderCredentials`, `aiProviderCredentialEvents`, `aiProviderHealth` ngay sau `adminAuditLog` với đúng 18 CHECK có tên, 2 FK `ON DELETE restrict` tới `users.id` và index `ai_provider_credential_events_provider_created_idx`.
  - `scripts/db/inspect.ts`: cập nhật `expectedTables` lên 27 bảng.
  - Sinh migration bằng `npm.cmd run db:generate -- --name=ai_provider_keys` (exit 0), tag `0008_ai_provider_keys`, journal idx 8 `when: 1794828476704` (> `1794236780018`). Rà tay SQL: chỉ có `CREATE TABLE` (3 bảng), `ALTER TABLE ... FOREIGN KEY` (2 FK), `CREATE INDEX` (1 index), không có `ALTER`/`DROP` trên bảng cũ. Thêm tay `public.ai_provider_credential_events_reject_mutation()` và hai trigger `ai_provider_credential_events_no_update_delete` / `ai_provider_credential_events_no_truncate` chỉ cho `ai_provider_credential_events`.
  - Sửa lỗi driver trong test `AIK-M06` (không đổi kỳ vọng hay ngữ nghĩa): ép kiểu `array_agg(a.attname::text order by k.ord)` vì `node-postgres` trả `name[]` dạng chuỗi `'{provider,created_at}'` thay vì mảng JS. SHA-256 mới của `tests/database/ai-provider-keys.test.ts`: `d5d790fc226ae419bf33abbc69accda53e6bef47c0fc6836ac4b36a4d86fcee4` (các file test khác giữ nguyên SHA baseline).
  - `database/README.md`: chỉ sửa đúng ba điểm được phép (24→27 ở mở đầu và dòng `db:inspect`, câu về 3 bảng AIK/`AIK-CONTRACT-02`/`0008` trong Source hierarchy, mục ngắn `After pulling code that contains migration 0008`). Không sửa các đoạn lịch sử.
  - **AIK-M09 (Compose local): `NOT_RUN`** — kiểm tra `docker ps -a` (không đọc `.env`) cho thấy cổng `127.0.0.1:5432` đang bị container khác (`pbl6_cv_recruitment-postgres-1`) chiếm, `recut-local-postgres-1` đang `Exited (0) 12 days ago`, đồng thời tác vụ cấm đọc `.env` để lấy `POSTGRES_PASSWORD`/`POSTGRES_DB`/`POSTGRES_PORT` và người dùng chưa xác nhận/cấp thông số DB Compose local. Không đụng volume/container cũ và không đụng Neon (`AIK-DB-APPLY-01` chưa được phép chạy cho tới khi `AIK-M09` PASS).
  - **SHA-256 artifact `0008` (để `AIK-DB-APPLY-01` so khớp, LF trên đĩa = Git):**
    - `database/migrations/0008_ai_provider_keys.sql` (tag `0008_ai_provider_keys`): `6fe829f4785dfee1fabc893d770d6995c650cd664c8bee297876d7a34b4a8e5e`
    - `database/migrations/meta/0008_snapshot.json`: `c61de1f503ed8e627e53061d8b0550a57c188abf7b05db4fd49d3404b75a8158`
    - `database/migrations/meta/_journal.json`: `f889bb3bc46e1f5b93617a082ae2f93c4e9db6b52eb0919d99187f34af3c2f15`
  - Giữ `status: ACTIVE`, chờ người dùng chấp nhận kèm commit (không tự ghi `DONE`/`ACCEPTED`).
- 2026-11-16, **Sự cố: `0007` và `0008` bị áp nhầm lên Neon (ngoài kế hoạch, trước `AIK-DB-APPLY-01`).** Hướng dẫn
  chạy AIK-M09 tách lệnh đặt `DATABASE_URL` và lệnh `db:migrate` thành hai khối, không có bước chặn host; phiên
  PowerShell chạy `db:migrate` không có biến ghi đè nên dùng `DATABASE_URL` từ `.env`. Đích:
  `ep-noisy-snow-b36io6e9-pooler…/neondb` (theo `current-state.md`, `.env` trỏ Neon child branch của người dùng; người
  dùng tự xác nhận nhánh). Kiểm tra chỉ đọc sau sự cố (`BEGIN READ ONLY`, chỉ in host): 9 dòng
  `drizzle.__drizzle_migrations`, hash khớp repo; dòng `0007_product_media` và `0008_ai_provider_keys` cùng `xmin`
  35841, tức hai migration vào cùng một transaction ở lần chạy nhầm (trước đó nhánh ở `0006`); 27 bảng; ba bảng AIK
  0 dòng; 18 CHECK; trigger events và `admin_audit_log` có mặt; 2 `products` có sẵn chưa có giá, `product_media` 0 dòng.
  Không rollback (thay đổi chỉ thêm, rollback trên Neon là thao tác phá hủy). Hệ quả: `0008` không được sửa nữa (hash
  đã ghi trên Neon); `AIK-DB-APPLY-01` đổi thành xác minh và ghi nhận trạng thái Neon thay vì áp migration. Từ nay mọi
  lệnh migrate phải đặt URL cùng dòng và chặn host không phải loopback.
- 2026-11-16, **AIK-M09 (Compose local): PASS.** Container `recut-local-postgres-1` trên `127.0.0.1:5433` (cổng 5432 do
  dự án khác giữ). URL dựng từ biến môi trường của container, không in thông tin đăng nhập, có bước chặn host
  `127.0.0.1:5433`. `db:inspect` trước: báo lệch (23 bảng, 6 migration `0000`–`0005`). `db:migrate` exit 0, áp
  `0006`, `0007`, `0008` trong một transaction. `db:inspect` sau: `postgresql://127.0.0.1:5433/recut_dev`, PostgreSQL
  18.6, `businessTableCount: 27`; 9 dòng lịch sử, hash `0007`/`0008` giống Neon; trigger events và `admin_audit_log` có
  mặt. Hash `0006` local (`b96902f0…`) khác Neon (`339c36d6…`) chỉ do file CRLF/LF; migrator chấp nhận cả hai.
