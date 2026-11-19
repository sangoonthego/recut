---
task_id: ADMIN-CONTRACT-02
task_type: CONTRACT
owner: SHARED
feature: Admin audit-log logical schema (admin_audit_log) in the approved DB design
status: FROZEN
allowed_paths:
  - tasks/ADMIN-CONTRACT-02.md
  - database/schema/recut-db-v1.sql
  - database/schema/recut-db-v1.dbml
  - tests/governance/admin-audit-schema.test.mjs
protected_paths:
  - contracts/**
  - server/**
  - src/**
  - ai/**
  - database/migrations/**
  - database/README.md
  - tests/database/**
  - scripts/**
  - docs/**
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
  - tasks/ADMIN-PLAN-01.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - database/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/auth-contract-v2.json
---
# ADMIN-CONTRACT-02 — Logical schema cho admin_audit_log

## Objective

Thêm bảng `admin_audit_log` vào thiết kế logical của DB (`database/schema/recut-db-v1.sql` và `.dbml`) đúng DB-01 của ADMIN-PLAN-01, để task DB và BE sau đó dựa vào một thiết kế đã duyệt. Thiết kế logical thuộc phạm vi CONTRACT theo ownership (`database/schema/**`); migration vật lý thuộc ADMIN-DB-01.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: không có.
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-CONTRACT-02". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan.
2. Đọc [database guide](../database/README.md) (hierarchy: DBML/SQL logical → Drizzle → migrations) và đếm 23 bảng hiện có trong `.sql`/`.dbml` để làm baseline.
3. Xác nhận `tests/governance/docs-layout.test.mjs` chỉ kiểm tra sự tồn tại của hai file schema, không so khớp nội dung.

## Scope

- Thêm `admin_audit_log` vào `.sql` và `.dbml` với đúng cột, CHECK, FK `ON DELETE RESTRICT` và hai index theo DB-01 (`admin_audit_log_created_at_idx`, `admin_audit_log_target_created_idx`).
- Ghi chú trong cả hai file rằng yêu cầu chỉ-thêm-dòng (trigger `UPDATE/DELETE` mức dòng và `TRUNCATE` mức câu lệnh, DB-02) là cơ chế vật lý của migration, không phải một phần logical schema.
- Giữ nguyên 23 bảng cũ (không đổi dòng nào ngoài phần thêm).
- Thêm test governance đọc hai file, xác nhận bảng mới có đủ cột/ràng buộc/index và danh sách 23 bảng cũ không đổi.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-C10 | Cả `.sql` và `.dbml` có `admin_audit_log` với đúng cột, kiểu, NOT NULL | `tests/governance/admin-audit-schema.test.mjs` |
| ADM-C11 | CHECK `actor_kind`, `action`, độ dài `reason` 10–500 và ràng buộc `actor_kind`↔`actor_user_id` có mặt | `tests/governance/admin-audit-schema.test.mjs` |
| ADM-C12 | Hai FK tới `users` là RESTRICT; hai index đúng tên và cột | `tests/governance/admin-audit-schema.test.mjs` |
| ADM-C13 | Tập 23 bảng cũ giữ nguyên tên | `tests/governance/admin-audit-schema.test.mjs` |

## Out of Scope

Migration, Drizzle schema, `scripts/db/**`, `tests/database/**`, `database/README.md` (ADMIN-DB-01); `docs/assets/recut-db-v1.svg` (nếu cần tạo lại, ghi thành TODO cho task có quyền, không tự tạo); bất kỳ thay đổi nào ở `contracts/**`.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test governance trước, chạy để thấy RED vì bảng chưa tồn tại.
2. Thêm bảng vào `.sql` rồi `.dbml`, giữ phong cách và thứ tự hiện có.
3. Chạy lại test và các kiểm tra tài liệu; không sửa kỳ vọng để khớp.

## Stop Conditions

HARD_STOP nếu: cần đổi bảng hiện có; cần sửa `contracts/**`, migration hoặc code; thiết kế mâu thuẫn ADMIN-PLAN-01.

## Validation Commands

```bash
node --test tests/governance/admin-audit-schema.test.mjs
npm run test:governance
npm run docs:check
npm run task:check -- --task ADMIN-CONTRACT-02 --validate
npm run task:check -- --task ADMIN-CONTRACT-02
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- `admin_audit_log` có trong `.sql` và `.dbml` đúng DB-01; vẫn đúng 23 bảng cũ.
- ADM-C10–C13 có RED hợp lệ rồi GREEN; `test:governance` không thêm lỗi mới so với baseline.
- Không file nào ngoài danh sách bị đổi.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report).

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-11-16 — **Freeze lại sau unfreeze có kiểm soát cho AIK-CONTRACT-02** (M2): chủ repo duyệt trong chat
  *"Bỏ README, duyệt M2"*. SHA-256 được duyệt: SQL `be3657731686f6552e86eee06039d452381bd1e2832d41c22cc3d3ec1fa79211`,
  DBML `4dc1f73c98c2ae2ca35ab1d20d7f5127f1448de1015dc6677bdc0caa5ffc2783`, `tests/governance/admin-audit-schema.test.mjs`
  `d5597f3d6d6a401a6aca4da996ba25288d3a7827a06a9152c4f19581f82c56c0` (thay SHA cũ `4c867cc6…`). Thay đổi duy nhất:
  `ADM-C13` qua `assertLogicalTables` (23 bảng cũ đúng thứ tự + `admin_audit_log` + 3 bảng AIK = 27) và thêm
  `ADM-C14`–`C15`; `ADM-C10`–`C12` giữ nguyên. Validation: `node --test tests/governance/admin-audit-schema.test.mjs`
  exit 0 (9/9). Trạng thái quay lại `FROZEN`.
- 2026-11-16 — **Unfreeze có kiểm soát cho AIK-CONTRACT-02** (D-S5):
  - Câu duyệt nguyên văn của chủ repo (2026-11-16): *"ADM-C13 có thể unfreeze chỉnh sửa, thêm testcase để phù hợp với DB mới, sau đó freeze lại và đừng quên cập nhật các tài liệu liên quan về lần unfreeze này."*
  - SHA-256 hiện tại của `tests/governance/admin-audit-schema.test.mjs` trước sửa: `4c867cc6eafc0e4e78fac2a7165a21145698ab182655f80b53d802ccdfcd2764`.
  - Phạm vi được mở: chỉ sửa `ADM-C13` (tách hàm kiểm tra danh sách bảng: 23 bảng cũ đúng thứ tự + `admin_audit_log` một lần + 3 bảng AIK-CONTRACT-02, tổng 27) và thêm `ADM-C14`–`C15` trong `tests/governance/admin-audit-schema.test.mjs`; giữ nguyên `ADM-C10`–`C12` và toàn bộ nội dung khác của task này. Sẽ freeze lại ở M2 sau khi chủ repo duyệt đủ ba SHA (SQL, DBML, `admin-audit-schema.test.mjs`).
- 2026-10-28 — M2 FROZEN hoàn tất sau validation mới. Hai revision/digest byte được chủ repo duyệt và giữ nguyên từ M1: SQL `4b377c6db126ae4a2519671eb0b34c3ad35991057afe5ca4af9f2aae1acc2e10`, DBML `93967ba7233b29ecd838bc65633854768e5f8367fa833781754cd8c93d302243`. Task FROZEN cùng hai SHA là handoff cho task tiêu thụ, không có manifest riêng. SQL, DBML, governance test khớp hash M1; mọi protected/pre-existing hash giữ nguyên. Cả hai source vẫn 24 bảng logical, 23 bảng cũ nguyên byte; không tạo bảng vật lý hoặc trigger.
  - VALIDATION M2: node --test tests/governance/admin-audit-schema.test.mjs exit 0 (7/7, ADM-C10–C13); npm.cmd run test:governance ngoài sandbox với OS TEMP Windows ổn định exit 0 (247/247, 0 fail/cancel/skip/TODO). docs:check, task:check -- --task ADMIN-CONTRACT-02 --validate, git diff --check exit 0. M2 --baseline scope/ADMIN-CONTRACT-02/m2-20261028.json exit 0, đúng 1 path task record; original --baseline scope/ADMIN-CONTRACT-02/baseline-20261028.json exit 0, đúng 4 path toàn task. Default task:check exit 1 chỉ do CLAUDE.md và tasks/ADMIN-BE-01.md pre-existing, hash giữ nguyên. Docs warning 92 Markdown/budget 32, excess 60. TDD/oracle/guard repair tại M1 là evidence lịch sử; M2 chỉ rerun, không đổi expectation.
  - FILES / LIMITS / FOLLOW-UP: M2 chỉ tasks/ADMIN-CONTRACT-02.md; toàn task đúng 4 allowed paths, không supporting/protected/out-of-scope mutation. Không DB/local/Neon/migration/Drizzle/dependency, public-contract mutation, stage/commit/push/đổi nhánh/HEAD. Không còn blocker CONTRACT-02; ADMIN-DB-01 phải trích đúng hai SHA FROZEN và đáp ứng start gate riêng, không tự chạy task sau. TODO docs/assets/recut-db-v1.svg chưa được tạo lại, giao task có quyền.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01. Sự kiện cần ghi: 24 bảng logical; admin_audit_log đúng DB-01; DB-02 append-only trigger còn là physical migration của ADMIN-DB-01; ADMIN-CONTRACT-02 FROZEN theo approval ngày 2026-10-28; hai SHA SQL/DBML FROZEN nêu trên. Marker conflict current-state được giữ nguyên; không tạo task GOV.
- 2026-10-28 — M2 approval được chủ repo cấp tường minh trong chat: `duyệt ADMIN-CONTRACT-02 sql 4b377c6db126ae4a2519671eb0b34c3ad35991057afe5ca4af9f2aae1acc2e10 dbml 93967ba7233b29ecd838bc65633854768e5f8367fa833781754cd8c93d302243`. Ghi nhận lúc `2026-10-28T04:03:58Z`. Trước ghi approval, hai SHA và cả 4 hash task-local khớp record M1; branch/HEAD và protected/pre-existing paths giữ nguyên. Task chuyển FROZEN theo approval, đang chạy lại toàn bộ Validation Commands trước báo cáo kết thúc. SQL/DBML/test không thay đổi sau M1; không tạo manifest riêng. Snapshot M2 trước metadata `scope/ADMIN-CONTRACT-02/m2-20261028.json` được giữ ngoài repo trong OS TEMP ổn định.
- 2026-10-28 — M1 hoàn tất, task giữ ACTIVE, chưa có freeze approval. SHA-256 byte SQL `4b377c6db126ae4a2519671eb0b34c3ad35991057afe5ca4af9f2aae1acc2e10`; DBML `93967ba7233b29ecd838bc65633854768e5f8367fa833781754cd8c93d302243`. Cả hai logical source 23→24 bảng, chỉ thêm admin_audit_log đúng DB-01: 10 cột, 4 CHECK, 2 nullable FK tới users/id ON DELETE RESTRICT, 2 named index với đúng thứ tự cột. DB-02 chỉ là comment physical migration (row-level BEFORE UPDATE OR DELETE, statement-level BEFORE TRUNCATE), không tạo trigger/function. SQL chỉ thêm 25 dòng, DBML 29 dòng; inverse additive hunks khôi phục đúng raw SHA baseline `4358d5bf0e5eef8d78df43e720d2412ba1fb4f383405b81bacecd87288605bdd` và `8252392298838bde89ade4bf3fb3ffaa009f4fe58c21ad678c7449c08b3bd765`, toàn bộ byte cũ giữ nguyên. Không có manifest CONTRACT-02 riêng. M2 chỉ sau chủ repo duyệt rõ ràng đúng cả hai SHA; nếu schema đổi sau M1, phải quay lại M1.
  - TEST CONTRACT / CASE COVERAGE: ADM-C10–C13 phủ bởi 7 test. Oracle 23 tên bảng literal trong test lấy từ git show HEAD `0c54c848d7c880d464e9889e4931ff08172f4d3a` trước sửa cả hai file, không suy ra từ file đã sửa. TDD đầu 4/4 RED, exit 1, vì thiếu bảng và 23≠24; thêm SQL rồi DBML, 4/4 GREEN. Reviewer xác nhận schema khớp DDL và chỉ ra 2 guard gap; đã tái hiện literal case/whitespace (4 pass/1 RED) và extra SQL constraint/DBML column (5 pass/2 RED), mỗi finding có RED→GREEN. Guard hiện giữ nguyên literal, từ chối declaration không được xử lý; expected DDL/oracle không đổi, schema SHA không đổi trong sửa guard. Focused cuối 7/7 PASS, exit 0.
  - BASELINE: npm.cmd run test:governance chạy ngoài sandbox với OS TEMP Windows ổn định, exit 1, 239/240; duy nhất actual Fastify registration/auth ETIMEDOUT 15000 ms trong tests/governance/api-contracts.test.mjs:98. Chạy riêng file đó 13/13 PASS, exit 0; không sửa timeout/test protected. Full governance sau schema 244/244 PASS; sau guard fixes cuối 247/247 PASS, exit 0, 0 fail/cancel/skip/TODO. Một bước lưu auxiliary added-blocks.json dùng nhầm TEMP sandbox bị ENOENT (exit 1 sau khi ghi schema); không mất/ghi đè original snapshot/hashes. Audit mới có nhãn post-change-additions-audit trong OS TEMP ổn định, chứng minh bằng projection raw bytes, không giả làm baseline gốc.
  - AUDIT mục 3: docs-layout.test.mjs đưa SQL/DBML vào routingScenarios.expand (dòng 200–201), vòng scenario chỉ existsSync (dòng 298), không so nội dung. task-scope.test.mjs chỉ dùng đường dẫn để kiểm ownership/protection, không pin nội dung/count của logical source. scripts/db/inspect.ts expectedTables, tests/database/foundation.test.ts:91 và tests/migration-artifacts.test.ts:55 còn ghim physical inventory/Drizzle snapshot 23 bảng; không đọc logical files mới và thuộc task DB, giữ nguyên, không chạy chúng. DBML checks/index syntax đối chiếu tài liệu chính thức https://dbml.dbdiagram.io/docs/; không cài parser/dependency.
  - VALIDATION cuối: node --test tests/governance/admin-audit-schema.test.mjs (7/7), npm.cmd run test:governance (247/247), npm.cmd run docs:check, npm.cmd run task:check -- --task ADMIN-CONTRACT-02 --validate, git diff --check: exit 0. Scope --baseline scope/ADMIN-CONTRACT-02/baseline-20261028.json exit 0, đúng 4 path task-local. Default task:check exit 1 chỉ vì CLAUDE.md và tasks/ADMIN-BE-01.md dirty từ trước; mọi hash hai path đó và protected paths đã audit giữ nguyên. docs warning 92 effective Markdown/budget 32, temporary excess 60. Không chạy npm test/db:test/migration/DB (task logical-only, không dùng cả DB local/Neon).
  - FILES / SCOPE: chỉ database/schema/recut-db-v1.sql, database/schema/recut-db-v1.dbml, tests/governance/admin-audit-schema.test.mjs, task này; supporting_changes rỗng, không protected/out-of-scope mutation, không đổi bảng cũ hay public contract. Branch/HEAD giữ nguyên; không revert/stage/commit/push, không tạo .recut-data/source copy/repo lồng, không cài dependency. Bằng chứng ngoài repo ở OS TEMP recut-admin-contract-02-20261028/; không coi M1 là FROZEN hay cho phép ADMIN-DB-01 tiêu thụ trước M2.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01. Sự kiện cần ghi: 24 bảng logical; admin_audit_log đúng DB-01, physical append-only trigger thuộc ADMIN-DB-01; hai SHA FROZEN phải lấy từ báo cáo M2 sau approval, không gắn nhãn FROZEN cho hai SHA M1 này. Marker current-state có từ HEAD giữ nguyên. TODO: docs/assets/recut-db-v1.svg chưa tạo lại (docs/** protected), giao task có quyền. Follow-up nhỏ nhất là chủ repo duyệt đúng SQL/DBML SHA để làm M2 trong chính task này; không tự tạo GOV/migration/Drizzle hoặc chạy task sau.
- 2026-10-28: chủ repo ra lệnh tường minh `bắt đầu ADMIN-CONTRACT-02`; bắt đầu trên `feat/admin-p0`, HEAD `0c54c848d7c880d464e9889e4931ff08172f4d3a`. Theo quyết định chủ repo trong prompt, task dùng hai mốc không có manifest riêng: M1 báo SHA-256 byte SQL và DBML rồi dừng ACTIVE; M2 chỉ sau câu duyệt rõ ràng đúng cả hai hash mới ghi approval, FROZEN và chạy lại validation. Không tự coi bắt đầu là freeze approval. Baseline 23 bảng mỗi file, oracle tên lấy trực tiếp `git show HEAD:database/schema/recut-db-v1.sql` và `.dbml`, sẽ hard-code vào governance test trước sửa nguồn. Dirty ban đầu chỉ CLAUDE.md (SHA `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7`) và tasks/ADMIN-BE-01.md (`8ad719d67d94d85d522c8002ad39500f4f1792041d99b90f04c4b34236d3a0a5`), giữ nguyên. Hash/evidence trong OS TEMP `recut-admin-contract-02-20261028/`; immutable scope snapshot `scope/ADMIN-CONTRACT-02/baseline-20261028.json` được tạo trước chỉnh sửa, không stage/commit/push/đổi nhánh.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: đóng hạn theo cổng phụ thuộc (FROZEN hoặc ACCEPTED), thêm dòng current-state chuyển cho ADMIN-GOV-CLOSE-01.
