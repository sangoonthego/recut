---
task_id: ADMIN-BE-03
task_type: BE
owner: BE
feature: Admin governance core - audit repository, advisory lock helper and GET /admin/audit-log
status: ACTIVE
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

- ACCEPTED 2026-10-28 e6add38 — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-03 theo commit `e6add38` (`feat(admin): add GET /api/v1/admin/audit-log, audit repository and governance lock`). Đã đối chiếu báo cáo cuối với repo và mã (khóa advisory duy nhất `0x524543555441444d` lấy trước khóa dòng user, append chỉ dùng transaction của người gọi, truy vấn tham số hóa, ratchet siết thêm 403 T90/T91) và chạy lại `npm test` 294/294, `db:test` 78/78, `admin-audit` 6/6, `admin-route-delivery` 12/12, `auth` cộng `backend-architecture` cộng `admin-auth` 42/42, `typecheck`, `lint`, `boundaries:check`, `docs:check`, `git diff --check` (exit 0). Đạt cổng phụ thuộc theo [ADMIN-PLAN-01](ADMIN-PLAN-01.md#dependency-gate); file task giữ `ACTIVE`, không đổi `DONE`. Đường nối đầy đủ HTTP tới DB thật còn thuộc ADMIN-INT-01.
- 2026-10-28 — implementation/verification hoàn tất, task giữ ACTIVE chờ chủ repo chấp nhận kèm commit, không tự acceptance/DONE. Giao GET /api/v1/admin/audit-log qua routes extension trong scope đã guard của BE-02; wiring chỉ khi audit service có mặt, canonical composition cung cấp reader. Guard routes.ts, identity domain/service, root http/auth và các test auth/architecture/admin-auth gốc giữ nguyên byte. DELIVERED hiện có GET /api/v1/me và GET /api/v1/admin/audit-log, COMPLETE=false. Port AdminAuditRepository<Tx>, Postgres adapter append chỉ dùng tx caller (không tự mở/commit); list lọc actor/target/action/time, count+rows trong read-only repeatable-read snapshot, created_at DESC rồi id DESC, parameterized SQL. DTO before/after truyền nguyên, send(AdminAuditLogPage) chặn malformed data bằng safe500; system actorId=null và createdAt ISO UTC Z.
  - LOCK / D12: duy nhất ADMIN_GOVERNANCE_LOCK=0x524543555441444dn (decimal 5928218518267970637, ASCII RECUTADM), khai báo một chỗ trong governance-lock.ts, reserved cho quản trị user; audit grep server/src trước task không có advisory lock khác (không khẳng định về process ngoài repo). Helper chỉ nhận root database, từ chối PgTransaction đã mở; mở transaction rồi await pg_advisory_xact_lock trước khi trao branded AdminGovernanceTx cho callback. T68 dùng hai PoolClient pinned/PID khác nhau và observer thứ ba đọc pg_locks: holder granted=true, waiter granted=false, cùng hi/lo/objsubid=1 của key; callback sau chưa vào đến khi release transaction trước. Không sleep/so elapsed time làm bằng chứng. Không triển khai user row writes/actor recheck/role/status/CLI ở task này; các writer sau phải dùng helper này trước user row locks.
  - TEST CONTRACT / BASELINE: nguồn PLAN D12/API/route-delivery + frozen DTO. Baseline ratchet9/9, Node285/285, DB73/73 exit0; static/metadata/diff baseline exit0. TDD pre-source HTTP/ratchet 7 RED /10 control GREEN exit1 (404 thiếu route, T91 Missing expected rejection), SQL3 RED exit1 vì thiếu adapter/helper với container/schema hợp lệ, không Docker/import failure. Sau source HTTP/ratchet17/17 và SQL4/4 GREEN. T67 thấy row trong caller tx, chưa visible ngoài tx, rollback row mất; commit control tồn tại. T62 SQL thật kiểm từng filter và AND combination, [from,to), tied timestamp id-desc, nhiều page/empty-page total đúng và capture query bindings, không chỉ mock repository. T77 có cả HTTP system fixture và SQL row system actorId=null.
  - REVIEW / precision fix: reviewer không có defect khác về lock/append/guard/parameterization, chỉ ra fractional bounds >6 digits bị PG cast round-nearest. Đã tái hiện trên owned PG precision6: expected row .000001 nhưng nhận row .000000, SQL4 pass/1 RED, exit1. Fix adapter-only ceil cả lower inclusive và upper exclusive lên microsecond grid (tập timestamp lưu trong DB), giữ đúng membership [from,to), không giới hạn precision input hoặc sửa dữ liệu. Test cover submicro interval, carry qua ngày và extra trailing zeros; SQL5/5 và HTTP6/6 GREEN. Một lượt typecheck exit1 do fixture ProductProfile cast, đã sửa cast qua unknown, không thay assertion/oracle. Không sửa protected files hoặc guard để che lỗi.
  - DECISIONS cho case chưa rõ: from>=to →422; unknown/repeated/non-string query params, invalid/non-UTC/calendar-rollover dates, noncanonical decimal/unsafe integer hoặc offset không an toàn →422 generic VALIDATION_ERROR không chứa input/reason. Defaults page1/pageSize20, max100; actorId/targetUserId UUID; action đúng enum. UTC fractional input được giữ qua parser/usecase và quy đổi bound tương đương chỉ tại PG adapter. Empty page vẫn trả total matching filter, không repair before/after hoặc fallback metadata.
  - RATCHET T90/T91: checker giữ toàn bộ401/existence/T86–T88, thêm authenticated non-admin403 FORBIDDEN/details{} cho mandatory admin paths; /me không bị ép403. Real app dùng DevIdentityVerifier + fake user repository trả marketer/active qua hook auth thật; audit service giả throw nếu bị gọi nên pass403 chứng minh service không chạy. Ca âm fake200/404/500/wrongcode/nonemptydetails đều bị checker từ chối. Không dùng Map/no-role để giả lập người dùng chưa thực sự authenticated.
  - VALIDATION cuối: npx.cmd --no-install tsx --test tests/admin-audit.test.ts exit0 (6/6); tests/database/admin-audit-repository.test.ts exit0 (5/5); tests/admin-route-delivery.test.ts exit0 (12/12). npm.cmd test exit0 (294/294), npm.cmd run db:test bổ sung exit0 (78/78), auth.test.ts/backend-architecture.test.ts/admin-auth.test.ts regression exit0 (42/42), tất cả0 fail/cancel/skip/TODO. typecheck, lint (21 warning baseline/0 error), boundaries:check, docs:check (92 Markdown/budget32, excess60), task:check -- --task ADMIN-BE-03 --validate, git diff --check exit0. Original --baseline scope/ADMIN-BE-03/baseline-20261028.json exit0 đúng12paths; default task:check exit1 chỉ CLAUDE.md pre-existing hash giữ nguyên. Reviewer focused HTTP/ratchet17/17 exit0 trước precision fix; finding đã giải quyết bằng RED→GREEN, không giả independent DB rerun.
  - FILES / LIMITS: 12 task-local paths (port/usecase/lock/adapter/audit-route/index, fastify-app, backend composition, hai test mới/ratchet/task), supporting_changes rỗng, không protected/contract/out-of-scope mutation. Snapshot/original hashes/logs ở OS TEMP recut-admin-be-03-20261028/; giữ branch/HEAD 56adff2 và CLAUDE.md. Không schema/migration/guard/auth policy change, không log token/email/reason, không .env value/Neon/shared DB/dependency/stage/commit/push; test DB chỉ URI Testcontainers và process DATABASE_URL bị gỡ. Không còn blocker implementation. Case hoãn: user role/status writes, CLI, actor recheck trong write transaction và integration/live DB identity thuộc các task sau, không được coi đã chứng minh ở reader này.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01. Sự kiện cần ghi: GET /admin/audit-log đã giao; audit repository + caller transaction append; shared governance advisory helper/key và pg_locks proof; SQL filter/order/pagination + precision-bound fix; ratchet siết403, DELIVERED có audit-log và /me, COMPLETE=false. Marker conflict current-state là lỗi nền giữ nguyên. Follow-up nhỏ nhất: chủ repo chấp nhận ADMIN-BE-03 kèm commit trước task phụ thuộc, không tự tạo GOV/triển khai writer hay CLI.
- 2026-10-28: chủ repo bắt đầu ADMIN-BE-03; ACTIVE trên feat/admin-p0, HEAD 56adff2dae0ff4b717440231cf23c4be3ab665fa. Đã xác minh FROZEN admin-contract-v1-r1/digest 1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d/SHA 141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb; DB-01 ACCEPTED 6ec2eef, migration SHA 339c36d677ff7f0f4ed92bec3e034b24b0a13c7a7034413ca65c14be17732815; BE-02 ACCEPTED 5ff18d7. Original hash/scope snapshot scope/ADMIN-BE-03/baseline-20261028.json ở OS TEMP recut-admin-be-03-20261028/ trước sửa, bảo toàn CLAUDE.md. Audit không có advisory lock trong server/src trước task. Test Contract lấy từ PLAN/frozen DTO; T62 kiểm HTTP fake reader và SQL Testcontainers thật, T67 rollback caller, T68 hai pinned connection + pg_locks granted/waiting, không sleep/time evidence. Guard BE-02 giữ nguyên, route audit mount qua routes extension. Chọn 422 cho from>=to và input truy vấn không hợp lệ/không biểu diễn được an toàn; không sửa dữ liệu audit không hợp DTO. Không role/status write/CLI, không .env/Neon/shared DB, không stage/commit/push/acceptance/DONE.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`.
- 2026-10-28, theo yêu cầu của chủ repo sau khi chấp nhận ADMIN-BE-02: thêm ADM-T90 và T91 (siết ratchet giao route: route admin đã giao phải trả 403 cho người dùng không phải admin; BE-03 sở hữu thay đổi checker). Lý do: ratchet cũ chỉ kiểm tra route tồn tại và 401 không token, nên một route admin đăng ký ngoài khung guard vẫn qua.
