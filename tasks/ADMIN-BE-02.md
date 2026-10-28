---
task_id: ADMIN-BE-02
task_type: BE
owner: BE
feature: Admin identity - role in request context, GET /me and admin guard
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-BE-02.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/app/server/http.ts
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - server/src/shared/errors.ts
  - tests/admin-auth.test.ts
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
# ADMIN-BE-02 — Identity, GET /me và guard admin

## Objective

Đưa `role` và `status` vào context của request, thêm predicate thuần "admin hoạt động" (D11) và vai trò hiệu lực (NULL → `marketer`), triển khai `GET /api/v1/me` và guard cho mọi `/api/v1/admin/*` (403 `FORBIDDEN`), cùng khung `registerAdminRoutes` nối vào composition theo tiền lệ Control Script.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-01](ADMIN-BE-01.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-02". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file. Task này nằm trong vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): ngoài điều kiện bắt đầu chung, người dùng phải xác nhận rõ đã duyệt phần phân quyền trước khi chạy.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Đọc hook `onRequest` trong `server/src/app/server/http.ts`: hiện chỉ giữ `ownerUserId`, còn `findOrProvisionUser` đã trả cả dòng user. Xác định kiểu `UserProvisioner` và đường test (`tests/auth.test.ts`) để mở rộng tối thiểu, không đổi hành vi hiện có.
7. Quyết định fail-closed: khi không có repository user (chế độ test/dev đơn giản), role không xác định phải bị coi là không phải admin.

## Scope

- Xác nhận ngay từ Audit rằng `validateContract` (`contracts/runtime.ts`, đã mở rộng ở ADMIN-CONTRACT-01, ADM-C08) nhận tên DTO `Me` và các DTO admin khác; trả `Me` qua helper `send` có kiểm tra schema. Nếu không nhận → HARD_STOP, báo task CONTRACT, không tự đổi `runtime.ts`.
- Giao route: đăng ký `GET /api/v1/me` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Domain: `effectiveRole(role)` và `isActiveAdmin(user)` = `role = admin` và `coalesce(status,active) = active` (D11), thuần, không phụ thuộc framework.
- Context request mang `role` và `status`; không đọc role từ JWT hay `user_metadata`.
- `GET /api/v1/me` trả đúng DTO `Me` của contract; role NULL hiển thị `marketer`.
- Guard cho prefix `/api/v1/admin/`: không phải admin hoạt động → 403 `FORBIDDEN`; user `disabled` vẫn bị auth hiện có chặn 401 trước guard.
- Khung `registerAdminRoutes(app, services)` trong `modules/admin/adapters/inbound/http`, nối vào `fastify-app.ts` và `composition/backend.ts` chỉ khi dịch vụ admin được cung cấp (như Control Script); chưa thêm route admin nào ngoài `/me`.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T01 | Không token gọi `/admin/*` → 401 | `tests/admin-auth.test.ts` |
| ADM-T02 | `marketer` gọi `/admin/*` → 403 `FORBIDDEN` | `tests/admin-auth.test.ts` |
| ADM-T03 | Role NULL gọi `/admin/*` → 403 | `tests/admin-auth.test.ts` |
| ADM-T04 | Admin `disabled` → 401 | `tests/admin-auth.test.ts` |
| ADM-T05 | Admin có status NULL → 200 | `tests/admin-auth.test.ts` |
| ADM-T06 | User vừa được nâng lên admin gọi ở request kế tiếp → 200 | `tests/admin-auth.test.ts` |
| ADM-T07 | Admin vừa bị hạ quyền → 403 | `tests/admin-auth.test.ts` |
| ADM-T08 | `GET /me` với role NULL → `role = marketer` | `tests/admin-auth.test.ts` |
| ADM-T76 | Không có repository user (role không xác định) → fail-closed 403, không bao giờ cho qua | `tests/admin-auth.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |

## Out of Scope

Mọi route admin ngoài `/me` (các task BE sau), thay đổi DB, FE, CLI, sửa hành vi auth hiện có (401/404/409/503).

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test T01–T08, T76 trước (dùng route thử trong test để kiểm guard nếu chưa có route admin thật) và thấy RED.
2. Giữ nguyên toàn bộ test `tests/auth.test.ts` và `tests/backend-architecture.test.ts` ở trạng thái GREEN.
3. Thêm mã lỗi `FORBIDDEN` bằng cơ chế `AppError` hiện có; không đổi schema `Error`.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-auth.test.ts
npx tsx --test tests/auth.test.ts tests/backend-architecture.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-02 --validate
npm run task:check -- --task ADMIN-BE-02
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case ở bảng trên GREEN sau RED hợp lệ; test auth và kiến trúc hiện có không hồi quy.
- Role đọc từ DB mỗi request, không từ token; fail-closed khi thiếu thông tin role.
- `GET /me` khớp DTO `Me`; guard trả 403 `FORBIDDEN` theo contract.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- ACCEPTED 2026-10-28 5ff18d7 — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-02 theo commit `5ff18d7` (`feat(admin): add GET /api/v1/me and the admin role guard`) trong vùng auth/security đã được xác nhận trước khi chạy. Đã đối chiếu báo cáo cuối với repo và mã (guard là plugin encapsulation, role chỉ từ dòng DB mỗi request, fail-closed), tự thử 28 biến thể đường dẫn/method với ba role không phải admin (handler được bảo vệ chạy 0 lần), và chạy lại `npm test` 285/285, `admin-auth` 17/17, `auth` cộng `backend-architecture` 25/25, `admin-route-delivery` 9/9, `typecheck`, `lint`, `boundaries:check`, `docs:check`, `git diff --check` (exit 0). Đạt cổng phụ thuộc theo [ADMIN-PLAN-01](ADMIN-PLAN-01.md#dependency-gate); file task giữ `ACTIVE`, không đổi `DONE`. Chứng minh nâng/hạ quyền với DB thật còn thuộc ADMIN-INT-01.
- 2026-10-28 — implementation/verification hoàn tất trong ADMIN-BE-02, task giữ ACTIVE chờ chủ repo chấp nhận kèm commit; không tự acceptance/DONE. Giao duy nhất GET /api/v1/me, thêm đúng key này vào DELIVERED, COMPLETE=false. Domain effectiveRole(NULL)=marketer (reviewer giữ nguyên), isActiveAdmin duy nhất dùng raw role/status theo D11; identity application service không framework/DB/generated DTO, chỉ chiếu sáu trường profile. HTTP UserProvisioner mở rộng optional fields, request.authUser/role/status lấy từ row sau auth/disabled check mỗi request; Foundation adapter và mọi test auth/architecture gốc không đổi. Factory chỉ đăng ký khi có admin services; canonical composeBackend cung cấp identity service, không thêm worker hay admin business route.
  - AUTH/SECURITY: registerAdminRoutes đăng ký /me riêng cho mọi user hợp lệ; admin plugins đăng ký bên trong plugin con prefix /api/v1/admin. Auth onRequest cha kế thừa chạy trước child onRequest guard; route matcher chọn scope, không match raw URL/prefix string. Service routes chỉ mount bên trong scope đã guard; test probe routes không có trong canonical production composition. No token/invalid token 401, disabled 401 trước guard, non-admin/NULL/missing role/missing repository 403 FORBIDDEN. Me khi frame được bật nhưng không có repository hoặc thiếu role/email: 401 UNAUTHORIZED, không bịa email/profile hoặc đọc JWT claims; profile sai outbound schema bị send(Me) từ chối 500 an toàn. Không sửa policy/error mapping 401/404/409/503 cũ; không cần sửa errors.ts hoặc Foundation. Error message/details không chứa token/email/role thực tế.
  - AUTH/SECURITY path matrix (OS TEMP security-path-matrix.json): GET /probe, query ?role=admin, trailing /, %70robe, %61dmin ở prefix, /probe/%61, /probe%2Fsegment, /missing/nested, HEAD /probe, OPTIONS /probe (tất cả dưới /api/v1/admin, trừ encoded admin prefix). Cả 10 biến thể no-token=401/non-admin=403, 0 protected handler hit; active admin=200 ở route được nhận diện, 404 với encoded slash/unknown nested. Không phát hiện bypass thật; không có silent auth patch. Reviewer độc lập CLEAN, probes 72 URL/method tổ hợp không chạy handler protected cho non-admin và route thường không bị guard rò scope. Reviewer sandbox combined run exit 1 (40 pass/11 local JWT unavailable/503); không tính là behavioral proof, không sửa test/timeouts; host combined cùng bốn file exit 0, 51/51. Reviewer current admin/delivery 26/26 exit 0.
  - TEST CONTRACT / BASELINE / CASE COVERAGE: ADM-T01–T08/T76 được phủ bởi 17 admin-auth tests; T86 và các ca âm ratchet T87/T88 giữ đủ 9 test. Nguồn frozen admin-contract-v1-r1/digest/SHA đã đối chiếu nêu dưới, Me validator PASS ngay audit. Baseline auth+architecture 25/25 và npm test 268/268, exit 0; static baseline exit 0. TDD pre-source 12 RED assertion/13 GREEN control, exit 1: missing policy/guard/Me/delivery (test-only no-guard seam, không phải production bypass); sau source 25/25 GREEN, sau bổ sung raw context/reviewer profile và strict403, combined host 51/51 và full Node 285/285, exit 0. T06/T07 dùng stateful fake provisioner đổi row giữa hai request/token không đổi, assert provisioner được gọi lại. DB thật/two-user/live issuer/end-to-end role updates hoãn ADMIN-INT-01; transactional D12 recheck thuộc task ghi sau, không được coi đã triển khai ở GET-only task này.
  - VALIDATION: npx.cmd --no-install tsx --test tests/admin-auth.test.ts exit 0 (17/17); tests/auth.test.ts tests/backend-architecture.test.ts exit 0 (25/25); tests/admin-route-delivery.test.ts exit 0 (9/9). npm.cmd run typecheck, lint (21 warning baseline/0 error), boundaries:check, docs:check (92 effective Markdown/budget32, excess60), task:check -- --task ADMIN-BE-02 --validate, git diff --check exit 0; npm.cmd test exit 0 (285/285, 0 fail/cancel/skip/TODO). Original snapshot --baseline scope/ADMIN-BE-02/baseline-20261028.json exit 0, đúng 10 path task-local; default HEAD task:check exit 1 chỉ do CLAUDE.md và tasks/ADMIN-DB-01.md dirty có từ trước, hash giữ nguyên. Không supporting_changes; không protected/contract/out-of-scope mutation; no .env value access/Neon/shared DB/provider activation, các DB test hiện có chỉ Testcontainers owned và process DATABASE_URL bị gỡ. Branch/HEAD giữ nguyên, không stage/commit/push.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01. Sự kiện cần ghi: GET /me đã giao/validate Me, fresh DB role/status request context, admin guard403 D11 và guarded registerAdminRoutes frame, canonical conditional wiring, DELIVERED có GET /api/v1/me và COMPLETE=false. Marker current-state baseline giữ nguyên. Không tạo GOV/FE/CLI/DB task hoặc triển khai route admin khác. Follow-up nhỏ nhất: chủ repo chấp nhận ADMIN-BE-02 kèm commit trước task phụ thuộc.
- 2026-10-28: chủ repo bắt đầu ADMIN-BE-02 và duyệt tường minh vùng auth/security đúng D1/D2/D7/D11/D12 và authorization của admin-contract-v1, chỉ scope task này. ACTIVE trên feat/admin-p0, HEAD 6ec2eef4186db85cb3e6e5cdc74fa1dd28e93a99. Đã đối chiếu FROZEN revision admin-contract-v1-r1 / semanticDigest 1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d / byte SHA 141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb; BE-01 ACCEPTED 0c54c84. Me runtime validator đã chạy PASS trước ghi. Snapshot scope/ADMIN-BE-02/baseline-20261028.json và original hashes ở OS TEMP recut-admin-be-02-20261028/ trước sửa, bảo toàn CLAUDE.md/tasks/ADMIN-DB-01.md dirty. Audit Foundation select/return inferred Drizzle user row có camelCase role/status/email/fullName/avatarUrl; không cần sửa module Foundation. Test Contract dùng stateful fake provisioner cho T06/T07; DB thật hoãn ADMIN-INT-01. Thiết kế: domain predicate duy nhất; identity application service chỉ chuẩn hóa profile; HTTP frame plugin con prefix /api/v1/admin, guard onRequest kế thừa auth cha, không so URL thô. Me fail-closed 401 UNAUTHORIZED khi không có repository/profile đầy đủ (role/email thiếu), không bịa DTO; thiếu role không thể vượt admin guard. Chỉ /me được giao, không admin business route/CLI/write transaction hoặc auth policy mới. Không tự acceptance/DONE/stage/commit/push.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`; xác nhận validator DTO `Me` ngay từ Audit.
