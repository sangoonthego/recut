---
task_id: ADMIN-BE-04
task_type: BE
owner: BE
feature: Admin users read model - list and detail
status: READY
allowed_paths:
  - tasks/ADMIN-BE-04.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - tests/admin-users-read.test.ts
  - tests/database/admin-users-read.test.ts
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
# ADMIN-BE-04 — Danh sách và chi tiết user

## Objective

Triển khai `GET /api/v1/admin/users` và `GET /api/v1/admin/users/{userId}`: tìm kiếm, lọc, sắp xếp, phân trang và số liệu chi tiết của từng user (F-USR-01, F-USR-02).

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-02](ADMIN-BE-02.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-04". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.

## Scope

- Giao route: đăng ký `GET /api/v1/admin/users`, `GET /api/v1/admin/users/{userId}` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Danh sách: `q` (tìm theo email hoặc tên, không phân biệt hoa thường, ký tự `%` và `_` được hiểu theo nghĩa đen), lọc `role` và `status`, `sort` theo ngày tạo, `page`/`pageSize` (mặc định 20, tối đa 100, vượt thì 422).
- `AdminUserRow`: role hiệu lực (NULL → `marketer`), `projectCount`, `lastActivityAt` = `max(jobs.created_at)` qua project của user (không phải đăng nhập).
- `AdminUserDetail`: thêm `projectsByStatus`, `jobs{total,failed}`, `aiRuns{total,failed}`; 404 khi không có user.
- Truy vấn read-model trong adapter outbound; không trả `payload`, `result`, snapshot hay nội dung project (D3).

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T40 | Tìm theo một phần email, không phân biệt hoa thường; `total` đúng | `tests/database/admin-users-read.test.ts` |
| ADM-T41 | Lọc `role`/`status`; `pageSize = 101` → 422 | `tests/admin-users-read.test.ts` |
| ADM-T42 | Chi tiết user không tồn tại → 404 | `tests/admin-users-read.test.ts` |
| ADM-T69 | Chuỗi tìm kiếm chứa `%` hoặc `_` được xử lý theo nghĩa đen (không khớp mọi dòng) | `tests/database/admin-users-read.test.ts` |
| ADM-T78 | `lastActivityAt` và các số đếm của chi tiết đúng với dữ liệu mẫu; user không có job → `null` | `tests/database/admin-users-read.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |

## Out of Scope

Ghi dữ liệu user, thống kê tổng quan, FE, thay đổi schema.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; test truy vấn chạy trên Testcontainers.
2. Escape ký tự đại diện của `LIKE/ILIKE` rõ ràng; không nối chuỗi thô vào SQL.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-users-read.test.ts
npx tsx --test tests/database/admin-users-read.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-04 --validate
npm run task:check -- --task ADMIN-BE-04
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; DTO khớp contract và không có trường bị cấm.
- Không có truy vấn N+1 rõ ràng cho trang danh sách (một truy vấn tổng hợp cho số đếm trong trang).

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`.
