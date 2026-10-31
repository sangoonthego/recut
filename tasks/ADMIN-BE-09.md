---
task_id: ADMIN-BE-09
task_type: BE
owner: BE
feature: Admin statistics part 3 - AI run statistic queries and the complete overview endpoint
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-BE-09.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - tests/admin-stats-ai.test.ts
  - tests/database/admin-stats-ai.test.ts
  - tests/admin-stats-overview.test.ts
  - tests/database/admin-stats-overview.test.ts
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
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
# ADMIN-BE-09 — Thống kê lần gọi AI

## Objective

Triển khai truy vấn thống kê AI run theo S-AI-01…04 (số AI runs theo capability/provider/model/provenance, tỷ lệ lỗi, độ trễ p50 p95), rồi lắp ghép use case `GetOverview` từ bốn nhóm thật (`users`, `projects` từ [ADMIN-BE-07](ADMIN-BE-07.md); `jobs` từ [ADMIN-BE-08](ADMIN-BE-08.md); `aiRuns`) và đăng ký endpoint hoàn chỉnh `GET /api/v1/admin/stats/overview`. Đây là lần đầu overview được mở.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-07](ADMIN-BE-07.md), [ADMIN-BE-08](ADMIN-BE-08.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-09". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Nhớ A8: `config.simulated` được ghi bởi Control Script và Creative Angle, còn Product Profile thì không (luôn `unknown`).

## Scope

- Giao route: đăng ký `GET /api/v1/admin/stats/overview` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Lắp ghép overview từ bốn nhóm dữ liệu thật cùng một kỳ `[from, to)`; không dùng khung rỗng hay số giả; `range` sai → 422.
- Nhóm theo `capability`, `provider`, `model`, `provenance`; trường NULL của schema được gom thành nhóm `null`, không bị loại.
- Provenance: `config->>simulated` = `true` → `simulated`; `false` → `real`; thiếu hoặc NULL → `unknown` (không bao giờ là `real`).
- Đếm `succeeded`, `failed`, `running`, `unknownStatus`; `failureRate = failed ÷ (succeeded + failed)`, `running` và status NULL không vào mẫu số; mẫu số 0 → `null`.
- Độ trễ p50/p95 chỉ dòng `latency_ms` không NULL, kèm `sampleCount`. Đây là số AI runs, không khẳng định bằng số HTTP request đã gửi.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T25 | `latency_ms` NULL bị loại khỏi p50/p95 và `sampleCount` nhưng vẫn được đếm | `tests/database/admin-stats-ai.test.ts` |
| ADM-T26 | `simulated` = true/false/thiếu vào ba nhóm `simulated`/`real`/`unknown`; thiếu không bao giờ là `real` | `tests/database/admin-stats-ai.test.ts` |
| ADM-T31 | Run `running`, status NULL, capability/provider/model NULL: không vào mẫu số; trả ở `running`/`unknownStatus`; nhóm NULL vẫn xuất hiện | `tests/database/admin-stats-ai.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |
| ADM-T20 | Overview trên DB chỉ có admin fixture (qua HTTP): số đếm đúng, tỷ lệ/phân vị `null`, mảng rỗng ở cả bốn nhóm | `tests/database/admin-stats-overview.test.ts` |
| ADM-T21 | Overview trên bộ dữ liệu mẫu có đủ job và AI run: bốn nhóm khớp từng giá trị, không có nhóm nào rỗng khi DB có dữ liệu | `tests/database/admin-stats-overview.test.ts` |
| ADM-T29 | `range` không hợp lệ trên overview → 422 | `tests/admin-stats-overview.test.ts` |
| ADM-T90/T91 | Overview DELIVERED từ chối non-admin 403 trước service; ratchet giữ các ca âm | `tests/admin-route-delivery.test.ts` |

Pin: PLAN S-AI-01…04/A8/A10/D3/D6/D10 và admin-contract-v1-r1 FROZEN; semanticDigest `1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`, manifest SHA-256 `141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb`. Given owned PostgreSQL và fake clock, When aiRunStats/GetOverview/HTTP, Then metadata canonical DTO đúng kỳ, đúng provenance, NULL groups/count/rates/measurement; không ghi DB. T25 kiểm percentile 100/200/300/400 → 250/385 (tolerance), NULL latency vẫn count; T26 kiểm boolean/text true/false, missing/NULL/config NULL/yes/Product Profile → unknown đúng text comparison; T31 kiểm NULL dimensions/status và running-only rate NULL. T20/T21 app composeBackend thật + reader/use case thật; same-period, one clock, strict T29 và unsafe job_type safe 500. Snapshot test dùng hai connection thật, writer commit giữa core và jobs/AI, các nhóm sau không thấy insert mới, kiểm tx RR/read only/same PID. Không Promise.all.

Quyết định theo prompt: generatedAt = period.to; aiRuns sort capability/provider/model/provenance ASC, NULL LAST. Overview service tùy chọn riêng; AdminStatsService/timeseries và hai test BE-07/BE-08 ngoài scope giữ nguyên. Ba method đã ACCEPTED chỉ đổi execute delegate sang executor được truyền khi bind transaction, không đổi chữ ký/SQL/cách gọi riêng. Query AI chỉ đọc metadata và config->>'simulated', không boolean cast/whole config/snapshots/cost. job_type lạ không lọc và send trả 500 an toàn. Không có field token/cost, không sửa Product Profile, không schema/index/dependency. N/A: lists BE-10, FE/E2E/live identities/providers/production.

## Out of Scope

Danh sách AI run (ADMIN-BE-10), token/chi phí, sửa Product Profile để ghi `simulated`, FE.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; truy vấn trên Testcontainers.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-stats-ai.test.ts
npx tsx --test tests/database/admin-stats-ai.test.ts
npx tsx --test tests/admin-stats-overview.test.ts
npx tsx --test tests/database/admin-stats-overview.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-09 --validate
npm run task:check -- --task ADMIN-BE-09
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; không có trường token/chi phí nào trong DTO.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- ACCEPTED 2026-10-31 1b9b79f — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-09 theo commit `1b9b79f` (`feat(admin): add AI run statistics and open the stats overview`). Đã đối chiếu với repo: 14 path task-local, `task:check --baseline` PASS; chạy lại AI unit 1/1, overview unit 5/5, AI SQL 5/5, overview SQL 4/4, ratchet 13/13, `npm test` 328/328, `db:test` 123/123, `typecheck`, `lint` (0 lỗi), `boundaries:check`, `docs:check`, `contracts:validate`, `contracts:check`, `task:check --validate`, `git diff --check` đều exit 0; `task:check` mặc định exit 1 chỉ vì `CLAUDE.md` dirty gốc. Lượt chạy lại đầu của `npm test` và các suite DB lỗi vì Docker Desktop đang tắt, không có assert sai; chạy lại sau khi mở Docker thì đạt. Phép thử độc lập qua `composeBackend` thật trên Testcontainers: guard 401/403/200 đúng vai trò, 95 nhóm `aiRuns` khớp phép tính lại bằng JS, 24 request đồng thời trong lúc có ghi đều 200, lỗi giữa transaction không để lại kết nối treo, 7 dạng query sai đều 422. Lint báo 32 warning, trong đó có warning từ worktree lồng `.claude/worktrees/modest-gould-57d1e0`, không có warning từ code BE-09. Còn lại: một dòng `job_type` lạ làm cả overview trả 500, nên kiểm tra ở preflight của ADMIN-DB-APPLY-01; `AUTH-BE-02-TC-004` còn chập chờn khi máy tải nặng; snapshot dưới tải dựa vào test của task, phép thử độc lập không chứng minh riêng. Khoảng trống `composeBackend` ghi ở BE-07 đã được phủ cho overview và timeseries. File task giữ `ACTIVE` theo quy ước non-CONTRACT.
- 2026-10-31 — TASK ADMIN-BE-09 / TYPE BE / STATUS ACTIVE: implementation và validation VERIFIED, chờ chủ repo chấp nhận kèm commit; không tự ghi ACCEPTED/DONE. SUMMARY: overview đã mở với đủ users/projects/jobs/aiRuns, service GetOverview và optional capability `overview` riêng; composition cấp cả stats và overview từ reader chung. DELIVERED có 8 operation, COMPLETE vẫn false. Test ratchet tạm “overview not delivered before BE-09” được thay bằng kiểm delivered và chưa COMPLETE theo đúng kế hoạch, không sửa oracle ngoài phạm vi.
  - TEST CONTRACT / BASELINE: pin ở Test Contract; task trước product source SHA-256 f76bf6272b7d3714c34d07b14467df0578491d914501d83e6204af03d4e8b11a. Baseline ratchet 13/13 và DB 114/114 exit 0. Baseline npm test 320 PASS / 2 FAIL trong 322, exit 1: auth-config child stderr rỗng và BA-TC-001 spawnSync ETIMEDOUT 15 giây. Focused kiểm lại hai ca: BA pass, auth-config còn một child stderr rỗng, exit 1 (1 PASS / 1 FAIL); không thay source/test/timeout đó. Sau implementation, nguyên npm test cuối 328/328 exit 0. Không gọi các lượt lỗi là PASS. Luôn chạy npm test và db:test tuần tự, không đồng thời. RED mới trước source: unit/HTTP/ratchet 6 FAIL + 13 control PASS exit 1; SQL 9 FAIL exit 1 do missing AI reader/GetOverview/route 404, không import/setup/Docker failure. GREEN focused/control 27/27 gồm cả hai file core/jobs ngoài scope; DB mới 9/9 exit 0. Không sửa kỳ vọng sau source; reviewer read-only không có actionable finding.
  - AI SEMANTICS / PRIVACY: aiRunStats lọc created_at [from,to), nhóm capability/provider/model/provenance, NULL giữ nguyên. CASE so sánh config->>'simulated' đúng text 'true'/'false', còn lại unknown; không boolean cast hoặc default real. SQL test có boolean và string true/false, key thiếu, simulated JSON null, root JSON null, SQL NULL, yes, numeric/object và config chỉ configurationVersion. Count bằng succeeded + failed + running + unknownStatus; failureRate float8 failed/(succeeded+failed), mẫu 0 NULL. Latency mọi status, chỉ non-NULL vào percentile_cont/sampleCount; count vẫn giữ NULL latency; no samples → whole NULL. Mẫu 100/200/300/400 cho p50 250, p95 385, tolerance 0.00001 và typeof number. Query một statement, bindings UTC, không now()/DML/nội dung; config chỉ key simulated, không input/output snapshot/cost_metadata/token. Pinned TimeZone UTC/Los Angeles/Kiritimati giữ kết quả; metadata trước/sau không đổi.
  - DECISIONS (a)–(d): (a) clock đúng một lần qua statisticsPeriod, generatedAt = period.to, from/to/generatedAt ISO UTC Z; cả bốn nhóm dùng cùng period object. (b) aiRuns sort capability/provider/model/provenance ASC NULL LAST. (c) một transaction read only repeatable read trên root database, ba data statements tuần tự (core gồm users/projects, rồi jobs, rồi AI), không Promise.all/governance lock. Adapter tạo reader mới với tx-bound execute; ba method đã ACCEPTED chỉ thay execute delegate, không đổi signature/SQL/cách gọi riêng. (d) job_type lạ giữ nguyên; fake và real composition HTTP đều chứng minh send trả 500 INTERNAL_ERROR details {}, không lộ marker/PII/content, không lọc ngầm.
  - SNAPSHOT PROOF: GetOverview thật + reader thật; test Proxy transaction root chỉ để quan sát, không hook trong production. Tx SHOW/current_setting xác nhận repeatable read/read_only on, PID khác writer. Writer connection commit jobs + AI sau core SELECT và trước jobs/AI SELECT. Cả hai nhóm sau vẫn thấy snapshot cũ (empty/queued 0), query root sau commit thấy queued 1 và AI count 1; root execute counter bằng 0 trong overview, các phase cùng tx PID. Unit busy guard và event order bảo vệ sequential awaits. Không suy consistency từ timing/sleep.
  - SCOPE TRAP / ROUTES: GetOverview riêng, AdminFeatureServices.overview optional; chỉ register khi có overview service. AdminStatsService/read-timeseries và constructor Pick<timeseries> giữ nguyên. tests/admin-stats-core.test.ts SHA db99bdea6786e009565814976315acc524982b435ddde8b6a3a56fda597e8be9, tests/admin-stats-jobs.test.ts SHA 2c730e1a509ac8365530510076240d9246af5787837f43a96271b8b86a2313e4 giữ nguyên; stats-alone vẫn không mở overview. Ba query cũ đối chiếu AST với HEAD giống nguyên văn sau normalize execute delegate/LF. Timeseries route/parser không đổi. Overview strict chỉ range bắt buộc, enum/missing/repeated/unknown/metric đều 422 trước clock/reader; send kiểm canonical AdminOverview. Guard và T86/T90/T91 ratchet GREEN, service giả ném nếu vượt guard.
  - CASE COVERAGE: T20 composeBackend + PostgresFoundationRepository thật chỉ admin (ngoài kỳ), users.total/admin 1, các nhóm khác 0/NULL/[]; cả overview và timeseries thật 200. T21 fixed clock/readers thật fixture đủ bốn nhóm, outside-bound rows không vào period counts; từng field được kiểm. T25/T26/T31 AI latency/provenance/NULL counts/order/empty/bounds; T29 mọi query sai và đủ ba range; T86/T90/T91 delivery tồn tại, anonymous 401, non-admin 403 và negative controls. Không hoãn case task-local. Lists BE-10, live identity/FE/E2E/production ngoài scope; số AI runs không đồng nhất với số HTTP requests provider.
  - FILES CHANGED (14 task-local): server/src/modules/admin/application/ports/stats-reader.ts; server/src/modules/admin/application/use-cases/get-overview.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-stats-reader.ts; server/src/modules/admin/adapters/inbound/http/overview-routes.ts; server/src/modules/admin/adapters/inbound/http/services.ts; server/src/modules/admin/index.ts; server/src/fastify-app.ts; server/src/app/composition/backend.ts; tests/admin-route-delivery.test.ts; tests/admin-stats-ai.test.ts; tests/admin-stats-overview.test.ts; tests/database/admin-stats-ai.test.ts; tests/database/admin-stats-overview.test.ts; tasks/ADMIN-BE-09.md. supporting_changes=[] vì tất cả đều allowed. ALLOWED PATH VIOLATIONS: NONE theo original baseline. PROTECTED PATH MODIFICATIONS: NONE task-local. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. Guard/lock/audit/read-write accepted khác, stats core/jobs tests, AdminStatsService, Product Profile, .env, schema/migration/index/dependencies không đổi. CLAUDE.md giữ hash gốc; không stage/commit/push, feat/admin-p0 HEAD 16c2bd9 giữ nguyên.
  - VALIDATION actual exits cuối: admin-stats-ai unit 1/1, DB AI 5/5, admin-stats-overview unit 5/5, DB overview 4/4, ratchet 13/13, npm test 328/328, db:test 123/123 đều exit 0, không skip/cancel. Typecheck/boundaries/contracts:validate/contracts:check/docs/task:check --validate/task:check --baseline/git diff --check exit 0. Lint exit 0 với 32 warnings ngoài các path task-local (runner hiện có quét cả UI/legacy/ignored worktree); không sửa hay tạo tree đó. task:check mặc định exit 1 chỉ CLAUDE.md dirty gốc. Logs lỗi baseline và các lượt đạt giữ riêng trong OS TEMP `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-09-20261030/`. Original snapshot `scope/ADMIN-BE-09/start-20261030.json` SHA-256 5cc2f3f6e1582b276b3302f9801ca8fe9a4ac98455f2508d37333d84c43673c5 bất biến, final hash audit sau summary là final-hash-audit.json.
  - BLOCKERS: NONE task-local sau full final gates. Lỗi nền riêng: startup subprocess timing/stderr đã ghi ở baseline, current-state merge markers trong HEAD (đọc lại, không sửa docs bảo vệ), lint warnings, Git LF→CRLF và MockTimers warnings. Không claim các lượt baseline fail là behavioral RED của feature. FOLLOW-UP: chủ repo review/commit/chấp nhận ADMIN-BE-09; không tự bắt đầu BE-10. CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01; sự kiện cần ghi: overview đã mở với đủ bốn nhóm thật, cùng period/snapshot RR read-only, AI provenance/latency/NULL semantics, DELIVERED 8 operation, chưa COMPLETE; không field token/chi phí/schema/index changes.
- 2026-10-30: ACTIVE theo lệnh tường minh “bắt đầu ADMIN-BE-09”. feat/admin-p0 HEAD 16c2bd9; BE-07 ACCEPTED 8323838 và BE-08 ACCEPTED 330af11, frozen pin đã đối chiếu. Dirty gốc CLAUDE.md SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7 giữ nguyên. Snapshot trước sửa `scope/ADMIN-BE-09/start-20261030.json` ở OS TEMP ổn định, replay PASS 0 deltas exit 0; Docker 28.4.0. Logs OS TEMP `C:/Users/ACER/AppData/Local/Temp/recut-admin-be-09-20261030/`; không npm test và db:test đồng thời, không .env/Neon/CLI ngoài Testcontainers/commit. supporting_changes=[]; không sửa test core/jobs hay AdminStatsService.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: lắp ghép và đăng ký endpoint overview hoàn chỉnh từ bốn nhóm thật; thêm phụ thuộc BE-07.
