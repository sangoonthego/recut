---
task_id: ADMIN-BE-01
task_type: BE
owner: BE
feature: Align backend operation-inventory test with the approved admin public contract
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-BE-01.md
  - tests/backend-swagger.test.ts
  - tests/admin-route-delivery.test.ts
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
# ADMIN-BE-01 — Căn lại test kiểm kê operation theo contract admin

## Objective

Sau ADMIN-CONTRACT-01, `public.json` có thêm 10 operation admin nên `tests/backend-swagger.test.ts` (kỳ vọng 26 operation, 5 contract-only) lỗi. Căn kỳ vọng theo contract đã duyệt, không theo code. Đây là task nhỏ để không để `npm test` đỏ.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-CONTRACT-01](ADMIN-CONTRACT-01.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-01". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Đọc `x-recut-delivery` và cách ADMIN-CONTRACT-01 phân loại 10 operation mới (contract-only hay không) và số liệu inventory mà task đó đã báo cáo; dùng đúng các con số và quy tắc đó.

## Scope

- Tạo `tests/admin-route-delivery.test.ts` (BE sở hữu): đọc danh sách 10 operation từ manifest `admin-contract-v1` đã `FROZEN`, chứa hằng `DELIVERED` (ban đầu rỗng) và cờ `COMPLETE` (ban đầu `false`). Với mỗi operation trong `DELIVERED` (hoặc cả 10 khi `COMPLETE`), test dựng app bằng đúng đường lắp ráp mà `tests/backend-swagger.test.ts` dùng và khẳng định route tồn tại và gọi không token trả 401 `UNAUTHORIZED`. Đây là quy tắc "khi nào route admin bắt buộc có": từ thay đổi đăng ký route của task giao nó, theo [giao route](ADMIN-PLAN-01.md#route-delivery).
- Viết checker thuần `checkRouteDelivery(app, delivered, manifestOperations, complete)` và ca âm trên app giả: route đã bàn giao nhưng thiếu → thất bại; `complete` mà thiếu bất kỳ operation nào → thất bại; operation lạ trong `DELIVERED` → thất bại.
- Cập nhật các khẳng định số operation (và số contract-only nếu operation admin được phân loại như vậy) theo contract đã duyệt.
- Giữ nguyên mọi kiểm tra khác (`$ref` hợp lệ, summary "NOT IMPLEMENTED" cho operation contract-only nếu áp dụng).
- Không đổi test ở nơi khác; nếu test khác cũng lỗi vì số liệu admin, ghi lại thay vì sửa.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T66 | Số operation và số contract-only trong test khớp contract admin đã duyệt; các kiểm tra khác giữ nguyên | `tests/backend-swagger.test.ts` |
| ADM-T86 | Test giao route chạy xanh với `DELIVERED` rỗng; mỗi operation được liệt kê phải tồn tại và trả 401 khi không token | `tests/admin-route-delivery.test.ts` |
| ADM-T87 | Ca âm: operation nằm trong `DELIVERED` nhưng route bị bỏ (app giả) thì checker thất bại; operation lạ cũng thất bại | `tests/admin-route-delivery.test.ts` |
| ADM-T88 | Ca âm: `COMPLETE = true` nhưng thiếu bất kỳ trong 10 operation thì checker thất bại | `tests/admin-route-delivery.test.ts` |

Execution binding 2026-10-28: nguồn frozen `admin-contract-v1-r1` / semanticDigest
`1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`.
Fixture checker dùng operation key `METHOD /path` lấy từ manifest, app giả có `hasRoute`/`inject`;
assertion kiểm tra missing/unknown route, 401 và body `UNAUTHORIZED`, cùng cả mười vị trí thiếu khi
COMPLETE=true. App thật dùng đúng `buildFastifyApp(service, auth, false, undefined, options)` của
Swagger test. DB effects của task/checker: NONE; không thêm route hay gọi service ghi dữ liệu.
Case hoãn: auth/role/metadata/business admin thật (BE-02 trở đi), route delivery do từng task sau
ghi vào DELIVERED và việc đóng COMPLETE do BE-10; không được xem DELIVERED rỗng là bằng chứng đã giao route.

## Out of Scope

Mọi code `server/`, mọi file contract, các test khác. Route thật chưa tồn tại ở task này nên `DELIVERED` giữ rỗng.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Chạy `npx tsx --test tests/backend-swagger.test.ts` trước khi sửa để ghi baseline lỗi đúng lý do (đếm operation).
2. Sửa kỳ vọng theo số liệu từ báo cáo ADMIN-CONTRACT-01; không đặt con số "cho khớp" nếu chưa đối chiếu với contract.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/backend-swagger.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-01 --validate
npm run task:check -- --task ADMIN-BE-01
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- `backend-swagger.test.ts` GREEN và vẫn kiểm tra `$ref` cùng summary contract-only.
- `npm test` không còn lỗi do số operation; mọi lỗi nền khác được liệt kê riêng.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- ACCEPTED 2026-10-28 0c54c84 — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-01 theo commit `0c54c84` (`test(backend): align swagger inventory with admin contract and add route-delivery ratchet`), sau khi đối chiếu báo cáo cuối với repo và chạy lại `backend-swagger` 5/5, `admin-route-delivery` 9/9, `npm test` 267/267, `typecheck`, `lint`, `boundaries:check`, `docs:check`, `git diff --check` (exit 0). Đạt cổng phụ thuộc theo [ADMIN-PLAN-01](ADMIN-PLAN-01.md#dependency-gate); file task giữ `ACTIVE`, không đổi `DONE`.
- 2026-10-28 — implementation/verification hoàn tất trong scope, task giữ `ACTIVE`, chờ chủ repo chấp nhận kèm commit theo dependency gate; không tự đóng DONE hay ghi acceptance. ADM-T66: SWG-002 lấy tổng từ frozen `baseline.publicOperations.length + publicOperations.length` = 36, contractOnly vẫn 5; giữ nguyên toàn bộ kiểm tra `$ref`, `NOT IMPLEMENTED`, auth và byte public source. Swagger GREEN 5/5 chứng minh bundle admin.json vượt qua checkRefs, không sửa server/swagger.ts. ADM-T86–T88: checker nằm ngay trong test BE, đọc toàn bộ operation từ manifest, DELIVERED=[], COMPLETE=false; unknown delivered bị chặn ở cả hai mode; route phải tồn tại và anonymous 401/UNAUTHORIZED; COMPLETE kiểm tra cả manifest, ca âm thử thiếu lần lượt từng trong 10 operation. Không có route admin thật được bàn giao ở task này.
  - TEST CONTRACT / BASELINE / CASE COVERAGE: nguồn Test Contract của task + ADMIN-PLAN-01 route-delivery + frozen revision/digest nêu dưới. Swagger baseline exit 1, 4/5 (SWG-002 `36 !== 26`); npm test đầu exit 1, 187 pass/1 fail/70 cancelled vì Docker daemon chưa chạy (UNAVAILABLE_SETUP, không tính behavioral RED). Khởi động Docker Desktop đã cài, chỉ harness Testcontainers do suite sở hữu; baseline npm test chạy lại exit 1, 257/258, duy nhất SWG-002. Không dùng .env/Neon/shared-dev, không cài dependency. Route test ban đầu chưa có: lệnh baseline exit 1 (missing file, không tính RED); sau viết assertions và no-op seam có 5 RED `Missing expected rejection` / 4 GREEN, exit 1; hiện thực checker rồi 9/9 GREEN, exit 0. Không sửa oracle cho khớp code. Case hoãn là route/auth/business admin thật (BE-02 trở đi), COMPLETE=true trên app thật (BE-10), không phải test checker còn thiếu.
  - VALIDATION cuối: `npx.cmd --no-install tsx --test tests/backend-swagger.test.ts` exit 0 (5/5); `npx.cmd --no-install tsx --test tests/admin-route-delivery.test.ts` exit 0 (9/9); `npm.cmd run typecheck`, `lint` (21 warning baseline, 0 error), `boundaries:check`, `docs:check` (92 effective Markdown/budget 32, excess 60), `task:check -- --task ADMIN-BE-01 --validate`, `git diff --check`: exit 0. `npm.cmd test` exit 0, 267/267, 0 fail/cancel/skip/TODO. Reviewer độc lập không có defect; chạy lại hai file test 14/14 PASS, exit 0. `task:check -- --task ADMIN-BE-01 --baseline scope/ADMIN-BE-01/baseline-20261028.json` exit 0, đúng 3 path task-local. Default HEAD scope exit 1 vì 14 path dirty có sẵn: CLAUDE.md, contracts/README.md, contracts/frozen/admin-contract-v1.json, contracts/generated/public.ts, contracts/openapi/public.json, contracts/runtime.ts, contracts/schemas/admin.json, scripts/contracts.mjs, tasks/ADMIN-CONTRACT-01.md, tasks/ADMIN-DB-01.md, tasks/ADMIN-DB-APPLY-01.md, tasks/ADMIN-PLAN-01.md, tests/governance/api-contracts.test.mjs, tests/governance/control-script-contract.test.mjs; không xử lý chúng trong BE-01.
  - FILES / SCOPE / LIMITS: chỉ tests/backend-swagger.test.ts, tests/admin-route-delivery.test.ts và task này; supporting_changes rỗng, không protected/contract/out-of-scope mutation. Đối chiếu immutable original-hashes.json ngoài repo: mọi pre-existing/protected hash giữ nguyên, gồm manifest SHA `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`, server/swagger.ts và fastify-app.ts. Branch/HEAD giữ nguyên; không revert/stage/commit/push. Logs và evidence ở OS TEMP `recut-admin-be-01-20261028/`. Không có blocker implementation; cổng phụ thuộc BE chưa đạt trước khi chủ repo chấp nhận kèm commit.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01; docs/** được bảo vệ và marker conflict current-state có từ trước giữ nguyên. Sự kiện cần ghi: Swagger operation inventory 36 (21 implemented / 5 contractOnly / 10 adminPlanned); schema admin $ref đã được kiểm chứng qua served bundle; tests/admin-route-delivery.test.ts đã có checker và ca âm, DELIVERED rỗng / COMPLETE=false, runtime admin routes chưa giao. Follow-up nhỏ nhất: chủ repo chấp nhận ADMIN-BE-01 kèm commit theo gate, rồi mới task phụ thuộc; không tự triển khai task sau hoặc tạo GOV.
- 2026-10-28: chủ repo ra lệnh tường minh `bắt đầu ADMIN-BE-01`; bắt đầu trên `feat/admin-p0`, HEAD `bd5a9fe62ee1707e41c1769ce72eaae13c547bad`. Dependency gate đã đối chiếu trước ghi: manifest FROZEN `admin-contract-v1-r1`, semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`, SHA-256 `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`. Dirty baseline gồm 14 path có sẵn (CONTRACT-01, ADMIN-PLAN-01/DB-01/DB-APPLY-01, CLAUDE.md); đã lưu hash immutable và snapshot `scope/ADMIN-BE-01/baseline-20261028.json` trong OS TEMP Windows ổn định, không sửa/stage/commit/push các path đó. Chỉ ba allowed paths của task; test mới thuộc BE root suite, không thêm module/route/server/helper ngoài scope. DELIVERED ban đầu rỗng, COMPLETE=false; task giữ ACTIVE chờ acceptance kèm commit sau khi bàn giao, không tự ghi ACCEPTED/DONE.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: thêm `tests/admin-route-delivery.test.ts` (DELIVERED/COMPLETE, ADM-T86–T88) để route admin trở thành bắt buộc theo từng lần giao; chạy ngay sau CONTRACT-01, trước DB-01.
