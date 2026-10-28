---
task_id: ADMIN-DB-01
task_type: BE
owner: BE
feature: Admin audit-log physical migration 0006, Drizzle schema, append-only triggers and DB inventory checks
status: READY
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
supporting_changes: []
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

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: thêm phụ thuộc ADMIN-BE-01 (căn test Swagger trước khi chạy `npm test`); cổng phụ thuộc và current-state như ADMIN-PLAN-01.
