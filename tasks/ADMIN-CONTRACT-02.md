---
task_id: ADMIN-CONTRACT-02
task_type: CONTRACT
owner: SHARED
feature: Admin audit-log logical schema (admin_audit_log) in the approved DB design
status: READY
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

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: đóng hạn theo cổng phụ thuộc (FROZEN hoặc ACCEPTED), thêm dòng current-state chuyển cho ADMIN-GOV-CLOSE-01.
