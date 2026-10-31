---
task_id: ADMIN-BE-10
task_type: BE
owner: BE
feature: Admin operations lists - GET /admin/jobs and GET /admin/ai-runs
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-BE-10.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
  - tests/admin-ops.test.ts
  - tests/database/admin-ops.test.ts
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
# ADMIN-BE-10 — Danh sách job và AI run toàn hệ thống

## Objective

Triển khai `GET /api/v1/admin/jobs` và `GET /api/v1/admin/ai-runs` (F-OPS-01, F-OPS-02): chỉ metadata, lọc và phân trang, không lộ nội dung.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-02](ADMIN-BE-02.md) và [ADMIN-BE-09](ADMIN-BE-09.md) (task này là task giao route cuối nên đóng danh sách giao hàng).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-10". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.

## Scope

- Giao route: đăng ký `GET /api/v1/admin/jobs`, `GET /api/v1/admin/ai-runs` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Jobs: lọc `type`, `status`, `userId` (qua chủ project), `from`, `to`; sắp xếp mới nhất trước; DTO `AdminJobRow` có `ownerUserId`.
- AI runs: lọc `capability`, `provider`, `status`, `from`, `to`; DTO `AdminAiRunRow` có `provenance` (`simulated|real|unknown`) và các trường NULL biểu diễn được.
- Đóng giao route: sau khi thêm hai operation này, đặt `COMPLETE = true` trong `tests/admin-route-delivery.test.ts`; từ đó test khẳng định cả 10 operation của manifest đều được đăng ký (không còn danh sách để thu hẹp) và gỡ bất kỳ route nào làm test thất bại.
- Tuyệt đối không trả `payload`, `result`, `error_message`, `input_snapshot`, `output_snapshot`, `cost_metadata` (D3); tham số sai → 422; `pageSize` tối đa 100.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T60 | Lọc job theo type/status/userId/from/to đúng tập kết quả, mới nhất trước | `tests/database/admin-ops.test.ts` |
| ADM-T61 | Response job và AI run không chứa khóa `payload`, `result`, `errorMessage`, `inputSnapshot`, `outputSnapshot`, `costMetadata` | `tests/admin-ops.test.ts` |
| ADM-T79 | Lọc AI run theo capability/provider/status/khoảng thời gian; provenance suy ra đúng từ `config.simulated` | `tests/database/admin-ops.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |
| ADM-T88 | `COMPLETE = true`: cả 10 operation của manifest đều đăng ký và trả 401 khi không token; gỡ một route làm test thất bại | `tests/admin-route-delivery.test.ts` |

Test Contract thực thi 2026-10-31, nguồn admin-contract-v1-r1 và prompt bắt đầu của chủ repo: fixtures riêng trên Testcontainers, hai owner/nhiều project và metadata NULL; Given nội dung riêng tư trong payload/result/error_message/snapshots/cost_metadata, When gọi hai GET qua composeBackend thật, Then đúng tập khóa schema, lọc [from,to), total/order/page chính xác, không đọc hoặc trả nội dung, không ghi DB. T60/T79 phủ từng lọc và kết hợp, microsecond, trang vượt cuối, provenance so với aiRunStats; T61 phủ HTTP fake service và app thật, SQL logger whitelist/bindings/no now()/no write/injection. T86/T88/T90/T91 giữ ca fakeApp và thêm bỏ từng service trên app thật để checker thật sự ném Missing delivered route. Query sai phải 422 details {} trước service. Marketer/reviewer nhận 403, admin disabled nhận 401 theo guard đã ACCEPTED; không đổi policy. Job type lạ phải 500 an toàn qua send. N/A: đường ghi/retry/cancel, FE/E2E, provider thật và shared-dev.

## Out of Scope

Retry/cancel job, thống kê tổng hợp, FE.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; T61 kiểm tra theo whitelist trường (so khớp tập khóa) thay vì blacklist.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-ops.test.ts
npx tsx --test tests/database/admin-ops.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-10 --validate
npm run task:check -- --task ADMIN-BE-10
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; DTO là whitelist đúng contract; không rò rỉ dữ liệu người dùng.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- ACCEPTED 2026-10-31 9654512 — chủ repo nhắn "Chấp nhận" cho ADMIN-BE-10 theo commit `9654512` (`feat(admin): add job and AI run lists and complete route delivery`). Đã đối chiếu với repo: 18 path task-local, `task:check --baseline` PASS; chạy lại ops unit 5/5, ops SQL 7/7, ratchet 14/14, `npm test` 334/334, `db:test` 130/130, `test:governance` 247/247, `typecheck`, `lint` (0 lỗi, 21 warning có sẵn), `boundaries:check`, `docs:check`, `contracts:validate`, `contracts:check`, `task:check --validate`, `git diff --check` đều exit 0; `task:check` mặc định exit 1 chỉ vì `CLAUDE.md` dirty gốc. Phép thử độc lập qua `composeBackend` thật trên Testcontainers: 400 job và 400 AI run ngẫu nhiên, duyệt hết các trang của 80 tổ hợp lọc khớp phép tính lại bằng JS; dữ liệu riêng tư không xuất hiện trong response; đầu vào lạ không gây 500; 24 request đồng thời trong lúc có ghi đều 200, không còn kết nối treo. Còn lại: một dòng `job_type` lạ làm overview và các trang danh sách job có chứa dòng đó trả 500, nên kiểm tra ở preflight của ADMIN-DB-APPLY-01; hiệu năng trên dữ liệu lớn chưa đo; thời điểm tạo snapshot `precode` chưa xác minh riêng. File task giữ `ACTIVE` theo quy ước non-CONTRACT.
- 2026-10-31 — TASK ADMIN-BE-10 / TYPE BE / STATUS ACTIVE: đã hiện thực hai danh sách metadata qua send trong guarded scope, capability jobs và aiRuns tùy chọn độc lập, nối vào fastify-app và composeBackend. DELIVERED đủ 10 operation, COMPLETE = true. Thay assertion tạm của BE-09 (COMPLETE false) bằng khẳng định đủ manifest theo kế hoạch; giữ nguyên fakeApp negative cases. Ratchet trên app thật bỏ lần lượt jobs/aiRuns đã chạy và bắt đúng Missing delivered route cho từng operation. Không tự ACCEPTED/DONE, stage, commit hoặc push.
  - FILES CHANGED (18 task-local): server/src/app/composition/backend.ts; server/src/fastify-app.ts; server/src/modules/admin/index.ts; server/src/modules/admin/adapters/inbound/http/audit-routes.ts; server/src/modules/admin/adapters/inbound/http/list-query.ts; server/src/modules/admin/adapters/inbound/http/ops-routes.ts; server/src/modules/admin/adapters/inbound/http/services.ts; server/src/modules/admin/adapters/outbound/persistence/ai-run-provenance.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-audit-repository.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-ops-reader.ts; server/src/modules/admin/adapters/outbound/persistence/postgres-stats-reader.ts; server/src/modules/admin/adapters/outbound/persistence/timestamp-boundary.ts; server/src/modules/admin/application/ports/ops-reader.ts; server/src/modules/admin/application/use-cases/list-ops.ts; tests/admin-ops.test.ts; tests/database/admin-ops.test.ts; tests/admin-route-delivery.test.ts; tasks/ADMIN-BE-10.md. Dirty gốc CLAUDE.md giữ nguyên; supporting_changes = []. ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE đối với delta task.
  - DECISIONS (a)–(e): (a) capability/provider dùng eq với tham số, phân biệt hoa thường, không wildcard, giữ chuỗi rỗng; (b) mọi giá trị query chứa NUL bị 422 trước service; (c) userId không tồn tại trả page rỗng total 0; (d) job_type lạ không bị lọc ngầm, send trả 500 INTERNAL_ERROR details {} và test khẳng định body không có marker riêng tư; (e) giữ log mặc định như audit, không dùng childLoggerFactory của users. Không có schema/index/endpoint/error code/dependency mới ngoài contract.
  - REUSE / D3: parseListWindowQuery trong list-query.ts trích nguyên luật integer/UTC/so sánh fraction của audit; timestampBoundary trong timestamp-boundary.ts trích nguyên phép ceiling cả hai biên sang microsecond. Audit callers dùng helper chung, không đổi logic/lọc/transaction; tests audit không sửa. aiRunProvenance là một biểu thức SQL duy nhất được cả stats reader và ops reader dùng; aiRunStats giữ CASE và mọi hành vi aggregate. Jobs inner join projects theo PK để lấy/lọc owner_user_id, không nhân dòng. Cả hai SELECT chỉ whitelist DTO metadata; không đọc payload/result/error_message/input_snapshot/output_snapshot/cost_metadata, chỉ đọc config->>'simulated'. Count/items tuần tự trong cùng transaction repeatable read read only, created_at DESC rồi id DESC; trang vượt cuối giữ total.
  - TEST CONTRACT / BASELINE / CASE COVERAGE: contract pin ở trên; trước product code, HTTP/ratchet RED exit 1 (12/19 PASS, 7 lỗi vì route chưa có); DB fixture đầu exit 1 do tham số UUID/chuỗi dùng chung, không tính behavioral RED. Sửa fixture rồi DB RED exit 1 (1/7 PASS, 6 FAIL vì route/reader chưa có), sau đó mới hiện thực. GREEN HTTP/ratchet/audit 25/25; chạy riêng admin-ops 5/5, route-delivery 14/14, DB ops 7/7, đều exit 0. ADM-T60/T61/T79 phủ từng lọc/kết hợp, owner/multiple projects, NULL, provenance mọi dạng và đối chiếu stats, [from,to) và sub-microsecond, tie id, total/page 2/trang vượt cuối, schema-key whitelist/private markers, bindings/injection/no now/no write. Hai connection thật xác minh insert commit giữa count/items không lọt snapshot, transaction runtime repeatable read/read only. T86/T88/T90/T91 có ratchet GREEN và auth thật qua composeBackend cho marketer/reviewer/admin disabled. N/A/hoãn: FE/E2E/live provider/shared-dev/retry/cancel không thuộc task; không hoãn case bắt buộc.
  - VALIDATION đã xong: Docker version exit 1 trong sandbox (named pipe access denied), chạy ngoài sandbox exit 0; baseline route 13/13, npm test 328/328, db:test 123/123 exit 0. Governance baseline sandbox 215/247 PASS, 32 FAIL, exit 1 vì fixture không ghi được .git/config; chạy lại ngoài sandbox 247/247 exit 0, giữ cả hai log. Typecheck pre-code sau khi thêm test exit 2 vì reader chưa tồn tại; cuối đã exit 0. Cuối npm test 334/334, db:test 130/130, test:governance 247/247, typecheck/lint/boundaries:check/docs:check/contracts:validate/contracts:check/task:check --validate/git diff --check đều exit 0. Lint 21 warning nền, 0 lỗi; docs 93 effective Markdown với temporary excess 61. Scope mặc định exit 1 duy nhất vì CLAUDE.md dirty gốc; scope --baseline precode-20261031.json exit 0, đúng 18 path task-local. Không gặp AUTH-BE-02-TC-004 hoặc timeout khởi tạo Testcontainers trong lượt cuối; không sửa auth-config.test.ts. Docker ps sau test chỉ còn recut-local-postgres-1 tạo ngày 2026-10-08, không có container PostgreSQL do task để lại và không xóa container của người khác.
  - REVIEW / EVIDENCE: review độc lập read-only không phát hiện Critical/Important/Minor; không suy ra production readiness. Manifest precode-20261031.json SHA-256 e1b02d9eaa84c1b44127efcdb23a5dbe0942a6c3d2b95d6fdfc93b814289da1a trong OS TEMP thật, không ghi đè. Logs ở C:/Users/ACER/AppData/Local/Temp/recut-admin-be-10-20261031/. Không npm test và db:test đồng thời; không đọc/in .env hay ghi shared-dev.
  - BLOCKERS: NONE đối với implementation/acceptance checks. Lỗi môi trường và dirty baseline được phân biệt ở trên, không coi lượt lỗi là PASS. FOLLOW-UP TASKS: chủ repo review/commit rồi chấp nhận ADMIN-BE-10 kèm commit; ADMIN-GOV-CLOSE-01 nhận các sự kiện snapshot, không triển khai thêm trong task này.
  - CURRENT-STATE UPDATED: NO — chuyển cho ADMIN-GOV-CLOSE-01. Sự kiện cần ghi: hai danh sách metadata đã mở; DELIVERED đủ 10 operation; COMPLETE = true; không đổi bảng hoặc frozen contract. Marker xung đột current-state có sẵn vẫn được bảo toàn trong docs được bảo vệ.
- 2026-10-31: ACTIVE theo lệnh tường minh “bắt đầu ADMIN-BE-10” của chủ repo; nhánh feat/admin-p0, HEAD 4cd46ca. BE-02 ACCEPTED 5ff18d7 và BE-09 ACCEPTED 1b9b79f đã đối chiếu. Contract FROZEN admin-contract-v1-r1, semanticDigest 1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d, manifest SHA-256 141cbd4efc9cdcf97c51b613e229f5f74804a15690dd9f3e25bbe372ca1ff1fb. Snapshot trước sửa scope/ADMIN-BE-10/start-20261031.json trong OS TEMP; dirty gốc duy nhất CLAUDE.md SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7 giữ nguyên. Docker version 28.4.0 đã xác minh sau khi cấp quyền truy cập named pipe; baseline route 13/13 exit 0. Không đổi nhánh, stage, commit, push, dependency hay DB shared-dev.
- 2026-10-31: AUTO_RESOLVE bằng chứng môi trường: TEMP sandbox thay đổi mỗi invocation, snapshot start-20261031.json không còn truy cập được; không tái tạo hoặc tuyên bố đó là bằng chứng gốc. Trước mọi test mới/mã sản phẩm, đã rà diff chỉ có task status/summary và CLAUDE.md gốc, chụp manifest mới có tên riêng scope/ADMIN-BE-10/precode-20261031.json bằng tiến trình ngoài sandbox vào OS TEMP thật. Giữ manifest này đến acceptance, không ghi đè; baseline npm test 328/328 exit 0. Log chuẩn dùng C:/Users/ACER/AppData/Local/Temp/recut-admin-be-10-20261031/.
- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: thêm phụ thuộc BE-09 và đóng `DELIVERED` bằng `COMPLETE = true` (ADM-T88).
