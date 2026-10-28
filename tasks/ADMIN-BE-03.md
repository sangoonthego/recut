---
task_id: ADMIN-BE-03
task_type: BE
owner: BE
feature: Admin governance core - audit repository, advisory lock helper and GET /admin/audit-log
status: READY
allowed_paths:
  - tasks/ADMIN-BE-03.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - tests/admin-audit.test.ts
  - tests/database/admin-audit-repository.test.ts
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
# ADMIN-BE-03 — Lõi quản trị: audit repository, advisory lock và đọc nhật ký

## Objective

Xây phần dùng chung cho mọi thao tác ghi quản trị (D12): helper giao dịch lấy advisory lock chung, repository ghi audit trong cùng transaction của người gọi, và `GET /api/v1/admin/audit-log` (chỉ đọc, lọc, phân trang).

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-DB-01](ADMIN-DB-01.md), [ADMIN-BE-02](ADMIN-BE-02.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-03". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.

## Scope

- Giao route: đăng ký `GET /api/v1/admin/audit-log` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Port `AdminAuditRepository` (append trong transaction của người gọi; list có lọc `actorId`, `targetUserId`, `action`, `from`, `to`, phân trang) và adapter Postgres dùng bảng `admin_audit_log` đã có.
- Helper `withAdminGovernanceLock`: mở transaction, `pg_advisory_xact_lock` với một khóa hằng có tài liệu, rồi chạy hàm của người gọi; là điểm tuần tự hóa duy nhất cho đổi role, đổi status và CLI.
- Use case và route `GET /api/v1/admin/audit-log` (mới nhất trước), kiểu trả `AuditEntry` đúng contract; quyền admin qua guard của BE-02.
- Siết ratchet giao route (ADM-T90, T91; BE-03 sở hữu việc siết checker, các task BE sau dùng lại): mở rộng `checkRouteDelivery` trong `tests/admin-route-delivery.test.ts` để với mỗi operation bắt buộc có đường dẫn dưới `/api/v1/admin/`,
  ngoài 401 không token, một người dùng đã xác thực nhưng không phải admin (đi qua hook xác thực thật; kho user giả trả `role: marketer`, `status: active`) nhận 403 `FORBIDDEN` với `details: {}` và handler hay dịch vụ của route không được chạy
  (dịch vụ giả trong test ném lỗi nếu bị gọi). Mục đích: một route admin đăng ký ngoài khung `registerAdminRoutes` (không qua guard của BE-02) làm test thất bại. `GET /api/v1/me` không thuộc phạm vi này vì mọi người dùng hợp lệ gọi được.
  Giữ nguyên mọi ca T86–T88 hiện có, không giảm yêu cầu của checker.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T62 | Lọc nhật ký theo `actorId`, `targetUserId`, `action`, khoảng thời gian; mới nhất trước | `tests/admin-audit.test.ts` |
| ADM-T67 | Ghi audit nằm trong transaction của người gọi: rollback thì dòng audit biến mất | `tests/database/admin-audit-repository.test.ts` |
| ADM-T68 | Hai transaction dùng helper bị tuần tự hóa: bên sau chờ bên trước (xác nhận bằng `pg_locks`, hai connection thật, không dựa thời gian) | `tests/database/admin-audit-repository.test.ts` |
| ADM-T77 | Dòng audit của hệ thống (`actor_kind = system`) hiển thị đúng với `actorId = null` | `tests/admin-audit.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |
| ADM-T90 | Mọi route admin đã giao (từ task này có `GET /api/v1/admin/audit-log`) nhận 403 `FORBIDDEN` (`details: {}`) từ người dùng đã xác thực không phải admin, và handler không chạy; kiểm tra trên app thật qua hook xác thực thật | `tests/admin-route-delivery.test.ts` |
| ADM-T91 | Ca âm: route admin không có guard (trả 200, 404, 500 hoặc sai mã lỗi cho người dùng không phải admin) thì checker thất bại | `tests/admin-route-delivery.test.ts` |

## Out of Scope

Đổi role/status, CLI, thống kê, danh sách user, FE, thay đổi schema hay trigger (đã ở ADMIN-DB-01).

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test T62, T67, T68, T77 trước. Test PostgreSQL chạy trên Testcontainers, không dùng shared-dev.
2. Hằng khóa advisory được khai báo một chỗ, có comment nêu phạm vi dùng.
3. Viết T90 và T91 trước và thấy RED có ý nghĩa (checker hiện chưa kiểm tra 403 nên ca âm chưa thất bại), rồi mới siết checker. Giữ GREEN các ca T86–T88 hiện có.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-audit.test.ts
npx tsx --test tests/database/admin-audit-repository.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-03 --validate
npm run task:check -- --task ADMIN-BE-03
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; audit append luôn cùng transaction với thao tác của người gọi.
- Helper lock là cơ chế duy nhất, không có đường lấy khóa dòng user trước lock.
- Route audit-log trả đúng DTO, chỉ admin hoạt động truy cập được.
- Ratchet giao route buộc mọi route admin đã giao qua guard: `GET /api/v1/admin/audit-log` nằm trong `DELIVERED` và đạt cả 401 lẫn 403 (ADM-T90, T91).

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`.
- 2026-10-28, theo yêu cầu của chủ repo sau khi chấp nhận ADMIN-BE-02: thêm ADM-T90 và T91 (siết ratchet giao route: route admin đã giao phải trả 403 cho người dùng không phải admin; BE-03 sở hữu thay đổi checker). Lý do: ratchet cũ chỉ kiểm tra route tồn tại và 401 không token, nên một route admin đăng ký ngoài khung guard vẫn qua.
