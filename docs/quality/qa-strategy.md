# QA Strategy

> **SOT:** ReCut validation layers, test contracts, E2E flow, visual QA, accessibility, and reporting.
> **Does not own:** Product semantics, demo values, architecture, or implementation order.
> **Depends on:** [`../product/pipeline-contract.md`](../product/pipeline-contract.md), [`../demo/canonical-demo.md`](../product/pipeline-contract.md#canonical-demo), [`../design/design-system.md`](../engineering/design-system.md#approved-ui-preservation)

The repository has lint/typecheck/build, Node tests via tsx, Vitest/React Testing Library,
PostgreSQL Testcontainers integration coverage, and Playwright. The Product Information →
Product Profile path has automated browser coverage; later Generation stages still require
the broader E2E coverage described below.

## 0. Backend testcase-first gate

Before behavioral BE implementation, define and use the task's
[Test Contract](qa-strategy.md#backend-testcase-workflow): source-grounded Given/When/Then matrix, DB effects,
Case-ID automated tests and a pre-change baseline. Final validation traces each required case
to actual assertions/results; setup failure is not meaningful RED and unavailable execution is
not PASS. The SOT includes safe fixture rules, preserved-behavior exceptions and oracle-change policy.

## 1. Static Validation

Run the repository's actual commands:

| Check | Command | Pass condition |
|---|---|---|
| Lint | `npm run lint` | Exit 0; report warnings |
| Typecheck | `npm run typecheck` | Exit 0 |
| Production build | `npm run build` | Exit 0; report bundle warnings |

Also run `npm run test`, `npm run contracts:validate`, `npm run contracts:check`,
`npm run boundaries:check`, `npm run docs:check`, `npm run ai:check`,
`npm run test:frontend`, `npm run db:test`, and `npm run test:e2e` when their runtime
dependencies are available.
Foundation tests cover owned HTTP operations, errors, durable idempotency/recovery,
profile versions, rejected AI output and controlled-plan locks/lineage.
New Generation integrations must add approval, stale version, job refresh/retry/cancel
and prerequisite tests. Static boundary checks do not replace dependency review.

## 2. Domain Integrity

### Semantic Chain Integrity Test

Future automated tests must assert:

```text
weakRegion.id
== selectedHypothesis.weakRegionId

selectedIntervention.hypothesisId
== selectedHypothesis.id

selectedIntervention.targetRegionId
== weakRegion.id

every generated variant.hypothesisId
== selectedHypothesis.id

every generated variant.interventionId
== selectedIntervention.id

all changed properties
⊆ selectedIntervention.allowedChanges

winner
== result derived from experimentResults and the configured winner rule

learning
== context + selected intervention + experiment winner + actual outcome
```

Canonical fixture assertions:

- Scene, segment, weak-region, and variant timestamps match the
  [canonical demo](../product/pipeline-contract.md#canonical-demo).
- Control is unchanged.
- Traffic allocation totals 100%.
- No variant has a winner before experiment completion.
- Current-experiment outcomes are absent from Stage 1–6 fixtures and initial
  memory.
- Save-to-memory creates at most one record per experiment ID.

State-machine tests cover every transition and reject skipping prerequisites.

## 3. E2E

### Product Profile vertical slice — automated

`tests/e2e/product-profile.spec.ts` exercises Product input submission through the public API,
job polling, generated Profile display, refresh recovery, Profile confirmation, and a second
refresh of the approved state. It runs against the production frontend bundle, Fastify, and
PostgreSQL with the deterministic fake provider. It captures 375×812, 768×1024, 1440×900,
and 1920×1080 screenshots for visual inspection.

### Full Generation journey — required, not yet automated

Automated happy path:

```text
Dashboard
→ Tải lên
→ Phân rã
→ Dòng thời gian
→ Căn chỉnh
→ Giả thuyết
→ Tái tạo
→ Thử nghiệm
→ Học hỏi
→ Confidence Memory
```

Required assertions:

- Demo disclosure is visible on pipeline routes.
- Completed/current/unlocked/locked stepper states are correct.
- Player controls, scene selection, timeline selection, and chart tooltip work.
- Evidence and AI reasoning are separately labeled.
- Exactly one intervention is committed.
- Locked regions do not change across variants.
- Experiment cannot start without valid Control, variants, KPI, and 100% traffic.
- Winner appears only after completion.
- Saved learning appears in Confidence Memory after refresh.

Also test direct future URLs, back-navigation, persisted refresh, empty states,
and interrupted experiment recovery.

## 4. Visual QA

Target viewports:

- 375×812
- 768×1024
- 1366×768
- 1440×900
- 1920×1080

Inspect:

- Sidebar and topbar stability
- Pipeline stepper labels, states, and horizontal behavior
- Vietnamese text clipping and wrapping
- Page-level and table overflow
- Chart labels, legends, tooltip readability, and scale clarity
- 9:16 media ratio and controls
- Card hierarchy and spacing
- Primary CTA placement and disabled/selected states
- Evidence/AI/diagnostic/winner color semantics
- Current semantic theme consistency, including existing restrained canvas ambience

Follow the exact visual contract in the
[design system](../engineering/design-system.md#approved-ui-preservation).

### Accessibility Smoke Checks

- Keyboard traversal reaches all meaningful controls in logical order.
- Focus is visible on player, stepper, selections, dialogs, and CTAs.
- Buttons and icon controls have accessible names.
- Selected, weak, completed, locked, and winner states are not color-only.
- Text and control contrast meet WCAG AA.
- Reduced viewport height does not hide the only primary action.

## Cross-cutting Acceptance

- No dead primary CTA.
- No future-stage outcome leakage.
- No simulated result displayed as observed ground truth.
- No estimated uplift presented as guaranteed causal uplift.
- No route reachable before its business prerequisites.
- No hidden change outside the selected intervention's allowed properties.
- No application task is complete based only on a successful build.

## Validation by Change Type

| Change | Minimum validation |
|---|---|
| Documentation only | Naming, links, scope, `git diff --check` |
| Store/domain logic | Lint, typecheck, domain tests, transition tests |
| Product/Profile API slice | Contracts, backend tests, DB integration, frontend tests, Playwright refresh recovery |
| Single-stage UI | Static checks, affected interactions, affected route visual QA |
| Pipeline-wide | All static/domain checks, full E2E, three viewports |
| Media | Static checks, mock + real player flow, cleanup, console review |
| Experiment/learning | Semantic chain, leakage, lifecycle, persistence, E2E |

## Completion Report

Report:

- Files and behavior audited
- Changes implemented
- Commands with exit codes and relevant warnings
- Browser routes and viewports inspected
- Genuine unresolved issues only

<a id="backend-testcase-workflow"></a>

## Backend testcase workflow

> SOT: chuẩn bị testcase, baseline trước code và truy vết nghiệm thu cho công việc BE.
> Không sở hữu: wire schema, nghiệp vụ feature, thiết kế DB hoặc quyền sửa file.
> Phụ thuộc: [AGENTS](../../AGENTS.md), [task rules](../../tasks/README.md),
> [contract lifecycle](../../contracts/README.md), [QA](qa-strategy.md).
> Áp dụng từ BE-TEST-FIRST-01, 2026-10-08. Không tạo bằng chứng RED hồi tố cho task đã hoàn thành.

### 1. Test Contract có vai trò gì?

Đây là thỏa thuận nghiệm thu hành vi cho một task: với đầu vào và trạng thái đã định,
operation phải trả kết quả nào, chuyển state ra sao và được phép thay đổi dữ liệu gì.
Agent viết implementation dựa vào các scenario và assertions đó.

Test Contract được suy ra từ yêu cầu đã được phép thực hiện và các nguồn authoritative hiện có.
Nó không thay thế OpenAPI/JSON Schema/frozen feature semantics. Nếu testcase mâu thuẫn nguồn đó,
sửa testcase theo nguồn hoặc thực hiện CONTRACT follow-up đã được cho phép; không đổi wire để qua test.
Chỉ có các scenario hợp lệ không đồng nghĩa agent được sửa một layer ngoài task.

Áp dụng cho thay đổi API, business validation, persistence, version/approval, jobs, migrations hoặc
recovery của BE. Planning, comment/format và docs không đổi hành vi ghi N/A với lý do.
Refactor giữ hành vi có thể dùng lại test phù hợp, ghi baseline GREEN; không tạo lỗi giả để có RED.

### 2. Nội dung phải chuẩn bị trước code

Với thay đổi hành vi BE, ghi Test Contract (matrix hoặc nguồn case có sẵn) trong cuộc trao đổi hoặc hồ sơ task hiện có.
Trước implementation, matrix phải đủ rõ để được đánh dấu READY từ approved intent/frozen sources.
Không cần xin duyệt lại các kỳ vọng đã được nguồn đã chốt xác định. Product decision còn mơ hồ
được ghi UNRESOLVED và giải quyết đúng authority trước phần implementation phụ thuộc nó.

| Trường | Nội dung bắt buộc |
|---|---|
| Case ID | ID ổn định, ví dụ CS-TC-001; thêm ID vào test title hoặc chú thích trace |
| Source / AC | Requirement, acceptance criterion và section/revision của feature/contract làm căn cứ |
| Given | Trạng thái ban đầu, owner, versions, Job/context và isolated fixture cần thiết |
| When | Request/use case/event, body/header hoặc hành động concurrency/restart cụ thể |
| Then | HTTP status/error/DTO hoặc kết quả domain; state trước/sau; giá trị chính xác cần giữ |
| DB effects | Số bản ghi/version, lineage, transaction/rollback; cả dữ liệu được ghi và dữ liệu cấm đổi |
| Test mapping | File + title/assertions + unit/HTTP/real PostgreSQL level; command thực tế |
| Evidence | Baseline RED/GREEN/NOT_RUN/UNAVAILABLE; final PASS/FAIL/NOT_RUN/UNAVAILABLE |

Record đường dẫn và revision/content hash của matrix lúc bắt đầu implementation. Không giả một Git
commit hay reviewer sign-off chưa tồn tại. Các thay đổi kỳ vọng sau đó cần ghi nguồn/điều kiện nào đã
được cho phép thay đổi và rerun những case chịu ảnh hưởng.

### 3. Các nhóm case cần xem xét

| Nhóm | Assertions cần có khi liên quan |
|---|---|
| Happy path | Response đúng DTO; prerequisite output tồn tại; transition và artifact hợp lệ |
| Inputs / safety | Closed bodies, enums/timing/size; public error đúng contract; không rò SQL/stack/provider/secrets |
| Ownership | Auth cần thiết; cross-owner theo 404 policy; không đọc/ghi artifact của project khác |
| Prerequisites / stale | Approved upstream/context chính xác; đổi upstream làm readiness sai về false và history vẫn đọc được |
| Revision / approval | Lost-update conflict; draft edit vs approved fork; một baseline hiện hành; nội dung approved bất biến |
| Idempotency | Same-key replay đúng identity/snapshot; changed input conflict; không duplicate artifact |
| Transactions / races | Partial write rollback; competing commands được serialize theo invariant |
| Jobs / recovery | Retry budget, same accepted input/Job ID, cancel eligibility, crash/restart và late result |
| Controlled variants | Một hypothesis/intervention/change family; locks giữ nguyên; không có winner sớm |

Chọn nhóm phù hợp và ghi N/A cho nhóm không liên quan. Không ép một số lượng test cố định.
Expected values lấy từ contract/fixtures/yêu cầu hợp lệ, không tính bằng chính hàm implementation
đang kiểm thử rồi so sánh với nó. Test DTO/schema riêng không thay thế kiểm tra route/use case/DB.

### 4. Quy trình trước và sau implementation

1. Audit code/callers/state và approved sources; xác định gap cần thực hiện.
2. Viết Test Contract: fixtures, Given/When/Then, DB effects và case-to-test mapping.
3. Viết automated tests phù hợp hoặc chọn tests sẵn có thực sự kiểm tra những case này.
4. Chạy baseline trước product code; lưu command, kết quả và nguyên nhân RED/GREEN theo Case ID.
5. Implement thay đổi nhỏ nhất để thỏa các assertions; không sửa kỳ vọng theo code sai.
6. Chạy case tests rồi regression/gates cần thiết; ghi coverage và giới hạn còn lại.
7. Report và cập nhật verified current-state theo quy tắc task; không đánh dấu feature DONE khi thiếu proof bắt buộc.

Bug fix phải có case tái hiện lỗi hiện tại trước khi sửa. Feature mới phải có assertions phát hiện
hành vi chưa có, chẳng hạn route trả 404 trong khi contract đòi 202. Minimal interface/test-harness
scaffolding có thể cần để chạy test, nhưng chưa chứa phần hành vi feature đang được yêu cầu.

RED có nghĩa assertion về hành vi dự kiến thất bại. Syntax/import/dependency lỗi, Docker chưa chạy,
DB không truy cập được hoặc credentials sai không phải RED chứng minh feature thiếu/sai.
Sửa harness/setup trước; nếu môi trường chưa có thì ghi UNAVAILABLE. Có thể tiếp tục phần độc lập
đã có test baseline, nhưng không coi DB/concurrency acceptance chưa chạy là PASS.

### 5. Bảo vệ kỳ vọng và dữ liệu kiểm thử

Không xóa assertion, skip required case, nới validation/status hoặc thay fixture để hợp thức hóa
implementation sai. Khi nguồn approved mới chứng minh test đã stale, cập nhật có trace tới quyết định đó,
giữ negative cases và revalidate theo execution policy; thay đổi kỹ thuật không đổi oracle vẫn được tự sửa.

Mutation/transaction/recovery tests chạy trên Testcontainers hoặc DB fixture riêng do test sở hữu.
Không tự dùng DATABASE_URL từ .env làm fixture có ghi dữ liệu; hiện URL đó có thể là Neon chung của team.
Neon test branch riêng cần scope rõ; không dùng shared development/production làm dữ liệu thử,
không reset dữ liệu người khác và không copy credentials/business records vào fixtures/evidence.
Provider fake/stub phải có input/output hợp lệ và lỗi chủ đích; không có paid/live call ngầm.

Testcase matrix là một guard cho agent và reviewer. Nó không chứng minh mọi bug đã hết, không tự
cho phép đổi approved semantics và không làm scope checker có khả năng xác nhận thứ tự thời gian.
Proof nằm ở assertions meaningful, baseline run, final run và review các changed paths.

### 6. Bàn giao và ví dụ

BE report thêm: TEST CONTRACT (path/revision), BASELINE, CASE COVERAGE và các case NOT_RUN/UNAVAILABLE.
Mỗi required Case ID phải có test mapping và kết quả thật. Không có blocker chỉ vì test ban đầu đỏ
đúng lỗi đã được task yêu cầu sửa; đó là bằng chứng để tiếp tục implementation trong scope.

Dùng [BE task template](../../tasks/_templates/TASK.md#role-examples). [Control Script testcase checklist](qa-strategy.md#control-script-cases)
là ví dụ được suy ra từ contract frozen; chưa phải implementation task, automated tests hay bằng chứng GREEN.

<a id="control-script-cases"></a>

## Control Script cases

Nguồn: [Control Script SOT](../product/control-script-contract.md),
[freeze manifest](../../contracts/frozen/control-script-v1.json),
[public IO](../../contracts/openapi/public.json), [schemas](../../contracts/schemas/foundation.json).
Đọc theo [backend testcase workflow](qa-strategy.md#backend-testcase-workflow).

Đây là starter matrix từ approved semantics. CS-BE-01 chưa được kích hoạt bởi tài liệu này.
Tất cả case đang SPECIFIED; automated test mapping là NOT_WRITTEN, baseline/final là NOT_RUN.
Task BE thực thi phải chốt fixtures, test files/assertions và baseline trước product code.
Nếu source chưa xác định một chi tiết cần assert, ghi UNRESOLVED thay vì tự thêm API/error/state.

### Fixture và trace conventions

- Dùng dữ liệu trong [frozen fixtures](../../contracts/fixtures/control-script-v1.json),
  owned project và approved Profile/Setup/selected Angle riêng trong DB test; không dùng Neon chung.
- Trừ case cố tình làm lỗi, auth, body và Idempotency-Key hợp lệ để kiểm thử đúng business condition.
- Concurrent writes dùng key khác nhau; replay dùng cùng key và request/context ban đầu.
- A là approval hiện hành, D là latest draft, r là revision; không giả định mọi project mới ở version 1.
- Mỗi test dùng Case ID trong title; thêm source section/test path/baseline/final vào active task.

### Case matrix

| Case ID | Given | When | Then / DB effects | Level |
|---|---|---|---|---|
| CS-TC-001 | Thiếu/invalid Bearer | Gọi năm Script và ba Job operation | 401 UNAUTHORIZED; không read/write owned data | HTTP |
| CS-TC-002 | Token owner khác resource; request còn lại hợp lệ | Gọi các operation theo project/script/job ID | 404 NOT_FOUND; không lộ tồn tại/content, không mutate | HTTP + DB |
| CS-TC-003 | Profile, Setup hoặc Angle chưa confirmed | Generate | 409 prerequisite tương ứng PROFILE_NOT_CONFIRMED / CREATIVE_SETUP_NOT_CONFIRMED / CREATIVE_ANGLE_NOT_CONFIRMED; không tạo Job | HTTP + DB |
| CS-TC-004 | Approved context; không Script generation active | Generate với body {} và key K | 202 JobAccepted + Location; một QUEUED Job/input snapshot; chưa publish draft hay auto approve | HTTP + DB |
| CS-TC-005 | Generate K đã được chấp nhận; context không đổi | Replay cùng K | Cùng Job ID, một persisted Job; không cấp thêm script/version | HTTP + DB |
| CS-TC-006 | K đã dùng với một context | Generate K khi resolved context khác | 409 IDEMPOTENCY_CONFLICT; không sửa Job/input cũ | HTTP + DB |
| CS-TC-007 | Một QUEUED/RUNNING Script Job đang có | Generate bằng key mới; save/confirm cạnh tranh | 409 SCRIPT_GENERATION_ACTIVE khi operation bị block theo SOT; không có Job cạnh tranh hay partial artifact | HTTP + DB/race |
| CS-TC-008 | Generate/PUT thiếu hoặc invalid key | Gọi operation | 400 IDEMPOTENCY_KEY_REQUIRED; không mutate | HTTP |
| CS-TC-009 | Context hợp lệ và output fake hợp lệ | Worker complete | Một draft monotonic version, scenes + AI run + SUCCEEDED result CONTROL_SCRIPT commit atomically; confirmation vẫn explicit | Domain + DB |
| CS-TC-010 | AI output sai shape, timing/grounding hoặc provenance | Worker validate/complete | FAILED_FINAL với AI_SCHEMA_INVALID / AI_SCRIPT_OUTPUT_INVALID / AI_PROVENANCE_MISMATCH tương ứng; không publish/cấp artifact version | Domain + DB |
| CS-TC-011 | Job đã nhận input; upstream đổi trước completion | Worker cố publish output theo context cũ | Stale guard chặn publish; không thay baseline/history, không có success artifact theo context mới; assert Job failure policy theo frozen sources | Domain + DB |
| CS-TC-012 | D ở revision r, context current, không active generation | PUT title/scenes đã đổi, expectedRevision=r | 200 cùng ID/version, revision r+1; scenes/content persisted đúng, setup-owned fields giữ nguyên | HTTP + DB |
| CS-TC-013 | D có nội dung unchanged | PUT cùng nội dung, expectedRevision hiện hành | 200 giữ ID/version/revision; không tăng revision vì no-op | HTTP + DB |
| CS-TC-014 | Hai editor đọc D ở r | Hai PUT nội dung khác, expectedRevision=r và key khác | Một commit thành công, request kia 409 SCRIPT_REVISION_CONFLICT; không lost update/partial scenes | HTTP + DB/race |
| CS-TC-015 | A approved/current, không có newer draft | PUT nội dung mới trên A | 200 draft ID/version mới, revision=1, parentScriptId=A; A content/revision/confirmation bất biến và còn usable trước confirm mới | HTTP + DB |
| CS-TC-016 | Key K lưu snapshot revision r+1; sau đó key khác lưu r+2 | Replay PUT K với request gốc, context vẫn current | Trả persisted snapshot r+1, không overwrite r+2; GET state vẫn thấy latest | HTTP + DB |
| CS-TC-017 | Latest current draft, revision đúng, không active generation | Confirm | 200 approved; supersede old approval atomically; một current baseline; controlledVariantsReady=true | HTTP + DB |
| CS-TC-018 | Current approved baseline ở r | Replay confirm expectedRevision=r | 200 unchanged; không đổi content/revision/confirmedAt hoặc tạo approval khác | HTTP + DB |
| CS-TC-019 | Upstream đổi sau khi có Script/approval | GET state, GET historical version, save/confirm/retry cũ | History vẫn đọc được; state không có approvedScript current và readiness=false; stale mutation 409 SCRIPT_CONTEXT_STALE | HTTP + DB |
| CS-TC-020 | Owned project/context nhưng chưa có Script/Job | GET project control-script state | Required projectId/contextCurrent/controlledVariantsReady đúng; script/approvedScript/job vắng mặt, không thay bằng null | HTTP |
| CS-TC-021 | FAILED_RETRYABLE, budget còn, context current, không competing Job | Retry | 200 cùng Job ID/accepted input; attempt quản lý theo execution; sau tối đa ba failures là FAILED_FINAL, không duplicate artifact | HTTP + DB/recovery |
| CS-TC-022 | Job QUEUED hoặc FAILED_RETRYABLE; case riêng RUNNING | Cancel | Eligible: 200 CANCELLED đúng Job DTO, không xóa published artifact; RUNNING: 409 JOB_NOT_CANCELLABLE theo contract hiện tại | HTTP + DB |
| CS-TC-023 | Fault giữa commit scenes/script/run/Job hoặc repeated completion | Rollback/recovery/replay | Không half-committed business artifact; thành công chỉ một script/version/result; old history/approval giữ nguyên | DB |
| CS-TC-024 | Edit sai semantic/closed fields, HTTP body quá 64 KiB hoặc generated edit projection quá lớn | PUT/generation | Invalid edit: 422 VALIDATION_ERROR; oversized request: 413 BODY_TOO_LARGE; oversized generated projection: AI_SCRIPT_OUTPUT_INVALID, không publish | HTTP + Domain/DB |

Các version/history/not-editable/not-confirmable cases và regression Profile/Angle Job dispatch cũng
phải được task BE map đầy đủ khi lập matrix cuối. Các rows gộp negative inputs/state cần được tách thành
parameterized assertions để không bỏ nhánh. Không dùng schema-only fixture PASS làm bằng chứng runtime.

### Định nghĩa nghiệm thu CS-BE-01

Case expectations theo source đã chốt, test baseline được lưu trước code, required HTTP/domain/DB
assertions GREEN trên dữ liệu isolated và regression Profile/Setup/Angle còn PASS. Kết quả Script AI
offline không chứng minh HTTP/persistence/E2E; feature end-to-end cần FE/INTEGRATION riêng.
Policy render khi đóng tab chưa thuộc Script contract, nên testcase Script không tự thêm CANCELLING
hay đổi điều kiện cancel RUNNING. Thay đổi đó cần media/execution CONTRACT khi đến chặng tương ứng.

<a id="job-cases"></a>

## Job cases

Revision v1, 2026-10-08. Scenario definition **READY**; automated tests **NOT_WRITTEN**;
baseline và final **NOT_RUN**. Đây là acceptance matrix của [task DRAFT](../../tasks/JOB-REGRESSION-BE-01.md),
không phải wire contract mới hoặc bằng chứng đã sửa lỗi.
Tuân thủ [testcase-first SOT](qa-strategy.md#backend-testcase-workflow).

### Nguồn và fixtures

- **S1:** [foundation.json](../../contracts/schemas/foundation.json), Job và Error: result chỉ ở
  SUCCEEDED; error chỉ ở FAILED_RETRYABLE/FAILED_FINAL; RUNNING cần stage và attempt ≥ 1.
- **S2:** [public OpenAPI](../../contracts/openapi/public.json), GET Job, retry/cancel và project Profile state.
- **S3:** [API conventions](../../contracts/README.md#api-conventions), async jobs: same-ID/input retry, budget,
  QUEUED/FAILED_RETRYABLE → CANCELLED; RUNNING không cancellable; auth/error/ownership.
- **S4:** Existing source để bảo toàn replay: repository/service Product Profile và mapper; kiểm chứng
  với S1–S3 khi audit. Existing behavior không có quyền override frozen sources.

Pin contract commit và SHA-256 matrix lúc activate; ghi commit/dirty delta thay vì giả freeze revision mới.
Fixtures dùng owner A/B, project owned bởi A, valid UUID/date, accepted immutable Job input,
safe synthetic error code/message. RUNNING có stage/attempt hợp lệ; SUCCEEDED có ArtifactRef thật
với Profile fixture. Failed states có Error hợp lệ trừ corruption case được đánh dấu rõ.
Tạo dữ liệu bằng isolated harness, không copy shared Neon records/credentials.

Test mapping dự kiến:

- **U/H:** tests/job-regression.test.ts — mapper/schema và HTTP qua buildFastifyApp.inject với
  injected fake services/provider; không khởi chạy server/main hoặc production worker.
- **D/H:** tests/database/job-regression.test.ts — PostgresProductProfileRepository + application service
  thật + Fastify inject, DB Testcontainers riêng; schema thật, migrations hiện có.
- Test title chứa literal Case ID; có thể chia subtests cho parameterized variants.

### Matrix Given / When / Then

Mọi case có baseline NOT_RUN và final NOT_RUN cho tới khi agent ghi actual evidence.
HTTP paths dưới /api/v1; mọi response dùng validator thật, không sửa schema/assertion để pass.

| Case ID | Source | Given | When | Then: API/domain và DB effects | Mapping / proposed title |
|---|---|---|---|---|---|
| JR-TC-001 | S1–S3 | Job A FAILED_RETRYABLE có errorCode/errorMessage, attempt=1 | A POST /jobs/{id}/cancel | 200, same ID, CANCELLED, không property error/result; persisted errors/stage NULL, completedAt có giá trị; giữ attempt/input, không tạo/xóa artifact hoặc ai_runs | D/H: cancel failed-retryable clears current errors |
| JR-TC-002 | S1–S3 | Job sau JR-TC-001 | A GET /jobs/{id}; GET /projects/{projectId}/product-profile | Cả hai 200/schema-valid; latestJob CANCELLED không error; GET không ghi dữ liệu | D/H: recover cancelled job through both reads |
| JR-TC-003 | S1–S3 | Job QUEUED, attempt=0 | A cancel | 200 CANCELLED; errors/stage NULL; giữ attempt/input/ID, không provider call/artifact write | D/H: cancel queued job |
| JR-TC-004 | S2–S4 | Clean CANCELLED từ lần cancel trước | A cancel lại | 200 cùng ID/state; createdAt/updatedAt/completedAt/attempt và counts không đổi | D/H: cancelled replay is unchanged |
| JR-TC-005 | S2–S3 | RUNNING có stage/attempt hợp lệ | A cancel | 409 JOB_NOT_CANCELLABLE; row, input, timestamps, result/run counts không đổi | D/H: reject running cancellation |
| JR-TC-006 | S1–S3 | Parameterize SUCCEEDED có result; FAILED_FINAL có error | A cancel | 409 JOB_NOT_CANCELLABLE; giữ nguyên success result hoặc final error và toàn bộ DB snapshot liên quan | D/H: reject terminal cancellation |
| JR-TC-007 | S2–S3 | Job/project thuộc A; B đã xác thực; thêm ID không tồn tại | B get/cancel/retry; A get/cancel/retry missing ID | 404 NOT_FOUND; không lộ trạng thái/error của A; DB unchanged | D/H: hide foreign and missing jobs |
| JR-TC-008 | S2–S3 | Thiếu hoặc sai bearer token | get/cancel/retry | 401 UNAUTHORIZED; repository mutation không được gọi, DB unchanged | U/H: reject unauthenticated job operations |
| JR-TC-009 | S1–S2 | Legacy CANCELLED có stale error fields, stage NULL | A GET Job và project Profile state | 200/schema-valid, không error; persisted stale values giữ nguyên vì GET không phải bulk repair | D/H: read legacy cancelled rows without writes |
| JR-TC-010 | S1 | Parameterize QUEUED/RUNNING/SUCCEEDED/CANCELLED với stale code/message; các field khác hợp lệ | jobDto + schema validation | Omit error ở cả bốn states; RUNNING giữ stage, SUCCEEDED giữ result; mapper không mutate input | U/H: omit stale errors in all non-failure states |
| JR-TC-011 | S1 | FAILED_RETRYABLE và FAILED_FINAL có safe code/message | jobDto + schema validation; A GET | Giữ error; retryable lần lượt true/false; không result; reads không sửa DB | U/H + D/H: retain failure error semantics |
| JR-TC-012 | S1–S4 | FAILED_RETRYABLE attempt=1 với immutable input; valid fake provider | retry → claim → complete; thêm replay retry lúc QUEUED/RUNNING/SUCCEEDED | Same ID/input; QUEUED errors NULL; RUNNING attempt=2, no error; SUCCEEDED valid result/no error, đúng một Profile mới; replay không tạo Job/artifact/attempt mới | D/H: retry succeeds without stale errors or duplicates |
| JR-TC-013 | S2–S4 | CANCELLED hoặc FAILED_FINAL | A retry | 409 JOB_NOT_RETRYABLE; DB snapshot unchanged | D/H: reject non-retryable jobs |
| JR-TC-014 | S1 | Corrupt failed record thiếu errorCode (chỉ injected unit/HTTP fixture) | jobDto → outbound validation | Schema vẫn reject; HTTP 500 INTERNAL_ERROR an toàn; không fabricate failure error hoặc nới validator; không lộ SQL/stack/provider secrets | U/H: preserve failure validation guard |
| JR-TC-015 | S2–S3 | QUEUED, hai DB connections cho claim/cancel | Tạo competing claim/cancel theo barrier/lock có bounded timeout | Chỉ outcome hợp lệ: claim thắng → RUNNING + cancel 409; cancel thắng → CANCELLED + claim không lấy Job đó; không có overwrite RUNNING thành CANCELLED từ stale read | D/H: serialize cancel eligibility against worker claim |

### Assertions bổ sung và cách chứng minh

- Check `Object.hasOwn(dto, 'error') === false` ở non-failure, không chỉ error falsy.
  Chạy validator thật trên DTO/response; kiểm tra literal status/error code theo S2/S3.
- Snapshot row/input/counts trước/sau rejected/replayed requests. History ai_runs và Profile versions
  giữ nguyên khi cancel; JR-TC-012 chỉ tạo một successful Profile/run theo lifecycle hiện có.
- JR-TC-015 dùng transaction locks/barriers hoặc orchestration DB có thể chứng minh critical ordering,
  không dựa random sleeps hay test-private hook buộc một implementation cụ thể. Timeout phải làm FAIL
  với diagnostics. Nếu không dựng được race meaningful thì báo thiếu proof, không đổi thành unit test giả.
- Case mapping U/H không thay proof DB của D/H. Test fake repository alone không chứng minh atomicity.
- Version/revision/stale creative context/controlled variants N/A: task không thay approved artifact,
  context generation hoặc experiment. Existing regressions vẫn chạy để phát hiện collateral effects.

### Harness và evidence

Theo isolated harness trong tests/database/foundation.test.ts: PostgreSQLContainer image đang dùng
`pgvector/pgvector:0.8.6-pg18-bookworm`, credentials test cục bộ, createDatabaseContext với container URI,
migrateDatabase hiện có, teardown đóng pool và dừng container của test. Chỉ tắt Ryuk theo convention
đã có khi suite tự sở hữu cleanup. Không đọc .env hoặc dùng DATABASE_URL cho mutation fixture.

Trước runtime edits, ghi baseline từng Case ID trong Active teamwork summary với command/exit,
assertion failure và nguyên nhân. Expected JR-TC-001/009/010 bắt được lỗi; đây là kỳ vọng, chưa phải RED.
Test setup/import/Docker failures là UNAVAILABLE. Sau sửa, ghi file/title thực tế, final PASS/FAIL và
counts; bảo toàn baseline để reviewer đối chiếu. Đừng ghi evidence hoặc secret vào matrix frozen này.

<a id="job-remediation-cases"></a>

## Job remediation cases

Revision v1, 2026-10-08. Task [JOB-REGRESSION-BE-02](qa-strategy.md#job-remediation-cases) **DRAFT**.
Scenario definition READY; new automated assertions NOT_WRITTEN; baseline/final NOT_RUN.
Existing tests are present, but their legacy PASS does not satisfy the new assertions automatically.

This additive matrix preserves [original JR-TC-001..015](qa-strategy.md#job-cases).
Sources: foundation.json Job/Error/ArtifactRef; public OpenAPI Job get/retry/cancel/Profile state;
[API lifecycle](../../contracts/README.md#api-conventions); [testcase policy](qa-strategy.md#backend-testcase-workflow).
Sources determine observable outcomes; this document does not change wire/state semantics.

### Mapping and fixtures

- U/H: tests/job-regression.test.ts; real ProductProfileApplicationService + jobDto + Fastify inject
  for positive HTTP; fake repository/provider only at explicit boundaries. Direct invalid DTO injection
  remains a separate validator guard, not cancel acceptance.
- D/H: tests/database/job-regression.test.ts; repository/application/HTTP and own PostgreSQL container.
- Fixture owners A/B; valid UUIDs, ProductInput, provider descriptor and dates. SUCCEEDED has real
  persisted Profile + ArtifactRef `{ kind: 'PRODUCT_PROFILE', id, version }`, not invented URI fields.
- Seed failed AI run/history before cancel, and compare snapshots/counts afterward. Retry happy path
  preserves failed run and creates exactly one new successful run/Profile; accepted Job ID/payload stable.
- Same container per suite is fine with beforeEach reset of test-owned fixtures and awaited actor cleanup.
  No unconsumed queued Job from another case; no dependency on execution order.

### Required remediation cases

Every row starts baseline NOT_RUN / final NOT_RUN. Test title includes the literal JRR-TC-ID.
Original JR IDs remain mapped to their actual assertions after revisions.

| Case ID | Source / original mapping | Given | When | Then: API + DB assertions | Mapping |
|---|---|---|---|---|---|
| JRR-TC-001 | Job schema; JR-TC-001 | Real service/mapper with explicit fake persistence returning clean CANCELLED record | POST cancel via Fastify inject | 200, same ID/state, absent error/result, valid Job; record called owner/ID; explicitly no claim of SQL persistence | U/H: positive cancel response |
| JRR-TC-002 | Outbound validation; JR-TC-014 guard | Inject invalid CANCELLED DTO containing error | POST cancel | 500 INTERNAL_ERROR safe envelope; keep validator assertion; use separate guard name and do not count it as positive JR-TC-001 | U/H: validator negative guard |
| JRR-TC-003 | Fixture isolation; JR-TC-007/012/015 | Run ownership case leaving queued work within its fixture, then prepare next case | Reset own fixture; run retry case alone and in full suite | Worker processes exact target ID; no foreign queued input; both runs same outcome; teardown awaits all actors | D/H: independent worker fixtures |
| JRR-TC-004 | JR-TC-001/004/006/007/009/011/013 | Valid success result/error plus non-empty failed-run history | Cancel/replay/reject/read operations | Exact expected status; errors cleared only on cancel; rejected/read/replay snapshots unchanged; result/input/history preserved; no fabricated DTO fixture | D/H: state and history integrity |
| JRR-TC-005 | JR-TC-012; same-ID retry/replay | FAILED_RETRYABLE attempt=1; valid fake provider paused by test-owned provider barrier after claim | Retry; replay QUEUED; claim; replay RUNNING; release provider; replay SUCCEEDED | Same ID/input; attempt only becomes 2 on claim; one new successful run/Profile; no errors in non-failure states; replay changes no data | D/H: full retry replay lifecycle |
| JRR-TC-006 | Retry eligibility, cancellation terminal; new defect | FAILED_RETRYABLE; controlled cancel wins while retry request is already in flight | Release observed DB lock barrier after both actors reached required phases | Cancel 200 CANCELLED; retry 409 JOB_NOT_RETRYABLE; final CANCELLED, no errors, no extra attempt/artifact, immutable payload/history; stale retry must not revive Job | D/H: cancel wins overlapping retry |
| JRR-TC-007 | Same sources; valid serialization | FAILED_RETRYABLE; controlled retry wins before overlapping cancel | Execute both actors with observed ordering | Retry 200 QUEUED, then cancel 200 CANCELLED; final CANCELLED; no extra attempt/run/Profile; preserve ID/input/history | D/H: retry wins overlapping cancel |
| JRR-TC-008 | JR-TC-015, RUNNING not cancellable | QUEUED; real worker claim owns Job before mutation is allowed to commit | Start overlapping cancel; release observed barrier | Exact target claimed RUNNING; cancel rejects JOB_NOT_CANCELLABLE / HTTP 409; final RUNNING, attempt=1; no cancellation overwrite | D/H: claim wins overlapping cancel |
| JRR-TC-009 | JR-TC-015, claim SKIP LOCKED eligibility | QUEUED; cancellation has target Job lock | Start real competing claim; release barrier | Cancel returns CANCELLED; worker must not claim target; no unrelated queued fixture to masquerade as success; final attempt=0 | D/H: cancel wins overlapping claim |
| JRR-TC-010 | Retry idempotency/ownership | Two overlapping retries on same FAILED_RETRYABLE plus foreign/missing and non-retryable requests | Serialize two valid retries; run negative commands | Both valid retry responses same QUEUED Job, no attempt increase/new Job; foreign/missing 404, CANCELLED/FAILED_FINAL 409; negative/replay rows unchanged | D/H: concurrent retry and guards |

JRR-TC-004 expands assertions inside original cases; it does not require one large combined test.
Auth JR-TC-008 and mapper/error JR-TC-010/011/014 remain mandatory existing regressions.
Artifact versioning/stale creative context/variants remain N/A for this lifecycle-only task.

### Observable concurrency protocol

Use independent actor pools/connections (one connection per actor), known backend PID, coordinator
connection and actual `pg_blocking_pids` / `pg_locks` observation. A small polling interval can observe
a condition; elapsed sleep alone is never evidence that a phase was reached. Bound every wait and
print safe actor/Job/state diagnostics on timeout; always release coordinator locks in finally.

The proposed harness protocols below are design proposals, **not executed DB evidence**:

1. Retry/cancel: coordinator locks target row in a transaction; enqueue cancel first and observe its
   DB lock wait; enqueue retry and observe its pending mutation/locking phase. Release coordinator.
   Validate actual ordering and final outcomes. Existing retry reads stale state before its blocked
   UPDATE; repaired retry must classify authoritative CANCELLED after lock release. Reverse actor
   order for JRR-TC-007. If the chosen SQL strategy changes where an actor blocks, adapt technical
   phase observation without changing expected product outcome.
2. Claim/cancel: coordinator may hold `LOCK TABLE jobs IN SHARE MODE` in the fixture DB to allow
   the worker locking SELECT while pausing its UPDATE. Observe worker waiting at its UPDATE before
   starting cancel, then release coordinator. This aims to exercise the original stale-cancel window
   with the real claim method. Reverse actors for cancellation-first; classify a skipped/blocked
   claim explicitly. Verify lock graph/order; reject an unproven interleaving rather than calling PASS.
3. Do not force races with schema triggers, injected sleeps inside business code, private-method
   interception or a detached synthetic worker update in place of actual claim. Random stress may
   supplement the controlled tests, not replace them. Isolate target queued fixture for every run.

PostgreSQL documents the table-lock compatibility used by this proposal and row locking behavior in
[Explicit Locking](https://www.postgresql.org/docs/18/explicit-locking.html); blocker inspection is in
[System Information Functions](https://www.postgresql.org/docs/18/functions-info.html).
The orchestration design is an inference from those mechanisms and still needs runtime verification.

### Evidence rules

Pin original and additive hashes plus contract commit when task activates. Before runtime edits,
run positive/negative tests and deterministic PostgreSQL retry race: record existing correct behavior
GREEN, new regression RED only when asserted behavior really fails. Docker/import errors UNAVAILABLE.
No historical RED is invented for BE-01's missing SQL baseline.

Final report maps every JR/JRR ID to file/title/command/results. DB proof cannot be replaced by
unit fake persistence or number of authored lines. Preserve negative guard, compare non-empty history,
check no writes on rejects/replays, and rerun focused then full DB suites.

<a id="suite-catalog"></a>

## Suite catalog

Purpose: verify boundary contracts and observable behavior with isolated data.

- Root `*.test.ts`: domain, contracts, mappings, provider selection, and legacy foundation regression.
- `database/`: PostgreSQL 18 + pgvector Testcontainers integration.
- `frontend/`: Vitest/jsdom TanStack Query behavior.
- `e2e/`: Playwright against Fastify, PostgreSQL, and the production frontend bundle.

Tests must not use production data or credentials. A build is not a substitute for DB/browser checks; failures must not be hidden by snapshot updates.

Behavioral backend tasks follow the [Test Contract workflow](qa-strategy.md#backend-testcase-workflow).
Prepare source-grounded scenarios and Case-ID tests before implementation; record their baseline
and final results in the active task. Mutation fixtures must be isolated, never the shared Neon
DATABASE_URL. Existing meaningful GREEN tests protect preserved behavior; missing setup is not RED.

Creative Angle adds root contract/policy/provider/HTTP tests, real PostgreSQL batch/ONE selection/
history/stale-context/retry concurrency, frontend rendering and mutation/error coverage, and a
production-bundle browser scenario for generation → hard reload → explicit confirmation →
hard reload. Browser captures both themes at four responsive sizes. Vitest uses automatic JSX
runtime, matching the application build, for real page component tests.

Error-path coverage is split by boundary: frontend tests exercise safe body parsing, content types, empty/truncated responses, network/abort/timeout classification and Vietnamese mapping; root tests verify Fastify sanitization, request IDs, typed repository errors and the Vite proxy fallback; database tests retain persistence and recovery guarantees. Assertions must reject raw browser, Ajv/schema, SQL and provider messages in public/UI output.

<a id="browser-acceptance"></a>

## Browser acceptance

Purpose: prove the approved five-step UX across the real local HTTP/database boundary:
Sản phẩm → Thiết lập creative → Creative Angle → Script & Storyboard → Biến thể.

`product-flow.ts` observes the UI's real job acceptance and automatic Profile confirmation.
It verifies persisted Profile identity, provenance, successful job/result, immutable approval,
the downstream Setup prerequisite and hard-reload recovery using existing public API reads.
It never creates or confirms the Profile on behalf of the UI. There is no standalone Profile
step or legacy review-route bypass. `product-profile.spec.ts` captures the resulting Setup
workspace at four target viewports in both themes. `creative-setup.spec.ts` retains draft saving,
current unsaved-value confirmation, approved-version/readiness and reload coverage.
The suite uses the deterministic fake provider and a local non-production token injected by
the Vite preview proxy.

Run with `npm run test:e2e` while the project PostgreSQL service is healthy. Browser artifacts live under ignored Playwright output folders.
### Creative Angle runtime

`creative-angle.spec.ts` separates two guarantees:

- The UI flow selects a presented direction, explicitly continues, and must persist ONE
  confirmed backend Angle and recover readiness after reload. Four-card presentation does
  not authorize replacing persisted approval with local selection. This test must fail if
  the routed UI does not use the existing backend API; it is not skipped or marked expected-fail.
- A separately labelled public-API regression preserves three-candidate generation,
  regeneration, immutable context IDs, ONE confirmation and hard-reload persistence. Its
  success is not evidence of UI integration.

Tests use real Fastify/PostgreSQL and the production bundle. UI captures light/dark at
375×812, 768×1024, 1440×900 and 1920×1080. `RECUT_E2E_FRONTEND_PORT` isolates an existing dev session;
default remains 5173, API remains 3001. Tests never reuse a user's server implicitly.

## Historical evidence

<a id="auth-cases"></a>

## Backend Auth v2 cases

The source-grounded AUTH-BE-02 Test Contract was accepted under
[AUTH-BE-02](../../tasks/AUTH-BE-02.md), after C1 guard and C2 contract activation.
The exact policy is the immutable [Auth v2 manifest](../../contracts/frozen/auth-contract-v2.json).
Use local asymmetric JWT/JWKS fixtures, controlled time and owned PostgreSQL Testcontainers.
An HTTP claim must exercise the actual Fastify hook; a database claim must inspect owned rows.
For first-request races, observe the actual application request blocked by PostgreSQL
(`pg_blocking_pids`), rather than infer ordering from `Promise.all` or sleeps. No shared Neon
mutation or live provider call is part of this suite. Earlier candidate wording and RED evidence
remain recoverable from the parent Git history; the following mapping is the active oracle.

| Case ID | Required observation | Test surface |
|---|---|---|
| AUTH-BE-02-TC-001 | Missing `exp` on an otherwise trusted JWT gives 401 and no work | Verifier + HTTP |
| AUTH-BE-02-TC-002 | Expiry boundary rejects at exactly `exp + tolerance`; rejected calls do not write | Verifier + HTTP + DB |
| AUTH-BE-02-TC-003 | Missing/invalid `iat`, invalid timestamps and lifetime over 900 seconds give 401 | Verifier + HTTP |
| AUTH-BE-02-TC-004 | Missing/invalid `AUTH_MODE` fails before DB connection/listen; dev and Supabase do not fall back | Config + startup |
| AUTH-BE-02-TC-005 | Invalid issuer/audience/JWKS URL or tolerance fails before DB/listen | Config + startup |
| AUTH-BE-02-TC-006 | Token `jku`/`x5u` and wrong issuer cannot redirect trusted JWKS requests | Verifier + HTTP + DB |
| AUTH-BE-02-TC-007 | Warm-cache unknown keys return 401 with bounded JWKS fetches within 30 seconds | Local JWKS counter + HTTP |
| AUTH-BE-02-TC-008 | Rotation succeeds after cooldown; unknown key is 401, provider outage 503, no fail-open/write | Local JWKS + HTTP + DB |
| AUTH-BE-02-TC-009 | Same-email/different-sub collision is safe 409; original owner unchanged, no partial rows | Fastify + owned DB |
| AUTH-BE-02-TC-010 | A committed disabled user gets 401 on the next request without a new business write | Fastify + owned DB |
| AUTH-BE-02-TC-011 | Two first requests for one sub yield one user, correct owner and no false collision | Fastify + PostgreSQL barrier |
| AUTH-BE-02-TC-012 | 401/409/503/500 use safe Error envelope/request ID, with no token/email/SQL/stack leakage | HTTP + captured logs |
| AUTH-BE-02-TC-013 | Production `composeApp` in Supabase mode rejects dev token and never seeds dev user | Shared composition + owned DB |
| AUTH-BE-02-TC-014 | Cross-owner project/Job access stays 404 and does not leak tenant data | HTTP + existing regressions |

AUTH-CG-001..010 guard immutable predecessor/successor identity, digest and CLI failure behavior;
AUTH-CA-001..004 record the approved public security/error transition. Their frozen approvals
are [AUTH-CONTRACT-GUARD-02](../../tasks/AUTH-CONTRACT-GUARD-02.md),
[AUTH-CONTRACT-ACTIVATE-03](../../tasks/AUTH-CONTRACT-ACTIVATE-03.md) and
[AUTH-CONTRACT-REPAIR-04](../../tasks/AUTH-CONTRACT-REPAIR-04.md); run
`contracts:validate`, `contracts:check` and the governance negative fixtures for contract changes.
Historical Auth run counts in the task reports are not fresh merged-branch results.

## Historical evidence

Pinned Git 017379772df4e9d6fe5af45580d88681b8ebc9c5 retains original 55 teamwork documents, both Job remediation plans and the original DONE task reports. JR/JRR and Script case matrices above retain all Case IDs and expected API/domain/DB effects. Historical architect→tester baseline→coder→tester feedback→architect acceptance authorization was for Job BE-01, not every future task or permission to rerun obsolete code. BE-01 did not supply the originally required empirical SQL RED; later BE-02 evidence closed Job P0 without inventing it. Verified 2026-10-09 independent focused reruns: Node 13/13, PostgreSQL 17/17; source-bound full Node 58/58, PostgreSQL 33/33 and retry lifecycle 1/1. These are historical, not fresh results of this migration.

OpenAI/Gemini live captures are already preserved in tracked ai/evaluation/control-script-live-report.json and control-script-gemini-report.json; compare original capture/hash, never overwrite failed evidence or invent usage/fees. Historical UI visual assertions are recoverable from current-state at the pinned Git revision; obsolete local screenshot/helper files are not current acceptance gates.
