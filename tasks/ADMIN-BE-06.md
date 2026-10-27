---
task_id: ADMIN-BE-06
task_type: BE
owner: BE
feature: Admin bootstrap CLI - grant-first-admin
status: READY
allowed_paths:
  - tasks/ADMIN-BE-06.md
  - server/src/modules/admin/**
  - tests/admin-grant-first-admin.test.ts
  - tests/database/admin-grant-first-admin.test.ts
protected_paths:
  - contracts/**
  - src/**
  - ai/**
  - database/**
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
referenced_contracts:
  - contracts/openapi/public.json
---
# ADMIN-BE-06 — CLI cấp admin đầu tiên

## Objective

Cung cấp CLI `grant-first-admin` chỉ thành công khi chưa có admin hoạt động, dùng chung lock và audit với API (F-AUTH-03).

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-03](ADMIN-BE-03.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-06". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file. Task này nằm trong vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): ngoài điều kiện bắt đầu chung, người dùng phải xác nhận rõ đã duyệt phần phân quyền trước khi chạy.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.

## Scope

- Use case `GrantFirstAdmin` trong `modules/admin`, entry CLI tại `modules/admin/adapters/inbound/cli/grant-first-admin.ts` (nhận `--email` hoặc `--id`; thoát mã khác 0 khi thất bại; không in secret hay URL DB).
- Điều kiện: chưa có admin hoạt động (D11); đích tồn tại và hoạt động theo D11; dùng `withAdminGovernanceLock`; audit `actor_kind = system` cùng transaction, audit lỗi thì rollback. CLI không mở khóa user.
- Cách chạy được ghi trong báo cáo: `node --env-file-if-exists=.env --import tsx server/src/modules/admin/adapters/inbound/cli/grant-first-admin.ts --email <email>`. Thêm script vào `package.json` thuộc TOOLING và nằm ngoài task này.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T09 | Email chưa tồn tại → thoát khác 0, không tạo user, không audit | `tests/admin-grant-first-admin.test.ts` |
| ADM-T10 | Chưa có admin hoạt động, cấp cho user hoạt động → role `admin`, một audit `system` | `tests/database/admin-grant-first-admin.test.ts` |
| ADM-T11 | Đích đang `disabled` → thất bại, không đổi gì | `tests/admin-grant-first-admin.test.ts` |
| ADM-T12 | Đã có admin hoạt động (kể cả status NULL) → thất bại, không đổi gì | `tests/database/admin-grant-first-admin.test.ts` |
| ADM-T13 | Hai CLI đồng thời cho hai user khác nhau → đúng một thành công | `tests/database/admin-grant-first-admin.test.ts` |
| ADM-T14 | Ghi audit lỗi → rollback, role không đổi | `tests/database/admin-grant-first-admin.test.ts` |
| ADM-T15 | Mọi admin đều `disabled`, cấp cho user hoạt động → thành công | `tests/database/admin-grant-first-admin.test.ts` |

## Out of Scope

Thêm script `package.json`, tạo user mới, mở khóa user, bất kỳ route nào, FE.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; test cạnh tranh dùng hai connection thật như ADMIN-BE-05.
2. Mã thoát và thông điệp lỗi không lộ thông tin nhạy cảm.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng. Đặc biệt: không chạy CLI thật lên DB shared-dev; mọi kiểm chứng dùng Testcontainers.

## Validation Commands

```bash
npx tsx --test tests/admin-grant-first-admin.test.ts
npx tsx --test --test-concurrency=1 tests/database/admin-grant-first-admin.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-06 --validate
npm run task:check -- --task ADMIN-BE-06
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN sau RED hợp lệ.
- CLI không thể tạo admin thứ hai khi đã có admin hoạt động; không bỏ qua lock.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: chỉ đổi cổng phụ thuộc và current-state (không có route).
