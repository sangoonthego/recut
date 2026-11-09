---
task_id: ADMIN-DB-01
task_type: BE
owner: BE
feature: Admin audit-log physical migration 0006, Drizzle schema, append-only triggers and DB inventory checks
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-DB-01.md
  - database/migrations/0006_*.sql
  - database/migrations/meta/_journal.json
  - database/migrations/meta/0006_snapshot.json
  - database/README.md
  - server/src/shared/database/schema.ts
  - scripts/db/inspect.ts
  - tests/database/foundation.test.ts
  - tests/database/admin-audit-log.test.ts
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
  - database/schema/**
  - server/src/modules/**
  - server/src/workflows/**
  - server/src/app/**
  - server/src/fastify-app.ts
  - database/migrations/0000_001_foundation.sql
  - database/migrations/0001_002_product.sql
  - database/migrations/0002_003_creative.sql
  - database/migrations/0003_004_pattern_reasoning.sql
  - database/migrations/0004_005_controlled_variant.sql
  - database/migrations/0005_006_export.sql
  - database/migrations/meta/0000_snapshot.json
  - database/migrations/meta/0001_snapshot.json
  - database/migrations/meta/0002_snapshot.json
  - database/migrations/meta/0003_snapshot.json
  - database/migrations/meta/0004_snapshot.json
  - database/migrations/meta/0005_snapshot.json
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes:
  - path: tests/database/control-script.test.ts
    necessity: Full db:test exposed a pre-existing six-migration CONTROL assertion after approved migration 0006 made the owned package seven.
    intent_preserved: BE-owned regression inventory only; keep every Script business assertion and align the exact count to the approved seven migrations.
    validation: Preserve the failing 7 versus 6 evidence and rerun the complete owned db:test suite plus original snapshot scope check.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/ADMIN-PLAN-01.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - database/README.md
referenced_contracts:
  - contracts/openapi/public.json
---
# ADMIN-DB-01 — Migration 0006 admin_audit_log và trigger chỉ-thêm-dòng

## Objective

Triển khai vật lý bảng `admin_audit_log` bằng một migration mới chỉ tiến `0006`, thêm bảo vệ chỉ-thêm-dòng ở DB (DB-02) và cập nhật các kiểm tra kiểm kê DB từ 23 → 24 bảng, 6 → 7 migration.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-CONTRACT-02](ADMIN-CONTRACT-02.md) và [ADMIN-BE-01](ADMIN-BE-01.md) (căn test Swagger trước để `npm test` không đỏ vì số operation).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-DB-01". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo.
3. Đọc kết quả của các task phụ thuộc; dùng đúng thiết kế logical schema đã duyệt ở ADMIN-CONTRACT-02. Không tự thêm cột, bảng hay ràng buộc.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Đọc [database guide](../database/README.md): không dùng `drizzle-kit push`; migration cũ bất biến; phải commit cùng `meta/_journal.json` và snapshot. Ghi lại các nơi khẳng định "23 bảng" hoặc "6 migration" (đã biết: `scripts/db/inspect.ts`, `tests/database/foundation.test.ts`, `tests/migration-artifacts.test.ts`, `database/README.md`) và tìm thêm bằng grep trước khi sửa.
7. TODO VERIFY: vai trò DB mà runtime thật dùng (ADMIN-PLAN-01, DB-02) để chọn đúng vai trò cho test từ chối.

## Scope

- Thêm bảng vào Drizzle schema (`server/src/shared/database/schema.ts`) khớp logical schema đã duyệt ở ADMIN-CONTRACT-02.
- Sinh migration `0006` bằng `npm run db:generate`, rà soát thủ công; thêm bằng tay function ném lỗi và hai trigger (`BEFORE UPDATE OR DELETE` mức dòng, `BEFORE TRUNCATE` mức câu lệnh) trên `admin_audit_log`; đồng bộ journal và snapshot.
- Cập nhật kiểm kê: danh sách bảng trong `scripts/db/inspect.ts` (23 → 24), `tests/database/foundation.test.ts` (24 bảng, 7 migration), `tests/migration-artifacts.test.ts` (snapshot mới nhất 24 bảng) và đoạn mô tả trong `database/README.md`. Kiểm tra phải khẳng định đúng bảng `admin_audit_log` và migration `0006` đã duyệt, không nới thành "bất kỳ bảng nào".
- Thêm `tests/database/admin-audit-log.test.ts` chạy trên Testcontainers (DB sở hữu), dùng đúng vai trò DB runtime.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T63 | `UPDATE`, `DELETE`, `TRUNCATE` trực tiếp bị DB từ chối; dữ liệu không đổi | `tests/database/admin-audit-log.test.ts` |
| ADM-T65 | Sau `0006`: đúng 24 bảng gồm `admin_audit_log` và đúng 7 migration; kiểm kê không chấp nhận bảng/migration khác | `tests/database/foundation.test.ts` |
| ADM-D01 | Migration áp dụng được trên DB mới (PostgreSQL 18) và trên DB đã ở `0005` | `tests/database/admin-audit-log.test.ts` |
| ADM-D02 | CHECK `actor_kind`, `action`, `reason` 10–500 và ràng buộc `actor_kind`↔`actor_user_id` chặn dữ liệu sai | `tests/database/admin-audit-log.test.ts` |
| ADM-D03 | FK tới `users` là RESTRICT: không xóa được user còn dòng audit | `tests/database/admin-audit-log.test.ts` |
| ADM-D04 | Snapshot `0006` khớp Drizzle schema (không sinh migration thay thế) | `tests/migration-artifacts.test.ts` |

## Out of Scope

Mọi code nghiệp vụ trong `server/src/modules|workflows|app`, route, contract, `database/schema/**` (đã làm ở ADMIN-CONTRACT-02), migration 0000–0005 và snapshot của chúng, thu hồi quyền của vai trò DB runtime ở từng môi trường, chạy migration trên shared-dev (việc đó thuộc [ADMIN-DB-APPLY-01](ADMIN-DB-APPLY-01.md), chạy sau khi xong phần admin).

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test (ADM-T63, T65, D01–D04) trước và thấy RED; setup lỗi không tính là RED hành vi.
2. Chỉ chạy DB trên Testcontainers hoặc DB local được ủy quyền. Không `db:migrate` lên URL Neon đang nạp.
3. Sau khi GREEN, chạy `npm run db:check` và `npm run db:test`.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng. Đặc biệt: không chạy `db:migrate`, `db:reset:local` hay bất kỳ test ghi dữ liệu nào lên DB shared-dev; nếu trigger không thể đạt yêu cầu với vai trò runtime thật, dừng và báo thay vì hạ yêu cầu xuống chặn ở ứng dụng.

## Validation Commands

```bash
npm run db:check
npm run db:test
npx tsx --test tests/migration-artifacts.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-DB-01 --validate
npm run task:check -- --task ADMIN-DB-01
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Migration `0006` chỉ tiến; migration và snapshot cũ giữ nguyên byte; journal và snapshot `0006` đầy đủ.
- `UPDATE`/`DELETE`/`TRUNCATE` bị từ chối ở DB bằng vai trò runtime; không có phương án chỉ chặn ở ứng dụng.
- Kiểm kê DB cập nhật đúng 24 bảng/7 migration, vẫn kiểm tra chính xác thay vì nới lỏng.
- `db:test` và `db:check` PASS trên DB sở hữu; kết quả thực tế được báo cáo.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- ACCEPTED 2026-10-28 6ec2eef — chủ repo nhắn "Chấp nhận" cho ADMIN-DB-01 theo commit `6ec2eef` (`feat(database): add admin_audit_log migration 0006 with append-only triggers`), sau khi đối chiếu báo cáo cuối với repo: 11 path đúng phạm vi, sha256 migration `339c36d677ff7f0f4ed92bec3e034b24b0a13c7a7034413ca65c14be17732815`, journal sáu entry cũ giữ nguyên, và chạy lại `db:test` 73/73, `npm test` 268/268, `migration-artifacts` 8/8, `db:check`, `typecheck`, `lint`, `boundaries:check`, `docs:check`, `git diff --check` (exit 0). Đạt cổng phụ thuộc theo [ADMIN-PLAN-01](ADMIN-PLAN-01.md#dependency-gate); file task giữ `ACTIVE`, không đổi `DONE`. Chưa áp lên Neon: thuộc ADMIN-DB-APPLY-01.
- 2026-10-28 — implementation và verification hoàn tất, task giữ ACTIVE chờ chủ repo chấp nhận kèm commit; không tự ghi acceptance/DONE. Migration tag `0006_007_admin_audit_log`, journal when `1793171569046` > `1790568255005`, SQL SHA-256 `339c36d677ff7f0f4ed92bec3e034b24b0a13c7a7034413ca65c14be17732815` để ADMIN-DB-APPLY-01 so khớp. Sinh bằng npm.cmd run db:generate -- --name=007_admin_audit_log, exit 0, sau khi Test Contract RED. Generated DDL chỉ tạo admin_audit_log đúng frozen 10 cột/4 CHECK/2 FK RESTRICT/2 index; thêm tay một function RAISE EXCEPTION và hai trigger row-level BEFORE UPDATE OR DELETE / statement-level BEFORE TRUNCATE. Function $$ giữ trọn một statement qua readMigrationFiles splitter thực tế. Không sửa logical schema/public contract hoặc migration/snapshot 0000–0005; sáu journal entry cũ và 23 snapshot table definitions giữ nguyên.
  - TEST CONTRACT / BASELINE / CASE COVERAGE: baseline db:check exit 0. Docker ban đầu chưa có engine; baseline db:test exit 1 (0 pass/1 fail/62 cancelled/5 skipped), npm test exit 1 (197 pass/0 fail/70 cancelled): setup unavailable, không tính RED. Khởi động Docker Desktop đã cài, engine 28.4.0; chạy lại baseline db:test 68/68, npm test 267/267, migration-artifacts 7/7, exit 0; typecheck/lint/boundaries/docs/metadata/diff baseline exit 0. TDD trước source: 6 case DB RED vì missing admin_audit_log và 23≠24; 3 artifact case RED vì thiếu tag/snapshot/function 0006, 5 regression GREEN. Final ADM-T63/T65/D01–D04 PASS: fresh DB và DB đã ở 0005 qua migrator thật, prefix history/user cũ không đổi, trigger chặn UPDATE/DELETE/TRUNCATE và toàn bộ dữ liệu audit giữ nguyên, bốn CHECK chặn sai input/kiểm biên 9/10/500/501, cả hai FK RESTRICT, exact inventory 24/7 và latest snapshot không sinh replacement migration.
  - RUNTIME ROLE kết luận: shared config/client re-export infrastructure; bootstrap gọi databaseConfig(env) rồi createDatabaseContext, pg.Pool nhận connectionString của DATABASE_URL; code không đặt user/SET ROLE riêng. Vai trò hiệu lực là login/session role của URL, không có tên cố định trong repo. Không đọc/in/ghi .env hoặc URL/role Neon, nên không tuyên bố đã xác minh login/privilege của deployment. Test dùng chính runtime config→factory→Pool với URL container explicit (application_name recut-api), assert current_user=session_user=table owner=recut_audit_runtime và rolsuper=true; normal DML/TRUNCATE vẫn bị DB reject. migrateDatabase dùng cùng context/pool; không có kiểm tra chỉ ở application hay giả role kém quyền. Thu hồi quyền/kiểm chứng deployment thuộc phạm vi sau.
  - VALIDATION cuối: db:check exit 0; db:test exit 0, 73/73; npx.cmd --no-install tsx --test tests/migration-artifacts.test.ts exit 0, 8/8; npm test exit 0, 268/268; typecheck, lint (21 warning cũ/0 error), boundaries:check, docs:check (92 Markdown/budget32, excess60), task:check -- --task ADMIN-DB-01 --validate, git diff --check exit 0. Original snapshot --baseline scope/ADMIN-DB-01/baseline-20261028.json exit 0, đúng 10 expected + 1 supporting path. Default HEAD task:check exit 1 do 6 pre-existing dirty paths được bảo toàn: CLAUDE.md, database/schema/recut-db-v1.sql/.dbml, tasks/ADMIN-BE-01.md, tasks/ADMIN-CONTRACT-02.md, tests/governance/admin-audit-schema.test.mjs. Full db:test đầu sau source 72/73 exit 1 vì CONTROL migration count 6, không phải lỗi nền trước task; supporting record đã ghi trước sửa count/title 7, full rerun 73/73 exit 0. Số 6 đếm Creative Angle rows trong foundation test không liên quan, giữ nguyên. Reviewer độc lập trước supporting repair không có defect, offline artifact rerun 8/8 exit 0; supporting diff chỉ đúng title/count.
  - FILES / PRESERVATION / LIMITS: task-local expected 10 file gồm schema.ts, migration0006, journal, snapshot0006, database README, inspect.ts, foundation test, admin-audit test, artifact test, task record; supporting control-script database test đã khai báo. Không protected/contract/out-of-scope mutation. Immutable original-hashes.json ở OS TEMP recut-admin-db-01-20261028/ chứng minh legacy SQL/snapshots, frozen logical hashes và dirty work giữ nguyên; Neon shared development database section trong README byte-identical, chỉ repo inventory/migration description cập nhật 24/7. Không đọc giá trị .env, không chạy db:migrate/db:reset:local/db:inspect/dev:server/test:e2e, không kết nối Neon; mọi SQL chỉ qua container URI do test vừa tạo, các process validation đã gỡ DATABASE_URL. Không stage/commit/push/đổi branch/HEAD, không dependency hay .recut-data/source tree mới. Không còn blocker implementation; chưa đạt acceptance gate BE trước human chấp nhận kèm commit.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01. Sự kiện cần ghi: physical schema/package 24 bảng, bảy migration; admin_audit_log + DB-enforced append-only trigger cho UPDATE/DELETE/TRUNCATE; kiểm kê/metadata mới và owned DB proof; SQL tag/SHA trên, chưa áp lên Neon. Marker conflict current-state là lỗi nền giữ nguyên. Follow-up nhỏ nhất: chủ repo chấp nhận ADMIN-DB-01 kèm commit; ADMIN-DB-APPLY-01 riêng sẽ xác minh đúng SHA và authority trước khi đụng shared-dev, không tự thực hiện ở đây.
- 2026-10-28: SELF_EXPAND_WITHIN_TASK trước supporting edit tests/database/control-script.test.ts: full db:test 72/73, duy nhất CONTROL tại dòng 236 còn count 6 dù package đã 7; baseline cũ 68/68 không có lỗi này. Đây là test BE không thuộc protected_paths; ghi supporting_changes trước khi sửa, chỉ căn title/count 6→7 theo migration mới đã duyệt, không đổi assertion nghiệp vụ Script hoặc migrator. Các case ADM mới và metadata đều GREEN; không coi lỗi mới này là lỗi nền cũ.
- 2026-10-28: chủ repo ra lệnh `bắt đầu ADMIN-DB-01`; ACTIVE trên feat/admin-p0, HEAD 0c54c848d7c880d464e9889e4931ff08172f4d3a. Đã đối chiếu gate trước ghi: CONTRACT-02 FROZEN, SQL SHA 4b377c6db126ae4a2519671eb0b34c3ad35991057afe5ca4af9f2aae1acc2e10 / DBML SHA 93967ba7233b29ecd838bc65633854768e5f8367fa833781754cd8c93d302243; BE-01 có ACCEPTED commit 0c54c84. Lưu immutable dirty/legacy SQL/snapshot hashes và scope snapshot scope/ADMIN-DB-01/baseline-20261028.json ở OS TEMP ổn định recut-admin-db-01-20261028/. Giữ nguyên 6 dirty paths có sẵn. Runtime trace: shared config/client re-export infrastructure; DATABASE_URL → pg.Pool (application_name recut-api), không SET ROLE; migrateDatabase dùng cùng context. Role hiệu lực là user của connection URL, không hard-code trong repo; không đọc URL/username .env/Neon. Test sẽ dùng cùng factory/config với URL container explicit, assert current_user/session_user và chứng minh trigger chặn cả owner/superuser của DB test. Không stage/commit/push/DONE/acceptance hoặc chạm shared-dev.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: thêm phụ thuộc ADMIN-BE-01 (căn test Swagger trước khi chạy `npm test`); cổng phụ thuộc và current-state như ADMIN-PLAN-01.
