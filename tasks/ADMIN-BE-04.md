---
task_id: ADMIN-BE-04
task_type: BE
owner: BE
feature: Admin users read model - list and detail
status: ACTIVE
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
| ADM-T90 | Hai route users từ chối non-admin 403 trước handler | `tests/admin-route-delivery.test.ts` |
| ADM-T92 | Bốn sort frozen, mặc định createdAt_desc, id phụ ASC, lastActivityAt NULL cuối; sort lạ 422 | HTTP và SQL trong hai file admin-users-read |

Nguồn pin: OpenAPI và admin-contract-v1-r1 FROZEN, semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`, SHA-256 manifest `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`. Frozen userSort thay phần tóm tắt sort cũ trong Scope theo lệnh chủ repo. T92 mới do chủ repo yêu cầu; PLAN chưa liệt kê, chuyển đồng bộ sau.

Given fixture user/project/job/AI riêng trong Testcontainers; When list/detail qua reader thật hoặc HTTP với reader giả; Then đúng DTO, filter effective NULL, literal search, sort/pagination/total và aggregate độc lập. DB effects: chỉ SELECT của read-model, không thay dữ liệu. T41 bổ sung SQL filter role/status với NULL và pageSize=100; HTTP 101 phải 422. T69 bao gồm backslash. T78 chống nhân bản số đếm do join nhiều bảng và chứng minh một SELECT cho cả page/total/aggregates bằng Drizzle logger. N/A: mutation, concurrency, recovery, AI provider, FE.

Quyết định được prompt cho phép: q rỗng không lọc, tối đa 256 UTF-16 code units (422 nếu vượt, không trim để giữ literal); email_asc dùng lower(email) theo collation DB rồi id ASC; mọi sort có id ASC phụ; jobs.failed chỉ FAILED_FINAL, aiRuns.failed chỉ failed; projectsByStatus NULL → UNKNOWN. NUL không biểu diễn được trong PostgreSQL text nên q có NUL trả 422 trước SQL, không strip/repair. Không log giá trị q/email/tên.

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

- ACCEPTED 2026-10-28 9f40578 — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-04 theo commit `9f40578` (`feat(admin): add GET /api/v1/admin/users and /users/{userId} read model`). Báo cáo cuối ghi `STATUS PARTIAL` chỉ vì không chạy lại được `task:check --baseline` do snapshot gốc đã mất khỏi thư mục tạm; không có tiêu chí chấp nhận nào bị bỏ. Phần bằng chứng phạm vi được thay bằng đối chiếu git: so với `HEAD` `e6add38` đúng 13 path task-local, guard BE-02, audit và lock BE-03, `http.ts`, `shared/`, `contracts/`, `database/` và `package*.json` không đổi, index không có thay đổi được stage; `CLAUDE.md` và `ADMIN-BE-03.md` giữ nguyên. Đã chạy lại `npm test` 302/302, `db:test` 84/84, `admin-users-read` cộng ratchet 20/20, các suite admin cũ 48/48, `typecheck`, `lint`, `boundaries:check`, `docs:check`, `contracts:validate`, `contracts:check`, `git diff --check` (exit 0) và tự tính lại oracle của ADM-T92 và T78 bằng tay (đúng). Chủ repo chấp nhận ngoại lệ này theo cổng phụ thuộc của [ADMIN-PLAN-01](ADMIN-PLAN-01.md#dependency-gate); file task giữ `ACTIVE`, không đổi `DONE`. Còn việc: đồng bộ ADM-T92 vào ADMIN-PLAN-01; đường nối HTTP tới DB thật thuộc ADMIN-INT-01.
- 2026-10-28 — final report: TASK ADMIN-BE-04 / TYPE BE / STATUS PARTIAL ở mức bằng chứng scope (runtime/tests đã đạt; original-baseline replay UNAVAILABLE). File task giữ ACTIVE, không tự ghi ACCEPTED/DONE; không stage/commit/push, không đổi nhánh HEAD e6add38.
  - SUMMARY: VERIFIED hai GET users, metadata read-model, strict validation, đủ bốn sort, effective NULL filters, aggregate không N+1, guarded delivery và DTO schema validation. Reviewer sau fix NUL: PASS, không còn actionable finding.
  - FILES CHANGED (13 task-local): server/src/modules/admin/domain/user-read-model.ts; server/src/modules/admin/application/ports/user-reader.ts; server/src/modules/admin/application/use-cases/read-users.ts; server/src/modules/admin/adapters/inbound/http/users-routes.ts; server/src/modules/admin/adapters/inbound/http/services.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-user-reader.ts; server/src/modules/admin/index.ts; server/src/fastify-app.ts; server/src/app/composition/backend.ts; tests/admin-users-read.test.ts; tests/database/admin-users-read.test.ts; tests/admin-route-delivery.test.ts; tasks/ADMIN-BE-04.md. Pre-existing CLAUDE.md và tasks/ADMIN-BE-03.md giữ nguyên hash; supporting_changes=[]; guard/audit/helper lock giữ nguyên.
  - ALLOWED PATH VIOLATIONS: NONE cho task-local deltas theo HEAD + original dirty inventory/hash audit; không nhận scope checker PASS. PROTECTED PATH MODIFICATIONS: NONE task-local. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. Không schema/migration/index/dependency/.env/shared-dev/live-provider changes.
  - VALIDATION sau sửa cuối: HTTP/ratchet20/20 (8 users +12 delivery), SQL6/6, focused auth/architecture/admin/audit regression68/68 (trước bổ sung NUL; full suites sau NUL bao phủ lại), npm test302/302, db:test84/84, typecheck, lint0 errors/21 pre-existing warnings, contracts:validate và contracts:check, boundaries:check, docs:check, task:check --validate, git diff --check đều exit0. Không skip/cancel required cases. Các lệnh Validation riêng HTTP8/8, ratchet12/12 exit0; SQL6/6 exit0. Full logs cuối ở OS TEMP ổn định `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-04-20261028/node-final.log` và `db-final.log`.
  - CHECKS KHÔNG PASS: task:check --baseline exit1 (snapshot gốc ENOENT); task:check mặc định exit1 do hai dirty path gốc. Audit cuối mới `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-04-20261028/final-current-hash-audit.json` được tạo sau task summary, chỉ chứng minh current hashes/13 allowed deltas/2 preserved dirty hashes, không phải original baseline. Lỗi nền tách riêng: marker merge current-state có sẵn HEAD; lint21 warnings (bao gồm lịch sử .agent-runs do npm lint runner hiện có), MockTimers ExperimentalWarning và Git LF→CRLF warnings. Không sửa các vùng bảo vệ để làm checker xanh.
  - BLOCKERS / FOLLOW-UP: không còn runtime/test blocker; không chứng minh lại được original-baseline scope. Chủ repo cần rà 13 deltas + original dirty hashes/current audit khi quyết định chấp nhận kèm commit; task không tự nhận acceptance. ADMIN-GOV-CLOSE-01 đồng bộ ADM-T92 mới vào PLAN và snapshot. CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01; sự kiện cần ghi: hai route users đã giao, users read-model và aggregate, DELIVERED hiện4 operation (me/audit/users/detail), T92 mới cần đồng bộ PLAN; không thay schema/contract. Marker current-state cần scope GOV riêng như PLAN đã nêu.
- 2026-10-28 — implementation và focused verification: hai GET users gắn qua `routes` extension trong scope guard BE-02; composition cung cấp AdminUsersService/PostgresAdminUserReader; AdminFeatureServices gom optional readers trong module, không nối thêm intersection ad hoc. Không sửa guard, audit hay governance-lock của BE-02/03. DELIVERED thêm hai operation users, COMPLETE=false. Read-model theo domain/application ports/use-cases/inbound/outbound; list có một SQL statement (project_counts/activity/filtered CTE + count và page trong cùng statement snapshot), detail dùng các aggregate độc lập tránh project×job×AI fanout. Chỉ chọn metadata, parameterized ILIKE với pattern và ESCAPE binding; activity toàn bộ owner trước LIMIT/OFFSET; mọi sort có id ASC phụ. Route-local childLoggerFactory loại q/email/tên khỏi request/error/SQL diagnostic logs; send kiểm tra schema DTO.
  - TEST CONTRACT / BASELINE: trước source, ratchet 12/12, npm test 294/294, db:test 78/78, exit 0, không skip. HTTP/ratchet RED 7 fail /12 control pass exit 1 vì route chưa có/404; SQL fixture lần đầu lỗi 42P08 UUID/text binding (setup, không tính behavioral RED), sửa cast fixture giữ oracle rồi SQL 5/5 RED exit 1 vì thiếu read-model, container/migration hợp lệ. GREEN đầu HTTP/ratchet20/20, SQL5/5. T69 bắt lỗi ESCAPE bị JavaScript template cook thành chuỗi rỗng; sửa dùng parameter ESCAPE, giữ nguyên assertion literal. Typecheck đầu exit1 vì Fastify runtime có logSerializers nhưng RouteShorthandOptions không khai báo; chuyển typed childLoggerFactory, typecheck exit0.
  - REVIEW: reviewer read-only phát hiện q NUL dẫn PostgreSQL22021/500. Tái hiện RED: HTTP200 thay422, SQL đã gửi1 query thay0; bổ sung validation không strip input, focused HTTP/ratchet20/20 và SQL6/6 exit0. Reviewer đọc lại xác nhận finding đóng, không còn actionable finding. T40/41/42/69/78/86/90/92 có coverage; T41 HTTP101→422 và SQL hiệu lực NULL/AND/bound100/reject101 trước query; T92 HTTP enum/default/pass-through/invalid422, SQL đủ bốn thứ tự với ties, NULL cuối, nhiều page và total page rỗng. T78 logger chứng minh đúng1 statement cho pageSize1 và100 (fixture8 users), projectCount/lastActivityAt đúng, detail4 jobs/4 AI/3 projects không fanout. Không hoãn case task-local; HTTP→DB acceptance liên danh tính đầy đủ thuộc ADMIN-INT-01; FE/E2E ngoài scope.
  - SCOPE EVIDENCE LIMIT: snapshot gốc `scope/ADMIN-BE-04/start-20261028.json` đã tạo trước thay đổi nhưng không còn truy cập khi sandbox TEMP thay phiên. `task:check --baseline` exit1 ENOENT; read-only lookup exact snapshot trong sandbox/local TEMP không tìm thấy. Không tái tạo/ghi đè snapshot hay tự nhận original-baseline PASS. `task:check` mặc định exit1 chỉ nêu CLAUDE.md và tasks/ADMIN-BE-03.md dirty gốc. Audit mới (CURRENT_HASH_AUDIT_NOT_ORIGINAL_BASELINE) tại `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-04-20261028/current-hash-audit-1793187606099.json`, SHA-256 bfb50e7bfad243e61a271d29e4edfc45bdd5ce401314008d976624f3a6116557: HEAD e6add38, 13 task-local paths đúng allowed_paths, hai hash dirty gốc khớp. Audit này chụp trước NUL fix cuối, không thay original baseline; final audit riêng phải phản ánh bytes cuối.
- 2026-10-28: chủ repo ra lệnh tường minh “bắt đầu ADMIN-BE-04”; ACTIVE, giữ nhánh feat/admin-p0 HEAD e6add38. BE-02 ACCEPTED 5ff18d7 và BE-03 ACCEPTED e6add38 đã đối chiếu. Snapshot trước sửa `scope/ADMIN-BE-04/start-20261028.json` trong OS TEMP. Dirty gốc giữ nguyên: CLAUDE.md SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7; tasks/ADMIN-BE-03.md SHA-256 1f71714eead3f1d48423dc751bbc65745a0a77d19e20dfac1947ac2b0ae76145. Docker sandbox bị denied, local authorized diagnostic xác nhận Docker Desktop 28.4.0; không dùng .env/shared-dev.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: ghi route giao vào `DELIVERED`.
