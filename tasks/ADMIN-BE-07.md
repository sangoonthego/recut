---
task_id: ADMIN-BE-07
task_type: BE
owner: BE
feature: Admin statistics part 1 - user and project statistic queries and the timeseries endpoint
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-BE-07.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - tests/admin-stats-core.test.ts
  - tests/database/admin-stats-core.test.ts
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
# ADMIN-BE-07 — Thống kê: truy vấn user, project và endpoint timeseries

## Objective

Triển khai các truy vấn thống kê user và project (S-USR, S-PRJ) và endpoint hoàn chỉnh `GET /api/v1/admin/stats/timeseries` (S-TS-01) với kỳ `[from, to)`, múi UTC+7 và đồng hồ tiêm được để test cố định. `GET /api/v1/admin/stats/overview` **chưa** được mở ở task này: nó chỉ được đăng ký ở [ADMIN-BE-09](ADMIN-BE-09.md) khi cả bốn nhóm (`users`, `projects`, `jobs`, `aiRuns`) đều tính từ dữ liệu thật, để không có response đúng schema nhưng sai nghĩa (jobs/AI rỗng khi DB đã có dữ liệu).

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-02](ADMIN-BE-02.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-07". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.

## Scope

- Giao route: đăng ký `GET /api/v1/admin/stats/timeseries` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Use case/truy vấn `UserStats` và `ProjectStats` (tầng application/outbound), được ADMIN-BE-09 tái sử dụng khi lắp ráp overview; không đăng ký route overview và không để khung rỗng; `range` = `24h|7d|30d` và `metric` sai → 422 ở timeseries.
- `users`: total, newInRange, disabled (`status = disabled`), byRole (NULL → `marketer`), activeInRange (S-USR-05).
- `projects`: total, newInRange, byStatus (NULL → `UNKNOWN`); ghi chú: `SCRIPT_CONFIRMED` và sau đó luôn 0 vì chưa có code ghi.
- Timeseries: `users_created`, `projects_created`, `jobs_created` theo ngày `created_at`; `jobs_failed` theo ngày `completed_at` của job `FAILED_FINAL` (bỏ dòng thiếu `completed_at`); gom ngày theo `Asia/Ho_Chi_Minh`; metric sai → 422.
- Ngoài phạm vi task: nhóm `jobs` ([ADMIN-BE-08](ADMIN-BE-08.md)), nhóm `aiRuns` và việc đăng ký overview ([ADMIN-BE-09](ADMIN-BE-09.md)).

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T20 | Ở tầng truy vấn user/project trên DB chỉ có admin fixture: số đếm đúng, mảng rỗng; timeseries trả mảng rỗng hợp lệ; (kiểm tra cả overview ở [ADMIN-BE-09](ADMIN-BE-09.md)) | `tests/database/admin-stats-core.test.ts` |
| ADM-T21 | Số đếm user và project khớp từng giá trị trên bộ dữ liệu mẫu (phần job ở BE-08, ghép overview ở BE-09) | `tests/database/admin-stats-core.test.ts` |
| ADM-T27 | Biên `from` tính, biên `to` không tính | `tests/database/admin-stats-core.test.ts` |
| ADM-T28 | Bản ghi 23:30 UTC vào ngày kế tiếp theo UTC+7; `jobs_failed` theo `completed_at`, `jobs_created` theo `created_at` | `tests/database/admin-stats-core.test.ts` |
| ADM-T29 | `range` hoặc `metric` không hợp lệ → 422 | `tests/admin-stats-core.test.ts` |
| ADM-T30 | `activeInRange` chỉ đếm user có job trong kỳ | `tests/database/admin-stats-core.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |
| ADM-T90 | Timeseries đã giao từ chối non-admin 403 trước service | `tests/admin-route-delivery.test.ts` |

Pin nguồn: PLAN S-USR/S-PRJ/S-TS-01, D3/D7/D9/D10 và frozen admin-contract-v1-r1; semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`, SHA-256 manifest `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`. Given clock cố định và fixture owned PostgreSQL; When đọc stats/timeseries với cùng period, Then đúng count/sparse buckets và [from,to), không ghi DB. T20 kiểm DB hoàn toàn trống rồi chỉ1admin ngoài kỳ; T21/T30 kiểm role/status NULL, distinct owners nhiều project/job; T27 có rows trước/tại mỗi biên; T28 tách created/completed và ngày UTC+7; TimeZone phiên khác vẫn trả string YYYY-MM-DD. SQL logger kiểm một statement cho users+projects và bound from/to, không đọc nội dung/now(). HTTP fake reader giữ kỳ và DTO/strict query, send phải reject malformed data; overview không đăng ký/không DELIVERED, timeseries chỉ đăng ký khi service có mặt.

Quyết định theo prompt: kỳ trượt to=clock() một lần, from=to-24h/7×24h/30×24h, không căn ngày; points chỉ ngày có dữ liệu, không zero-fill; byRole luôn marketer/reviewer/admin (0 nếu thiếu), byStatus chỉ nhóm hiện hữu/NULL→UNKNOWN. Query users+projects cùng một SQL statement snapshot cho BE-09 tái sử dụng. Không có tỷ lệ trong slice này (D10 ratio N/A, không thêm field). Không mở overview, nhóm jobs/AI và FE/E2E thuộc task sau.

## Out of Scope

Đăng ký endpoint overview, nhóm `jobs` và `aiRuns`, danh sách job/AI run, FE, thống kê token/chi phí/lưu trữ.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Đồng hồ tiêm được; không dùng `Date.now()` trực tiếp trong truy vấn.
2. Viết test trước; truy vấn chạy trên Testcontainers.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-stats-core.test.ts
npx tsx --test tests/database/admin-stats-core.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-07 --validate
npm run task:check -- --task ADMIN-BE-07
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; DTO timeseries khớp `AdminTimeseries`; truy vấn user/project trả đúng cấu trúc của `AdminOverview.users`/`projects`; thiếu dữ liệu trả `null` thay vì 0 ở tỷ lệ.
- `GET /api/v1/admin/stats/overview` chưa được đăng ký; chỉ timeseries nằm trong `DELIVERED`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- ACCEPTED 2026-10-30 8323838 — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-07 theo commit `8323838` (`feat(admin): add statistics timeseries and user/project stats`). Đã đối chiếu với repo: 13 path task-local, `task:check --baseline` PASS; chạy lại stats HTTP 6/6, stats SQL 5/5, ratchet 13/13, `npm test` 320/320, `db:test` 106/106, `typecheck`, `lint` (0 lỗi, 21 warning có sẵn), `boundaries:check`, `docs:check`, `contracts:validate`, `contracts:check`, `task:check --validate`, `git diff --check` đều exit 0; `task:check` mặc định exit 1 chỉ vì `CLAUDE.md` dirty gốc. Phép thử biên độc lập trên Testcontainers qua route thật: biên ngày UTC+7, biên kỳ `[from,to)`, tham số lạ 422, 500 không lộ lỗi nội bộ, overview 404. Còn lại: chưa có test nào phủ dòng `stats` trong `composeBackend`, chuyển cho ADMIN-INT-01; FE-02 phải xử lý chuỗi thưa và ngày đầu/cuối chỉ chứa một phần ngày. File task giữ `ACTIVE` theo quy ước non-CONTRACT.
- 2026-10-30 — TASK ADMIN-BE-07 / TYPE BE / STATUS ACTIVE: implementation/validation VERIFIED, chờ chủ repo chấp nhận kèm commit; không tự ACCEPTED/DONE. SUMMARY: GET /api/v1/admin/stats/timeseries đã giao qua routes extension trong scope guard BE-02, chỉ gắn khi stats service có mặt; composition cấp reader/service không startup query. DELIVERED hiện7operation, thêm duy nhất timeseries, COMPLETE=false; overview không đăng ký và không có trong DELIVERED, được kiểm bằng actual app + ratchet.
  - TEST CONTRACT / BASELINE: frozen admin-contract-v1-r1 đúng pin ở Test Contract; pre-source ratchet12/12, npm test313/313, db:test101/101 exit0; typecheck/docs/metadata/diff baseline exit0. RED HTTP/period/ratchet7FAIL+12controlPASS exit1 do missing period/route; SQL5FAIL exit1 do missing reader sau owned container/migration/fixture hợp lệ, không import/setup/Docker failure. GREEN focused HTTP6/6 +ratchet13/13 (combined19/19), SQL5/5 exit0. Không sửa oracle sau source; reviewer read-only không có actionable finding.
  - PERIOD / SQL SNAPSHOT: statisticsPeriod(range,clock) thu clock đúng1 lần, copy Date và dùng elapsed24h/7×24h/30×24h; from/to UTC cùng [from,to), không căn ngày. BE-09 có thể dùng chính StatsPeriod này cho mọi reader. AdminStatsReader.userAndProjectStats trả UserStats/ProjectStats từ cùng1statement snapshot với independent aggregate CTE, không join fanout; canonical AdminOverview.users/projects JSON Schema fragments được AJV kiểm trong SQL test. total/disabled/byRole và project groups là global current counts; chỉ newInRange/activity phụ thuộc kỳ. activeInRange đếm DISTINCT owner có jobs.created_at trong kỳ, kể cả owner disabled, nhiều project/job vẫn chỉ1 owner. NULL role=marketer/status project=UNKNOWN. SQL không gọi now()/Date.now(), from/to ISO UTC là bindings, không chọn nội dung/PII/payload/result/snapshot. Không thêm index/schema/migration.
  - TIMESERIES / DECISIONS: source created_at cho users_created/projects_created/jobs_created; jobs_failed lọc FAILED_FINAL và completed_at không NULL, lọc VÀ group theo completed_at. SQL `at time zone 'Asia/Ho_Chi_Minh'` và `to_char(...,'YYYY-MM-DD')` trả TEXT, không để node-postgres parse DATE thành Date. Points tăng dần, THƯA, không lấp ngày0. byRole luôn đủ marketer/reviewer/admin0; byStatus chỉ nhóm tồn tại/NULLUNKNOWN. Không thêm tỷ lệ/field không có trong slice. HTTP strict cả metric/range bắt buộc, enum/missing/repeated/unknown422 VALIDATION_ERROR details{}, trước clock/reader; send kiểm AdminTimeseries, malformed reader date/count500 an toàn. Giữ normal route logger, không copy childLoggerFactory.
  - CASE COVERAGE: T20 empty DB và chỉ admin ngoài kỳ có exact counts/byRole3keys/sparse[]; T21 fixture5users/5projects/11jobs đúng từng số (users total5,new2,disabled2,active3,byRole3/1/1; projects total5,new2,UNKNOWN1/DRAFT2/ARCHIVED1/FAILED1); T27 before/from/to/after lọc đúng và narrower bounds đổi new counts; T28 23:30UTC vào ngày sau UTC+7, old-created/new-completed failed job được tính, at-to/missing completion/retryable bị loại khỏi jobs_failed. Cùng pinned connection đổi TimeZone UTC→America/Los_Angeles→Pacific/Kiritimati, mọi metric giữ đúng expected string dates. T29 strict HTTP và đủ4metric×3range; T30 distinct activity không dựa user creation/login/current status. T86/T90 actual app401/403 trước stats fake service ném lỗi nếu gọi; overview optional/deferred checks GREEN. Không hoãn case task-local; overview integration ở BE-09, jobs/AI groups ở task sau, FE/E2E ngoài scope.
  - FILES CHANGED (13 task-local): server/src/modules/admin/domain/statistics.ts; server/src/modules/admin/application/ports/stats-reader.ts; server/src/modules/admin/application/use-cases/read-timeseries.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-stats-reader.ts; server/src/modules/admin/adapters/inbound/http/stats-routes.ts; server/src/modules/admin/adapters/inbound/http/services.ts; server/src/modules/admin/index.ts; server/src/fastify-app.ts; server/src/app/composition/backend.ts; tests/admin-stats-core.test.ts; tests/database/admin-stats-core.test.ts; tests/admin-route-delivery.test.ts; tasks/ADMIN-BE-07.md. Pre-existing CLAUDE.md hash giữ nguyên; supporting_changes=[] (mọi path đều allowed). Guard/lock/audit/read-model/write accepted giữ nguyên byte.
  - ALLOWED PATH VIOLATIONS: NONE theo original-baseline mode. PROTECTED PATH MODIFICATIONS: NONE task-local. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. VALIDATION: npx HTTP6/6, SQL5/5, ratchet13/13; npm test320/320; npm run db:test106/106; typecheck; lint0errors/21pre-existingwarnings; boundaries; docs; contracts:validate/check; task:check --validate; task:check --baseline; git diff --check đều exit0. Không skip/cancel. task:check mặc định exit1 chỉ CLAUDE.md dirty gốc; không thay file/record để làm checker xanh. Snapshot gốc `scope/ADMIN-BE-07/start-20261030.json` SHA-2562b9b14c38be6c01772f66a0568b4fee796d6e3a59627412459850b1cf82de9b8 còn nguyên. Logs/hashes ở OS TEMP `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-07-20261030/`; final-hash-audit.json được tạo sau summary. Không stage/commit/push, feat/admin-p0 HEAD6c12d2a giữ nguyên.
  - BLOCKERS: NONE task-local. Lỗi nền riêng: current-state merge markers trong HEAD đã đọc lại nhưng docs bảo vệ; lint21 warnings từ runner hiện có quét cả .agent-runs, MockTimers ExperimentalWarning và Git LF→CRLF warnings. FOLLOW-UP: chủ repo review/commit/chấp nhận ADMIN-BE-07; BE-09 tái sử dụng UserStats/ProjectStats/shared period khi được bắt đầu riêng, không tự triển khai tiếp. CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01; sự kiện cần ghi: timeseries đã giao, UserStats/ProjectStats + shared period sẵn sàng cho BE-09, DELIVERED cập nhật7operation, overview chưa mở; không schema/contract/index changes.
- 2026-10-30: ACTIVE theo lệnh tường minh “bắt đầu ADMIN-BE-07”. Nhánh feat/admin-p0 HEAD6c12d2a; BE-02 ACCEPTED5ff18d7 và frozen pin đã đối chiếu. Dirty gốc duy nhất CLAUDE.md SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7 giữ nguyên. Snapshot trước sửa `scope/ADMIN-BE-07/start-20261030.json` trong OS TEMP ổn định C:/Users/ACER/AppData/Local/Temp, replay PASS0deltas exit0; Docker28.4.0. Logs OS TEMP `recut-admin-be-07-20261030`; không .env/sharedDB/dependency/source copy/commit. supporting_changes=[]; mọi thay đổi dự kiến trong allowed_paths, không chạm guard/lock/audit/read/write đã ACCEPTED.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: không mở overview; chỉ truy vấn user/project và endpoint timeseries hoàn chỉnh.
