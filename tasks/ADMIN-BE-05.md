---
task_id: ADMIN-BE-05
task_type: BE
owner: BE
feature: Admin user write operations - status change and role change with safety rules
status: READY
allowed_paths:
  - tasks/ADMIN-BE-05.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - tests/admin-users-write.test.ts
  - tests/database/admin-users-write.test.ts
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
# ADMIN-BE-05 — Khóa/mở khóa và đổi role

## Objective

Triển khai `PATCH /api/v1/admin/users/{userId}/status` và `/role` theo "Luật nghiệp vụ cho thao tác ghi" của ADMIN-PLAN-01: lock chung, đọc lại actor, kiểm tra theo thứ tự, ghi audit cùng transaction.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-03](ADMIN-BE-03.md), [ADMIN-BE-04](ADMIN-BE-04.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-05". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file. Task này nằm trong vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): ngoài điều kiện bắt đầu chung, người dùng phải xác nhận rõ đã duyệt phần phân quyền trước khi chạy.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Đọc lại phần Luật nghiệp vụ (7 bước) và D8, D11–D13 trong ADMIN-PLAN-01; thứ tự lock → đọc lại actor → khóa dòng đích → kiểm tra là bắt buộc.

## Scope

- Giao route: đăng ký `PATCH /api/v1/admin/users/{userId}/status`, `PATCH /api/v1/admin/users/{userId}/role` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Use case `ChangeUserStatus` và `ChangeUserRole` dùng `withAdminGovernanceLock` (ADMIN-BE-03) làm điểm vào đầu tiên.
- Sau khi giữ lock: đọc lại actor (bị khóa → 401, hết là admin → 403); khóa dòng đích `FOR UPDATE`; kiểm tra theo thứ tự tồn tại (404) → tự thao tác (409) → giá trị không đổi (409) → bất biến còn ≥ 1 admin hoạt động (409, D13).
- Cập nhật `users` (kể cả `updated_at`) và ghi audit trong cùng transaction; `before`/`after` chỉ gồm trường đổi.
- Lý do bắt buộc 10–500 ký tự (422); role chỉ `marketer` hoặc `admin` (D1, `reviewer` bị 422).
- Bất biến "còn ≥ 1 admin hoạt động" dùng predicate D11 duy nhất đã có ở domain.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T43 | Khóa user → `disabled`, một dòng audit; user đó nhận 401 ở request kế tiếp | `tests/database/admin-users-write.test.ts` |
| ADM-T44 | Mở khóa → user đăng nhập lại được | `tests/database/admin-users-write.test.ts` |
| ADM-T45 | Tự khóa → 409 `SELF_MODIFICATION_FORBIDDEN`, không đổi, không audit | `tests/admin-users-write.test.ts` |
| ADM-T46 | Hai admin duy nhất khóa nhau đồng thời → không deadlock; một thành công; bên kia 401 | `tests/database/admin-users-write.test.ts` |
| ADM-T47 | Khóa user đã `disabled` → 409 `STATUS_UNCHANGED` | `tests/admin-users-write.test.ts` |
| ADM-T48 | Lý do thiếu, 9 ký tự, 501 ký tự → 422 | `tests/admin-users-write.test.ts` |
| ADM-T50 | `marketer → admin`: audit có role cũ/mới/lý do | `tests/database/admin-users-write.test.ts` |
| ADM-T51 | Admin A hạ admin B khi còn A → 200 | `tests/database/admin-users-write.test.ts` |
| ADM-T52 | Hai admin hạ quyền nhau đồng thời → không deadlock; một thành công; bên kia 403 | `tests/database/admin-users-write.test.ts` |
| ADM-T53 | Tự đổi role → 409 `SELF_MODIFICATION_FORBIDDEN` | `tests/admin-users-write.test.ts` |
| ADM-T54 | Gán `reviewer` hoặc giá trị lạ → 422 | `tests/admin-users-write.test.ts` |
| ADM-T55 | Đổi sang role hiện tại → 409 `ROLE_UNCHANGED`, không audit | `tests/admin-users-write.test.ts` |
| ADM-T56 | Ghi audit lỗi (giả lập) → rollback, role không đổi | `tests/database/admin-users-write.test.ts` |
| ADM-T57 | Admin status NULL được đếm là hoạt động theo D11 | `tests/database/admin-users-write.test.ts` |
| ADM-T58 | Cạnh tranh dựng bằng hai connection thật và điểm đồng bộ xác định (advisory lock + `pg_locks`), lặp lại không flaky | `tests/database/admin-users-write.test.ts` |
| ADM-T59 | Use-case với repository giả lập: actor qua kiểm tra lại nhưng không còn admin hoạt động sau thay đổi → 409 `LAST_ADMIN_PROTECTED` | `tests/admin-users-write.test.ts` |
| ADM-T64 | Mỗi thao tác ghi thành công có đúng một dòng audit; thất bại thì không có dòng nào | `tests/database/admin-users-write.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |

## Out of Scope

CLI bootstrap (ADMIN-BE-06), thống kê, FE, retry/cancel job, token/chi phí, quyền của `reviewer`, thay đổi schema.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước, đặc biệt T46/T52/T58 với hai connection thật; thấy RED hợp lệ.
2. Không có đường nào khóa dòng user trước lock chung; có test hoặc assertion bảo vệ thứ tự này.
3. Không dùng `sleep` hay thời gian để dựng cạnh tranh.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-users-write.test.ts
npx tsx --test --test-concurrency=1 tests/database/admin-users-write.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-05 --validate
npm run task:check -- --task ADMIN-BE-05
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN, lặp lại các test cạnh tranh ít nhất 20 lần không flaky và không deadlock.
- Thứ tự trả lỗi đúng spec: 401/403 do kiểm tra lại actor, 404, 409, 422.
- Trạng thái cuối luôn còn đúng ít nhất một admin hoạt động; audit nguyên tử với thay đổi.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`.
