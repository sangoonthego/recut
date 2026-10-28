---
task_id: ADMIN-BE-05
task_type: BE
owner: BE
feature: Admin user write operations - status change and role change with safety rules
status: ACTIVE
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
| ADM-T90 | Hai PATCH từ chối non-admin 403 trước body/handler | `tests/admin-route-delivery.test.ts` |

Nguồn pin: ADMIN-PLAN-01 D1/D7/D8/D11–13 và bảy bước ghi; OpenAPI + admin-contract-v1-r1 FROZEN, semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`, SHA-256 manifest `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`. Owner đã xác nhận auth/security trong prompt 2026-10-28, chỉ hai PATCH (không CLI/authentication changes).

Given actor/target độc lập (role/status có NULL), port fake hoặc fixture PostgreSQL riêng do Testcontainers sở hữu; When PATCH hợp lệ hoặc lỗi, hoặc hai actor khóa/hạ quyền nhau; Then đúng thứ tự 422 trước transaction, lock→actor mới→target FOR UPDATE→404/self/unchanged/last-admin→update+audit. DB effects: thành công chỉ role/status/updated_at và đúng1 audit; mọi thất bại giữ user và audit nguyên. Audit before/after chỉ1 field hiệu lực, không NULL. T59 fake đếm0 bảo vệ nhánh phòng thủ không đạt tự nhiên. SQL kiểm isolation read committed; concurrency mỗi dạng20 lần, hai PID khác nhau và pg_locks waiter granted=false trước khi nhả holder; không sleep/time inference. Sau commit mới gọi reader để dựng AdminUserRow. N/A: CLI/bootstrap, statistics, FE/E2E, live identities/provider, schema/index/migration.

Technical input validation: reason chứa U+0000 không biểu diễn được trong PostgreSQL text nên trả422 trước writer/transaction (không strip/repair, không mã lỗi/schema mới). Review đã xác nhận validator nhận NUL; RED HTTP fake200 và owned SQL500 thay422 trước sửa. Reason hợp lệ khác giữ nguyên theo frozen minLength/maxLength.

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

- ACCEPTED 2026-10-28 0fccd5d — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-05 theo commit `0fccd5d` (`feat(admin): add PATCH status and role for admin users`), trong vùng auth/security đã được xác nhận trước khi chạy và chỉ cho hai route PATCH. Đã đối chiếu báo cáo cuối với repo và mã: so với `HEAD` `136d0a4` đúng 13 path task-local, guard BE-02, lock và audit BE-03, read-model BE-04, `http.ts`, `shared/`, `contracts/` và `database/` không đổi; thứ tự lock → đọc lại actor bằng câu lệnh mới → khóa đích `FOR UPDATE` → 404 → tự thao tác → không đổi → last-admin → cập nhật cộng đúng một dòng audit; NULL hiệu lực (marketer/active) trong so sánh và audit `before`; `read committed` được khẳng định; đã chạy lại `npm test` 307/307, `db:test` 91/91, ba lần lặp thêm test cạnh tranh (7/7 mỗi lần, mỗi lần 40 vòng hai connection thật với `pg_locks`), `admin-users-write` cộng ratchet 17/17, các suite admin cũ 56/56, `typecheck`, `lint`, `boundaries:check`, `docs:check`, `contracts:validate`, `contracts:check`, `git diff --check` (exit 0). Đạt cổng phụ thuộc theo [ADMIN-PLAN-01](ADMIN-PLAN-01.md#dependency-gate); file task giữ `ACTIVE`, không đổi `DONE`. Còn việc: log route ghi hiện không có stack khi 500 (bộ ghi log bị cắt có chủ đích để không lộ reason/danh tính), xem lại sau nếu cần; chứng minh với danh tính và JWT thật thuộc ADMIN-INT-01.
- 2026-10-28 — TASK ADMIN-BE-05 / TYPE BE / STATUS ACTIVE: implementation + validation VERIFIED, chờ chủ repo chấp nhận kèm commit; không tự ghi ACCEPTED/DONE. SUMMARY: hai PATCH status/role đã giao trong guard extension, composition cung cấp ChangeUserStatus/ChangeUserRole, PostgresAdminUserWriter và audit/read-model hiện có. Không thay authentication, CLI, schema, migration/index hay contract; không stage/commit/push, nhánh feat/admin-p0 HEAD136d0a4 giữ nguyên.
  - AUTH/SECURITY: execute vào port.withGovernanceLock đầu tiên, adapter gọi helper BE-03 trên root database. Tx branded AdminGovernanceTx chỉ được cấp sau shared lock 0x524543555441444d. executeInTransaction là thao tác thật có thể compose trong tx ĐÃ giữ governance lock, không có test hook. NEW SELECT đọc actor sau lock (missing/disabled401, domain.isActiveAdmin false403) → target FOR UPDATE → absent404 → self409 → effective unchanged409 → countOtherActiveAdmins theo D11 + prospective target còn>=1 → update role/status/updated_at + đúng1 audit trên cùng tx. Sau commit mới reader.get và map AdminUserRow. Fake timeline và logger SQL thật bảo vệ thứ tự; helper transaction SHOW transaction_isolation='read committed' (cả control và mỗi holder trong race) bảo vệ snapshot mới sau chờ lock. Không sửa helper/guard BE-02/03.
  - NULL / AUDIT: role NULL=marketer, status NULL=active cho unchanged và audit before; after là giá trị hợp lệ mới. before/after đúng1 trường đổi, không null; actor_kind=user, actor/target/requestId từ server context, timestamp hiện tại. SQL test GET audit-log vẫn200/DTO hợp lệ sau NULL writes. Port audit append cùng tx; T56 append thật rồi throw làm rollback cả update lẫn audit insert, cho cả role và status. T64 mọi nhánh lỗi HTTP401/403/404/409/422 và actor recheck không thay users/audit; T59 fake count0 không update/append.
  - TEST CONTRACT / BASELINE: frozen admin-contract-v1-r1 và pin ở Test Contract. Pre-source ratchet12/12, Node302/302, DB84/84 exit0. TDD RED HTTP/usecase/ratchet6 failures +11 controls exit1 vì missing routes/usecases/404; SQL6 failures +1 READ COMMITTED control exit1 vì missing writer/404, owned containers/migrations hợp lệ, không import/Docker error. GREEN focused HTTP/usecase5/5 +ratchet12/12, SQL7/7 exit0. Race final mỗi dạng T46/T52 có20/20 vòng, hai PoolClient/PID riêng và pg_locks holder granted=true/waiter granted=false/cùng key được quan sát trước release; không sleep/timing inference. Sau commit đúng1 admin hoạt động, loser401/403 trước target lock, đúng1 audit mỗi round và target của loser giữ nguyên. Không gọi20 vòng là bằng chứng live-provider/JWT/production readiness.
  - REVIEW / REPAIR: reviewer read-only không thấy bypass guard/lock/non-atomic audit. Finding NUL reason đã tái hiện HTTP fake200 và real SQL500 thay422 (exit1), sửa technical validation trước execute, giữ nguyên reason/schema/errorcode; focused final GREEN. Initial typecheck exit1 do null inject payload type, sửa JSON serialization fixture; focused lint exit1 do unused type import đã bỏ. Boundaries exit1 do application import outer shared/errors: đổi sang pure domain AdminUserChangeError, HTTP map existing AppError; direct-usecase assertions đổi đúng lớp domain, giữ nguyên status/code/order/no-audit và tất cả HTTP oracles. Boundaries cuối exit0, không yếu checker/test. Reviewer đọc lại hai sửa: PASS, không còn actionable findings.
  - CASE COVERAGE: T43/T44 real HTTP + PostgresFoundationRepository chứng minh request kế tiếp disabled401/unlocked200; T45/T47/T48/T53/T54/T55 fake + HTTP/SQL lỗi giữ trạng thái; T50/T51/T57 role/audit/NULL admin; T46/T52/T58 deterministic SQL race20/dạng; T56 rollback cả hai bảng; T59 defensive fake; T64 exactly1 audit success,0 failure; T86/T90 hai PATCH DELIVERED,401/403 trước handler (dịch vụ giả ném nếu bị gọi). Không hoãn case task-local. Live danh tính/JWT đầy đủ thuộc ADMIN-INT-01; CLI BE-06, FE/E2E ngoài scope.
  - FILES CHANGED (13 task-local): server/src/modules/admin/domain/user-change-error.ts; server/src/modules/admin/application/ports/user-writer.ts; server/src/modules/admin/application/use-cases/change-user.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-user-writer.ts; server/src/modules/admin/adapters/inbound/http/users-write-routes.ts; server/src/modules/admin/adapters/inbound/http/services.ts; server/src/modules/admin/index.ts; server/src/fastify-app.ts; server/src/app/composition/backend.ts; tests/admin-users-write.test.ts; tests/database/admin-users-write.test.ts; tests/admin-route-delivery.test.ts; tasks/ADMIN-BE-05.md. Pre-existing CLAUDE.md giữ nguyên SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7. supporting_changes=[]; BE-02 guard/domain, BE-03 lock/audit và BE-04 read-model không đổi.
  - ALLOWED PATH VIOLATIONS: NONE (original-baseline comparison). PROTECTED PATH MODIFICATIONS: NONE task-local. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. VALIDATION cuối: HTTP5/5, ratchet12/12, SQL7/7, npm test307/307, db:test91/91, typecheck, lint0 errors/21 pre-existing warnings, contracts:validate/check, boundaries:check, docs:check, task:check --validate, task:check --baseline, git diff --check exit0. Full gates sau patch cuối: logs `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-05-20261028/post-review-final-node.log` và `post-review-final-db.log`. Không skip/cancel. Default task:check exit1 chỉ CLAUDE.md dirty gốc; baseline mode PASS không phải bypass. Scope snapshot gốc stable OS TEMP `scope/ADMIN-BE-05/start-20261028.json`, SHA-256 7a7f53907a133c4a1b9bb8fbd8d50c8c151587190a54edbe322feb2ef20ae6bb giữ nguyên, đã đọc lại qua nhiều lượt. Final hash inventory riêng ở `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-05-20261028/final-hash-audit.json` sau task summary.
  - BLOCKERS: không có task-local blocker. Lỗi nền riêng: current-state merge markers từ HEAD (đọc lại, không sửa docs bảo vệ); lint21 warnings (runner hiện có quét lịch sử .agent-runs), MockTimers ExperimentalWarning, Git LF→CRLF warnings. FOLLOW-UP TASKS: chủ repo review/commit/chấp nhận ADMIN-BE-05; không tự bắt đầu BE-06 hay INT. CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01; sự kiện cần ghi: hai PATCH đã giao, thao tác ghi quản trị tuần tự hóa bằng lock chung, actor đọc lại trong READ COMMITTED, audit nguyên tử, DELIVERED cập nhật6 operation (me/audit/users/detail/status/role). Không schema/contract change. Đường nối đầy đủ với danh tính thật chưa chứng minh, thuộc ADMIN-INT-01.
- 2026-10-28: ACTIVE theo lệnh “bắt đầu ADMIN-BE-05” và xác nhận auth/security tường minh của chủ repo cho hai PATCH. Đối chiếu dependencies: CONTRACT FROZEN đúng pin; BE-03 ACCEPTED e6add38, BE-04 ACCEPTED 9f40578 (owner đã chấp nhận ngoại lệ scope evidence), DB-01 ACCEPTED 6ec2eef. Nhánh feat/admin-p0, HEAD136d0a4. Dirty gốc duy nhất CLAUDE.md SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7, giữ nguyên. Snapshot trước sửa `scope/ADMIN-BE-05/start-20261028.json`, TEMP/TMP đặt tường minh `C:/Users/ACER/AppData/Local/Temp`, đã đọc lại --baseline PASS0 deltas exit0. Docker Desktop28.4.0. Logs trong OS TEMP `recut-admin-be-05-20261028`; không source copy/.env/shared-dev.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`.
