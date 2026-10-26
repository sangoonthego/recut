---
task_id: CS-BE-01
task_type: BE
owner: BE
feature: Control Script backend test-first acceptance commitment
status: PARTIAL
allowed_paths:
  - tasks/CS-BE-01.md
  - tests/control-script.test.ts
  - tests/control-script-domain.test.ts
  - tests/control-script-application.test.ts
  - tests/database/control-script.test.ts
  - server/src/modules/control-script/**
  - server/src/app/composition/backend.ts
  - server/src/app/bootstrap/start-backend.ts
  - server/src/fastify-app.ts
  - server/src/shared/persistence/postgresCreativeAngleRepository.ts
  - tests/backend-architecture.test.ts
  - server/src/app/server/swagger.ts
  - server/src/shared/persistence/postgresProductProfileRepository.ts
  - server/src/shared/persistence/postgresCreativeSetupRepository.ts
  - server/src/modules/product-profile/repository.ts
  - server/src/modules/creative-setup/repository.ts
  - server/src/modules/creative-angle/repository.ts
  - server/src/workflows/generate-product-profile/service.ts
  - server/README.md
protected_paths:
  - src/**
  - public/**
  - tests/frontend/**
  - tests/e2e/**
  - server/src/app/server/http.ts
  - server/src/shared/database/**
  - server/src/shared/errors.ts
  - server/src/shared/kernel/**
  - server/src/infrastructure/**
  - server/src/integrations/**
  - server/src/workflows/creative-setup/**
  - server/src/workflows/creative-angle/**
  - server/src/workflows/generation/**
  - server/src/workflows/generate-product-profile/mappers.ts
  - server/src/modules/auth/**
  - server/src/modules/foundation/**
  - server/src/modules/product-profile/*/**
  - server/src/modules/product-profile/index.ts
  - server/src/modules/creative-setup/*/**
  - server/src/modules/creative-setup/index.ts
  - server/src/modules/creative-angle/*/**
  - server/src/modules/creative-angle/index.ts
  - server/src/modules/job/**
  - server/src/modules/experiment/**
  - server/src/app.ts
  - server/src/main.ts
  - ai/**
  - contracts/**
  - database/**
  - scripts/**
  - tests/governance/**
  - tests/fixtures/**
  - .agents/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - docs/product/control-script-contract.md
  - docs/quality/qa-strategy.md
  - database/README.md
  - contracts/README.md
  - contracts/fixtures/control-script-v1.json
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-cancellation-v1.1.json
generated_paths: []
compiler_cache_untrack_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: Required living snapshot for approved G1 tests and actual baseline
    intent_preserved: Documentation only; no runtime, contract, schema, FE, AI or
      other task authority expansion
    validation: Docs/metadata/complete original inventory delta and authority/hash
      checks plus independent review
---

# Control Script Backend Implementation Plan

> **Current authority:** [CS-MVP-M1 package approval, 2026-10-25](#cs-mvp-m1-approval-20261025) approves the [CS-MVP-M1 plan](#cs-mvp-plan-20261024) with one checkpoint after M0. M0 (contract v1.2 + MVP test rebase + baseline) is authorized now; M1..M4 source scope opens only after the human M0 review.

> **Historical G1 execution:** [Human-approved G1](#human-authorized-g1-execution--2026-10-24) and [G1 results](#g1-execution-checkpoint--2026-10-24). Earlier PREPARE/REVIEW/G1-closed passages are historical. Four tests are written and source-bound baseline is recorded; server/** remains HARD_PROTECTED until separate G2 approval.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for approved Native execution, or superpowers:subagent-driven-development when that method is explicitly selected. Implement task-by-task with the checkpoints below; this document alone grants no runtime/source authority.

> **Historical planning entry (superseded):** Read the [detailed JSONB protocol proposal](#jsonb-replay-protocol-v1) first, then the [approved JSONB direction](#jsonb-command-replay-2026-10-22), [PREPARE_FIX findings](#prepare-fix-candidate-2026-10-22) and [Direct-await plan revision3](#direct-await-plan-revision3). The table and result-Script carrier sketches are historical proposals; the new Job-sidecar design is PROPOSED for human review, not implementation authority.
> The2026-10-20 human decision rejects tombstone/durable result-redelivery work for the current scope.
> Earlier decision packets, including revision2's tombstone/optional-attempt/clock proposals, are
> historical and not implementation instructions. Cancellation successor remains REVIEW; this
> documentation synchronization does not open G1/G2 or authorize source/test/schema edits.

**Goal:** Kiểm thử trước rồi triển khai vòng đời Control Script qua năm API và reused Jobs, bảo toàn dữ liệu/nghiệp vụ hiện có.

**Architecture:** Module Control Script mới theo Clean Architecture/Ports & Adapters; Domain thuần, Application dùng port, HTTP/persistence/AI là adapter, app composition ghép dependency. Legacy Profile/Setup/Angle không bị di chuyển hoặc refactor cùng task.

**Tech Stack:** TypeScript, Fastify, node:test/tsx, Drizzle/PostgreSQL 18 và Testcontainers hiện có; provider fake/offline. Không cài framework/dependency mới trong kế hoạch cơ sở.

**Spec:** Test Contract trong file này, docs/product/control-script-contract.md, frozen Control Script V1 và QA control-script-cases. Trạng thái thiết kế/kế hoạch: PROPOSED, chờ review; không sửa frozen sources.

## Objective

Lập Test Contract và kiểm thử trước cho Control Script BE. Test là điều kiện nghiệm thu độc lập với cách triển khai: chốt Given/When/Then, kết quả HTTP và dữ liệu trước; viết test, ghi nhận baseline; sau đó mới đề nghị mở giai đoạn sửa code BE. Đây không phải thay đổi public contract.

## Context

Ủy quyền ngày 2026-10-18: người dùng làm BE, không được đụng FE, muốn viết test trước như bản cam kết. Người dùng xác nhận cho phép API/unit và PostgreSQL Testcontainers cô lập, không dùng Neon chung. Hiện mới chuẩn bị bản cam kết để review; chưa có sự phê duyệt bản thiết kế kiểm thử này hoặc quyền triển khai runtime.

Yêu cầu tiếp theo cùng ngày: "Hãy lên kế hoạch chi tiết cho task này" cho phép bổ sung kế hoạch vào hồ sơ hiện có. Đây là quyền viết/review kế hoạch, không gỡ server/** khỏi HARD_PROTECTED và không cho phép tạo source/test/Git changes ngay lúc lập kế hoạch.

Yêu cầu điều phối tiếp theo cùng ngày chọn A0 + subagents theo dispatch packet và PREPARE → G1 → G2 → G3 → G4. Quyền hiện tại chỉ cho A0 cập nhật hồ sơ này, A1/A2/A6 review read-only; người dùng nói rõ không coi prompt điều phối là duyệt G1/G2. Không đổi frontmatter authority hoặc original inventory. Phương thức subagent đã được chọn; test/runtime scope vẫn chưa mở.

HEAD chuẩn bị: e19ffbedac1e52cc50b26441c9dd3e481fd542d5. Worktree trước task sạch; nhánh hiện có fix/db-snapshot-task-lifecycle. Không tạo nhánh/commit/push trong giai đoạn này. Không đổi ngược các task đã đóng.

Yêu cầu ngày 2026-10-19: "Đối chiếu lại kế hoạch với phần khởi tạo/HTTP vừa thay đổi khi thêm Swagger" chỉ cho phép audit và cập nhật kế hoạch PREPARE này. Swagger là thay đổi đã được duyệt riêng trong BE-SWAGGER-UI-01. Không coi yêu cầu đối chiếu, test Swagger đã PASS hoặc review A6 cũ là G1/G2. Giữ nguyên frontmatter authority, 31 nhóm Test Contract và sáu frozen source pins; giữ nguyên mọi baseline/evidence cũ.

## Audit Before Change

Đã đọc BE entry, skills, semantics Control Script, QA testcase-first/starter matrix và DB safety. Source audit sau Swagger: buildFastifyApp chưa có năm route Script; composeBackend chỉ ghép Profile/Setup/Angle và hai loại worker; composeApp là production-shared assembly có thể nhận owned DatabaseContext và không tự bật listener/worker. buildFastifyApp có optional httpOptions ở argument thứ năm; composeApp chuyển dev/non-production documentation options vào factory này. Chỉ GET/HEAD của registered docs routes có metadata recutPublicDocs mới được miễn auth; business/unknown routes vẫn bị global auth kiểm tra. 401 của request thiếu token không chứng minh route Script đã được triển khai; GET /docs/json chứa năm operation cũng không chứng minh handler tồn tại. Tests cũ có một số import FE; test Script mới chỉ dùng BE/contracts, không chỉnh các test FE đó. Chi tiết tương thích và bằng chứng phân biệt thay đổi Swagger có sẵn nằm ở addendum cuối file.

## Scope

Giai đoạn hiện tại: Test Contract revision 1 và detailed plan revision 1.1 PROPOSED (đối chiếu tương thích sau Swagger) để người dùng review. Giai đoạn test tiếp theo, sau khi chốt bản này: fixtures nội bộ, executable tests, baseline có log/Case-ID và phân loại RED/GREEN/UNAVAILABLE. Kế hoạch bổ sung nhóm Application-unit riêng; file này chỉ là đề xuất cho authority revision, chưa thuộc allowed_paths hiện tại. Không viết runtime để làm test xanh trong giai đoạn test-only.

## Out of Scope

FE/UI/browser/Playwright, chỉnh src hoặc assets; AI implementation/live/paid providers; thay schema/migration/snapshot/contracts/generated files; cài dependency; kết nối hoặc mutate Neon/shared-dev; sửa runtime BE; sửa checker để nhận DONE; Git mutations. Giới hạn server/** là HARD_PROTECTED của giai đoạn test-first này. Muốn sang implementation phải có explicit human revision với phạm vi source cụ thể và baseline authority mới; không tự gỡ protection khi user chỉ duyệt Test Contract.

## Allowed Paths

tasks/CS-BE-01.md là artifact được tạo ở bước này. Ba test path còn lại là ánh xạ dự kiến của bước test-first; chưa tạo file rỗng, test.skip hoặc production placeholder. API/unit thuộc tests/*.test.ts; DB thuộc tests/database/*.test.ts theo runner/ownership hiện có.

## Protected Paths

Toàn bộ frontmatter protected_paths là hard protection. Không sửa FE kể cả để thuận tiện test hoặc chứng minh end-to-end. Source/shared contracts và SQL vẫn giữ nguyên. Không sửa expected values để hợp thức hóa lỗi implementation.

## Implementation Requirements

1. Cố định oracle theo frozen IO và semantics; test name chứa Case-ID và biến thể cụ thể.
2. Expected status/code/value phải được suy ra từ nguồn, không gọi chính hàm production để tính expected, không sao chép validator reference của governance thành implementation.
3. Test API dùng app thật, production-shared composition khi cần persistence; chỉ thay dependency chậm/ngoài hệ thống ở biên provider. Không mock chính kết quả API hoặc transaction đang được kiểm tra.
4. Fake provider xác định input/output, không gọi AI thật. Unit tập trung quy tắc BE thực sự; schema-only GREEN không thay được semantic/DB proof.
5. Baseline phải chạy trước mọi runtime edit. Missing import, lỗi biên dịch, Docker chưa chạy, lỗi quyền hoặc kết nối là UNAVAILABLE/setup failure, không tính behavioral RED.
6. Request đã auth, resource/prerequisite hợp lệ nhưng route còn thiếu có thể cho behavioral RED (404 thay cho response đã chốt). Phải kiểm tra setup độc lập; request thiếu token nhận 401 chưa chứng minh route tồn tại.
7. Race proof dùng request thật và PostgreSQL barrier/pg_blocking_pids; không dùng Promise.all/sleep đơn thuần như bằng chứng serialization. Không tạo bản sao logic ứng dụng chỉ để test.
8. SQL setup chỉ chạy trên container URI do suite tự sở hữu; không đọc fallback DATABASE_URL từ .env. Cleanup đóng app/pool/container trong finally/after, không reset DB ngoài container.

## Test Contract

**Revision 1 — PROPOSED, chờ review.** Automated mapping: PLANNED; test files NOT_WRITTEN; feature baseline/final NOT_RUN. Không khai nhận test PASS hoặc cam kết đã FROZEN. Nguồn normative là frozen contracts và semantics hiện có; thay đổi public behavior cần CONTRACT authority riêng.

### Nguồn và binding

Source commit e19ffbedac1e52cc50b26441c9dd3e481fd542d5. SHA-256 dưới đây dùng UTF-8 với CRLF được chuẩn hóa thành LF; semantic member digests trong frozen manifest vẫn là authority, không bị thay bằng hash tài liệu.

| Nguồn | SHA-256 chuẩn hóa LF |
|---|---|
| contracts/frozen/control-script-v1.json | e01ecd335de0fe05c9a228943d3ea0699bff271a2937afede22e8345abca1fd1 |
| docs/product/control-script-contract.md | 9b3c5adde2bc54e17b69ee4bb1742c52c7c48354b8160e90ae76843630f2fe8f |
| contracts/openapi/public.json | b15bc80fea692339b2fb17b88e976ba76b1de3820ca60368a76e729232e2e46b |
| contracts/openapi/internal-ai.json | 8c5cc24b95bace0cc34161b8d51901cc6ecf063c817b8eda5ab485b9856e9b12 |
| contracts/schemas/foundation.json | f198811f186cf13fec887dc94112933f8c90e9a863c3a810b002c1c1a8cb3e16 |
| contracts/fixtures/control-script-v1.json | 22aade265186d450573984429cf812634983ce45eedb416144990eea554b1ab4 |

### Biên nghiệm thu và file test dự kiến

| Nhóm | Mục tiêu | File dự kiến |
|---|---|---|
| API | Năm Script API, reused Job API, auth, body/header, status/code/envelope, DTO privacy | tests/control-script.test.ts |
| Unit BE | Timing ms, source evidence, Setup locks, context/provenance consistency, lifecycle decisions qua BE semantic boundary sau khi seam được chốt | tests/control-script-domain.test.ts |
| Application unit (plan proposal) | Use case thật với fake ports: prerequisite/context/replay/revision/lifecycle/retry decisions | tests/control-script-application.test.ts, chỉ tạo sau scope revision được duyệt |
| API + PostgreSQL | Production-shared assembly, persisted state/history/scenes/ai_runs/jobs, replay, transaction, concurrent requests, restart/recovery | tests/database/control-script.test.ts |

Năm operation đã đóng băng: GET /api/v1/projects/{projectId}/control-script; POST /api/v1/projects/{projectId}/control-scripts/generate; GET và PUT /api/v1/control-scripts/{scriptId}; POST /api/v1/control-scripts/{scriptId}/confirm. Tái sử dụng GET Job, POST retry và POST cancel hiện có. Không thêm list endpoint hoặc Job API mới.

### Fixture và invariant chung

- Từ frozen fixture: input/result/draft/approved/editFork/emptyState/readyState/staleState/jobAccepted/jobs/generate/update/confirm. Chỉ dùng các mẫu phù hợp nguồn; DB fixtures dùng UUID thật, identity/version/context/inputDigest được ánh xạ đồng bộ, không đưa ID minh họa như project-1 vào cột UUID.
- Ít nhất hai owner, hai project độc lập; Profile/Setup approved, selected Angle thuộc đúng authoritative generation. Mỗi negative case giữ auth/body/key/context khác hợp lệ để đo đúng nguyên nhân.
- Lưu snapshot trước/sau theo project: scripts, script_scenes, jobs, ai_runs và upstream versions. Rejected command phải giữ các business rows bất biến; không claim toàn DB bất biến nếu setup/Auth provisioning được phép tạo user riêng.
- Approved content/revision/provenance/confirmedAt và lịch sử phải bất biến; server tự suy ra readiness. Không có draft/artifact version được publish khi generation thất bại/cancel/stale. Không đo tác động FE.

### Matrix cam kết

Nguồn cho từng dòng: QA control-script-cases cùng mục semantics được ghi ở cột Source. A=API, U=unit BE, D=API/DB. Mọi dòng hiện NOT_WRITTEN / NOT_RUN; một dòng là nhóm, không phải tuyên bố chỉ có một assertion.

| Case-ID / Source | Given → When | Then và DB effects bắt buộc | Mapping |
|---|---|---|---|
| CS-TC-001 / Public Endpoints, existing Auth | Thiếu/invalid Bearer → năm Script và ba Job operation | 401 UNAUTHORIZED, safe envelope; không đọc/sửa owned business rows. Kiểm route tồn tại độc lập ở CS-TC-025. | A,D |
| CS-TC-002 / owner conventions | Owner B gọi project/script/job của A, phần còn lại hợp lệ | 404 NOT_FOUND, không lộ content/existence, không mutation; tách đủ từng operation. | A,D |
| CS-TC-003 / context resolution | Thiếu/chưa duyệt Profile, Setup hoặc selected Angle không khớp → generate | 409 PROFILE_NOT_CONFIRMED / CREATIVE_SETUP_NOT_CONFIRMED / CREATIVE_ANGLE_NOT_CONFIRMED; không Job/input/script mới. | A,D |
| CS-TC-004 / Async Job Semantics | Approved context, không active Job → generate {} + key K | 202 JobAccepted đúng schema + Location; một QUEUED Job và immutable input, chưa draft/approval. | A,D |
| CS-TC-005 / replay | Cùng K, cùng resolved context → generate lại, cả khi Job cũ đã hoàn tất | Cùng Job ID/input, không nhân Job/artifact/version; không giả định replay luôn trả latest Job. | A,D |
| CS-TC-006 / replay + context | K đã được nhận cho context cũ → generate K với resolved context mới | 409 IDEMPOTENCY_CONFLICT, giữ nguyên Job/input cũ; khác save/confirm/retry stale ở CS-TC-019. | A,D |
| CS-TC-007 / active work | Có QUEUED/RUNNING Script Job → generate key mới/save/confirm cạnh tranh | 409 SCRIPT_GENERATION_ACTIVE theo precedence; chỉ một active Script Job/project, không partial artifact. | A,D/race |
| CS-TC-008 / Request Schemas | Generate/PUT thiếu key, rỗng hoặc vượt 128 ký tự | 400 IDEMPOTENCY_KEY_REQUIRED; request còn lại hợp lệ, không business mutation. | A,D |
| CS-TC-009 / publication + Versioning | Valid fake result/current context → controlled worker completion | Một draft với monotonic version; scenes/run/Job SUCCEEDED + result.kind CONTROL_SCRIPT atomically; không auto approve. | U,D |
| CS-TC-010 / output/provenance validation | Output sai shape, semantic hoặc provenance → completion | FAILED_FINAL: AI_SCHEMA_INVALID / AI_SCRIPT_OUTPUT_INVALID / AI_PROVENANCE_MISMATCH tương ứng; không artifact/version; diagnostics không lộ API. | U,D |
| CS-TC-011 / Stale Context | Upstream đổi sau acceptance, trước completion | Không publish, không SUCCEEDED artifact theo context mới; history/approval bất biến. Terminal status/error code còn DN-001 dưới đây. | U,D |
| CS-TC-012 / draft editing | Current draft r, no active generation → PUT nội dung đổi + expectedRevision r | 200 cùng ID/version, revision r+1, userEdited=true; replace scenes đúng, Setup-owned fields giữ nguyên. | A,U,D |
| CS-TC-013 / no-op | Same draft/content/revision → PUT với key mới | 200 giữ ID/version/revision/userEdited; không tự tăng revision hoặc đổi generated provenance. | A,U,D |
| CS-TC-014 / revision conflict | Hai request cùng r, khác nội dung/key | Một save thành công, request còn lại 409 SCRIPT_REVISION_CONFLICT; không lost update/partial scenes. | A,D/race |
| CS-TC-015 / approved edit | Current approval A, không newer draft → PUT nội dung đổi | Draft ID/version mới, revision1, parentScriptId=A; A content/revision/confirmedAt/provenance bất biến và còn baseline trước confirm mới. | A,U,D |
| CS-TC-016 / persisted replay | Save K tạo r+1, sau đó key khác tạo r+2 → replay K | Trả persisted snapshot r+1; không overwrite r+2; GET state vẫn latest. | A,D |
| CS-TC-017 / confirmation | Latest current draft, đúng r, no active generation → confirm | 200 approved; supersede approval cũ atomically, chỉ một current baseline, readiness=true. | A,U,D |
| CS-TC-018 / confirmation replay | Current approved baseline cùng r → confirm lại | 200 unchanged; giữ content/revision/confirmedAt, không approval/version mới. | A,D |
| CS-TC-019 / stale context | Upstream đã thay sau script/approval → read/save/confirm/retry | History vẫn GET được; state readiness=false và omits approvedScript; stale mutation 409 SCRIPT_CONTEXT_STALE, không resurrect accepted input. | A,U,D |
| CS-TC-020 / Response Schemas | Owned project chưa có Script/Job → GET state | 200; projectId/contextCurrent/controlledVariantsReady đúng; absent objects bị omit, không null. Có context nhưng chưa script: contextCurrent=false. | A,D |
| CS-TC-021 / retry/recovery | Classified transient failures, budget/context current → retry/process/restart | Cùng Job ID/input; tối đa ba attempts, hết budget FAILED_FINAL; không duplicate artifact. Unclassified/config/schema failures không tự coi retryable. | A,U,D |
| CS-TC-022 / cancel | QUEUED/FAILED_RETRYABLE/CANCELLED và case RUNNING/terminal riêng | Eligible hoặc replay CANCELLED: 200 CANCELLED; RUNNING/other terminals:409 JOB_NOT_CANCELLABLE. Không result/error mâu thuẫn, không xóa artifact đã publish. | A,U,D |
| CS-TC-023 / atomicity | Fault giữa scenes/script/run/Job hoặc repeated completion | Rollback không half artifact; completion/recovery chỉ một version/result; history/approval cũ giữ nguyên. Fault seam phải chốt trước case thực thi. | D |
| CS-TC-024 / validation allocation | Invalid edits, closed-field overrides, malformed JSON/media, oversized body/result | 422 VALIDATION_ERROR; 400 INVALID_JSON;415 JSON_REQUIRED; incoming >64KiB:413 BODY_TOO_LARGE; generated edit projection quá lớn:AI_SCRIPT_OUTPUT_INVALID, không draft. | A,U,D |
| CS-TC-025 / all registrations + history | Auth hợp lệ, owned fixture → đủ năm Script API và historical GET | Assert response thực tế 200/202; 401 từ global auth không tính route proof. Historical stale/superseded version vẫn đọc được, không list endpoint mới. | A,D |
| CS-TC-026 / lifecycle guards | Superseded/nonlatest draft, approval đã có newer draft; revision/context còn lại hợp lệ | SCRIPT_NOT_EDITABLE / SCRIPT_NOT_CONFIRMABLE theo đúng operation và lifecycle source; không fork song song hoặc mutate history. | A,U,D |
| CS-TC-027 / precedence | Hợp lệ auth/resource; kết hợp stale context, replay, active Job, revision và lifecycle | Context trước mutation replay; replay hợp lệ trước active-work conflict; revision/lifecycle sau đó theo SOT. Tách explicit inputs để không nhầm parser/auth errors. | A,U,D |
| CS-TC-028 / exact semantics | Timing/claims/evidence/CTA/product-visibility variants | Reject gap/overlap/duplicate ID/sub-ms, pointer sai/value sai, unsupported claims, Setup override hoặc invented CTA/offer; accept visual-only valid text and valid 1.001/27.333 timing when structurally allowed. | U,D |
| CS-TC-029 / privacy + read-only GET | Owned reads and error paths, logger captures private diagnostics | Public DTO không owner, provider credentials/config/raw IO/idempotency key; GET không mutate Script/Job, safe Error có requestId theo existing contract. | A,D |
| CS-TC-030 / regression | Existing Profile/Setup/Angle flows and Job APIs | Giữ nguyên old result kinds, auth/status/ownership/retry/cancel behavior; new CONTROL_SCRIPT dispatch không hijack old Jobs. Dùng existing BE suites, không sửa/import FE trong test mới. | A,D |
| CS-TC-031 / race + isolation | Retry/cancel/claim, concurrent generation/confirm, hai owner/project | Project/Job locking có bằng chứng blocking; reread authoritative state; không cancelled-job resurrection, duplicate version/current approval hoặc cross-project effect. | A,D/race |

### Biến thể tối thiểu cần tách trước khi viết test

- CS-TC-001/002: mọi operation, missing/invalid token, unknown ID vs other-owner ID; không gộp một representative route thay cho cả năm.
- CS-TC-003: từng prerequisite; selected Angle cũ dù đã selected; Profile/Setup version thay đổi. CS-TC-005/006/016: replay trước/sau completion, key khác target/body/context.
- CS-TC-007/014/017/031: QUEUED và RUNNING; hai key khác nhau; actual request bị chặn ở PostgreSQL barrier; assert toàn bộ before/after snapshots.
- CS-TC-010/021: malformed JSON result, semantic/timing/evidence failure, taskId mismatch (AI_IDENTITY_MISMATCH), inputDigest/config/model/prompt/simulated mismatch, classified transient vs final configuration/unknown failure.
- CS-TC-019/020/025: chưa có prerequisite, current/stale draft, current approval, superseded history, queued/failed/cancelled/latest Job; omit field khác với null.
- CS-TC-024/028: mỗi closed field; 0/1/20/21 scenes; zero-based order, unique logical IDs, first0/lastduration, integer-ms tolerance 1e-6, visualDirection nonblank, at least one visible product, exact/nonexistent CTA, pointer syntax/resolution/value và unsafe claims trong mọi text/direction.

### Các điểm chưa được phép tự điền

- DN-001 — CS-TC-011: SOT chặn publish khi completion stale, nhưng phần đã đọc không chốt đủ exact terminal Job status/error code. Invariant không publish là bắt buộc; terminal assertion giữ UNRESOLVED cho tới khi đối chiếu đầy đủ frozen Job policy và existing recovery mapping, hoặc có CONTRACT decision nếu thật sự thiếu. Không tự thêm code/state.
- DN-002 — Unit semantic seam và fault-injection seam chưa được thiết kế trong runtime Script (module hiện chưa có). Cần chọn seam của BE thật trước unit/fault tests; missing import/placeholder không được ghi là behavioral RED. Hành vi trong matrix không đổi theo tên class/function được chọn sau này.
- DN-003 — Cơ chế nhận fake/adversarial Script output qua production-shared composition chưa tồn tại. Test harness phải pin seam trước các case worker/DB; không dựng app copy để giả lập production. Không sửa production code trong phase test-only này để lấp seam.

### Trình tự cam kết

Review Test Contract → chốt từng DN và fixture/seam cần thiết → viết API/unit/DB tests → chạy baseline trước runtime edit → phân loại RED/GREEN/UNAVAILABLE theo Case-ID → review bằng chứng → xin mở phạm vi implementation riêng → làm từng slice đạt GREEN → full regression + isolated PostgreSQL proof + review. Không đổi expected theo code sai; expectation chỉ đổi khi có nguồn/authority mới được ghi lại.

## Global Constraints

- BE-only: src/**, public/**, tests/frontend/** và tests/e2e/** giữ hard protection. Không thêm UI để chứng minh API, không chạy browser E2E cho task này.
- Giữ năm public operations, request/response/error/lifecycle semantics đã frozen. Không đổi contracts/** hoặc generated types. Chỉ typed HTTP/AI adapters dùng generated transport DTO; Domain/Application dùng kiểu nội bộ.
- Giữ accepted SQL/schema/snapshots/journal. Chỉ dùng storage hiện có: scripts, script_scenes, jobs, ai_runs; approved trong public/domain map rõ sang confirmed trong DB.
- Mọi DB mutation test dùng URI container do suite sở hữu, không đọc .env fallback. Không migrate/reset shared Neon; không tự bật Docker/cài image/dependency khi môi trường chưa được xác nhận phù hợp.
- Mặc định fake Script provider, public provenance simulated=true; không gọi OpenAI/Gemini/live services hoặc đổi provider activation của Profile/Angle.
- Không thêm dependency hoặc framework. node:test, Fastify inject, pinned Testcontainers và seeded boundary corpus đủ cho đợt đầu; mutation tool và live AI evaluation là follow-up riêng.
- Không đổi oracle để fit implementation. Setup/module-import/Docker failures là UNAVAILABLE; chỉ assertion chống hành vi thật mới là behavioral RED.
- Không tạo placeholder modules, export-all barrels, test-only production methods hoặc generic repository/framework không có consumer thật.
- Git branch/commit/push cần quyền riêng khi thực thi; user hiện chỉ yêu cầu kế hoạch. Đề xuất nhánh tính năng sau này: feat/control-script-backend.

## Review Focus

1. Auth hook trả 401 dù route chưa tồn tại: Task 1/6 phải có valid-owner/valid-resource requests chứng minh đủ năm route, không lấy auth-only GREEN làm feature proof (CS-TC-001/025).
2. Persisted JSONB có thể đổi thứ tự key: Task 3/4 phải đọc lại authoritative persisted input trước inputDigest/provider, giữ digest và accepted input giống nhau qua retry/restart; contextDigest dùng đúng tuple, không thay bằng canonicalJson (CS-TC-005/006/010/021).
3. Upstream đổi giữa acceptance/completion/confirm: Task 3/4/5 phải chặn stale publish/replay/mutation và giữ history; DN-001 chặn terminal assertion tới khi có authority (CS-TC-011/019/027).
4. Partial writes và concurrent edit/fork/confirmation: Task 2/5/7 phải quan sát DB trước/sau, dùng request thật + barrier/pg_blocking_pids, giữ một current approval và monotonic versions (CS-TC-014/015/017/023/031).
5. Boundary hợp lệ dễ bị từ chối hoặc lộ lỗi: Task 2/6 kiểm 1.001/27.333s, sub-ms invalid, UTF-8 64KiB, visual-only scenes, empty CTA, malformed media và safe error details (CS-TC-024/028/029).

## Proposed File Structure

Tất cả đường dẫn dưới đây là PLANNED, không tạo folder/file rỗng. Current allowed_paths/protected_paths không đổi bởi bảng này. Khi mở implementation, ghi exact expected paths và authority revision trước edit; không dùng server/** như blanket allow.

| Path đề xuất | Trách nhiệm duy nhất |
|---|---|
| server/src/modules/control-script/domain/model.ts | ScriptVersion/ScriptState/ScriptContext/scene/content và command types nội bộ, không generated DTO/DB rows |
| server/src/modules/control-script/domain/errors.ts | Typed domain/validation errors; HTTP mapping ở adapter |
| server/src/modules/control-script/domain/content-validation.ts | Timing ms, scene/evidence/Setup/CTA/claim constraints; không HTTP/SQL/provider SDK |
| server/src/modules/control-script/application/ports/repository.ts | Owned transaction/read/write/worker port và typed persistence records, không Drizzle |
| server/src/modules/control-script/application/ports/provider.ts | Provider descriptor + generate(input):Promise<unknown>; không vendor type |
| server/src/modules/control-script/application/input-snapshot.ts | Build input/context tuple và digest đúng frozen serialization; accepted snapshot authoritative |
| server/src/modules/control-script/application/use-cases/control-script-service.ts | getState/getVersion/generate/save/confirm và owned Job commands; nghiệp vụ qua port |
| server/src/modules/control-script/application/use-cases/control-script-worker.ts | Claim, validate/publish/fail/recover, không HTTP/listener/timer tự chạy |
| server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts | Drizzle mappings, locks, transactions và typed JSONB; không prompt/provider inference |
| server/src/modules/control-script/adapters/outbound/ai/provider.ts | Bridge tới ai/providers/control-script.ts hiện có; schema/error/provenance boundary; default fake |
| server/src/modules/control-script/adapters/inbound/http/dto.ts | Domain↔generated public DTO, safe Error mapping; không trả raw DB row |
| server/src/modules/control-script/adapters/inbound/http/routes.ts | Register đúng năm route, parse headers/body, gọi service, status/schema/Location |
| server/src/modules/control-script/index.ts | Intentional exports cho service/worker/ports/domain types; không export concrete persistence/AI adapters |
| server/src/app/composition/backend.ts | Ghép Script repository/provider/service/worker; giữ các factory cũ và một DB context |
| server/src/app/bootstrap/start-backend.ts | Optional typed provider override đi qua composeApp để test dùng đúng production assembly; không global env mutation |
| server/src/fastify-app.ts | Optional Script service, gọi registration module và mở type-qualified Job dispatch; giữ 21 old routes |
| tests/control-script.test.ts | HTTP/auth/header/body/DTO/route acceptance |
| tests/control-script-domain.test.ts | Pure semantic rules, explicit boundaries, seeded properties |
| tests/control-script-application.test.ts | Use cases thật với fake ports; không chứng minh SQL transaction bằng mock |
| tests/database/control-script.test.ts | Production-shared API/worker + owned PostgreSQL, race/fault/recovery/history |

Không mặc định sửa existing Profile/Angle repositories, generic dispatcher, database schema hoặc scripts/contracts.mjs. Nếu audit chứng minh cần một path khác, phân loại owner và ghi scope revision/support hợp lệ trước khi sửa; cross-owner policy/contract guard cần task riêng.

## Interfaces Proposed for Review

Các tên dưới đây là giao diện phối hợp dự kiến, chưa tồn tại/chưa được cấp quyền implement. Domain shapes lấy đúng field nghĩa trong Test Contract/SOT; tên kiểu nội bộ khác generated DTO để tránh accidental transport dependency.

~~~typescript
// domain/content-validation.ts: throws ScriptValidationError with safe field paths.
toMilliseconds(seconds: number): number;
validateScriptContent(content: ScriptContent, setup: ScriptSetupSnapshot, sources: ScriptEvidenceSnapshots): void;

// application/input-snapshot.ts: no canonical sorting for frozen inputDigest.
scriptContextDigest(projectId: string, context: ScriptContextIdentity): string;
scriptInputDigest(persistedInput: ResolvedScriptInput): string;

// application/ports/provider.ts
interface ScriptProviderDescriptor {
  provider: string; model: string; modelVersion: string; promptVersion: string;
  configurationVersion: string; simulated: boolean;
}
interface ScriptProvider {
  readonly descriptor: ScriptProviderDescriptor;
  generate(input: ResolvedScriptInput): Promise<unknown>;
}

// application/ports/repository.ts: all referenced record types are core-owned.
interface ControlScriptRepository {
  withOwnedProject<T>(ownerId: string, projectId: string, work: (tx: ScriptTransaction) => Promise<T>): Promise<T>;
  withProject<T>(projectId: string, work: (tx: ScriptTransaction) => Promise<T>): Promise<T>;
  findOwnedScript(ownerId: string, scriptId: string): Promise<ScriptVersion | undefined>;
  findOwnedJob(ownerId: string, jobId: string): Promise<ScriptJob | undefined>;
  findQueuedCandidate(): Promise<ScriptJobCandidate | undefined>;
  findInterruptedCandidates(): Promise<readonly ScriptJobCandidate[]>;
}
interface ScriptTransaction {
  readState(): Promise<LockedScriptState>;
  readVersion(scriptId: string): Promise<ScriptVersion | undefined>;
  readJob(jobId: string): Promise<ScriptJob | undefined>;
  readRun(runId: string): Promise<ScriptRunRecord | undefined>;
  findRuns(jobId: string, executionAttempt: number): Promise<readonly ScriptRunRecord[]>;
  readReplay(operation: 'generate' | 'save', key: string): Promise<ScriptCommandReplay | undefined>;
  persistJob(job: AcceptedScriptJobRecord): Promise<ScriptJob>;
  persistJobState(change: ScriptJobChange): Promise<GuardedWriteOutcome>;
  persistRunState(change: ScriptRunChange): Promise<GuardedWriteOutcome>;
  persistVersion(version: ScriptVersion): Promise<void>;
  replaceScenes(scriptId: string, scenes: readonly ScriptScene[]): Promise<void>;
  supersede(scriptIds: readonly string[], at: Date): Promise<void>;
  confirm(scriptId: string, ownerId: string, at: Date): Promise<void>;
  beginRun(run: ScriptRunRecord): Promise<void>;
  completeRunAndJob(completion: ScriptCompletionRecord): Promise<void>;
  persistReplay(replay: ScriptReplayRecord): Promise<void>;
}

// Mandatory boundary for BOTH default and injected raw providers; implemented by BE adapter.
interface ScriptResultBoundary {
  assertInput(input: ResolvedScriptInput): void;
  parseResult(raw: unknown, expected: ScriptResultExpectation): ValidatedScriptResult;
}

// application/use-cases/control-script-service.ts
class ControlScriptApplicationService {
  constructor(repository: ControlScriptRepository, descriptor: ScriptProviderDescriptor);
  getState(ownerId: string, projectId: string): Promise<ScriptState>;
  getVersion(ownerId: string, scriptId: string): Promise<ScriptVersion>;
  generate(ownerId: string, projectId: string, key: string): Promise<AcceptedScriptJob>;
  save(ownerId: string, scriptId: string, key: string, command: SaveScriptCommand): Promise<ScriptVersion>;
  confirm(ownerId: string, scriptId: string, command: ConfirmScriptCommand): Promise<ScriptVersion>;
  handlesJob(ownerId: string, jobId: string): Promise<boolean>;
  getJob(ownerId: string, jobId: string): Promise<ScriptJob>;
  retryJob(ownerId: string, jobId: string): Promise<ScriptJob>;
  cancelJob(ownerId: string, jobId: string): Promise<ScriptJob>;
}

// application/use-cases/control-script-worker.ts
class ControlScriptWorker {
  constructor(repository: ControlScriptRepository, provider: ScriptProvider, boundary: ScriptResultBoundary);
  processNext(): Promise<boolean>;
  recoverInterruptedJobs(): Promise<number>;
}

// adapters/inbound/http/routes.ts: Fastify/generated DTO imports stay here.
registerControlScriptRoutes(app: FastifyInstance, service: ControlScriptApplicationService): void;
~~~

Port transaction design: withOwnedProject acquires/checks authoritative ownership/project lock in its adapter and invokes work(tx); internal withProject performs the same project lock for worker work. Application decides eligibility/transitions after typed authoritative rereads. Candidate discovery is non-authoritative and does not change Job state. persistJob returns the actual persisted JSONB snapshot. Job/run changes carry expected project/type/ID/state/attempt/run association; GuardedWriteOutcome is matched or stale-no-op. The guarded completion record carries both Job/run guards and is applied within the same transaction as version/scenes writes. Record fields and storage are pinned in the PREPARE review below, still PROPOSED. No unknown/raw row leaks into the new core.

ResolvedScriptInput is the typed accepted snapshot with the frozen schemaVersion/taskId/projectId/profile/setup/angle meaning, owned structurally by the BE port rather than imported from generated transport. After persistence, adapter validation/forwarding must preserve that snapshot's key order; rebuilding an equivalent object in a different insertion order would violate inputDigest. AcceptedScriptJob returned by Application contains jobId/simulated; HTTP adapter constructs statusUrl and Location. SaveScriptCommand/ConfirmScriptCommand contain only the editable fields/expectedRevision already frozen; no HTTP header or response type enters the core.

Composition proposal for DN-003: add optional fourth options argument to composeBackend and optional ComposeAppOptions.controlScriptProvider, both typed by the BE ScriptProvider port; existing callers/defaults stay valid. composeApp passes this raw-provider override explicitly; default uses controlScriptProvider({provider:'fake'}) through the BE adapter. Composition always supplies the same BE ScriptResultBoundary to the worker, including when the raw provider is injected. It validates input and result shape, identity and provenance, then maps core-owned records; pure domain validation follows. No duplicated test startup logic, live provider default or runtime auto-start on import. Do not call the AI generateControlScript wrapper as the BE classifier: it collapses schema/identity failures into generic invalid-output. No ai/** edit is needed.

Post-Swagger compatibility: this proposed fourth composeBackend argument is unrelated to buildFastifyApp's existing fifth HttpServerOptions argument. Future G2 wiring extends existing options and preserves the documentation/nodeEnv forwarding in composeApp; do not replace the factory call with its pre-Swagger form. G1 fixtures pass an explicit fake-only env with NODE_ENV=test and SWAGGER_ENABLED=false plus the owned DatabaseContext, rather than inheriting process.env. One scoped auth/registration regression variant enables docs explicitly; no browser/Swagger feature tests are added to CS scope.

Fault proposal for DN-002: pure validation functions above are the unit seams. Force transactional failure with separate test-owned PostgreSQL triggers/constraints in the isolated container at a later script_scenes insertion and at the final Job SUCCEEDED update; add save/confirmation rollback variants. Scope faults to the target fixture, permit failure bookkeeping, remove them in finally. Do not add a failAfterScenes flag, test-only destroy method or fake transaction implementation to production classes. Unit/app test doubles remain in tests, not public module exports. Exact SQL-publication failure terminal mapping is not invented from a provider transient policy.

## Plan Gates and Execution Order

- G0 — Review this plan/Test Contract and resolve semantic gaps. Review does not by itself remove source hard protections. DN-001 needs exact terminal policy from authority, or a separate CONTRACT decision if the frozen sources genuinely omit it.
- G1 — Approve test scope revision, including the fourth application-unit file, then write tests and capture baseline. Current original inventory is retained; record any authority revision and use an immutable reviewed binding, never overwrite the original baseline.
- G2 — After reviewing baseline, explicitly approve implementation paths/removal of the current phase's server/** hard protection. Preserve remaining FE/AI/contracts/DB hard protections. No application source edit before G2.
- G3 — Run each implementation slice RED→GREEN, then full required Node/PostgreSQL/import/type/contract/scope checks and independent read-only review. Feature remains PARTIAL while any required case is FAIL/UNAVAILABLE/NOT_RUN.
- G4 — Update empirical current-state only after applicable checks PASS. New task DONE retention still requires separate lifecycle review; do not add CS-BE-01 to the checker from this BE task.

### Task 0: Chốt authority, policies và test seams

**Files:** Modify tasks/CS-BE-01.md only. Read frozen Script/Job schemas, existing worker/recovery code, schema mappings, route coverage guard and ai/capabilities/control-script-generation.ts; no runtime edit.

**Interfaces:** Consumes fixed five operations and 31 Case-ID groups. Produces reviewed ScriptTransaction/record contract, provider override design and a source-backed decision for DN-001, each labeled VERIFIED/PROPOSED.

- [x] 0.1 Trace completion-stale policy through full frozen Job/Error definitions and existing worker/transaction mapping. Existing Angle final-state mapping is a reference, not authority to silently assign Script terminal semantics. PREPARE A1/A2 source review completed; exact Script mapping is absent.
- [x] 0.2 If exact Script terminal status/code is missing, record the minimal CONTRACT decision and keep CS-TC-011 terminal assertion unapproved. Independently retain the no-publish/history invariant and continue source-independent cases; do not choose a code to get tests green. Decision request recorded below; no CONTRACT authority inferred.
- [ ] 0.3 Pin all ScriptTransaction method names, typed records, lock order and optional composition arguments. Map each adapter operation to existing columns/JSONB; no migration plan.
- [ ] 0.4 Approve deterministic/adversarial provider fixtures and isolated PostgreSQL fault/barrier setup. Fixture IDs and context/input digests must be consistent after UUID translation.
- [ ] 0.5 Gate check: six frozen pins match; current runtime/source deltas are reconciled against the reviewed post-Swagger inventory without pretending the old 73-file fingerprint still matches. Preserve original evidence and exact G1/G2 boundaries. Expected: a reviewable complete testing interface, not executable feature proof.

### Task 1: Viết bộ cam kết thực thi và ghi baseline trước runtime

**Files:** After G1, create the four proposed test files; update task case/run mapping. No server/AI/DB source edits.

**Interfaces:** Consumes frozen fixtures, existing composeApp/database factory and the approved port signatures. Produces named CS-TC tests, valid owner/context fixtures and a baseline evidence table.

- [ ] 1.1 Prepare two owners/projects and valid Profile/Setup/selected Angle in the owned container. Use existing schemas and production-shared composeApp with explicit fake/dev/test env and SWAGGER_ENABLED=false; no .env fallback or app-copy harness. Auth/route regression also exercises the existing enabled-docs option without changing the oracle.
- [ ] 1.2 Write all five-route acceptance, auth, prerequisite, key and empty/current/stale state tests first; add independent before/after DB snapshots. Example assertions for a valid empty-project state and a valid admission:
~~~typescript
assert.equal(stateResponse.statusCode, 200);
assert.equal(stateResponse.json().contextCurrent, false);
assert.equal(Object.hasOwn(stateResponse.json(), 'script'), false);
assert.equal(generateResponse.statusCode, 202);
assert.equal(generateResponse.headers.location, accepted.statusUrl);
assert.equal(persistedScriptCount, 0); // acceptance is not publication
~~~
- [ ] 1.3 Write domain/application/worker test definitions from the approved interface and literal fixture oracle before implementing those modules. Do not skip required cases or substitute schema-only tests. Imports of absent new modules are reported UNAVAILABLE/setup, never behavioral RED.
- [ ] 1.4 Run runnable API baseline independently: node --import tsx --test tests/control-script.test.ts and the API-ready portion of tests/database/control-script.test.ts. Expected: assertions fail against real missing routes only after fixture/auth prerequisites pass; existing unauthenticated 401 cases may already be GREEN. Save exact actual statuses/case IDs, not an invented expected failure count.
- [ ] 1.5 Run existing Node/isolated DB regression baseline if the container environment is available; record real counts/exits. Review baseline and unresolved cases before G2. No module scaffold or test-only runtime hook is introduced to manufacture RED.

### Task 2: Domain validation và typed boundary models

**Files:** After G2, create domain/model.ts, errors.ts, content-validation.ts and use tests/control-script-domain.test.ts. No HTTP/Drizzle/generated/provider imports in Domain.

**Interfaces:** Produces the domain types and toMilliseconds/validateScriptContent signatures above. Consumers: service, worker, DTO/provider adapters.

- [ ] 2.1 Pin exact boundary assertions before implementation:
~~~typescript
assert.equal(toMilliseconds(1.001), 1001);
assert.equal(toMilliseconds(27.333), 27333);
assert.throws(() => toMilliseconds(1.0004), ScriptValidationError);
~~~
- [ ] 2.2 Add explicit fixtures for 0/1/20/21 scenes, unique logical IDs, order, adjacency, Setup duration/language/CTA, visible product, visual-only copy, JSON Pointer/value equality and unsupported claims. Keep valid decimal fixtures independent of the old Ajv multipleOf floating-point pitfall.
- [ ] 2.3 Implement only the pure rules/models needed by these tests. Domain errors carry safe field paths; adapters decide HTTP/job mapping. No claim of a universal clinical/language safety classifier.
- [ ] 2.4 Run node --import tsx --test tests/control-script-domain.test.ts; Expected: all required resolved domain cases PASS. Add seeded properties for timing/duplicate IDs/no-op equality without installing a library.
- [ ] 2.5 Check the first runnable unit RED/GREEN truthfully and confirm no framework/generated imports. Previously missing imports remain setup history, not retroactive behavioral RED.

### Task 3: Read state và atomic generation admission

**Files:** Create repository/provider ports, application/input-snapshot.ts, application/use-cases/control-script-service.ts and the persistence adapter only as consumed; use application-unit and DB tests.

**Interfaces:** Consumes approved ScriptTransaction contract. Produces getState/getVersion/generate and persisted immutable accepted input/Job; generate does not call the provider or publish a script.

- [ ] 3.1 Add use-case tests with fake ports for ownership, prerequisite/context resolution, same-key replay, changed-context conflict, active work and empty/stale state. Add DB tests for one active Job/project and owner isolation (CS-TC-002..008/019/020/027).
- [ ] 3.2 Implement authoritative reads and transaction callback decisions. Persist input, then use the authoritative persisted JSONB object for subsequent inputDigest/provider calls; preserve it across retries. contextDigest uses the exact frozen tuple, not canonicalJson.
- [ ] 3.3 Implement typed Drizzle mappings/owned project lock, current-context reads and durable replay records using existing storage. Do not move business validation into SQL adapter or change accepted constraints.
- [ ] 3.4 Run application-unit and DB admission tests. Expected: one Job/input, no draft/version on acceptance, same Job for same key/context, zero business mutations on rejection.
- [ ] 3.5 Keep draft/approval/history reads distinct: old history remains addressable, stale approval omitted from current readiness. No speculative list endpoint or client readiness override.

### Task 4: Offline provider bridge và worker publication

**Files:** Create outbound/ai/provider.ts and application/use-cases/control-script-worker.ts; implement worker persistence operations in the same module adapter; update relevant tests.

**Interfaces:** Consumes ScriptProvider/typed accepted input. Produces processNext/recoverInterruptedJobs; successful publication returns result kind CONTROL_SCRIPT atomically. Reuses the existing stateless AI capability through an adapter, no ai/** edits.

- [ ] 4.1 Write valid and adversarial provider tests first: shape, taskId, inputDigest, descriptor/simulated mismatch, timing/evidence/claims, classified transient, provider configuration and unknown failures. Assert no artifact/version for invalid output and max three attempts for eligible transient failures.
- [ ] 4.2 Implement BE boundary mapping/validation and default fake bridge; keep external types and generated IO inside the adapter. Provider error classification is explicit; unknown exceptions are not automatically retried.
- [ ] 4.3 Claim a real Job, create/finish run evidence, re-read context/status/attempt under the approved lock protocol, validate and commit script/scenes/run/Job success consistently. No version allocation on failed generation and no automatic approval.
- [ ] 4.4 Run app/DB tests including restart/replay and the JSONB inputDigest case. Expected: one successful artifact, matching task/context/provenance; duplicate completion cannot create a second version.
- [ ] 4.5 Test stale completion only with the terminal assertion approved at Task 0; until then no-publish invariant can run but full completion acceptance remains PARTIAL. No frozen manifest rewrite or live-provider call.

### Task 5: Save, revision, fork và confirmation

**Files:** Extend the same service/domain/persistence files; application-unit, API and DB tests.

**Interfaces:** Produces save/confirm with SaveScriptCommand={expectedRevision,title,scenes} and ConfirmScriptCommand={expectedRevision}; returns domain ScriptVersion. Setup-owned content stays authoritative.

- [ ] 5.1 Write CS-TC-012..019/026/027 tests first: changed vs no-op draft, stale revision, approved-edit fork, newer-draft guard, persisted save replay, current-baseline confirm replay and superseded/history behavior.
- [ ] 5.2 Implement changed draft as same ID/version + revision1 increment; no-op retains revision/userEdited. Approved edit creates new draft/version/revision1/parentScriptId, leaving approval usable until a new confirm.
- [ ] 5.3 Implement explicit confirmation transaction, current-context/latest-draft/revision checks and atomic supersession. Preserve approved content/revision/confirmedAt/provenance and logical scene IDs where unchanged.
- [ ] 5.4 Run the two-editor same-revision DB test with actual API calls and a verified lock barrier. Expected: one success, one SCRIPT_REVISION_CONFLICT, no partial scenes/lost update.
- [ ] 5.5 Run confirmation/fork/replay/history cases. Expected: exactly one current-context approval, readiness derived server-side, stale history still readable and stale mutations rejected.

### Task 6: Năm HTTP routes, reused Job APIs và production composition

**Files:** Create inbound/http/dto.ts, routes.ts and intentional module index; modify only reviewed wiring in fastify-app.ts, app/composition/backend.ts and app/bootstrap/start-backend.ts. No relocation of old routes/workflows.

**Interfaces:** Consumes the service/worker methods above. Produces exact frozen routes/statuses, safe public DTOs, one new typed worker entry and optional provider override through real composeApp.

- [ ] 6.1 Write HTTP boundary tests first: all five registrations with valid requests, bearer/owner behavior, closed schema, 1–128 valid key convention, malformed JSON/media/body size, Location, no private fields and reused Job routing.
- [ ] 6.2 Implement DTO conversion and thin routes. Generated DTO imports/contract validation remain at adapters. Domain approved maps to DB confirmed and public approved explicitly; no raw row response.
- [ ] 6.3 Wire optional Script service/provider/worker without changing existing constructor consumers or the current HTTP options forwarding. Register Script routes at the business root/sibling scope, never inside registerApiDocumentation or a scope that marks recutPublicDocs. Every Job GET/retry/cancel resolves the correct type and owner; old Profile/Angle paths retain their behavior.
- [ ] 6.4 Run API contract and actual composeApp+PostgreSQL tests. Expected: all five real routes work with valid fixtures and output schemas; global 401 alone is not acceptance. No listener/recovery/dispatcher side effect on import/composition.
- [ ] 6.5 Verify /api/v1 business registration coverage in BE-owned tests, excluding docs/assets/implicit HEAD from operation counts. Freeze-time contract-only metadata remains immutable; neither docs/json nor Swagger labels prove runtime delivery. Swagger currently derives NOT IMPLEMENTED from that metadata; activation needs an explicit scoped HTTP-documentation follow-up or G2 path review for the adapter and its tests, without silently rewriting frozen annotations. If central GOV/shared guards need tightening or reject modular wiring, record an exact affected-owner follow-up; do not weaken or modify scripts/contracts.mjs/tests/governance from ordinary BE authority.

### Task 7: Fault, concurrency, recovery và API workflow acceptance

**Files:** tests/database/control-script.test.ts; only earlier implementation paths if tests expose an in-scope defect. No migration/test-only production hook.

**Interfaces:** Exercises the real composed application and its real worker/persistence; fixture SQL targets only the suite-owned container.

- [ ] 7.1 Write/execute a server-only workflow: approved prerequisites → generate202 → controlled worker completion → GET draft → PUT → confirm → GET ready → restart and read preserved state. No FE/browser needed.
- [ ] 7.2 Inject transaction failure with an isolated test-owned trigger/constraint. Assert rollback of script/scenes/success publication, no version gap from failed generation, consistent failed Job/run policy and preserved earlier approval/history. Cleanup fault objects in finally.
- [ ] 7.3 Exercise generate/generate, save/save, confirm/confirm and retry/cancel/claim schedules. Require observed database blocking (pg_blocking_pids/pg_locks), bounded request completion and authoritative final-state assertions; timing sleeps are not race proof.
- [ ] 7.4 Exercise attempts/restart/duplicate completion, stale upstream after acceptance, stored-input equality and independent projects/owners. All required CS-TC-021..023/031 rows must PASS, not skip due to environment.
- [ ] 7.5 Optional later enhancement: targeted mutation checks in an authorized isolated copy for ownership, revision, context and rollback guards. They do not replace the required PostgreSQL cases; no automatic tool install.

### Task 8: Regression, review và handoff

**Files:** tests already introduced; task report and current-state only when phase authority permits. Additional owner-policy files stay protected.

**Interfaces:** Consumes the Case-ID map and original inventories. Produces source/diff-bound acceptance evidence and BE-only handoff; not live AI, FE integration or production readiness.

- [ ] 8.1 Run focused domain/application/API tests and owned PostgreSQL suite; require all mandatory case variants including race/recovery, no unreported skip/unavailable.
- [ ] 8.2 Run npm.cmd test, npm.cmd run db:test, npm.cmd run typecheck, npm.cmd run contracts:validate, npm.cmd run contracts:check, npm.cmd run boundaries:check, npm.cmd run test:governance, npm.cmd run lint and npm.cmd run docs:check; git diff --check and reviewed scope/preservation comparisons. Record actual exits/warnings, do not assume today's baseline totals remain constant.
- [ ] 8.3 Independent reviewer checks architecture direction, typed port boundaries, approved source scope, absence of FE/AI/schema edits, failure classification, raw/private leakage and quality of behavioral/race evidence. Reviewer does not write shared files.
- [ ] 8.4 Resolve in-scope findings with test-first proof and rerun affected gates. Owner/contract questions stop only the dependent work; no moving expected values or weakening guards.
- [ ] 8.5 Update current-state with verified capabilities/remaining limits and the standard report. If new-task DONE retention is still rejected, request the separate narrow GOV lifecycle review; BE cannot self-whitelist. Git packaging is a later user-authorized action, not an automatic plan step.

## Plan Self-Review and Handoff

Self-review status: PROPOSED plan, not executable approval. Checked source coverage, test/code/verification step granularity, public service/worker/port name consistency, five Review Focus classes and plan proportion. No algorithm bodies or placeholder modules are provided. Coverage map: Tasks 1/6 own API CS-TC-001..008/020/024/025/029; Tasks 2/3 own semantic/context rules CS-TC-003/005/006/019/027/028; Task 4 owns publication/provider/retry CS-TC-009..011/021; Task 5 owns editing/approval CS-TC-012..019/026; Task 7 owns atomicity/recovery/races CS-TC-014/017/021..023/030/031. Task 8 supplies existing-flow regression and scope proof. Groups may legitimately run at multiple layers; counts are not treated as 31 executable tests.

Three limitations remain explicit: DN-001 terminal policy needs authoritative resolution; the detailed transaction port types must be pinned at Task 0 before unit tests depend on them; provider override/fault design is proposed and needs review. No task is permitted to silently fill these with new public semantics. File/command names above match the existing runner and module placement. Signatures and source paths are planned, not claimed present.

Execution method now selected by the subsequent user dispatch prompt: subagent orchestration. PREPARE uses A1/A2 read-only and A0 as sole task writer; A6 reviews the prepared snapshot. No CODE/TEST isolation has been created or assumed. Future writers require their gate and verified checkout; without authorized isolation use one writer sequentially. A0 owns shared composition/wiring. Task 3/4/5 cannot run concurrently while editing the same service/repository. Runtime authority is still unopened.

## PREPARE coordination review — 2026-10-18

**Status:** A1/A2 reviewed original proposal and returned NEEDS_CHANGES. This addendum incorporates their technical corrections for independent A6 review; it is not human G1/G2 approval. Test Contract revision1 remains PROPOSED, with its original 31-row Given/When/Then matrix unchanged. No executable test or feature baseline exists.

### Snapshot, dispatch and dependencies

- Reviewed HEAD/base: e19ffbedac1e52cc50b26441c9dd3e481fd542d5; branch fix/db-snapshot-task-lifecycle. The only initial dirty path was untracked tasks/CS-BE-01.md; original raw SHA-256 a4dfaddc3e176a63d089df42d632186fc3cd17ed1d7d98461df6970cd169123e. Its original text/bytes and prior planning evidence are retained locally; no reset/stash/commit/branch action.
- Original inventory scope-baseline.json is retained. prepare-dispatch-baseline.json captures this run without replacing it; authority dac9c9f177bc649b1ff1758d202b7283ca8438d0fd1a542bfc4147617993ce9e. Both original and run comparisons are required at close. Six LF source pins above match.
- A2 source/test fingerprint independently reproduced by A0: 9dc43ee251f14a78ad83bc8376aed17ced66a9eca8ad6a72ec1b4f7ef3f83a0f, over 73 .ts/.mjs/.json files recursively in server/src and tests, paths sorted locale en; hash of path + NUL + raw SHA256 + LF. These product/test files must stay unchanged in PREPARE.
- Dispatch packets identify role/Task0, PREPARE/read-only, absolute shared checkout, HEAD/task hash, original/run authority binding, no write paths, required reading, Case-IDs, interfaces, permitted commands and report format. A1 owns semantics/interfaces review; A2 owns fixtures/oracle/baseline feasibility; A6 owns independent snapshot review. No subagent may spawn another or write shared files.
- Future ownership retains the exact Proposed File Structure: A3 owns eight domain/application files; A4 only outbound/persistence/postgres-repository.ts after ports; A5 only HTTP dto/routes and outbound/ai/provider.ts; A0 only index.ts and the three listed existing wiring files. A2 alone writes approved tests. All are future allocations, not authority.
- Dependency order: reviewed Test Contract/seams → G1 tests and independently runnable API baseline → baseline review → G2 exact source revision → domain/ports → core + adapters on disjoint files → sequential service/repository slices → A0 wiring → frozen G3 snapshot with writers stopped → A2/A6/A1 verification → G4 if all required acceptance passes.

### Source-backed decisions and remaining semantic gate

**DN-001 — VERIFIED gap, terminal assertion UNRESOLVED.** Script SOT Stale Context and Async Job Semantics prohibit stale publication; conflict precedence specifies SCRIPT_CONTEXT_STALE for save/confirm/retry. Neither these sections nor complete frozen Job/Error shapes specify the exact stale-completion terminal state/code. Angle's final ANGLE_CONTEXT_STALE is reference only. Minimal affected-owner CONTRACT decision: terminal Job state, error code/retryable flag, AI run failure and timestamp policy when upstream changes after acceptance but before publication. No-publish/no-version/history assertions remain mandatory. No frozen source or terminal expectation is changed here; implementation of this dependent policy stays stopped.

**VERIFIED distinctions from Angle:** Script active means QUEUED/RUNNING, not FAILED_RETRYABLE. Retry requires current context/remaining budget/no competing active Job, with no latest-job-only condition. Resolver selects latest approved Profile/Setup; a newer unapproved draft alone must not invalidate a retained approved context. Sources: Script SOT Authoritative context resolution and Async Job Semantics; Angle repository context/start/changeJob is not authority for Script.

**DN-002 — PROPOSED typed records/storage contract.** All shapes are core-owned structural types. No generated DTO/Drizzle/framework/provider class enters Domain/Application. The following fields augment the interface signatures above; omitted optional values use omission at the public boundary.

| Record | Required meaning / fields | Existing storage or source |
|---|---|---|
| ScriptContextIdentity / ResolvedScriptInput | Exact frozen context tuple; schemaVersion/taskId/projectId + full approved Profile/Setup and selected Angle with confirmation timestamps | jobs.payload.input; original run input; Script SOT AI Input |
| LockedScriptState | Owned project; current-context or typed missing-prerequisite result; latest Script/current approval/latest Job/active Jobs/highest version | Project/upstream/script/Job reads under project lock |
| ScriptVersion / ScriptScene | Frozen meaning; status approved; revision/userEdited/jobId/context/content/provenance/lineage/time; logical scene IDs and integer-ms timeline | scripts and script_scenes, explicit approved↔confirmed mapping |
| AcceptedScriptJobRecord / ScriptJob | ID/project/type/key/input/context; QUEUED attempt0/maxAttempts3; state/stage/attempt/budget/error/result and all Job timestamps | jobs columns + typed payload; persistJob returns JSONB readback |
| ScriptJobCandidate / ClaimedScriptJob | Candidate projectId/jobId/observedAttempt; claimed persisted Job + runId/executionAttempt/accepted input/trusted descriptor | Candidate is advisory; transaction creates actual claim/run |
| ScriptRunRecord | ID/projectId/jobId/capability/executionAttempt/descriptor/input/status/timestamps; optional output/error/latency | ai_runs columns; private config.executionAttempt/configurationVersion/simulated |
| ScriptJobGuard / ScriptRunGuard | Exact project/type/Job ID/state/attempt; exact project/Job/run ID/status/executionAttempt | Locked predicate and association checks; mismatches return stale-no-op |
| ScriptJobChange / ScriptRunChange | Expected guard + explicit next state/error/result/stage/times; Application selects transition | Adapter applies predicates and mapped writes only |
| ScriptCompletionRecord | Both guards + validated result/new Script identity/version/latency/completion time | One transaction for script/scenes/run success/Job result |
| ScriptCommandReplay / ScriptReplayRecord | Discriminated generate/save, project/key/target/request digest/accepted context + immutable accepted Job or save-result snapshot | Generate: Job key/payload. Save ledger proposal below |
| ScriptResultExpectation / ValidatedScriptResult | schemaVersion/taskId/persisted inputDigest/trusted descriptor; closed result content/provenance mapped into core shapes | BE boundary validates frozen IO, then domain checks semantics |

Persistence mapping: scripts.features stores schemaVersion/revision/userEdited/updatedAt/jobId/context/title/durationSeconds/cta; language/status/confirmation use columns; provenance comes from validated generation run. Scenes map logicalId/cameraDirection/isCTA/evidence into metadata, productDirection into productState. No raw row/unknown is a core return type. Script SOT Persistence mapping and server/src/shared/database/schema.ts:84–134,244–283 are the read-only sources.

**Save replay location — PROPOSED technical selection:** typed private features.saveReplays ledger retained on the resulting mutable draft (new fork for a changed approved save). Under the project lock, readReplay scans ledgers across all project control Script versions, including superseded targets, to enforce project/operation/key uniqueness; each entry stores original target ID, request digest/context and immutable result snapshot. Preserve ledgers during draft edits/supersession. New-key no-op draft saves may append private replay evidence without changing public revision/userEdited/updatedAt/provenance. Never rewrite the old approval to store a fork's replay, emit a new public Job for save, assume target-local uniqueness, or add a table/migration. This selection needs review and CS-TC-016 cross-target/restart/history proof; combinations not specified by sources are not silently assigned semantics.

**Lock/worker protocol — PROPOSED:** candidate discovery releases any candidate read locks before project acquisition. Public commands verify ownership, then lock project → target Job → associated run; reread target Script inside the transaction. Multiple IDs use deterministic order. Application checks actual state/attempt/budget, claims and creates exactly one run atomically, then executes provider outside transaction. Publish/fail reacquires project/Job/run and fences all writes by exact RUNNING attempt/run association; stale callbacks cannot update a newer attempt/run or create an artifact. Recovery enumerates candidates then rereads under the same lock order; Application decides interrupted retryable/final by remaining budget. Adapter does not decide lifecycle from a count-only recover method. Avoid project→upstream row locks: legacy Profile confirmation locks Profile then updates project, so reverse locks would deadlock. Resolve committed upstream state while holding project lock and revalidate at publication. This is a design, not PostgreSQL race proof.

**DN-003 — PROPOSED mandatory validation path:** persisted input → ScriptResultBoundary.assertInput → raw ScriptProvider → boundary shape/identity/provenance checks → pure domain semantic checks → guarded transaction. Both default and injected providers use this path. BE adapter alone imports generated/runtime schema and AI-specific errors. It maps faults into core-owned classified records; worker decides retry/budget. Schema mismatch → AI_SCHEMA_INVALID; task identity → AI_IDENTITY_MISMATCH; provenance mismatch → AI_PROVENANCE_MISMATCH; semantic output → AI_SCRIPT_OUTPUT_INVALID; configuration → final AI_PROVIDER_CONFIGURATION; only classified transient provider failures retry. Unknown exceptions are not automatically retryable; their exact safe code and SQL publication-failure mapping require an explicit source-backed design before those assertions, without borrowing Angle policy. Result provenance compares modelVersion, not nonexistent provenance.model; descriptor.model is private run metadata. The existing AI wrapper at ai/capabilities/control-script-generation.ts:147–198 collapses schema/identity errors, so it cannot substitute for this BE boundary.

### Fixture/oracle and baseline readiness

Existing 31-row matrix remains the behavioral contract proposal. Additional explicit variants from independent QA, without changing its expected values:

- CS-TC-001/002/025: all eight operations; missing/invalid Bearer; A-success + B404 + unknown404. Global401 and missing-route404 alone do not prove Script ownership/registration. Valid-owner controls must pass before accepting corresponding negative proof.
- CS-TC-003/019: each missing/unapproved prerequisite, incompatible selected Angle and historical batch; positive retained approved Profile/Setup with newer unapproved drafts. CS-TC-021 adds older retryable Job with newer terminal Job/current context/no active competitor; no latest-only restriction.
- CS-TC-005/006/016: queued/running/completed/restart/later-Job replay; changed each upstream context, body and target; persisted result r+1 versus later r+2, with all business rows compared.
- CS-TC-008: generate and PUT missing/empty/129 characters/space/punctuation/non-ASCII; valid 1/128-character boundaries for ^[a-zA-Z0-9_-]{1,128}$.
- CS-TC-009..011/021: separate schema, identity, every provenance field, semantics, classified transient/config/unknown fault and interrupted attempts below/at budget. Do not require output.provenance.model. DN-001 terminal assertion stays unapproved.
- CS-TC-012..018/026/027: title/scenes changes, add/remove/reorder, generated/user-edited no-op, fork/history/newer-draft guards, competing confirmation and exact source precedence. Do not infer unspecified lifecycle cross-products from Angle.
- CS-TC-024/028: each closed field; malformed/media/UTF-8 65536/65537 bytes; generated editable projection limit; 0/1/20/21 scenes; unique ID/order/adjacency; 1.001 and 27.333 scene boundaries inside integer duration30, sub-ms/tolerance negatives; visual-only/product visibility; absent/nonempty CTA; pointer escape/resolution/string/non-string values; grounded and unsafe literal corpus in all text/directions. This corpus is not a universal clinical/language classifier.
- CS-TC-014/017/023/031: both request orders; retry/cancel/claim permutations, concurrent generation/confirmation, independent owners/projects; early scene fault plus late Job-SUCCEEDED fault and save/confirmation rollback. Require exact before/after ordered rows, observed blocked PID/expected blocker/Lock wait/ungranted lock, then authoritative outcome. Triggers alone prove no concurrency.
- CS-TC-020/029/030: empty/current/stale/history/latest terminal Job states, omitted fields not null, private DTO/error filtering/read-only GET; existing Profile/Setup/Angle/Job suites retained. Final required cases cannot be silently skipped.

**Fixture translation — VERIFIED arithmetic, not DB proof:** UUID(n) is 00000000-0000-4000-8000- plus a 12-digit decimal suffix. Owners A/B use1/2. In the exact order project-1, product-1, profile-1, setup-1, angle-1, angle-job-1, script-job-1, script-1, script-2, map A to101..109 and B to201..209. Recursively replace exact identity values preserving key order and logical scene IDs. Original input digest is 600e6c09cf40e6e420ef2f9170c3f88f308039287a79cfb5fb7df1e0bd811889.

| Fixture | contextDigest | Input digest before JSONB storage | UTF-8 bytes |
|---|---|---|---|
| A | 4c36a6f4f49005d5bbc6c3718a6781417903d49db20c8a4955fe400729cafe7a | 82d6a4476f8cebcabad6c44a8dbf5d749d3e35e85e41eaee267763ea59927b7c | 2610 |
| B | 748f642a472ea749871ecf13b11c608450caffaed5f407d31af5b3f001667abd | 7e66808408bb097fe7467495f583fc1e39d22860c9cb491c021155ef2590dc0a | 2610 |

A0 independently reproduced these pins. Do not compare pre-storage input hashes to JSONB-reordered input: fetch persisted input, independently hash its JSON.stringify value and require provider/run/retry/restart to preserve that authoritative order. Context digest uses the frozen tuple, never canonical sorting. Valid prerequisites must include Profile source_trace, Setup confirmation/constraints JSONB and Angle's valid run input/output/rank; mere selected flags are insufficient. Preflight existing owned Profile/Setup/Angle getters and schemas/identity/status before Script baseline.

**G1 baseline plan, NOT_RUN:** run tests/control-script.test.ts independently; run domain and application files separately. DB file must keep baseline-safe public-route cases runnable without top-level imports of absent Script modules; implementation-dependent cases report UNAVAILABLE/NOT_RUN with an explicit exclusion map, not behavioral RED. Existing composeApp accepts the owned DatabaseContext/verifier and is the production-shared assembly; use explicit fake-only env, never process.env/.env fallback. Manually execute workers after G2; composition starts no listener/dispatcher. Close supplied context separately. Auth-only API cases can run now once G1 tests exist; valid authenticated routes/seeded Script Jobs may expose missing registration/dispatch only after actual fixture preflight. Unit/worker/fault/Script races lack runtime seams today. The six planned baseline commands remain those in Validation Commands plus the separate application file; no runner has been executed here.

Fault cleanup must release/rollback barriers before awaiting blocked actors, remove test-owned triggers/functions in finally, close apps/pools, then stop only the owned container. Existing job-regression.test.ts observable blocking/cleanup pattern is a reference; adapt to the approved Script lock protocol without copying Angle transition rules.

**Environment — VERIFIED diagnostics only:** Node22.17.1/npm11.11.0 and required existing modules resolve. Initial sandbox Docker commands exit1 with named-pipe access denied; A0 read-only checks outside sandbox exit0: client/server28.4.0 and existing pgvector/pgvector:0.8.6-pg18-bookworm image sha256:2ba9ca5f2e7daa0f0e7723cba1ee9167bab54efd3640516a44ac1a928dd67e7a. No image pull/container start/migration/DB suite/provider call. Owned-container execution remains NOT_RUN and may need the same permission; environment presence is not a passed DB gate.

### Decisions to request after independent review

1. **G1 only:** approve revision1 Test Contract plus this reviewed proposal/variants and the four exact test files, including tests/control-script-application.test.ts via explicit authority revision. Retain original inventory and hard-protected server/**. Permit test writing/baseline; missing seams are UNAVAILABLE, never manufactured RED. DN-001 exact terminal expectation remains excluded/unapproved pending CONTRACT resolution; required final feature acceptance remains PARTIAL.
2. **Separate affected-owner CONTRACT decision:** resolve DN-001 terminal/run/error/timestamps. No contract file may be edited under this BE task. Other unmapped failure-code expectations remain source/design gaps until resolved, not coder-chosen assertions.
3. **G2 later:** only after reviewed baseline, authorize exact reviewed runtime paths and immutable new authority binding. No approval requested or inferred now for implementation/Git/worktree actions.

## Stop Conditions

Không vượt hard protections; không gộp FE/AI implementation vào BE. Thiếu semantic authority hoặc seam phải báo đúng phần chưa chốt, tiếp tục chuẩn bị các case độc lập. Chỉ dùng PostgreSQL/container do suite sở hữu; Docker/image/setup không sẵn sàng là UNAVAILABLE, không chuyển sang Neon hoặc tự cài đặt. Không công bố DONE cho tính năng chỉ vì schema/API mock tests xanh.

## Validation Commands

Hiện tại: docs checker, task metadata/scope, pinned-source hash check, git diff --check. Test phase dự kiến: node --import tsx --test tests/control-script.test.ts tests/control-script-domain.test.ts; node --import tsx --test --test-concurrency=1 tests/database/control-script.test.ts; existing npm.cmd test và npm.cmd run db:test regression. Các test path chưa tồn tại thì chưa chạy và chưa ghi PASS. Full feature verification cần thêm contracts validate/check, typecheck, boundaries và review khi implementation được cấp quyền.

## Acceptance Criteria

Phase chuẩn bị: bản cam kết review được, BE-only và DB-isolated rõ ràng, pin nguồn, đủ 24 nhóm starter và các nhánh bổ sung, không giả bằng chứng chạy test. Phase test-first: Case-ID thật, fixtures hợp lệ, baseline trước code, expectation độc lập, phân loại đúng setup errors. Runtime feature DONE nằm ngoài authority giai đoạn này.

## Final Report Format

Đủ standard fields từ tasks/README.md, Test Contract revision/status, baseline/case coverage và giới hạn. Nêu rõ tests mới NOT_WRITTEN/NOT_RUN cho tới khi thực sự viết/chạy; không gọi bản cam kết đề xuất là runtime verification.

## Active teamwork summary

Human accepted the simpler end-to-end MVP direction and requested a plan revision. A0 proposes one
complete package: five real fake-provider Script APIs, persistence/edit/confirm, core validation/
ownership/revision/transaction/attempt guards and a single snapshot+digest factory. Consent cancel,
7-day replay/metadata cleanup and overlap-instance recovery are deferred. Changed upstream context
is blocked during active Script work; draft/no-op behavior remains. Forward CONTRACT alignment and
MVP test rebase precede code under the same future approval; no repeated eight-file gates.
Historical G1 (232=7/64/161), G2a, frozen bytes and current four test suites are preserved; they are
not active MVP acceptance evidence. This round changes only this task/current-state. No runtime,
test, shared schema/contract, package/environment/Git change or implementation permission inferred.

## Final report — 2026-10-18, PREPARE coordination checkpoint

- **TASK:** CS-BE-01.
- **TYPE:** BE, PREPARE subagent coordination/specification and baseline-feasibility review only.
- **STATUS:** PARTIAL; Test Contract revision1 và plan revision1 PROPOSED; chưa có executable tests/runtime implementation.
- **SUMMARY:** A1 rà semantics/architecture/typed ports; A2 rà độc lập oracle/fixtures/31 nhóm/baseline feasibility. Đã sửa proposal theo findings, ghi exact dependencies/ownership và quyết định G1/CONTRACT/G2 cần thiết. DN-001 chưa chốt terminal; mandatory BE boundary giữ schema/identity/provenance classification; Job/run guards và lock protocol vẫn là design. A6 APPROVE để trình human G1 review, không có blocking finding ở proposal; chưa có feature verification hoặc human test/runtime approval.
- **FILES CHANGED:** tasks/CS-BE-01.md only; đây cũng là pre-existing untracked dirty path duy nhất. Không tạo test/source. Original content/authority và scope-baseline.json giữ nguyên; thêm immutable run baseline, before-prepare-dispatch.json, prepare-a1-a2-review.json, prepare-environment.json, prepare-candidate-verification.json, prepare-reviewed-candidate.json, prepare-a6-review.json và prepare-close-verification.json dưới ignored .recut-data/governance/CS-BE-01. Earlier before-detailed-plan.json/detailed-plan-verification.json được giữ.
- **ALLOWED PATH VIOLATIONS:** NONE; original-baseline comparison PASS. Không có source/test/FE delta.
- **PROTECTED PATH MODIFICATIONS:** NONE.
- **CONTRACT MODIFICATIONS:** NONE; Test Contract là test acceptance proposal, không sửa hoặc freeze public/internal contracts.
- **OUT-OF-SCOPE CHANGES:** NONE.
- **VALIDATION:** Candidate reviewed by A6:77a6875df61469a5202af8256216c5df3059f6eca068648c4f2a7514263b7fb0. docs exit0 (50 Markdown/budget32/temporary excess18); task metadata, original-baseline scope, run-baseline scope, whitespace/diff, original-authority/matrix preservation and six source pins exit0; independently reproduced73-file source/test fingerprint and UUID fixture/context/input hashes. A6 independently reran these document checks exit0 and APPROVE within PREPARE limits. Final delta is summary/final-report prose only; close commands/exits/final task hash recorded in prepare-close-verification.json. Read-only Docker version/image inspection outside sandbox exit0; initial sandbox pipe-access checks exit1 resolved diagnostically without starting containers. Unit/API/DB/regression NOT_RUN; no behavioral RED/GREEN or feature PASS.
- **BLOCKERS:** G1 Test Contract/four-test-file approval absent; G2 exact runtime authority absent. DN-001 exact stale-completion terminal/run/error/timestamps needs affected-owner CONTRACT decision. Technical seams/replay/failure mappings are proposals, not implementation or approved oracle. Execution method is selected and no longer a blocker.
- **FOLLOW-UP TASKS:** Review corrected G1 proposal, explicitly authorize application-unit path and write/run test-first baseline with required exclusions reported; preserve server/** hard protection. Separate CONTRACT decision for dependent DN-001 policy. Only after baseline review request G2 exact source scope/binding and any needed checkout authority. No Git mutation or new chat is authorized.
- **CURRENT-STATE UPDATED:** NO; preparation document không thay đổi khả năng runtime hay kết quả test thực thi đã xác minh.
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Revision1 PROPOSED trong task; 31 nhóm PLANNED, NOT_WRITTEN/NOT_RUN. Feature baseline NOT_RUN. Source audit thấy thiếu năm route, nhưng không gọi đó là behavioral RED khi chưa có test chạy.

## Post-Swagger compatibility review — 2026-10-19

**Scope and conclusion:** PREPARE only, plan revision1.1 PROPOSED. Existing composition remains suitable for the planned Script module. No new architecture, business behavior, contract decision or implementation authority is introduced. This audit updates the plan document only; G1/G2 remain NOT_APPROVED and DN-001 remains UNRESOLVED.

| Boundary inspected | Verified current behavior | Plan consequence before G1/G2 |
|---|---|---|
| composeApp → buildFastifyApp | Canonical assembly retains owned DatabaseContext/verifier/logger options; forwards documentation and nodeEnv in the fifth factory argument | Reuse this assembly; retain forwarding when later adding the optional Script provider. The proposed fourth composeBackend options argument is a different interface, still not implemented |
| HTTP factory | Existing optional HttpServerOptions; docs off in direct factories by default; canonical composition opts in for dev outside production unless SWAGGER_ENABLED=false | Explicit fake/dev/test env with SWAGGER_ENABLED=false for ordinary Script fixtures; add one enabled-docs variant for existing CS-TC-001/025/030 auth/registration regression after G1 |
| Documentation plugin scope | onRoute marks its descendants recutPublicDocs; global auth permits only marked GET/HEAD when docs are enabled | Register business Script routes outside this plugin scope. Never reuse its public metadata or introduce a URL-prefix auth bypass |
| Authentication and route proof | Business and unknown routes still require Bearer; / and /favicon.ico return401 without token; docs/json lists declared operations regardless of handler presence | Preserve missing/invalid-token cases but require valid authenticated/owned requests to prove all five handlers. Scope inventory to /api/v1 operations; do not count docs/assets/implicit HEAD as feature routes |
| Startup and cleanup | composeApp checks/provisions/composes without listener/recovery/dispatcher; explicit startBackend starts workers/listener. Caller-supplied DB context remains caller owned | No copied startup/test app or automatic dispatcher in G1. Close app then owned pool/container; manual Script worker execution requires G2 seam approval |
| Runtime delivery labels | swagger.ts prefixes NOT IMPLEMENTED from frozen x-recut-delivery, currently accurate for five absent Script routes | After actual activation, reconcile the derived documentation under separately explicit scope: server/src/app/server/swagger.ts and tests/backend-swagger.test.ts (plus tests/database/backend-swagger.test.ts only if composition/docs behavior changes). These are proposed future review paths, not added to current allowed_paths. Do not rewrite frozen metadata to make docs look implemented |
| Feature seams and semantics | composeBackend still has Profile/Setup/Angle and two worker kinds; no Script module, provider override or four proposed Script tests exist | DN-002/DN-003 seams remain proposals. Existing Swagger/provider tests cannot substitute for Script tests. No resolution of DN-001, new error oracle, schema or migration follows from Swagger |

### Evidence reconciliation

- Initial task SHA256 f5f67867cb272079ebc07afa5e598d53c41aace64d4ec2cc298805347c0d190b matched the previous close receipt. Frontmatter authority digest remains dac9c9f177bc649b1ff1758d202b7283ca8438d0fd1a542bfc4147617993ce9e; exact31-row matrix and all six normalized-LF source pins are preserved.
- Original CS scope baseline is retained. Its raw CLI comparison now exits1 with11 external Swagger paths; this is expected cross-task drift, not a newly authorized CS source edit. All11 are declared in the separately approved BE-SWAGGER-UI-01 scope. Eight runtime/test/package file hashes match that task's reviewed verification receipt. Current audit changes none of those paths.
- The11 pre-existing external paths are docs/report/current-state.md, package-lock.json, package.json, server/README.md, server/src/app/bootstrap/start-backend.ts, server/src/app/server/http.ts, server/src/fastify-app.ts, server/src/app/server/swagger.ts, tasks/BE-SWAGGER-UI-01.md, tests/backend-swagger.test.ts and tests/database/backend-swagger.test.ts. No path is silently exempted or inserted into CS allowed_paths; the original comparison failure remains visible.
- New immutable post-swagger-run-baseline.json records the current checkout before this document edit and coexists with every old baseline. post-swagger-before.json preserves the pre-edit text, full inventory attribution, old evidence hashes, six pins and source map. Final run comparison must show only tasks/CS-BE-01.md. Original-to-current reconciliation must show exactly that document plus the11 attributed Swagger paths; otherwise STOP and investigate.
- Historical73-file fingerprint9dc43ee251f14a78ad83bc8376aed17ced66a9eca8ad6a72ec1b4f7ef3f83a0f remains historical; it is not asserted unchanged after Swagger. This audit defines a separate broader reproducible source set: server/src and ai TypeScript plus root/database Node test files,81 original paths and84 current paths. Three existing source files changed and three source/test files were added by Swagger. Current fingerprint c784ef3e53e502ce0232affb05efa1300cbaf21a50b4fa83cb956734a11098df uses SHA256 of the path-sorted object of raw-content SHA256 values; this algorithm/set is explicitly distinct from the historical receipt.
- Swagger's recorded Node91/91, owned PostgreSQL40/40 and governance135/135 results remain historical evidence from that separate task. This PREPARE audit neither reruns them nor counts them as Script acceptance. Script tests NOT_WRITTEN, baseline NOT_RUN,31 groups PLANNED; no containers, migrations, worker, live provider or local/shared DB requests.

### Validation and review

Fresh docs, task metadata, post-Swagger run scope, contracts validate/check and boundaries all exit0. Preservation assertions confirm unchanged authority, exact31-row matrix/45 steps/six frozen pins, all11 previous evidence files and84 current source hashes; new run delta is only this task document. git diff --check exit0 with existing LF→CRLF warnings for untouched pre-existing current-state/fastify-app files. Docs count51, temporary excess19 above budget32 unchanged. Historical original-baseline CLI still exits1 on the11 attributed external Swagger changes; it is not reported as PASS or overwritten.

Independent read-only reviewer APPROVE for compatibility candidate b801758c583337b5a0d08f4debd9af704ae3b9fd992de220c8944122bec72905, no findings. Reviewer independently verified inventory attribution, eight Swagger receipt hashes,84-file fingerprint and authority/matrix/step/pin/evidence preservation. No test, DB or HTTP execution. This verdict is limited to documentation compatibility, does not revisit DN-001 or certify future seams/runtime, and does not grant G1/G2. Historical A6 approval is not silently rebound. Changes after this verdict are validation/final-report prose only; final preservation/scope/docs checks are recorded separately.

### Follow-up boundary

Present Test Contract revision1 together with plan revision1.1 for human G1; explicitly review the fourth application-unit test path while server/** remains HARD_PROTECTED. Resolve dependent DN-001 under separate CONTRACT authority. Only after actual test baseline review may G2 open exact runtime and any necessary documentation synchronization paths. No G1/G2 permission request is executed by this audit.

## Final report — 2026-10-19, post-Swagger PREPARE audit

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PREPARE / PARTIAL. Requested compatibility audit complete; test/runtime gates remain unopened.
- **SUMMARY:** Plan revision1.1 preserves the canonical factory's fifth HTTP options argument, distinguishes the proposed fourth composeBackend argument, uses explicit disabled-docs fixtures plus existing auth regression with docs enabled, keeps business routes outside the public documentation plugin, and requires actual API handler proof. Future stale Swagger labels require explicit documentation/G2 scope review; frozen delivery metadata remains unchanged.
- **FILES CHANGED:** tasks/CS-BE-01.md only, already untracked before this run. The11 pre-existing Swagger paths are listed exactly in Evidence reconciliation and remain byte-identical to the run inventory. No additional expected/support/protected path or ownership change.
- **ALLOWED PATH VIOLATIONS:** NONE in this run; new-run comparison PASS with one task-document delta. Raw historical comparison exit1 is retained and fully attributed to the11 earlier, separately authorized Swagger paths; not hidden by a replacement baseline or checker exception.
- **PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE in this run. All original frontmatter authority,31 matrix rows,45 steps and six frozen pins unchanged; previous evidence files preserved. No FE, backend source/test, package, AI, schema/migration/.env or Git mutation.
- **VALIDATION:** docs, metadata, new-run scope, offline contracts validate/check, boundaries, preservation assertions and git diff --check exit0. Docs51/budget32/excess19; existing LF→CRLF warnings on pre-existing dirty files. Original scope CLI exit1 for attributed external Swagger changes, as described above. Independent compatibility review APPROVE/no findings; final prose-only close checks recorded in post-swagger-close-verification.json. No behavioral test, runtime, DB, HTTP/browser, provider, container or migration execution; prior Swagger tests are historical, not newly rerun Script acceptance.
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Revision1 PROPOSED,31 groups PLANNED; four proposed Script tests absent, feature baseline NOT_RUN. No meaningful RED/GREEN or feature PASS claimed by this audit.
- **BLOCKERS:** G1 four-test-file/Test Contract approval absent; G2 exact runtime scope absent. DN-001 remains an affected-owner CONTRACT decision. These do not prevent this document reconciliation from completing.
- **FOLLOW-UP TASKS:** Present Test Contract revision1 with plan revision1.1 for G1; preserve server/** protection and old baselines. Resolve DN-001 separately; review G2 only after actual test baseline. Explicitly scope delivery-label synchronization when real Script handlers are activated.
- **CURRENT-STATE UPDATED:** NO; plan-only reconciliation changes no empirical runtime capability or feature test result.
- **EVIDENCE:** Existing CS evidence retained. Added immutable post-swagger-run-baseline.json, post-swagger-before.json, post-swagger-candidate.json, post-swagger-review.json and post-swagger-close-verification.json under .recut-data/governance/CS-BE-01. Original-to-current attribution is explicit; candidate hash and final prose delta are separately bound. Temporary ignored audit helper is removed at close.

<a id="execution-plan-revision2"></a>
## Execution plan revision2 — code-grounded policy reconciliation

**Authority / status:** Human request on2026-10-19: "Vậy hãy lên kế hoạch chi tiết để agent có thể dựa vào code không làm lệch mục tiêu". This authorizes A0 to update this plan only. PREPARE/PARTIAL; Test Contract revision1 remains PROPOSED,31 groups PLANNED, tests NOT_WRITTEN and baseline NOT_RUN. No contracts, schemas, source, tests, dependencies or Git writes. Frontmatter, earlier31 rows/45 numbered steps/six source pins and receipts are retained. New text below is a proposed execution overlay, not a silent rebase or G1/G2 decision.

**Goal:** Deliver the five frozen Script operations and correct Job/run persistence through BE API/unit/owned-PostgreSQL proof, with the selected cancellation/metadata policy only after its remaining mappings and activation are approved. No FE integration, live AI, distributed queue or production deployment.

**Architecture / stack:** Existing Modular Monolith + Clean/Hexagonal, Fastify/TypeScript/Drizzle/PostgreSQL18/node:test/Testcontainers. Keep Domain/Application independent of Fastify, generated DTOs, SQL and AI SDKs. Reuse one DatabaseContext and actual app composition; preserve legacy capabilities without opportunistic migration. No framework/dependency install.

### Read order, source binding and precedence

1. AGENTS → this authority/STOP and revision2 → server/README.md → backend/testing skills → architecture placement/catalog, QA backend workflow/cases and database safety.
2. Read complete affected frozen V1/public/internal/schema sources and the selected successor sections of docs/product/control-script-contract.md plus contracts/frozen/control-script-cancellation-v1.1.json and its registry lifecycle. Links alone are not evidence that the source was read.
3. Use execution-plan-v2-baseline.json and execution-plan-v2-before.json in the ignored task evidence directory for the current dirty snapshot; source observations do not replace the original six pins or historical authority. At capture HEAD=e19ffbedac1e52cc50b26441c9dd3e481fd542d5,16 incoming dirty paths,519 other inventory files,76 inventoried server/test source files and64 prior receipts were retained.
4. The V1 wire/predecessor is immutable. Successor choices are HUMAN_APPROVED_PARTIAL/REVIEW, not FROZEN/implemented. The semantic document has a later amendment; its old whole-file pin is historical. Never replace old pins or claim they match current amended prose. A future approved Test Contract revision must bind its own exact sources and record why affected expectations change.
5. If V1 wire, new human policy, current code or historical tests disagree: identify the exact boundary and dependent cases; route a CONTRACT decision/review. Do not choose whichever lets a test pass. The plan itself cannot activate consent transport or resolve remaining policy.

### Current code map — verified observations, not target implementation

| Source / existing symbol | What the reader must establish | Consequence for new code |
|---|---|---|
| server/src/shared/errors.ts: AppError, errorDto | retryable defaults from HTTP status; public details={} and generated DTO dependency | Reference only at HTTP boundary. No AppError import into new Domain/Application; no status-default inference for private run failures. |
| contracts/schemas/foundation.json: Error/Job | retryable optional; failed Job requires Error; CANCELLED forbids result/Error | Cancelled Script Job does not acquire a fabricated error/retryable field. Transport request errors remain separate. |
| server/src/shared/database/schema.ts: jobs, aiRuns | jobs has status/attempt/start/completion/error; aiRuns has jobId,createdAt,completedAt,errorCode,latencyMs,input/output/config/cost JSONB; only running/succeeded/failed | No dedicated metadata receipt/expiry/dedup or execution-attempt column. Nullable columns/JSONB are not authorization to invent storage semantics. |
| server/src/shared/persistence/postgresCreativeAngleRepository.ts: recover/beginRun/complete/fail | Existing WORKER_INTERRUPTED, guarded running-run completion and Job transition patterns | Inspect actual predicates/locks. Do not copy recovery that requeues or rewrites a consent-cancelled Script Job. |
| server/src/shared/persistence/postgresProductProfileRepository.ts: recoverInterruptedProductProfileJobs/createProductIntelligenceRun/completeProductProfile/failProductProfileJob | Existing recovery, provenance and current JSONB write/read patterns | Evidence for alternatives, not Script policy. Never mass-close runs by jobId/status alone or inherit current-input retry behavior. |
| server/src/fastify-app.ts: FastifyAppServices/buildFastifyApp/jobService | Profile/Setup/Angle only; Job dispatch currently Angle-or-Profile; optional fifth httpOptions | Add future Script dispatch by type/ownership without hijacking old Jobs; preserve argument positions and existing auth. OpenAPI/Swagger listing is not route proof. |
| server/src/app/composition/backend.ts: composeBackend/BackgroundWorker | Pure construction, three services/two workers, single DB; processNext/recoverInterruptedJobs interfaces | Planned Script service/worker and fourth composition options are absent today. Inject fake/adversarial provider only through reviewed real composition. |
| server/src/app/bootstrap/start-backend.ts: composeApp/ComposeAppOptions | Owned DB/verifier injection, dev provisioning; no listener/worker started by composeApp; fifth HTTP options forwarded | Use this assembly for DB/API tests with owned DB/env. Do not run main.ts/dev:server against an ambient URL. |
| server/src/app/server/http.ts: createHttpServer/send | Business auth,64KiB body limit, response validation, exact docs GET/HEAD metadata exception | Preserve auth/security/Swagger. A401 is not proof that a missing Script route exists. |
| Profile/Setup/Angle confirm services and their three PostgreSQL repositories | Separate current approval transactions, no approved consent payload | Consented approval+cancellation must share an authoritative transaction under future reviewed wire; never implement two HTTP calls or silently cancel inside current confirm. |
| tests/database/backend-swagger.test.ts; tests/database/foundation.test.ts | Owned pinned container, migrations only inside suite, cleanup; actual composition/SQL fixtures | Reuse resource ownership, not Swagger tests as Script proof. No ambient DATABASE_URL fallback. |

Reference source names/predicates must be rechecked at execution; a renamed/missing symbol is a source discrepancy, not permission to generate a replacement from memory.

### Locked objective ledger — do not renegotiate during implementation

| Selected behavior | Required observable invariant | Affected historical cases |
|---|---|---|
| Valid changed upstream approval + execution/context-bound explicit consent | Atomic approval + affected QUEUED/RUNNING Script Job CANCELLED; draft/decline does not cancel; rollback commits neither | CS-TC-011/023/027/031; new consent cases need reviewed wire |
| Parent cancellation | No public result/Error, retry/recovery requeue, Script/scenes/version or automatic new Job; generic RUNNING cancel remains409 | CS-TC-009/011/021/022/029 |
| Publication commits first | Keep SUCCEEDED/history; changed context may make Script stale for current readiness | CS-TC-009/011/019/031 |
| Existing provider request observation | Remain running while tracked; valid result for original input can close run succeeded; classified failure closes failed; parent remains CANCELLED | CS-TC-010/011/021 |
| Original request deadline | No reset/extension/shortening due to cancellation; no fresh recovery budget or provider lookup/replay | CS-TC-011/021/031 |
| Confirmed lost observation | Only exact attributable running run closes failed; restart/running flag alone insufficient; do not close live/newer/terminal run | CS-TC-011/021/023/031 |
| Late evidence after valid failed closure | Run remains failed; original failure/closure and Job cancellation times unchanged; no publication | CS-TC-011/023/029/031 |
| Late evidence retention after valid failed closure | Sanitized private metadata only; no raw output/Script/prompt/secret/raw-error diagnostic copies;7 days from BE receipt+recording | New metadata cases; no new public endpoint/field; other run IO retention is not selected |
| Same duplicate late metadata | Preserve original recording anchor/expiry, including replay after expiry; no fresh seven-day window | New metadata duplicate/race cases |
| Other ownership / scope | No FE writes, shared Neon mutation, live/paid AI, new dependencies, accepted migration edits or speculative generic abstractions | All cases and scope checks |

### P2.0 — Audit the three open mappings and deliver one decision packet

**Execution now:** READ-ONLY investigation is permitted; all proposals below remain proposals. A0 alone records the aggregate in this task when authorized; readers return chat findings, not new report files. Do not ask the human to invent SQL columns or error names. Present one minimal evidence-backed bundle with alternatives/tradeoffs and exact affected owners.

| Decision | Sources to audit | Mandatory output before dependent tests/code |
|---|---|---|
| D1 private interruption reason and Error/retryable | AppError/errorDto, complete Job/Error schemas, both recovery adapters | Separate transport Error, public Job Error and private aiRuns.errorCode. Compare existing WORKER_INTERRUPTED with a distinct private code; recommend only with semantic justification. CANCELLED remains Error-free/non-retryable. Do not add a run.retryable field. |
| D2 run/execution attribution and liveness | aiRuns/jobs schema, claim/run creation and guarded completion | Propose exact project/type/job/run/attempt guards and proof of lost observation; identify how restart identifies the old request without guessing or extra provider queries. No close-all-running heuristic. |
| D3 timestamp/latency/deadline mapping | jobs.startedAt/completedAt/updatedAt; aiRuns.createdAt/completedAt/latencyMs; existing Date/SQL clocks | For each event, name source clock, persisted target, write transaction, repeat behavior and unknown-value policy. Distinguish dispatch, Job cancellation, run observation closure and late metadata receipt. Do not equate local recovery with remote completion or invent zero latency/cost. Numeric timeout remains a separate decision. |
| D4 metadata identity/storage/cleanup | Existing JSONB meanings, no dedicated metadata columns, selected privacy/TTL/duplicate policy | Propose exact sanitized whitelist, identity/dedup key, receipt/expiry representation and smallest cleanup action for already-failed-run late evidence. Compare an explicitly namespaced existing private store with a forward-schema alternative; neither is preapproved. Preserve run input/output semantics/failure history; delete only approved metadata, never entire runs/Jobs/replay records. Other run IO retention remains unresolved. No scheduler/dependency or new table by default. |
| D5 consent command/replay/atomic approval | Actual confirm callers/repository transactions, public operations, Job guards | CONTRACT-reviewed wire, exact target/context preconditions, success-first race/conflict behavior and command replay. Identify necessary BE paths and shared transaction owner. Missing/mismatched consent behavior cannot be filled with an invented header/status/endpoint. |
| D6 stale without recorded consent | Stale-context SOT and frozen Job/Error | Choose terminal/error/retryability separately. No publication is mandatory; never infer CANCELLED from stale context alone. |
| D7 replay storage feasibility | Actual scripts.features/jobs.payload/aiRuns JSONB meanings and the historical PROPOSED features.saveReplays design | Prove that persisted save/generate replay survives restart without overwriting immutable snapshots or becoming subject to seven-day audit cleanup. features.saveReplays is not an approved/existing ledger. If current schema cannot support the reviewed design, request separate DB authority; do not silently create a ledger table. |

- [x] P2.0.1 A1 reads D1/D5/D6; A2 reads D2/D3/D4/D7. Each reports verified file:symbol, current behavior, incompatibility and proposed minimum; no writes/tests/DB/provider/Git action.
- [x] P2.0.2 A0 merges facts into one proposed decision table; distinguish VERIFIED/current code, APPROVED human rule, PROPOSED mapping and UNRESOLVED. Reference exact current hashes, not an old A6 approval.
- [x] P2.0.3 A6 checks the bundle against the Locked objective ledger and privacy/ownership boundaries: APPROVE (proposal review only; no G1/G2/freeze).
- [ ] P2.0.4 Resolve dependent decisions in CS-CONTRACT-CANCEL-02 with its exact CONTRACT scope and review/freeze procedure. Any wire/schema expansion requires explicit scope/compatibility authority there or a separate DB task. This BE plan does not edit that task/manifest.

#### Proposed D1–D7 Decision Packet — Revision 1 (Historical Checkpoint — Superceded by Revision 2)

##### D1 — Private interruption reason and Error/retryable
1. **File, symbol, lines:** `server/src/shared/errors.ts:3–11` (`AppError`), `server/src/shared/errors.ts:13–15` (`errorDto`); `contracts/schemas/foundation.json:11–43` (`$defs/Error`), `contracts/schemas/foundation.json:608–623` (`$defs/Job`); `server/src/shared/database/schema.ts:112–135` (`ai_runs`), `server/src/shared/database/schema.ts:84–110` (`jobs`); `server/src/shared/persistence/postgresCreativeAngleRepository.ts:188–199` (`recover`), `server/src/shared/persistence/postgresProductProfileRepository.ts:346–354` (`recoverInterruptedProductProfileJobs`).
2. **Existing code behavior/limits (VERIFIED):** Ba tầng error tách biệt: (a) HTTP Transport Error (`AppError`/`errorDto`) suy diễn `retryable` theo mã HTTP (408, 429, >=500), thuộc ranh giới giao vận Web, không được import vào Domain/Application của Control Script; (b) Public Job Error thuộc schema Job, chỉ xuất hiện khi Job ở `FAILED_RETRYABLE` hoặc `FAILED_FINAL`. Khi Job ở `CANCELLED`, schema foundation nghiêm cấm có `error` và cấm có `result`; (c) Private `aiRuns.errorCode` chỉ là chẩn đoán nội bộ của bảng `ai_runs`. Bảng `ai_runs` không có cột `retryable` và enum status chỉ gồm `('running', 'succeeded', 'failed')`. Việc Angle và Profile dùng `WORKER_INTERRUPTED` và requeue Job là triển khai riêng của module cũ, không tự động áp dụng cho Script Job đã bị hủy do consent.
3. **Human approved rules (APPROVED):** `docs/product/control-script-contract.md` (amendment) & `contracts/frozen/control-script-cancellation-v1.1.json:27–30, 75–95`: Job bị huỷ do consent chuyển sang `CANCELLED`: cấm public result, cấm public failure error, cấm retry/recovery requeue. Khi quan sát của run R1 bị mất xác thực (`confirmed lost observation`), đóng R1 thành `failed` do gián đoạn ("Đóng R1 thành failed do gián đoạn"). Job cha giữ nguyên `CANCELLED`.
4. **Gaps / conflicts (UNRESOLVED):** Mã lỗi private ghi vào `aiRuns.errorCode` khi mất quan sát (tái sử dụng `WORKER_INTERRUPTED` hay đặt mã riêng `AI_OBSERVATION_INTERRUPTED`). Cần ngăn chặn coder copy logic recovery cũ của Angle gán errorCode vào Job CANCELLED hoặc thêm cột `run.retryable`.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):** Tái sử dụng mã `WORKER_INTERRUPTED` cho `aiRuns.errorCode` ở tầng private DB. Job cha giữ nguyên `CANCELLED`, `errorCode = null`, `errorMessage = null` (không public error). Không thêm cột `retryable` vào DB hay DTO của run. *Alternative 1:* Đặt mã riêng `AI_OBSERVATION_INTERRUPTED` (Tradeoff: tách bạch ngữ nghĩa nhưng thêm mã mới khi chỉ dùng private). *Alternative 2:* Nhét retryable vào `ai_runs.config` JSONB (Tradeoff: vi phạm quy tắc không nhồi nhét semantic vào JSONB). *Tradeoff chấp nhận:* Tái sử dụng `WORKER_INTERRUPTED` trong `ai_runs` là tối giản, giữ nguyên DB schema, đảm bảo tính nhất quán với telemetry hiện có.
6. **Owner / authority needed:** BE (quyết định mapping private error code trong `ai_runs`, cách ly Domain khỏi `AppError`), CONTRACT (phê duyệt nếu chuẩn hóa danh mục mã private vào manifest).
7. **Affected Case-IDs and proof type:** `CS-TC-021`, `CS-TC-022`, `CS-TC-029`, `CS-CC-002`, `CS-CC-005`. *Proof type:* DB Assertions (`jobs.status = 'CANCELLED'`, `jobs.error_code IS NULL`, `jobs.result IS NULL`; `ai_runs.status = 'failed'`, `ai_runs.error_code = 'WORKER_INTERRUPTED'`) và Schema Validation Assertions (`validateContract('Job', dto)` đạt chuẩn).

##### D2 — Run/execution attribution and liveness proof (Lost observation)
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:84–110` (`jobs`), `server/src/shared/database/schema.ts:112–135` (`ai_runs`); `server/src/shared/persistence/postgresCreativeAngleRepository.ts:177–234` (`claim`, `beginRun`, `complete`, `recover`); `server/src/shared/persistence/postgresProductProfileRepository.ts:346–354` (`recoverInterruptedProductProfileJobs`).
2. **Existing code behavior/limits (VERIFIED):** Bảng `ai_runs` chỉ liên kết với `jobs` qua `job_id`, không có cột `execution_attempt`. Cơ chế recovery hiện tại ở Angle mass-close toàn bộ job và run đang running thành `failed` với `WORKER_INTERRUPTED` và tự động requeue; ở Profile mass-close jobs running nhưng bỏ rơi `ai_runs`. Cả hai đều ngầm định "server restart hoặc running status" đồng nghĩa với "worker gián đoạn", thiếu cơ chế kiểm tra request sống/chết thực tế.
3. **Human approved rules (APPROVED):** `contracts/frozen/control-script-cancellation-v1.1.json:75–95`: "CLOSE_FAILED_WHEN_OLD_REQUEST_OBSERVATION_IS_LOST: Recovery establishes that tracking of that exact prior request/execution is lost; running status or a restart alone is insufficient." Tuyệt đối cấm: không đóng hàng loạt run theo jobId/status; không coi mọi running row là orphan; không đóng live hay newer run; không mở lại terminal run; cấm dùng provider API lookup làm phương án recovery (`providerLookupAsRecoveryStrategy: false`).
4. **Gaps / conflicts (UNRESOLVED):** Cơ chế kỹ thuật chứng minh lost observation tại runtime khi không gọi provider lookup và không có cột `execution_attempt` riêng trong SQL.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):** (a) Định danh 3 ngôi: Job `(jobs.id, jobs.projectId, 'CONTROL_SCRIPT')`, Execution Attempt `jobs.attempt` (tăng nguyên tử lúc claim có project lock), Run `ai_runs.id` (UUID) lưu kèm `executionAttempt: jobs.attempt` trong `ai_runs.config` JSONB. (b) Chứng minh Lost Observation qua 3 điều kiện: (1) Guarded query: `ai_runs.id = :runId AND ai_runs.status = 'running' AND (config->>'executionAttempt')::int = jobs.attempt`; (2) In-memory handle check: Worker instance sở hữu request không còn handle/socket theo dõi sau restart, VÀ thời gian hiện tại đã vượt quá `deadlineAt` của request (`now >= createdAt + timeoutMs`); (3) Transactional project lock: Recovery chạy dưới `lockProject(projectId)`, đóng từng run mồ côi đơn lẻ, tuyệt đối cấm mass-update. *Alternative 1:* DB heartbeat leasing (Tradeoff: tăng I/O DB, phức tạp). *Alternative 2:* Provider lookup (Tradeoff: vi phạm quy tắc frozen cấm provider lookup). *Tradeoff chấp nhận:* Lưu `executionAttempt` và `deadlineAt` trong `ai_runs.config` JSONB kết hợp timeout check và project lock là tối giản, không cần migration DB, bảo đảm an toàn Option B.
6. **Owner / authority needed:** BE (quyết định in-memory execution tracker, project lock và transaction guards), CONTRACT (xác nhận tiêu chí lost observation).
7. **Affected Case-IDs and proof type:** `CS-TC-011`, `CS-TC-021`, `CS-TC-023`, `CS-TC-031`, `CS-CC-002`, `CS-CC-004`, `CS-CC-005`, `CS-CC-012`. *Proof type:* Concurrency DB test với Testcontainers (`pg_blocking_pids` / barrier chứng minh restart không đóng nhầm request đang chạy; run terminal không bị ghi đè; chỉ đóng đúng run mất theo dõi mà Job cha CANCELLED giữ nguyên).

##### D3 — Timestamp, latency and original deadline mapping
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:21` (`timestampUtc`), `server/src/shared/database/schema.ts:100–102` (`jobs.startedAt, completedAt, updatedAt`), `server/src/shared/database/schema.ts:125, 128, 129` (`ai_runs.latencyMs, createdAt, completedAt`), `server/src/shared/database/schema.ts:134` (check `latencyMs IS NULL OR latencyMs >= 0`); `server/src/shared/persistence/postgresCreativeAngleRepository.ts:114, 140, 171, 183, 192, 196, 209` (trộn `new Date()` và SQL `now()`); `server/src/shared/persistence/postgresProductProfileRepository.ts:24, 350`; `contracts/frozen/control-script-cancellation-v1.1.json:60–74, 140–152`.
2. **Existing code behavior/limits (VERIFIED):** Bất nhất clock giữa Node.js `new Date()` và PostgreSQL `now()`. Chưa tách biệt 4 mốc thời gian độc lập; chưa có trường lưu trữ `deadlineAt` của request; khi recovery đóng run gán `completedAt: new Date()` nhưng bỏ trống hoặc không phân biệt với remote provider completion.
3. **Human approved rules (APPROVED):** Tách biệt thời gian của Job và AI Run: Job cancellation time cố định tại thời điểm hủy (`jobs.completedAt`), kết quả về muộn không ghi đè; Run observation closure (`ai_runs.completedAt`) độc lập với Job; Original deadline cố định từ lúc dispatch, không reset/kéo dài/rút ngắn khi Job cancel; Late metadata receipt anchor cố định từ lúc BE nhận và ghi metadata, làm gốc tính 7 ngày. Tuyệt đối KHÔNG coi thời điểm recovery là remote completion; KHÔNG tự tiện gán `latencyMs = 0` hoặc `cost = 0`.
4. **Gaps / conflicts (UNRESOLVED):** Chuẩn hóa clock source; persisted target cho deadline gốc; chính sách giá trị unknown cho latency và cost.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - Clock source thống nhất: Mọi mốc thời gian do BE Application/Worker truyền xuống dưới dạng JS `new Date()` (UTC). Không dùng SQL `now()` lẫn lộn.
   - Tách biệt 4 mốc sự kiện:
     1. *Dispatch:* Clock JS `new Date()`. Target: `jobs.startedAt`, `jobs.updatedAt`, `ai_runs.createdAt`, `ai_runs.config.deadlineAt = createdAt + timeoutMs`. Transaction: Claim & beginRun tx (Project lock). Repeat: Mỗi attempt tạo 1 run mới. Unknown: Luôn xác định.
     2. *Job Cancellation:* Clock JS `new Date()` lúc confirm upstream. Target: `jobs.completedAt`, `jobs.updatedAt`, `jobs.status = 'CANCELLED'`. Transaction: Upstream confirm tx (Project lock). Repeat: Giữ nguyên `completedAt` gốc. Unknown: Luôn xác định.
     3. *Run Observation Closure:* Clock JS `new Date()` lúc đóng run. Target: `ai_runs.completedAt`, `ai_runs.status`, `ai_runs.errorCode`, `ai_runs.latencyMs`. Transaction: Guarded write (`status = 'running'`). Unknown: Nếu do lost observation thì `latencyMs = NULL` (CẤM gán 0), `cost = NULL` (CẤM gán 0). `completedAt` là thời điểm BE dừng quan sát, không giả mạo là remote completion.
     4. *Late Metadata Receipt:* Clock JS `new Date()` lúc BE nhận & ghi. Target: `ai_runs.costMetadata->'lateEvidence'` (`receivedAt`, `expiresAt = receivedAt + 7 days`). Transaction: Guarded write (`status = 'failed'`). Repeat (duplicate): Giữ nguyên `receivedAt` và `expiresAt` ban đầu, không gia hạn. Unknown: Không có usage/cost thì để trống (NULL), CẤM gán 0.
   - *Alternative 1:* Thêm cột `deadline_at` vào DB (Tradeoff: cần migration, vượt quyền BE). *Alternative 2:* Dùng SQL `now()` toàn bộ (Tradeoff: lệch với performance.now() worker). *Tradeoff chấp nhận:* Dùng JS `new Date()` và lưu `deadlineAt` trong `ai_runs.config` là tối giản, không cần migration.
6. **Owner / authority needed:** BE (clock source, latency calculation, persistence mapping), CONTRACT (ràng buộc tách biệt timestamps và chính sách unknown values NULL).
7. **Affected Case-IDs and proof type:** `CS-TC-021`, `CS-TC-022`, `CS-TC-029`, `CS-CC-002`, `CS-CC-005`, `CS-CC-006`, `CS-CC-007`, `CS-CC-012`. *Proof type:* Unit test timing/ms và Database persistence test (`latencyMs IS NULL` khi lost observation; `jobs.completedAt` không bị ghi đè; `expiresAt === receivedAt + 7 days`).

##### D4 — Metadata whitelist, identity/dedup, storage and cleanup
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:112–135` (`ai_runs` có `inputSnapshot, outputSnapshot, config, costMetadata` đều là JSONB; check constraint status chỉ cho phép `'running', 'succeeded', 'failed'`; KHÔNG CÓ cột dedicated cho metadata receipt/expiry/dedup); `contracts/frozen/control-script-cancellation-v1.1.json:110–166` (sanitized metadata only, 7 ngày từ BE receipt/recording, duplicate giữ expiry gốc).
2. **Existing code behavior/limits (VERIFIED):** Không có cột/bảng riêng cho late metadata; không có scheduler/cron daemon ngầm trong backend; DTO công khai không được để lộ private metadata.
3. **Human approved rules (APPROVED):** Chỉ lưu sanitized private metadata; KHÔNG lưu raw output/Script/scenes/prompt/secrets/raw error; thời hạn đúng 7 ngày kể từ lúc BE nhận và ghi nhận; duplicate giữ nguyên anchor và expiry gốc; dọn dẹp metadata hết hạn mà KHÔNG ĐƯỢC XÓA Job, Run, lịch sử đóng run hay command replay.
4. **Gaps / conflicts (UNRESOLVED):** Whitelist cụ thể; identity/dedup key; vị trí lưu trữ trong JSONB của `ai_runs`; cơ chế dọn dẹp tối giản khi không có scheduler.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - *Whitelist:* CHO PHÉP: `evidenceDigest` (SHA-256 payload sanitized), `receivedAt` (ISO string), `expiresAt` (ISO string = `receivedAt + 7 days`), `providerStatus` (`'completed'` | `'failed'`), `reportedUsage` (`{ promptTokens?, completionTokens?, totalTokens? }`), `reportedCost` (nếu có thực), `sanitizedError` (mã lỗi an toàn, không stack trace/message nhạy cảm). TUYỆT ĐỐI CẤM: `rawResponse`, Script/scenes content, raw prompt, credentials/secrets, raw diagnostic error traces.
   - *Identity & Dedup Key:* `evidenceDigest = sha256(canonicalJson({ providerStatus, reportedUsage, reportedCost }))`. Nếu `evidenceDigest` đã tồn tại trong `ai_runs.costMetadata->'lateEvidence'` -> là duplicate -> NO-OP (giữ nguyên `receivedAt`/`expiresAt` ban đầu, kể cả sau khi đã hết hạn).
   - *Vị trí lưu trữ:* Lưu vào `ai_runs.costMetadata` dưới key `lateEvidence` (`costMetadata: { ...existingCost, lateEvidence: { ... } }`).
   - *Cơ chế dọn dẹp tối giản (Lazy in-band cleanup):* Tích hợp vào chu kỳ quét worker `recoverInterruptedJobs`:
     `UPDATE ai_runs SET cost_metadata = cost_metadata - 'lateEvidence' WHERE (cost_metadata->'lateEvidence'->>'expiresAt')::timestamptz <= :now`.
     Bảo đảm an toàn: chỉ xóa đúng key `lateEvidence`, giữ nguyên 100% dòng `ai_runs`, `jobs` và history.
   - *Alternative 1:* Tạo bảng `late_metadata_ledger` (Tradeoff: cần migration DB). *Alternative 2:* Cài cronjob ngoài (Tradeoff: tăng phụ thuộc hạ tầng). *Tradeoff chấp nhận:* Lưu trong `costMetadata` và dọn dẹp in-band là tối giản, không cần migration.
6. **Owner / authority needed:** BE (logic dọn dẹp JSONB và adapter), CONTRACT (schema whitelist và chính sách giữ nguyên expiry cho duplicate).
7. **Affected Case-IDs and proof type:** `CS-CC-006`, `CS-CC-007`, `CS-CC-008`, `CS-TC-029`. *Proof type:* Unit test kiểm tra sanitize (loại bỏ 100% raw output/prompt); DB test mô phỏng duplicate giữ nguyên `expiresAt`, và mô phỏng vượt ngày thứ 7 chạy cleanup chỉ xóa key `lateEvidence`, giữ nguyên `ai_runs` và `jobs`.

##### D5 — Consent command, replay and atomic approval/cancellation
1. **File, symbol, lines:** `server/src/workflows/creative-setup/service.ts:67–82` (`confirmSetup`), `server/src/shared/persistence/postgresCreativeSetupRepository.ts:185–246` (`confirmSetup` mở transaction lock project, supersede setup cũ, approve setup mới, không tương tác với `jobs`); `server/src/fastify-app.ts:62–63, 80–81, 94–95` (các route confirm không nhận request body consent); `contracts/openapi/public.json` (confirm operations không có requestBody); `contracts/frozen/control-script-cancellation-v1.1.json:19–40, 167–177` (atomic approval/cancellation; cấm 2 request riêng rẽ; pending `CONSENT-WIRE`).
2. **Existing code behavior/limits (VERIFIED):** Toàn bộ luồng confirm hiện tại của Setup/Profile/Angle hoàn toàn tách biệt, không biết tới downstream Script Job. CẤM dùng 2 request riêng biệt (cancel Job rồi confirm Setup hoặc ngược lại) vì: route cancel generic trả 409 khi RUNNING; nếu cancel xong mà confirm lỗi thì Job bị huỷ oan; nếu confirm trước thì worker có thể publish Script trước khi cancel tới nơi. BE không có quyền tự thêm header, query param hay request body mới trên các confirm endpoint hiện có khi chưa có CONTRACT authority phê duyệt.
3. **Human approved rules (APPROVED):** Phê duyệt cấu hình mới và huỷ Script Job phải NGUYÊN TỬ (atomic) trong CÙNG MỘT transaction cơ sở dữ liệu. Draft edit hoặc từ chối consent KHÔNG tự động huỷ Job. Nếu có active Script Job mà confirm thiếu consent hợp lệ: CẤM không được duyệt và CẤM không được huỷ Job. Nếu publication thành công trước: giữ nguyên SUCCEEDED và artifact/history; context mới có thể khiến Script cũ stale.
4. **Gaps / conflicts (UNRESOLVED):** Wire Protocol (`CONSENT-WIRE`): chưa có schema được freeze để xác định lệnh atomic approval mang theo consent bằng cách nào. Ranh giới module: Repository của Setup/Profile nằm ở module khác, cần phối hợp ở tầng Application Service / transaction orchestrator thay vì gắn chặt chéo giữa các repository.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - Đối với Task CS-BE-01 (V1): Giữ nguyên các confirm endpoint và repository cũ. Thiết kế sẵn interface `ScriptTransaction` trong module Control Script hỗ trợ guarded cancellation để sẵn sàng tích hợp.
   - Đối với Wire Protocol (kiến nghị cho CS-CONTRACT-CANCEL-02): Mở rộng schema request body của các route confirm thành optional body:
     `{ consentCancellation?: { jobId: string, expectedContextDigest: string } }`.
     Khi gọi confirm: nếu có active Script Job mà thiếu `consentCancellation`: trả về HTTP 409 `SCRIPT_GENERATION_ACTIVE` kèm metadata Job để FE cảnh báo; nếu có consent hợp lệ: trong cùng 1 transaction DB có lock project: duyệt upstream + cập nhật Script Job `status = 'CANCELLED', completedAt = now()`.
   - *Alternative 1:* Tạo endpoint riêng biệt `POST .../approve-setup-with-cancel` (Tradeoff: phân mảnh API). *Alternative 2:* Dùng custom header `X-Cancel-Consent` (Tradeoff: khó validate schema bằng Ajv). *Tradeoff chấp nhận:* Giữ nguyên V1 trong CS-BE-01 và chờ CONTRACT CS-CONTRACT-CANCEL-02 freeze schema D5.
6. **Owner / authority needed:** CONTRACT (CS-CONTRACT-CANCEL-02 / SHARED) phê duyệt request/response schema cho confirm endpoints; BE triển khai transaction kết hợp sau khi Contract freeze.
7. **Affected Case-IDs and proof type:** `CS-TC-011`, `CS-TC-023`, `CS-TC-027`, `CS-TC-031`, `CS-CC-001`, `CS-CC-002`, `CS-CC-003`, `CS-CC-009`, `CS-CC-010`, `CS-CC-011`. *Proof type:* Concurrency DB Test trên PostgreSQL cô lập dùng barrier chứng minh project lock serialize thành công giữa confirm và worker completion; Fault Rollback Test chứng minh lỗi tại bước cancel sẽ rollback toàn bộ việc duyệt Setup.

##### D6 — Stale completion without recorded consent
1. **File, symbol, lines:** `docs/product/control-script-contract.md:59–69, 101–102, 521–523` (Stale context cấm publish; conflict code `SCRIPT_CONTEXT_STALE`; unconsented stale tuyệt đối cấm suy ra CANCELLED); `tasks/CS-BE-01.md:500–502` (lỗ hổng `DN-001`); `contracts/schemas/foundation.json:560–569, 608–623` (enum `JobState`; FAILED_* bắt buộc có error; CANCELLED cấm có error và result).
2. **Existing code behavior/limits (VERIFIED):** Bất biến bắt buộc: Context upstream thay đổi trước khi generation hoàn tất thì TUYỆT ĐỐI CẤM PUBLISH ARTIFACT (không ghi vào `scripts` và `script_scenes`). SOT V1 của Control Script chỉ cấm publish và cấm retry, nhưng chưa chốt terminal status và error code chính xác cho Job khi stale mà không có consent huỷ.
3. **Human approved rules (APPROVED):** Phân biệt bản chất: Consented cancellation -> Job CANCELLED (do người dùng chủ động đồng ý). Unconsented stale completion -> KHÔNG CÓ consent huỷ. Human authority đã chốt: "Tuyệt đối không tự suy ra CANCELLED nếu không có explicit consent" (`do not classify every stale completion as user cancellation without recorded consent`).
4. **Gaps / conflicts (UNRESOLVED):** Lỗ hổng DN-001: Trạng thái terminal chính xác của Job là gì? Error code gì? Tính retryable ra sao? Trạng thái của `ai_runs` tương ứng?
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - Invariant cấm publish: Tuân thủ 100% (không ghi `scripts` / `script_scenes`).
   - Terminal Job Status: `FAILED_FINAL` (vì context upstream đã thay đổi vĩnh viễn, Job gắn với context cũ không thể retry được nữa; nếu để retryable sẽ gây lặp vô tận).
   - Public Job Error Code: `'SCRIPT_CONTEXT_STALE'` (tái sử dụng mã đã có trong bảng Error Codes của SOT V1 cho các thao tác stale, không phát sinh mã mới).
   - Public Job Error retryable: `false`.
   - Private `ai_runs` status: `failed` với `errorCode = 'SCRIPT_CONTEXT_STALE'`.
   - *Alternative 1:* Đánh dấu Job là CANCELLED (Bác bỏ: Bị Human Rule CẤM vì người dùng không hề consent huỷ). *Alternative 2:* Đánh dấu Job là FAILED_RETRYABLE (Bác bỏ: Lãng phí tài nguyên AI vì retry chắc chắn tiếp tục stale). *Tradeoff chấp nhận:* `FAILED_FINAL` với `SCRIPT_CONTEXT_STALE` là phương án tối giản, minh bạch và đúng bản chất kỹ thuật nhất.
6. **Owner / authority needed:** CONTRACT phê duyệt chính thức (giải quyết DN-001) vì tác động trực tiếp đến public Job error contract. BE không tự ý bịa ra assertion này trong baseline test.
7. **Affected Case-IDs and proof type:** `CS-TC-011`, `CS-TC-019`, `CS-TC-027`. *Proof type:* DB & Worker Test: Tạo Job context V1 -> Cập nhật upstream lên V2 -> Worker hoàn tất kết quả cho context V1 -> Assert số lượng bản ghi `scripts` = 0; assert `jobs.status = 'FAILED_FINAL'`, `jobs.errorCode = 'SCRIPT_CONTEXT_STALE'`; assert `jobs.status !== 'CANCELLED'`.

##### D7 — Feasibility of persisted command replay
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:244–265` (`scripts` có `features` jsonb, `versionNo`, `status`; XÁC NHẬN: bảng `scripts` KHÔNG CÓ CỘT `content`); `server/src/shared/database/schema.ts:84–110` (`jobs` có `payload` jsonb, `idempotencyKey` varchar 128, unique constraint `(projectId, jobType, idempotencyKey)`); `tasks/CS-BE-01.md:523` (đề xuất `features.saveReplays` ledger trên mutable draft).
2. **Existing code behavior/limits (VERIFIED):** `scripts.features` là cột JSONB tự do. Chưa có code runtime nào đọc/ghi `features.saveReplays`. Đây thuần túy là thiết kế đề xuất (PROPOSED), chưa phải ledger hiện hữu. Replay của `generate` đã được hỗ trợ sẵn bởi bảng `jobs` qua unique key và `payload.input`. Replay của `save` (PUT `/api/v1/control-scripts/{scriptId}`) chưa có cơ chế lưu vết nào ngoài bảng `scripts`.
3. **Human approved rules (APPROVED):** Persisted command replay cho cả generate và save phải tồn tại qua restart (CS-TC-016: "Save K tạo r+1, sau đó key khác tạo r+2 -> replay K: Trả persisted snapshot r+1; không overwrite r+2; GET state vẫn latest"). Dữ liệu command replay tuyệt đối không bị xóa nhầm bởi cơ chế dọn dẹp metadata 7 ngày.
4. **Gaps / conflicts (UNRESOLVED):** Khẳng định rõ `features.saveReplays` là thiết kế PROPOSED, chưa phải cấu trúc DB đã được duyệt. Cần chứng minh tính khả thi trên schema hiện tại mà không phải tạo bảng mới.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - Hoàn toàn khả thi trên schema hiện tại mà KHÔNG CẦN migration:
     1) Generate Replay: Tận dụng 100% bảng `jobs` (`idempotencyKey` + `payload.input`). Tồn tại vĩnh viễn qua restart.
     2) Save Replay: Lưu mảng `saveReplays` bên trong `scripts.features` (JSONB) của bản ghi `scripts` kết quả: `{ key, targetScriptId, expectedRevision, requestDigest, savedRevision, savedAt, snapshot }`. Khi nhận PUT save với key K: Quét `features->'saveReplays'` trong project dưới project lock. Nếu thấy K trùng khớp -> trả về snapshot r+1 (không ghi đè r+2).
     3) Chứng minh không bị xóa bởi TTL 7 ngày: Cơ chế dọn dẹp 7 ngày (D4) chỉ quét cột `cost_metadata` của bảng `ai_runs` để xóa key `lateEvidence`. Bảng `scripts` và bảng `jobs` hoàn toàn nằm ngoài tầm quét của metadata cleanup, do đó command replay tồn tại vĩnh viễn qua restart và không bao giờ bị xóa nhầm.
   - *Alternative 1:* Tạo bảng riêng `command_replays` (Tradeoff: cần migration SQL, vi phạm giới hạn cấm sửa schema của task CS-BE-01). *Alternative 2:* Lưu save replays trong in-memory cache (Tradeoff: mất dữ liệu khi restart, vi phạm CS-TC-016). *Tradeoff chấp nhận:* Lưu trong `scripts.features.saveReplays` là phương án tối giản, hiệu quả và triển khai được ngay trên schema hiện tại mà không cần task DB riêng.
6. **Owner / authority needed:** BE (duyệt cấu trúc JSONB `features.saveReplays` và transaction logic), DB (chỉ cần nếu quyết định tạo bảng riêng `command_replays`).
7. **Affected Case-IDs and proof type:** `CS-TC-005`, `CS-TC-006`, `CS-TC-016`, `CS-TC-018`, `CS-TC-027`. *Proof type:* Database persistence & restart test trên PostgreSQL container (Save K1 tạo r+1, Save K2 tạo r+2 -> restart app -> Replay K1 trả về snapshot r+1, state latest vẫn là r+2; chạy mô phỏng cleanup 7 ngày -> assert `scripts.features.saveReplays` còn nguyên vẹn 100%).

<a id="proposed-d1d7-decision-packet--revision-2-current-active-proposal-addressing-f1f4"></a>
#### Proposed D1–D7 Decision Packet — Revision 2 (Historical; superseded by direct-await revision3)

> **Historical proposal:** Revision2 and its A6 receipt are retained as evidence of that review only.
> Subsequent findings and the2026-10-20 human no-tombstone decision supersede its active status.
> Do not implement the retained SQL/tombstone, optional attempt fence or claimed approved NULL mapping.
> Use direct-await revision3 and the actual CONTRACT authority; no former APPROVE is rebound to it.

##### Bảng tổng hợp giải quyết 4 Findings (F1–F4)

| Finding ID | Quyết định liên quan | Vấn đề trong Revision 1 | Sự thật code & Frozen Policy | Phương án giải quyết trong Revision 2 |
|---|---|---|---|---|
| **F1** | **D2** (Run Attribution & Lost Observation) | Gộp nhầm lost observation với timeout (`now >= createdAt + timeoutMs`); bắt buộc phải đợi deadline mới được đóng run. | `control-script-cancellation-v1.1.json:94`: `waitForOriginalDeadlineDespiteKnownLostTracking = false`. | Tách biệt hoàn toàn Lost Observation khỏi Timeout. Khi đã chứng minh mất theo dõi đúng execution (confirmed lost observation), đóng run `failed` NGAY LẬP TỨC mà KHÔNG chờ deadline. Thiết lập Bảng Tình Huống 4 nhánh cụ thể. Khẳng định giới hạn single-instance vs distributed (UNRESOLVED boundary). |
| **F2** | **D3** (Timeline & Original Deadline) | Đồng nhất Claim/createRun với Dispatch; lấy `jobs.startedAt` hoặc `ai_runs.createdAt` làm mốc tính deadline. | Trong code thực tế (`service.ts`), AI Provider được gọi bên NGOÀI DB transaction sau khi commit claim/createRun. | Vẽ timeline 5 bước chi tiết. Xác định sự kiện dispatch thực tế và tính original deadline từ `dispatchAt + timeoutMs`. Tách biệt 4 mốc thời gian, clock source, persisted target và transaction mapping. Chính sách unknown: `latencyMs = NULL`, `cost = NULL` (CẤM gán 0). |
| **F3** | **D4** (TTL, Dedup & Cleanup) | Nghịch lý: Sau 7 ngày nếu xóa sạch `lateEvidence` thì mất digest, khiến duplicate replay sau ngày 7 bị cấp cửa sổ mới. Giả định có worker cron ngầm. | `control-script-cancellation-v1.1.json:150`: `replayAfterExpiryCreatesFreshRetentionWindow = false`. Backend chỉ có startup `recoverInterruptedJobs` (1 lần) và dispatcher 250ms (`start-backend.ts:32–38`); không có cron daemon. | Hóa giải bằng **Minimal Digest Tombstone Pruning**: sau 7 ngày chỉ prune payload (`reportedUsage`, `reportedCost`), giữ lại tombstone `pruned: true` (~80 bytes) để chặn duplicate vĩnh viễn. Cơ chế lazy in-band cleanup tại 2 điểm: startup sweep và worker claim sweep. Định nghĩa schema JSONB với whitelist và blacklist nghiêm ngặt. |
| **F4** | **D5** (Consent Binding & Race Handling) | Payload consent chỉ ràng buộc `jobId` và `contextDigest`, có nguy cơ consent muộn huỷ nhầm attempt mới (attempt drift khi retry). | `schema.ts:95` có `jobs.attempt`. `foundation.json:637` có `Job.attempt`. Route confirm hiện tại trong `fastify-app.ts` không nhận body. | Ràng buộc consent với **`expectedAttempt`** (số nguyên). Lập ma trận 5 kịch bản race condition. Xác định ranh giới Wire: mọi trường mới là PROPOSED chờ CONTRACT `CS-CONTRACT-CANCEL-02`; V1 giữ nguyên confirm routes hiện có. |

##### D1 — Private interruption reason and Error/retryable (Revision 2)
1. **File, symbol, lines:** `server/src/shared/errors.ts:3–11` (`AppError`), `server/src/shared/errors.ts:13–15` (`errorDto`); `contracts/schemas/foundation.json:11–43` (`$defs/Error`), `contracts/schemas/foundation.json:560–569` (`JobState`), `contracts/schemas/foundation.json:608–623` (`$defs/Job`); `server/src/shared/database/schema.ts:112–135` (`ai_runs`), `server/src/shared/database/schema.ts:84–110` (`jobs`); `server/src/shared/persistence/postgresCreativeAngleRepository.ts:188–199` (`recover`), `server/src/shared/persistence/postgresProductProfileRepository.ts:346–354` (`recoverInterruptedProductProfileJobs`).
2. **Existing code behavior/limits (VERIFIED):**
   - Ba tầng error độc lập:
     (a) *HTTP Transport Error:* `AppError` tự động suy diễn `retryable` dựa trên mã HTTP (408, 429, >=500). Đây là cơ chế của tầng Web API transport, không được import vào Domain/Application của Control Script.
     (b) *Public Job Error:* Theo schema `foundation.json`, trường `error` chỉ xuất hiện khi Job ở `FAILED_RETRYABLE` hoặc `FAILED_FINAL`. Khi Job ở `CANCELLED`, schema **NGHIÊM CẤM** có `error` và cấm có `result`.
     (c) *Private aiRuns.errorCode:* Bảng `ai_runs` chỉ là nhật ký viễn trắc nội bộ. Bảng này **KHÔNG CÓ CỘT `retryable`** và enum status chỉ gồm `('running', 'succeeded', 'failed')`.
   - Logic recovery cũ của Angle và Profile tự gán `WORKER_INTERRUPTED` vào `jobs.errorCode` và requeue Job là triển khai riêng của module cũ, không được áp dụng cho Script Job đã bị hủy do consent.
3. **Human approved rules (APPROVED):** `docs/product/control-script-contract.md` (amendment) & `contracts/frozen/control-script-cancellation-v1.1.json:27–30, 75–95`:
   - Job bị huỷ do consent chuyển sang `CANCELLED`: cấm public result, cấm public failure error, cấm retry/recovery requeue.
   - Khi quan sát của run R1 bị mất xác thực (`confirmed lost observation`), đóng R1 thành `failed` do gián đoạn ("Đóng R1 thành failed do gián đoạn").
   - Job cha giữ nguyên `CANCELLED`, không chuyển sang FAILED, không ghi đè failure/closure history.
4. **Gaps / conflicts (UNRESOLVED):**
   - Ngăn ngừa lập trình viên copy logic cũ của Angle gán errorCode vào Job CANCELLED hoặc thêm cột `run.retryable`.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - Tái sử dụng mã `WORKER_INTERRUPTED` cho `aiRuns.errorCode` ở tầng private DB.
   - Job cha giữ nguyên `CANCELLED`, `jobs.errorCode = null`, `jobs.errorMessage = null` (không public error). DTO trả về cho client tuân thủ schema foundation (không có `error`, không có `result`).
   - **TUYỆT ĐỐI KHÔNG thêm cột `retryable` vào bảng `ai_runs`**. Run đã kết thúc là terminal; tính chất retry hay không thuộc về ngân sách của Job (`jobs.attempt < jobs.maxAttempts`), không phải thuộc tính của bản ghi run.
   - *Alternative 1:* Đặt mã riêng `AI_OBSERVATION_INTERRUPTED` (Tradeoff: rõ ngữ nghĩa nhưng sinh thêm mã lỗi private mới). *Alternative 2:* Nhét `retryable` vào `ai_runs.config` JSONB (Tradeoff: nhồi nhét semantic vào JSONB, vi phạm ranh giới).
   - *Tradeoff chấp nhận:* Tái sử dụng `WORKER_INTERRUPTED` trong `ai_runs` là tối giản, giữ nguyên DB schema, đảm bảo tính nhất quán với telemetry hiện có.
6. **Owner / authority needed:** BE (quyết định mapping private error code trong `ai_runs`, cách ly Domain khỏi `AppError`), CONTRACT (xác nhận ràng buộc schema foundation).
7. **Affected Case-IDs and proof type:** `CS-TC-021`, `CS-TC-022`, `CS-TC-029`, `CS-CC-002`, `CS-CC-005`. *Proof type:* DB Assertions (`jobs.status = 'CANCELLED'`, `jobs.error_code IS NULL`, `jobs.result IS NULL`; `ai_runs.status = 'failed'`, `ai_runs.error_code = 'WORKER_INTERRUPTED'`) và Contract Validation (`validateContract('Job', dto)` PASS).

##### D2 — Run/execution attribution and liveness proof (Revision 2 — Finding F1 Solved)
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:84–110` (`jobs`), `server/src/shared/database/schema.ts:112–135` (`ai_runs`); `server/src/shared/persistence/postgresCreativeAngleRepository.ts:177–234` (`claim`, `beginRun`, `complete`, `recover`); `server/src/shared/persistence/postgresProductProfileRepository.ts:346–354` (`recoverInterruptedProductProfileJobs`); `contracts/frozen/control-script-cancellation-v1.1.json:75–95` (`waitForOriginalDeadlineDespiteKnownLostTracking = false`).
2. **Existing code behavior/limits (VERIFIED):**
   - Cơ chế recovery hiện tại ở Angle mass-close toàn bộ job và run đang running thành `failed` với `WORKER_INTERRUPTED` và tự động requeue; ở Profile mass-close jobs running nhưng bỏ rơi `ai_runs` ở trạng thái `'running'`. Cả hai đều ngầm định sai lầm rằng "server restart hoặc status running trong DB" đồng nghĩa với worker chết.
   - Bảng `ai_runs` chỉ liên kết với `jobs` qua `job_id`, hoàn toàn thiếu cột `execution_attempt`.
   - Hệ thống hiện tại chạy đơn tiến trình Node.js (in-memory fastify), không có bảng heartbeat leasing hay distributed lock trong cơ sở dữ liệu.
3. **Human approved rules (APPROVED):** `contracts/frozen/control-script-cancellation-v1.1.json:75–95`:
   - `choice = "CLOSE_FAILED_WHEN_OLD_REQUEST_OBSERVATION_IS_LOST"`.
   - `trigger = "Recovery establishes that tracking of that exact prior request/execution is lost; running status or a restart alone is insufficient"`.
   - `waitForOriginalDeadlineDespiteKnownLostTracking = false`: Khi đã xác minh mất theo dõi đúng execution đó, **KHÔNG BẮT BUỘC CHỜ HẾT ORIGINAL DEADLINE**, mà phải đóng run `failed` ngay lập tức.
   - Cấm tuyệt đối: không mass-close running rows; không đóng live hay newer run; không mở lại terminal run; cấm dùng provider API lookup làm phương án recovery (`providerLookupAsRecoveryStrategy = false`).
4. **Gaps / conflicts (UNRESOLVED):**
   - Bản đề xuất Revision 1 đã gộp nhầm lost observation với timeout hoặc bắt chờ deadline. Cần tách bạch dứt khoát 2 nhánh này.
   - [Distributed Liveness Gap]: Trong kiến trúc phân tán (multi-worker), việc chứng minh worker khác đã chết mà không có bảng heartbeat lease hay provider lookup là một ranh giới mở (UNRESOLVED). Tuy nhiên, với cấu trúc single-instance hiện tại của ReCut, PostgreSQL project transactional lock kết hợp với in-memory execution map là đủ an toàn.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - **Bảng Tình Huống & Hành Động (Situation & Action Matrix):**

| Tình huống (Situation) | Điều kiện kiểm chứng (Verification Condition) | Hành vi / Hành động đề xuất (Action) |
|---|---|---|
| **1. Còn theo dõi được (In-flight / Observable)** | Worker hiện tại đang giữ handle/socket/controller của request, trong hạn original deadline (`now < deadlineAt`). | Giữ run `running`, tiếp tục stream/wait phản hồi từ AI provider. Job cha giữ `CANCELLED`. |
| **2. Chưa đủ bằng chứng (Insufficient Evidence)** | Server reboot hoặc worker quét thấy run `running` nhưng instance này không giữ in-memory handle, đồng thời chưa thể chứng minh chắc chắn không có worker khác đang chạy. | CHƯA ĐƯỢC ĐÓNG RUN. Giữ `running`, kiểm tra project transactional lock. Nếu không chứng minh được tiến trình cũ đã chết, phải giữ run cho đến khi hết original deadline. |
| **3. Confirmed Lost Observation (F1 Solved)** | Có bằng chứng chắc chắn 100% mất theo dõi đúng execution đó: trong kiến trúc single-instance hiện tại, supervisor xác nhận tiến trình Node.js trước đó đã terminate hoàn toàn (acquire được project transactional lock độc quyền và socket kết nối của request đó đã bị đứt gãy hoàn toàn). | **ĐÓNG RUN THÀNH `failed` NGAY LẬP TỨC** (`errorCode = 'WORKER_INTERRUPTED'`). **KHÔNG CHỜ DEADLINE** (`waitForOriginalDeadlineDespiteKnownLostTracking = false`). Job cha giữ nguyên `CANCELLED`. |
| **4. Hết hạn deadline (Request Timeout)** | Thời gian hiện tại đã vượt quá original deadline (`now >= deadlineAt`) mà worker vẫn chưa nhận được kết quả hợp lệ. | Đóng run thành `failed` do TIMEOUT (`errorCode = 'TIMEOUT'`). Job cha giữ nguyên `CANCELLED`. |

   - **Bộ Guard 5 ngôi (5-tuple Guard):**
     Định danh chính xác execution bằng bộ 5 giá trị: `(projectId, jobType, jobId, runId, executionAttempt)`.
     + Lưu `executionAttempt: jobs.attempt` và `deadlineAt` vào `ai_runs.config` JSONB ngay lúc dispatch.
     + Guard truy vấn khi đóng run:
       `WHERE id = :runId AND job_id = :jobId AND project_id = :projectId AND status = 'running' AND (config->>'executionAttempt')::int = :executionAttempt`
     + Guard Job cha:
       `WHERE id = :jobId AND project_id = :projectId AND job_type = 'CONTROL_SCRIPT' AND attempt = :executionAttempt`
   - *Alternative 1:* Tạo bảng `worker_heartbeats` để lease theo giây (Tradeoff: Cần DB migration, vượt quyền task CS-BE-01). *Alternative 2:* Luôn chờ timeout dù process đã chết (Tradeoff: Vi phạm trực tiếp frozen contract quy định `waitForOriginalDeadlineDespiteKnownLostTracking = false`).
   - *Tradeoff chấp nhận:* Áp dụng 5-tuple guard và project transactional lock trong single-instance là phương án tối giản, an toàn, tuân thủ đúng hợp đồng frozen.
6. **Owner / authority needed:** BE (triển khai in-memory execution tracker, transactional guards và logic 4 tình huống), CONTRACT (xác nhận tiêu chuẩn lost observation vs timeout).
7. **Affected Case-IDs and proof type:** `CS-TC-011`, `CS-TC-021`, `CS-TC-023`, `CS-TC-031`, `CS-CC-002`, `CS-CC-004`, `CS-CC-005`, `CS-CC-012`, `CS-TC-REV2-001`, `CS-TC-REV2-003`. *Proof type:* Concurrency DB test với Testcontainers (dùng barrier `pg_blocking_pids` chứng minh restart không đóng nhầm request đang chạy; run terminal không bị đè; confirmed lost observation đóng run failed ngay mà không đợi timeout; Job cha CANCELLED bất biến).

##### D3 — Timestamp, latency and original deadline mapping (Revision 2 — Finding F2 Solved)
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:21` (`timestampUtc`), `server/src/shared/database/schema.ts:100–102` (`jobs.startedAt, completedAt, updatedAt`), `server/src/shared/database/schema.ts:125, 128, 129` (`ai_runs.latencyMs, createdAt, completedAt`), `server/src/shared/database/schema.ts:134` (check constraint `latencyMs IS NULL OR latencyMs >= 0`); `server/src/shared/persistence/postgresCreativeAngleRepository.ts:182–183, 209, 224, 230, 232`; `server/src/workflows/creative-angle/service.ts:50–57`; `contracts/frozen/control-script-cancellation-v1.1.json:60–74, 140–152`.
2. **Existing code behavior/limits (VERIFIED):**
   - Trong code workflow hiện tại (`service.ts`), quy trình gồm các bước rời rạc: (1) `claim()` trong tx DB; (2) `beginRun()` tạo `ai_runs` trong tx DB; (3) Sau khi commit DB tx, AI provider adapter mới được gọi bên NGOÀI transaction.
   - Bất nhất clock: `postgresCreativeAngleRepository.ts` trộn lẫn giữa JS `new Date()` và PostgreSQL SQL `now()`.
   - Việc coi `jobs.startedAt` hoặc `ai_runs.createdAt` là Dispatch Time là sai lệch: giữa lúc commit DB và lúc outbound HTTP request thực sự được gửi đi có khoảng trễ (serialize payload, network connection setup).
3. **Human approved rules (APPROVED):** `contracts/frozen/control-script-cancellation-v1.1.json:60–74`:
   - `deadlineMeaning`: Thời hạn hữu hạn được áp dụng khi request được dispatch; mốc dispatch tách biệt với thời điểm nhận Job hay hủy Job.
   - Hủy Job không làm reset, kéo dài hay rút ngắn deadline gốc. Restart hay consent lặp lại không tạo thêm ngân sách mới.
   - Tách biệt 4 mốc thời gian: (1) Dispatch time; (2) Job cancellation time; (3) Run observation closure time; (4) Late metadata receipt time.
   - **Chính sách giá trị unknown: Tuyệt đối CẤM gán 0 cho `latencyMs` và `cost` khi không đo được (bắt buộc lưu `NULL`)**.
4. **Gaps / conflicts (UNRESOLVED):**
   - Phân định rõ ràng: Logical events (đã APPROVED trong Policy) vs Cột/Clock/Transaction mapping vật lý (PROPOSED).
   - Chưa có cột riêng `dispatch_at` hay `deadline_at` trong schema DB hiện tại.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - **Timeline chi tiết từ Claim đến Closure (5 bước):**
     ```text
     [Bước 1: Claim Job] ──────► DB tx 1: Lock project/job, jobs.status='RUNNING', jobs.startedAt=now(JS). Commit tx 1.
            │
     [Bước 2: Create Run] ─────► DB tx 2: Insert ai_runs, ai_runs.status='running', ai_runs.createdAt=now(JS). Commit tx 2.
            │
     [Bước 3: AI Dispatch] ────► NGOÀI DB tx: Ghi nhận dispatchAt = new Date().
            │                    Tính original deadline: deadlineAt = dispatchAt + timeoutMs.
            │                    Lưu dispatchAt, deadlineAt, timeoutMs vào ai_runs.config JSONB.
            │                    Bắt đầu gửi outbound HTTP/SDK request tới AI Provider.
            │
     [Bước 4: Quan sát / Hủy] ─► Nếu có confirm hủy: DB tx Upstream cập nhật jobs.status='CANCELLED',
            │                    jobs.completedAt = cancelTime (JS). Request AI vẫn tiếp tục chạy quan sát in-flight.
            │
     [Bước 5: Closure] ────────► DB tx 3: Guarded write đóng ai_runs:
                                 - Thành công: ai_runs.status='succeeded', latencyMs = elapsedMs (thực tế).
                                 - Lost observation / Timeout: ai_runs.status='failed', ai_runs.completedAt=now(JS),
                                   latencyMs = NULL (CẤM GÁN 0), costMetadata = NULL (CẤM GÁN 0).
     ```

   - **Bảng ánh xạ 4 mốc/sự kiện độc lập:**

| Sự kiện (Event) | Trạng thái phê duyệt | Nguồn Clock | Cột / Vị trí lưu trữ | Transaction DB | Hành vi khi lặp lại (Repeat) | Chính sách Unknown |
|---|---|---|---|---|---|---|
| **(1) Dispatch Time** | APPROVED (Policy) / PROPOSED (Storage) | Node.js `new Date()` (UTC) lúc adapter bắt đầu gọi provider | `ai_runs.config->>'dispatchAt'` và `ai_runs.config->>'deadlineAt'` | Guarded write / Outbound adapter execution | Mỗi execution attempt tạo 1 run mới, không dùng lại run cũ | Luôn xác định khi dispatch |
| **(2) Job Cancellation Time** | APPROVED (Policy) / PROPOSED (Storage) | Node.js `new Date()` (UTC) lúc confirm upstream | `jobs.completedAt`, `jobs.updatedAt`, `jobs.status = 'CANCELLED'` | Upstream confirm tx (Project lock) | Bất biến; kết quả AI về muộn không ghi đè | Luôn xác định khi hủy |
| **(3) Run Observation Closure Time** | APPROVED (Policy) / PROPOSED (Storage) | Node.js `new Date()` (UTC) lúc BE đóng run | `ai_runs.completedAt`, `ai_runs.status`, `ai_runs.errorCode`, `ai_runs.latencyMs` | Guarded write (`WHERE status = 'running'`) | Run terminal không bị ghi đè lại | Khi lost observation/hủy: `latencyMs = NULL` (CẤM gán 0), `cost = NULL` (CẤM gán 0) |
| **(4) Late Metadata Receipt & Recording** | APPROVED (Policy) / PROPOSED (Storage) | Node.js `new Date()` (UTC) lúc BE nhận và ghi nhận | `ai_runs.cost_metadata->'lateEvidence'->>'receivedAt'` và `expiresAt = receivedAt + 7 days` | Guarded write (`WHERE status = 'failed'`) | Duplicate nhận cùng payload: Giữ nguyên `receivedAt`/`expiresAt` ban đầu, không gia hạn | Nếu thiếu usage/cost: Để trống (NULL), CẤM gán 0 |

   - **Bảo toàn deadline qua recovery:**
     Worker đọc `ai_runs.config->>'deadlineAt'`. Đây là mốc tuyệt đối cố định (ISO string UTC), không bao giờ tính lại dạng `now + timeoutMs`. Budget còn lại = `deadlineAt - now`. Nếu `now >= deadlineAt`: đóng run do timeout. Nếu `now < deadlineAt`: chỉ quan sát trong thời lượng còn lại, không cấp thêm dù chỉ 1ms.
   - *Alternative 1:* Thêm cột SQL `dispatch_at` và `deadline_at` (Tradeoff: Cần migration DB, vượt quyền BE). *Alternative 2:* Dùng SQL `now()` làm dispatch time (Tradeoff: Lệch với thời điểm gửi HTTP request thực tế ngoài tx).
   - *Tradeoff chấp nhận:* Lưu `dispatchAt` và `deadlineAt` trong `ai_runs.config` JSONB kết hợp JS Date UTC là tối giản nhất, bảo toàn nguyên vẹn schema hiện tại.
6. **Owner / authority needed:** BE (chuẩn hóa clock source, latency calculation, persistence mapping), CONTRACT (ràng buộc tách biệt timestamps và chính sách unknown values NULL).
7. **Affected Case-IDs and proof type:** `CS-TC-021`, `CS-TC-022`, `CS-TC-029`, `CS-CC-002`, `CS-CC-005`, `CS-CC-006`, `CS-CC-007`, `CS-CC-012`, `CS-TC-REV2-002`, `CS-TC-REV2-003`. *Proof type:* Unit tests timing ms và DB assertions (`latencyMs IS NULL` khi lost observation; `jobs.completedAt` không bị ghi đè; `deadlineAt` không bị kéo dài sau restart).

##### D4 — Metadata whitelist, identity/dedup, storage and cleanup (Revision 2 — Finding F3 Solved)
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:112–135` (`ai_runs`: các trường JSONB `config`, `costMetadata`, `outputSnapshot`; check constraint `status IN ('running', 'succeeded', 'failed')`; KHÔNG CÓ cột riêng cho late metadata); `server/src/app/bootstrap/start-backend.ts:32–38, 142–144` (`recoverInterruptedJobs` chỉ chạy một lần lúc khởi động, dispatcher chạy 250ms; không có cron daemon ngầm); `contracts/frozen/control-script-cancellation-v1.1.json:110–166`.
2. **Existing code behavior/limits (VERIFIED):**
   - Bảng `ai_runs` không có cột riêng cho receipt/expiry/dedup của metadata muộn.
   - Backend không có scheduler định kỳ chạy ngầm ở mức hạ tầng.
   - Hợp đồng DTO công khai nghiêm cấm để lộ private metadata ra bên ngoài.
3. **Human approved rules (APPROVED):** `contracts/frozen/control-script-cancellation-v1.1.json:110–166`:
   - Chỉ lưu sanitized private metadata; TUYỆT ĐỐI CẤM lưu: raw output, Script/scenes content, raw prompt, credentials/secrets/API keys, raw diagnostic error traces.
   - Thời hạn lưu trữ: Đúng 7 ngày tính từ thời điểm BE nhận và ghi nhận (`receivedAt`).
   - Xử lý duplicate: Trùng lặp giữ nguyên `receivedAt` và `expiresAt` ban đầu; cấm reset 7 ngày; cấm gia hạn expiry; cấm cấp cửa sổ lưu trữ mới khi replay sau ngày thứ 7 (`replayAfterExpiryCreatesFreshRetentionWindow = false`).
   - Dọn dẹp an toàn: Dọn dẹp metadata hết hạn nhưng TUYỆT ĐỐI KHÔNG ĐƯỢC XÓA dòng `ai_runs`, dòng `jobs`, lịch sử thất bại hay command replay.
4. **Gaps / conflicts (UNRESOLVED):**
   - **Nghịch lý TTL vs Duplicate (Finding F3 Paradox):** Nếu sau 7 ngày xóa sạch key `lateEvidence`, thì duplicate replay ở ngày thứ 8 sẽ bị coi là evidence mới và được cấp cửa sổ 7 ngày mới -> Vi phạm quy định frozen.
   - Cơ chế dọn dẹp tối giản khi backend không có cron daemon ngầm.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - **Hóa giải Nghịch lý TTL vs Duplicate bằng Minimal Digest Tombstone Pruning:**
     Khi hết hạn 7 ngày (`now >= expiresAt`), cơ chế cleanup KHÔNG xóa trắng dữ liệu mà tiến hành PRUNE (cắt tỉa) toàn bộ payload nội dung (`reportedUsage`, `reportedCost`, `sanitizedError`), CHỈ GIỮ LẠI một tombstone digest tối giản (~80 bytes):
     ```json
     {
       "lateEvidence": {
         "evidenceDigest": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
         "receivedAt": "2026-10-20T12:00:00.000Z",
         "expiresAt": "2026-10-27T12:00:00.000Z",
         "pruned": true
       }
     }
     ```
     Khi một payload gửi đến sau ngày thứ 7: tính `incomingDigest` so sánh với `evidenceDigest`. Nếu trùng khớp và thấy `pruned: true` hoặc `now >= expiresAt`: Hệ thống nhận diện ngay là duplicate của evidence đã hết hạn -> NO-OP/DISCARD NGAY LẬP TỨC. Tuyệt đối không tạo window 7 ngày mới.
   - **Cơ chế Lazy In-band Cleanup (Không cần Cron/Scheduler):**
     Kích hoạt tại 2 điểm in-band:
     (a) *Startup Boot Sweep:* Trong hàm `recoverInterruptedJobs()` (`start-backend.ts:32–38`), thực hiện câu lệnh SQL an toàn:
     ```sql
     UPDATE ai_runs
     SET cost_metadata = jsonb_set(
       cost_metadata,
       '{lateEvidence}',
       jsonb_build_object(
         'evidenceDigest', cost_metadata->'lateEvidence'->>'evidenceDigest',
         'receivedAt', cost_metadata->'lateEvidence'->>'receivedAt',
         'expiresAt', cost_metadata->'lateEvidence'->>'expiresAt',
         'pruned', true
       )
     )
     WHERE cost_metadata->'lateEvidence' IS NOT NULL
       AND (cost_metadata->'lateEvidence'->>'pruned') IS NULL
       AND (cost_metadata->'lateEvidence'->>'expiresAt')::timestamptz <= :now;
     ```
     (b) *Worker Claim/Process Sweep:* Mỗi khi worker xử lý job trong cùng project hoặc khi đọc `ai_runs`, nếu phát hiện `expiresAt <= now` và chưa `pruned`, thực hiện prune tombstone ngay trong transaction đó.
   - **Cấu trúc JSONB chi tiết trong `ai_runs.cost_metadata`:**
     ```typescript
     interface LateEvidenceMetadata {
       evidenceDigest: string; // SHA-256 hex chuỗi canonical JSON
       receivedAt: string;     // ISO 8601 UTC timestamp lúc BE nhận
       expiresAt: string;      // ISO 8601 UTC timestamp = receivedAt + 7 ngày
       providerStatus?: 'completed' | 'failed';
       reportedUsage?: {
         promptTokens?: number;
         completionTokens?: number;
         totalTokens?: number;
       };
       reportedCost?: {
         currency: string;
         amount: number;
       };
       sanitizedError?: string; // Mã lỗi kỹ thuật an toàn (VD: 'PROVIDER_TIMEOUT')
       pruned?: boolean;        // true nếu payload đã bị cắt tỉa sau 7 ngày
     }
     ```
     + *Whitelist được phép lưu:* `evidenceDigest`, `receivedAt`, `expiresAt`, `providerStatus`, `reportedUsage`, `reportedCost`, `sanitizedError`, `pruned`.
     + *Blacklist nghiêm cấm tuyệt đối:* `rawResponse`, kịch bản/phân cảnh Script (`scenes`, `voiceOver`, `textOverlay`), prompt gốc, credentials/tokens/API keys, raw error stack traces.
   - *Alternative 1:* Tạo bảng riêng `ai_run_late_evidence` (Tradeoff: Cần DB migration, vượt quyền task CS-BE-01). *Alternative 2:* Xóa trắng không để lại tombstone (Tradeoff: Gây ra nghịch lý duplicate replay được cấp window mới).
   - *Tradeoff chấp nhận:* Lưu trong `cost_metadata` kết hợp Minimal Digest Tombstone Pruning là phương án tối giản, hiệu quả và an toàn 100%.
6. **Owner / authority needed:** BE (logic sanitize, câu lệnh lazy prune SQL và in-band dedup), CONTRACT (phê duyệt schema whitelist và quy tắc tombstone digest).
7. **Affected Case-IDs and proof type:** `CS-CC-006`, `CS-CC-007`, `CS-CC-008`, `CS-TC-029`, `CS-TC-REV2-004`, `CS-TC-REV2-005`, `CS-TC-REV2-006`. *Proof type:* Unit sanitization test (bảo đảm blacklist bị loại bỏ 100%); DB persistence test (duplicate giữ nguyên `expiresAt`; vượt ngày 7 kích hoạt cleanup chuyển thành tombstone `pruned: true`; gửi lại duplicate sau ngày 7 bị từ chối cấp window mới; dòng `ai_runs` và `jobs` nguyên vẹn).

##### D5 — Consent command, replay and atomic approval/cancellation (Revision 2 — Finding F4 Solved)
1. **File, symbol, lines:** `server/src/workflows/creative-setup/service.ts:67–82` (`confirmSetup`), `server/src/shared/persistence/postgresCreativeSetupRepository.ts:185–246` (`confirmSetup` mở tx khóa `projects`, supersede setup cũ, approve setup mới, không tương tác với `jobs`); `server/src/fastify-app.ts:62–63, 80–81, 94–95` (các route confirm không nhận request body); `contracts/openapi/public.json` (confirm operations không có requestBody); `contracts/frozen/control-script-cancellation-v1.1.json:23–40` (atomic approval/cancellation); `tasks/CS-CONTRACT-CANCEL-02.md:81, 101, 179` (quyết định `CONSENT-WIRE` vẫn là `UNRESOLVED`).
2. **Existing code behavior/limits (VERIFIED):**
   - Các luồng confirm hiện tại của Setup/Profile/Angle hoàn toàn độc lập, không hề biết tới downstream Script Job.
   - Nghiêm cấm client dùng 2 request riêng biệt (cancel Job rồi confirm Setup hoặc ngược lại) vì: route cancel generic trả 409 khi RUNNING; nếu cancel xong mà confirm lỗi thì Job bị huỷ oan; nếu confirm trước thì worker có thể publish Script trước khi cancel tới nơi.
   - BE hiện tại không có quyền tự ý thêm request body mới trên các confirm endpoint hiện có khi chưa có CONTRACT authority phê duyệt.
3. **Human approved rules (APPROVED):** `contracts/frozen/control-script-cancellation-v1.1.json:19–40`:
   - Phê duyệt cấu hình mới và hủy Script Job phải diễn ra **NGUYÊN TỬ (atomic)** trong **CÙNG MỘT transaction** cơ sở dữ liệu.
   - Chỉnh sửa draft đơn thuần hoặc từ chối consent KHÔNG tự động hủy Job.
   - Nếu có active Script Job mà confirm thiếu consent hợp lệ: CẤM DUYỆT cấu hình mới và CẤM HỦY Job.
   - Nếu publication thành công trước: giữ nguyên `SUCCEEDED` và Script artifact/lịch sử; context mới khiến Script cũ stale.
4. **Gaps / conflicts (UNRESOLVED) & Phân tích Finding F4:**
   - **Rủi ro Attempt Drift (F4):** Nếu consent chỉ mang `jobId` và `contextDigest`, khi một request bị retry (attempt tăng từ 1 lên 2), consent cũ gửi muộn có thể vô tình hủy nhầm attempt 2 đang chạy hợp lệ.
   - **So sánh 3 phương án ràng buộc execution:**
     (a) *`expectedAttempt` (Số nguyên khớp với `jobs.attempt` — ĐƯỢC CHỌN):* Cực kỳ tối giản, khớp 100% với cột `jobs.attempt` trong DB schema (`schema.ts:95`) và schema DTO công khai (`foundation.json:637`). Hoạt động tốt ngay cả khi Job đang ở `QUEUED` (attempt = 0 hoặc 1, khi chưa có `ai_runs`).
     (b) *`runId` (UUID của `ai_runs`):* Không dùng được khi Job ở `QUEUED` (chưa có bản ghi run), và làm rò rỉ private execution UUID ra ngoài public contract.
     (c) *`opaqueExecutionToken`:* Phức tạp hóa không cần thiết (cần sinh token, mã hóa/giải mã, lưu trữ state).
   - **Ranh giới Wire Protocol:** Mọi trường request body mới (`consentCancellation`, `expectedAttempt`) đều là **PROPOSED** và **PHẢI CHỜ** task CONTRACT `CS-CONTRACT-CANCEL-02` chuẩn hóa. Giữ nguyên confirm endpoint hiện có cho V1.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - **Đối với Task CS-BE-01 (V1 Scope):** Giữ nguyên các confirm endpoint trong `fastify-app.ts`. Thiết kế sẵn port nội bộ `ScriptTransaction` trong module Control Script hỗ trợ transactional cancellation guard:
     `cancelActiveJobWithLock(tx, projectId, jobId, expectedAttempt?, expectedDigest?)`.
   - **Kiến nghị Wire Protocol cho CONTRACT CS-CONTRACT-CANCEL-02:**
     Bổ sung optional request body cho các route confirm:
     ```json
     {
       "consentCancellation": {
         "jobId": "string (UUID)",
         "expectedContextDigest": "string (hex)",
         "expectedAttempt": "integer (optional, >= 1)"
       }
     }
     ```
     Nếu có active Script Job mà không truyền `consentCancellation`: Trả về HTTP 409 `SCRIPT_GENERATION_ACTIVE` kèm Job metadata để FE hiển thị warning dialog.
     Nếu truyền consent hợp lệ: Khóa `projects` (Row Exclusive Lock) -> đối chiếu `jobId`, `contextDigest`, và nếu có `expectedAttempt` thì kiểm tra `jobs.attempt === expectedAttempt` -> Chuyển `jobs.status = 'CANCELLED'`, `jobs.completedAt = now()` -> Đồng thời approve upstream artifact. Nếu `jobs.attempt !== expectedAttempt`: Từ chối huỷ, trả về HTTP 409 `JOB_ATTEMPT_MISMATCH`.
   - **Ma trận xử lý 5 Kịch bản Race Condition:**

| Kịch bản Race | Diễn biến Concurrency & Transaction | Hành vi / Kết quả hệ thống |
|---|---|---|
| **1. Confirm đến trước khi tạo run (Job QUEUED)** | Transaction confirm khóa project, thấy Job `QUEUED`. Cập nhật `jobs.status = 'CANCELLED'`, `completedAt = now()`. Approve upstream. | Worker thức dậy tìm job `QUEUED` không thấy (Job đã `CANCELLED`), bỏ qua, hoàn toàn không gọi AI provider. |
| **2. Confirm đến khi request in-flight (Job RUNNING, run R1)** | Transaction confirm cập nhật `jobs.status = 'CANCELLED'`, `completedAt = now()`. Approve upstream. | Theo Option B, request in-flight tiếp tục chạy trong deadline gốc. Khi có kết quả: R1 đóng `succeeded`, nhưng Job cha đã `CANCELLED` nên tuyệt đối KHÔNG publish Script. |
| **3. Confirm đến sau khi publication thành công** | Worker đã commit xuất bản Script version $v$ và chuyển Job sang `SUCCEEDED`. Confirm đến thấy không còn active Job. | Theo chính sách `successfulPublicationWins`: Giữ nguyên `SUCCEEDED`, giữ nguyên Script version $v$ trong lịch sử. Phê duyệt upstream mới diễn ra bình thường; Script $v$ trở thành STALE đối với context mới. |
| **4. Confirm đến khi Job đã terminal (CANCELLED/FAILED)** | Job đã ở trạng thái kết thúc. Không còn active generation nào. | Lệnh confirm kiểm tra thấy không có xung đột, thực hiện phê duyệt upstream bình thường (idempotent pass). |
| **5. Replay confirm request đã xử lý thành công** | Request confirm gửi lại với cùng payload hoặc Idempotency-Key. | Bản ghi đã ở trạng thái `approved`, trả về ngay snapshot hiện tại (HTTP 200 OK), không sinh thêm side-effect nào lên bảng `jobs`. |

   - *Tradeoff chấp nhận:* Dùng `expectedAttempt` đảm bảo an toàn cho cả Job `QUEUED` lẫn `RUNNING`, không lộ private telemetry và giữ nguyên confirm endpoints trong V1.
6. **Owner / authority needed:** CONTRACT (`CS-CONTRACT-CANCEL-02` / SHARED) phê duyệt schema wire `consentCancellation` (bao gồm `expectedAttempt`); BE (`CS-BE-01`) triển khai transaction logic `ScriptTransaction` và concurrency control dưới project lock.
7. **Affected Case-IDs and proof type:** `CS-TC-011`, `CS-TC-023`, `CS-TC-027`, `CS-TC-031`, `CS-CC-001`, `CS-CC-002`, `CS-CC-003`, `CS-CC-009`, `CS-CC-010`, `CS-CC-011`, `CS-TC-REV2-007`, `CS-TC-REV2-008`, `CS-TC-REV2-009`, `CS-TC-REV2-010`. *Proof type:* Concurrency DB test với Testcontainers (dùng barrier `pg_blocking_pids` chứng minh project lock serialize thành công; Attempt Fencing test chứng minh attempt lệch bị từ chối 409; Fault Rollback test chứng minh lỗi hủy rollback toàn bộ confirm).

##### D6 — Stale completion without recorded consent (Revision 2 — DN-001 Solved)
1. **File, symbol, lines:** `docs/product/control-script-contract.md:59–69, 101–102, 521–523` (Stale context cấm publish; conflict code `SCRIPT_CONTEXT_STALE`; unconsented stale tuyệt đối cấm suy ra CANCELLED); `tasks/CS-BE-01.md:500–502` (lỗ hổng `DN-001`); `contracts/schemas/foundation.json:560–569, 608–623` (enum `JobState`; FAILED_* bắt buộc có error; CANCELLED cấm có error và result).
2. **Existing code behavior/limits (VERIFIED):**
   - Bất biến bắt buộc: Context upstream thay đổi trước khi generation hoàn tất thì **TUYỆT ĐỐI CẤM PUBLISH ARTIFACT** (không ghi vào `scripts` và `script_scenes`).
   - SOT V1 của Control Script chỉ cấm publish và cấm retry, nhưng chưa chốt terminal status và error code chính xác cho Job khi stale mà không có consent huỷ.
3. **Human approved rules (APPROVED):**
   - Phân biệt bản chất: Consented cancellation -> Job CANCELLED (do người dùng chủ động đồng ý). Unconsented stale completion -> KHÔNG CÓ consent huỷ.
   - Human authority đã chốt: **"Tuyệt đối không tự suy ra CANCELLED nếu không có explicit consent"** (`do not classify every stale completion as user cancellation without recorded consent`).
4. **Gaps / conflicts (UNRESOLVED):** Lỗ hổng DN-001: Trạng thái terminal chính xác của Job là gì? Error code gì? Tính retryable ra sao? Trạng thái của `ai_runs` tương ứng?
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - Invariant cấm publish: Tuân thủ 100% (số lượng bản ghi `scripts` và `script_scenes` = 0).
   - **Terminal Job Status: `FAILED_FINAL`** (vì context upstream đã thay đổi vĩnh viễn, Job gắn với context cũ không thể retry được nữa; nếu để retryable sẽ gây lặp vô tận tiêu tốn AI budget).
   - **Public Job Error Code: `'SCRIPT_CONTEXT_STALE'`** (tái sử dụng mã đã có trong bảng Error Codes của SOT V1 cho các thao tác stale, không phát sinh mã mới).
   - **Public Job Error retryable: `false`**.
   - **Private `ai_runs` status: `failed`** với `errorCode = 'SCRIPT_CONTEXT_STALE'`.
   - *Alternative 1:* Đánh dấu Job là CANCELLED (Bác bỏ: Bị Human Rule CẤM vì người dùng không hề consent huỷ). *Alternative 2:* Đánh dấu Job là FAILED_RETRYABLE (Bác bỏ: Lãng phí tài nguyên AI vì retry chắc chắn tiếp tục stale).
   - *Tradeoff chấp nhận:* `FAILED_FINAL` với `SCRIPT_CONTEXT_STALE` là phương án tối giản, minh bạch và đúng bản chất kỹ thuật nhất.
6. **Owner / authority needed:** CONTRACT phê duyệt chính thức (giải quyết DN-001 trong `CS-CONTRACT-CANCEL-02`) vì tác động trực tiếp đến public Job error contract. BE không tự ý bịa ra assertion này trong baseline test.
7. **Affected Case-IDs and proof type:** `CS-TC-011`, `CS-TC-019`, `CS-TC-027`. *Proof type:* DB & Worker Test: Khởi tạo Job context V1 -> Cập nhật upstream lên V2 (không consent hủy) -> Worker hoàn tất kết quả cho context V1 -> Assert `COUNT(scripts) === 0`; assert `jobs.status === 'FAILED_FINAL'`, `jobs.errorCode === 'SCRIPT_CONTEXT_STALE'`; assert `jobs.status !== 'CANCELLED'`.

##### D7 — Feasibility of persisted command replay (Revision 2 — Confirmed)
1. **File, symbol, lines:** `server/src/shared/database/schema.ts:244–265` (`scripts` có `features` jsonb, `versionNo`, `status`; XÁC NHẬN: bảng `scripts` **KHÔNG CÓ CỘT `content`**); `server/src/shared/database/schema.ts:84–110` (`jobs` có `payload` jsonb, `idempotencyKey` varchar 128, unique constraint `jobs_project_type_idempotency_unique`); `tasks/CS-BE-01.md:523` (đề xuất `features.saveReplays` ledger trên mutable draft).
2. **Existing code behavior/limits (VERIFIED):**
   - `scripts.features` là cột JSONB tự do. Chưa có code runtime nào đọc/ghi `features.saveReplays`. Đây thuần túy là thiết kế đề xuất (PROPOSED), chưa phải ledger hiện hữu.
   - Replay của `generate` đã được hỗ trợ sẵn bởi bảng `jobs` qua unique key và `payload.input`.
   - Replay của `save` (PUT `/api/v1/control-scripts/{scriptId}`) chưa có cơ chế lưu vết nào ngoài bảng `scripts`.
3. **Human approved rules (APPROVED):**
   - Persisted command replay cho cả generate và save phải tồn tại qua restart (CS-TC-016: "Save K tạo r+1, sau đó key khác tạo r+2 -> replay K: Trả persisted snapshot r+1; không overwrite r+2; GET state vẫn latest").
   - Dữ liệu command replay tuyệt đối không bị xóa nhầm bởi cơ chế dọn dẹp metadata 7 ngày.
4. **Gaps / conflicts (UNRESOLVED):** Khẳng định rõ `features.saveReplays` là thiết kế PROPOSED, chưa phải cấu trúc DB đã được duyệt. Cần chứng minh tính khả thi trên schema hiện tại mà không phải tạo bảng mới.
5. **Minimal proposal, alternatives, tradeoffs (PROPOSED):**
   - **Khả thi 100% trên schema hiện tại mà KHÔNG CẦN migration DB:**
     1) *Generate Replay:* Tận dụng 100% bảng `jobs` (`idempotencyKey` + `payload.input`). Tồn tại vĩnh viễn qua restart nhờ PostgreSQL disk storage.
     2) *Save Replay:* Lưu mảng `saveReplays` bên trong `scripts.features` (JSONB) của bản ghi `scripts` kết quả:
        ```json
        {
          "saveReplays": [
            {
              "key": "client-idempotency-key",
              "targetScriptId": "uuid-script-id",
              "expectedRevision": 1,
              "requestDigest": "sha256-payload-digest",
              "savedRevision": 2,
              "savedAt": "2026-10-20T12:00:00.000Z",
              "snapshot": { ...scriptDtoSnapshot }
            }
          ]
        }
        ```
        Khi nhận PUT save với key K: Quét `features->'saveReplays'` trong project dưới project lock. Nếu thấy K trùng khớp -> trả về snapshot r+1 (không ghi đè r+2).
     3) *Chứng minh độc lập 100% với TTL 7 ngày của metadata:*
        Cơ chế dọn dẹp 7 ngày (D4) chỉ quét và prune duy nhất cột `cost_metadata` của bảng `ai_runs` (prune key `lateEvidence`). Bảng `scripts` và bảng `jobs` hoàn toàn nằm ngoài tầm quét của metadata cleanup, do đó command replay tồn tại vĩnh viễn qua restart và không bao giờ bị xóa nhầm.
   - *Alternative 1:* Tạo bảng riêng `command_replays` (Tradeoff: cần migration SQL, vi phạm giới hạn cấm sửa schema của task CS-BE-01). *Alternative 2:* Lưu save replays trong in-memory cache (Tradeoff: mất dữ liệu khi restart, vi phạm CS-TC-016).
   - *Tradeoff chấp nhận:* Lưu trong `scripts.features.saveReplays` là phương án tối giản, hiệu quả và triển khai được ngay trên schema hiện tại mà không cần task DB riêng.
6. **Owner / authority needed:** BE (duyệt cấu trúc JSONB `features.saveReplays` và transaction logic), DB (chỉ cần nếu quyết định tạo bảng riêng `command_replays`).
7. **Affected Case-IDs and proof type:** `CS-TC-005`, `CS-TC-006`, `CS-TC-016`, `CS-TC-018`, `CS-TC-027`, `CS-TC-REV2-011`. *Proof type:* Database persistence & restart test trên PostgreSQL container (Save K1 tạo r+1, Save K2 tạo r+2 -> restart app -> Replay K1 trả về snapshot r+1, state latest vẫn là r+2; chạy mô phỏng cleanup 7 ngày -> assert `scripts.features.saveReplays` còn nguyên vẹn 100%).

##### 11 Design Test Cases (Revision 2 Specifications)

| Case-ID | Nhánh kiểm thử / Mục tiêu | Given | When | Then |
|---|---|---|---|---|
| **CS-TC-REV2-001** | F1: Confirmed lost observation đóng run failed ngay, không đợi deadline | Script Job $J_1$ bị hủy do consent ($status = 'CANCELLED'$), Run $R_1$ đang ở $status = 'running'$, deadline gốc còn 45 giây. | Server gặp sự cố hoặc restart xác nhận socket kết nối bị đứt gãy hoàn toàn và mất quyền theo dõi execution của $R_1$ (confirmed lost observation). | $R_1$ được đóng sang $status = 'failed'$ với $errorCode = 'WORKER_INTERRUPTED'$ NGAY LẬP TỨC tại thời điểm phát hiện, không chờ 45 giây deadline ($waitForOriginalDeadlineDespiteKnownLostTracking = false$). Job cha $J_1$ giữ nguyên $status = 'CANCELLED'$, không chuyển FAILED, không requeue. |
| **CS-TC-REV2-002** | F2: Dispatch time tách biệt với claim/run creation time | Worker claim Job $J_1$ lúc $T_1$, tạo $R_1$ trong DB lúc $T_2$ ($T_2 - T_1 = 15ms$). Việc chuẩn bị context và lấy HTTP connection mất thêm 50ms. | Adapter thực sự bắt đầu gửi outbound HTTP/SDK request tới AI provider lúc $T_3$ ($T_3 = T_2 + 50ms$). | $dispatchAt = T_3$. Original deadline $deadlineAt = T_3 + timeoutMs$. Deadline không được tính từ $T_1$ (`jobs.startedAt`) hay $T_2$ (`ai_runs.createdAt`). |
| **CS-TC-REV2-003** | F1/F2: Request hết deadline nhưng chưa mất quan sát | Script Job $J_1$ bị hủy do consent ($CANCELLED$). Run $R_1$ đang $running$, worker vẫn giữ kết nối HTTP sống với provider. | Thời gian trôi qua vượt quá original deadline ($now \ge deadlineAt$) mà provider vẫn chưa hoàn tất. | Worker ngắt quan sát do timeout, cập nhật $R_1$ sang $status = 'failed'$ với $errorCode = 'TIMEOUT'$. $latencyMs = NULL$, $costMetadata = NULL$ (CẤM gán 0). Job cha $J_1$ giữ nguyên $status = 'CANCELLED'$. |
| **CS-TC-REV2-004** | F3: Late evidence sau failed run được sanitized và gán TTL 7 ngày | Run $R_1$ đã đóng $status = 'failed'$ do lost observation hoặc timeout. | AI provider muộn màng gửi về response chứa raw prompt, generated script scenes, token usage, và model cost lúc $T_{recv}$. | Backend lọc bỏ 100% raw prompt và generated script scenes (không ghi vào DB/log); chỉ lưu sanitized metadata vào $ai\_runs.cost\_metadata \to 'lateEvidence'$: $receivedAt = T_{recv}$, $expiresAt = T_{recv} + 7\text{ days}$, $reportedUsage$, $evidenceDigest$. Run $R_1$ giữ nguyên $status = 'failed'$, không đổi sang succeeded, không publish script. |
| **CS-TC-REV2-005** | F3: Duplicate evidence trước và sau 7 ngày giữ nguyên expiry ban đầu | Run $R_1$ đã ghi nhận late evidence với $evidenceDigest = D_1$, $receivedAt = T_0$, $expiresAt = T_0 + 7\text{ days}$. | Cùng payload $D_1$ được gửi lại (a) vào ngày thứ 3, và (b) vào ngày thứ 8 (sau khi đã hết hạn 7 ngày). | Cả hai lần replay đều được nhận diện là duplicate. Backend giữ nguyên mốc $expiresAt = T_0 + 7\text{ days}$ ban đầu; tuyệt đối KHÔNG cấp thêm cửa sổ 7 ngày mới tính từ ngày thứ 3 hay ngày thứ 8 ($replayAfterExpiryCreatesFreshRetentionWindow = false$). |
| **CS-TC-REV2-006** | F3: Dọn dẹp hết hạn chỉ xóa late evidence, không ảnh hưởng Job/run/history/command replay | Database chứa các bản ghi $jobs$, $ai\_runs$, $scripts$, trong đó $ai\_runs.cost\_metadata$ chứa $lateEvidence$ đã quá hạn 7 ngày ($expiresAt \le now$). | Kích hoạt cơ chế lazy in-band cleanup (khi restart backend hoặc worker claim job). | Câu lệnh UPDATE chỉ prune payload của $lateEvidence$ trong $ai\_runs.cost\_metadata$ (chuyển sang tombstone $pruned = true$); toàn bộ dòng $ai\_runs$, $jobs$, $scripts$ (kể cả $scripts.features.saveReplays$) giữ nguyên 100%, không dòng nào bị xóa khỏi database. |
| **CS-TC-REV2-007** | F4: Consent mang expectedAttempt hủy đúng attempt, từ chối khi attempt không khớp | Job $J_1$ ban đầu chạy ở attempt 1 nhưng bị lỗi tạm thời và đã được retry lên attempt 2 ($jobs.attempt = 2$). | Client gửi request confirm upstream mang consent với $expectedAttempt = 1$ (do packet bị trễ mạng). | Backend phát hiện $expectedAttempt (1) \ne jobs.attempt (2)$, từ chối lệnh hủy, trả về HTTP 409 $JOB\_ATTEMPT\_MISMATCH$, giữ nguyên Job $J_1$ đang chạy ở attempt 2 và không hủy nhầm. |
| **CS-TC-REV2-008** | F4: Consent replay cho Job đã hủy hoặc hoàn tất | Job $J_1$ đã ở trạng thái terminal ($CANCELLED$ hoặc $SUCCEEDED$) từ một thao tác trước đó. | Client gửi lại cùng một request confirm mang consent hủy $J_1$. | Transaction kiểm tra thấy Job không còn active ($QUEUED$/$RUNNING$), phê duyệt upstream idempotent thành công (HTTP 200), không ghi đè lịch sử của $J_1$. |
| **CS-TC-REV2-009** | F4: Race — Publication commit trước confirm consent | Job $J_1$ đang chạy. Worker AI hoàn tất và chuẩn bị transaction commit xuất bản Script version $v$. Cùng lúc, request confirm upstream mang consent hủy $J_1$ được gửi tới. | Worker commit transaction xuất bản thành công TRƯỚC khi transaction confirm acquire được project lock. | $J_1$ chuyển sang $SUCCEEDED$, Script version $v$ được xuất bản vào DB. Khi transaction confirm chạy sau đó, nó thấy $J_1$ đã $SUCCEEDED$: áp dụng chính sách $successfulPublicationWins$, giữ nguyên $J_1$ là $SUCCEEDED$ và Script $v$ trong lịch sử; phê duyệt upstream mới diễn ra và Script $v$ trở thành STALE đối với context mới. |
| **CS-TC-REV2-010** | F4: Race — Confirm consent commit trước publication | Cùng tình huống đồng thời giữa Worker xuất bản và Confirm consent. | Transaction confirm acquire được project lock trước và commit việc hủy $J_1$ ($CANCELLED$) cùng duyệt upstream mới. | Khi worker acquire lock sau đó để publish, nó đọc lại DB và thấy $J_1$ đã $CANCELLED$: worker TUYỆT ĐỐI KHÔNG xuất bản Script (số bản ghi $scripts$ = 0), đóng run $R_1$ thành $succeeded$ (hoặc giữ nguyên nếu đã đóng), không có Script artifact hay version mới nào được tạo. |
| **CS-TC-REV2-011** | D7: Replay save command tồn tại qua restart và không bị ảnh hưởng bởi metadata cleanup | Script $S_1$ được lưu với key $K_1$ tạo revision 1, sau đó key $K_2$ tạo revision 2. Cột $scripts.features.saveReplays$ chứa bản ghi replay cho $K_1$. | Backend được restart, sau đó chu kỳ dọn dẹp metadata 7 ngày được kích hoạt, rồi client gửi lại PUT save với key $K_1$. | Dọn dẹp metadata chỉ tác động lên $ai\_runs.cost\_metadata$, $scripts.features.saveReplays$ nguyên vẹn 100%. Replay $K_1$ trả về đúng snapshot revision 1 (HTTP 200), không ghi đè revision 2, và GET script state vẫn trả về latest revision 2. |
**Exit:** Reviewed/frozen applicable successor or an explicit approved scope split identifying which unchanged V1 slice may proceed. Merely writing a candidate error/JSON layout is not this exit.

### P2.1 — Rebase the acceptance contract explicitly, then G1

**Writer:** A0 task only; A2 tests only after human G1. Existing revision1 matrix/receipt remains historical; create a separately numbered proposed acceptance revision/delta rather than rewriting old assertions/pins. Confirm the fourth application-test path in the human scope revision; server/** stays HARD_PROTECTED until G2.

| Proposed task-local case | Given / When | Exact selected assertions; remaining dependency |
|---|---|---|
| CS-CC-001 | Changed input consent wins for QUEUED Job with no started request | Atomic approval/CANCELLED; no invented AI run/artifact/version. Wire/response waits D5. |
| CS-CC-002 | Same for tracked RUNNING request | Job CANCELLED; existing R1 stays running within original deadline; no provider abort/zero-cost promise. |
| CS-CC-003 | Draft edit, declined/missing/mismatched consent | No silent approval/cancellation of wrong execution; exact command/error waits D5. |
| CS-CC-004 | Valid original-input output while cancelled parent/run still observable | R1 succeeded with no Script/public Job Error/result/version; no requeue. |
| CS-CC-005 | Proven lost observation vs live/newer/already terminal variants | Only attributable running R1 becomes failed; no lookup/replay/requeue/new budget; exact private code/clock waits D1/D2/D3. |
| CS-CC-006 | Late valid/invalid evidence after R1 failed | Preserve state/error/closure/Job cancellation; sanitized metadata only; raw marker absent from DB/log/trace copies; fields waits D4. |
| CS-CC-007 | Already-failed R1 late metadata accepted at BE receipt/recording |7-day period anchored there, not provider/R1/Job time; exact day/clock/expiry boundary waits D3/D4. |
| CS-CC-008 | Same duplicate before and after expiry; concurrent duplicate; distinct run/evidence controls | Original anchor/expiry unchanged; no fresh window; no conflation. Exact key/storage/cleanup waits D4. |
| CS-CC-009 | Publication commits before changed-input approval | Preserve SUCCEEDED and old artifact/history; current context may be stale; no retroactive cancellation. |
| CS-CC-010 | Approval/cancel vs completion locks, rollback/fault on both orders | All-or-nothing approval/cancel and no stale publication; actual PostgreSQL blocking evidence; protocol waits D5. |
| CS-CC-011 | Cross-owner/stale confirmation targets old execution while newer Job exists | No leakage/cancellation/update of other owner/project/newer execution; exact response waits D5. |
| CS-CC-012 | Cancel/repeated consent/restart near original deadline | No fresh request/budget/reset; lost-observation branch remains scoped; deadline persistence waits D2/D3. |

These are proposed mappings to selected policy, not new executable/frozen tests or a replacement for31 original groups. Split variants at implementation; a group count is not an executable-test count. New QA-wide IDs/sources require their owner's scope, not this BE-only plan.

- [ ] P2.1.1 Trace CS-TC-011 to consented vs unconsented branches; keep generic CS-TC-022 RUNNING409 unchanged. Split cancelled-parent recovery from normal retry in CS-TC-021; preserve error/schema/precedence/history/privacy/race coverage.
- [ ] P2.1.2 Bind reviewed IO/mappings, concrete fixtures and real interfaces; every expected status/code comes from an approved source. No literal UNRESOLVED, invented value, skip/todo or production oracle function as an assertion.
- [ ] P2.1.3 Present G1 checklist: exact acceptance revision, sources, four test paths if approved, fake provider/seam/fault design, isolated PostgreSQL and case-level baseline plan. User review of this PREPARE plan is not G1.

### P2.2 — Executable tests and baseline before feature edits

**Files after G1 only:** tests/control-script.test.ts; tests/control-script-domain.test.ts; tests/database/control-script.test.ts; tests/control-script-application.test.ts only if added by explicit scope revision. Use proposed interfaces/file structure above; tests must exercise the actual new core/adapters, not a copied implementation.

- [ ] P2.2.1 A2 authors API fixtures with authenticated owner, real owned resources/current prerequisites and separate negative controls. HTTP tests use buildFastifyApp or production-shared composeApp as appropriate, never a reimplemented app. Prove missing five handlers with valid requests; 404 instead of approved200/202 can be behavioral RED.
- [ ] P2.2.2 Unit/domain/application cases assert exact values and no-side-effects. DB cases use only a suite-created pgvector/pgvector:0.8.6-pg18-bookworm container, migrate its URI, then composeApp({env,database,logger:false}); close app/pool/container in finally/after. Two owners/projects, actual UUIDs, fresh fake/adversarial provider, no .env fallback.
- [ ] P2.2.3 Record per-case EXPECTED/ACTUAL/RED/GREEN/UNAVAILABLE plus source hash/command/exit. No Script module/provider override exists yet: importing nonexistent seams is UNAVAILABLE, not behavioral RED. Do not write placeholder production modules or mark required cases skipped to produce a green baseline.
- [ ] P2.2.4 Review the independently runnable API baseline. If absent production seams block unit/worker DB cases, list those dependencies and request a narrowly scoped G2 seam tranche with exact paths; no automatic server/** permission, no claim all required baselines ran. Re-baseline newly executable cases before their dependent behavior changes. If that tranche is not authorized, keep those cases UNAVAILABLE and continue only independent approved work.
**Exit:** Source-bound baseline and explicit dependencies reviewed; runtime changes require the separate human G2 revision.

### P2.3 — G2 implementation order and exact ownership

The existing Proposed File Structure/Interfaces/Task1–8 remain the detailed core implementation proposal. Activate only approved, needed paths; no empty module scaffolding. A3 owns the eight listed domain/application files, A4 the Script PostgreSQL adapter, A5 HTTP dto/routes + BE AI bridge, A0 index/composition/bootstrap/fastify-app, A2 approved tests, A6 review. Shared service/repository work is sequential; parallel readers never become writers automatically.

| Slice | Exact targets / output | Required test cycle and boundary |
|---|---|---|
| S1 core rules/ports | Existing proposed modules/control-script/domain/{model,errors,content-validation}.ts and application/{ports/repository,ports/provider,input-snapshot}.ts | Cases003/010/019/024/028 and explicit fake-port contracts. Core-only types, integer-ms, exact inputDigest/context; no generated/Fastify/SQL imports. |
| S2 persistence/acceptance | application/use-cases/control-script-service.ts; adapters/outbound/persistence/postgres-repository.ts | Cases004–008/016/027/031; project lock→authoritative reread→typed guarded write. Persist/readback JSONB before digest; approved replay mechanism only. |
| S3 provider/worker | application/use-cases/control-script-worker.ts; adapters/outbound/ai/provider.ts | Cases009–011/021/023 and CC002/004/005/006/012. Both injected/default raw providers pass the same ScriptResultBoundary; call provider outside DB lock, then reread/guard inside publication transaction. Cancelled-parent observation updates only the allowed run evidence; do not use the earlier completeRunAndJob success method to change that Job. D2 must pin this separate transition before code. |
| S4 edits/confirmation | Same service/repository plus inbound dto/routes | Cases012–020/026/027; revision conflict/no-op/fork/approval replay/history. No mass legacy migration. |
| S5 consent + metadata extension | Only paths/storage/ports authorized by D1–D7 and explicit G2; upstream confirm changes are conditional separate source scope | CC001–012: atomic approval/cancel, success-first race, stable failed run, privacy/TTL/duplicate/cleanup. Do not reuse a Job recovery method that requeues CANCELLED or write late output into an immutable provider snapshot. |
| S6 real assembly | modules/control-script/index.ts; app/composition/backend.ts; app/bootstrap/start-backend.ts; fastify-app.ts | Cases001/002/025/029/030 plus app regression. Preserve fifth httpOptions, Swagger/auth, old factory callers and Profile/Angle dispatch. No duplicate DB pool or startup-on-import. |

Only if final D5 requires touching them, enumerate each upstream Profile/Setup/Angle workflow and PostgreSQL confirm adapter as an additional exact future path; they are NOT granted by this table. Likewise a clock/metadata port or any schema/migration is a proposal requiring its proper scope, not neutral support across HARD_PROTECTED paths.

For each slice: retain approved test/oracle → record runnable failing behavior or explicit unavailable pre-add limitation → implement minimum → focused GREEN → affected regression → stopped-writer review snapshot. An unrelated failing test does not authorize refactor. No commits/branch/push without separate user instruction.

### P2.4 — Commands, race proof and completion gate

These are future execution commands, not commands run by this planning update. Use npm.cmd on PowerShell. Name-filter selected cases when isolating a fault; final required suites cannot be skipped.

~~~text
node --import tsx --test tests/control-script.test.ts
node --import tsx --test tests/control-script-domain.test.ts tests/control-script-application.test.ts
node --import tsx --test --test-concurrency=1 tests/database/control-script.test.ts
npm.cmd run typecheck
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run boundaries:check
npm.cmd run lint
npm.cmd test
npm.cmd run db:test
npm.cmd run test:governance
npm.cmd run ai:check
npm.cmd run docs:check
node scripts/check-task-scope.mjs --task CS-BE-01 --validate
node scripts/check-task-scope.mjs --task CS-BE-01 --baseline <new-approved-authority-baseline.json>
git diff --check
~~~

Run the application test command only after its path and implementation seam are authorized/present; it is not currently runnable. Contract generation is excluded unless a separately authorized source change requires it. Full existing Node tests can exercise legacy imports but do not grant FE edits; new Script tests remain BE-only. No browser/Playwright/real provider or dev server start is required.

Race evidence uses real HTTP/worker transactions on owned PostgreSQL, barriers and pg_blocking_pids/pg_locks for both winner orders, not Promise.all/sleep as sole proof. Snapshot scripts/scenes/Jobs/runs/upstream/metadata before and after; use the earlier suite-owned SQL trigger/constraint fault design in the isolated container, including rollback before/after guard writes. No failAfterScenes flag or test-only production API. Verify no duplicate version/current approval, no cancelled resurrection and no lost/replaced history.

- [ ] P2.4.1 G3: freeze exact diff/task/source/fixture hashes, stop writers; A2 executes case/suite checks, A1 semantic compatibility and A6 independent scope/security/race review. Reviews bind that snapshot only.
- [ ] P2.4.2 Close findings within scope with preserved oracle and focused re-verification. Any new error/state/wire/schema/auth/cleanup effect needs its owner/authority; no silent field insertion, broad auth bypass or snapshot rewrite.
- [ ] P2.4.3 G4 only after all required cases/gates PASS or explicitly scoped limits remain reported PARTIAL. Missing DB/race/recovery proof is not DONE. Update only verified current-state with separately opened documentation scope; preserve old evidence. Administrative DONE checker limits need separate GOV review, never a BE whitelist edit.

### Review Focus and dispatch packet

1. Old stale-completion expectations vs REVIEW successor: P2.0/P2.1 own the source/authority split; CC001/005/009/010 and TC011 must never run against a guessed hybrid policy.
2. Same duplicate vs different evidence/live/newer run: D2/D4 and CC005/008/011 pin identity; expiry stability alone is not a dedup implementation.
3. Local failure timestamp mistaken for remote completion/zero cost: D1/D3 and CC005/006/007/012 pin reason, clocks/unknowns and stable closure.
4. Real JSONB/locks/faults differ from fake ports: D7/S2/S3 and TC005/006/014/016/017/023/031 require persisted readback/restart/actual blocking/rollback proof.
5. Missing routes/auth/docs or provider injection bypass: S3/S6 and TC001/010/025/029/030 require valid-owner route proof and identical default/injected validation; Swagger/401/fake-only GREEN is insufficient.

Every dispatch must include: role/phase, absolute verified checkout, HEAD/task+source hashes, exact write/protected paths, prerequisite decisions/gates, assigned Case-IDs, existing interfaces, allowed commands, expected outputs and STOP rules. A child cannot expand scope, choose private/public error mappings, change oracle, message unrelated tasks or delegate further. A0 owns this one summary; readers/reviewers return evidence in chat. No parallel writers without authorized isolated CODE/TEST checkouts; no worktree/Git mutation is created by this plan.

**Self-review:** The three requested mapping questions are owned by D1–D4; transport/unconsented-stale/replay feasibility by D5–D7;31 historic cases retained with a separate12-case proposed delta; all runtime paths remain prospective and dependency order is explicit. This is a complete PREPARE/handoff plan with gated dependencies, not a claim that unresolved specifications are executable or that tests/runtime exist.

## Final report — execution plan revision2

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PREPARE / PARTIAL. Requested detailed source-grounded plan completed; implementation authority remains unopened.
- **SUMMARY:** Added a current-entry notice and revision2 overlay with verified code map, locked policy ledger, seven decision-packet work items,12 proposed cancellation/metadata cases, exact ownership/file responsibilities, G1 baseline/G2 source gates, clean architecture slices, real PostgreSQL race/fault proof and review/completion checklist. Unresolved decisions are explicit dependencies, not coder-selected values.
- **FILES CHANGED:** tasks/CS-BE-01.md only, already untracked. Incoming16 dirty paths retained; the15 other dirty paths remain byte-identical: contracts/README.md; docs/product/control-script-contract.md; docs/report/current-state.md; package-lock.json; package.json; server/README.md; server/src/app/bootstrap/start-backend.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; contracts/frozen/control-script-cancellation-v1.1.json; server/src/app/server/swagger.ts; tasks/BE-SWAGGER-UI-01.md; tasks/CS-CONTRACT-CANCEL-02.md; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Frontmatter/authority unchanged;519 other inventoried files,76 inventoried server/test source files and64 prior receipts preserved. Historical task text preserved outside the intentional entry notice/active summary/new overlay;31 matrix rows,45 numbered steps and six old pins unchanged. No acceptance/source-pin rebase, FE/runtime/test/AI/schema/migration/dependency/Git action or DB/provider call. Prior global receipts remain historical and were not rewritten to conceal this separately authorized task-plan revision.
- **VALIDATION:** Fresh docs, task metadata/current-run scope, offline contracts validate/check, boundaries, git diff --check and preservation assertions exit0. Independent read-only plan r1 NEEDS_CHANGES P2 (nonexistent scripts.content audit reference); schema verified and sole D7 row corrected, immutable r2 APPROVE/no remaining findings. Review covers PREPARE plan only, not D1–D7 approval/runtime/DB/race proof. One initial inline inspection command exited1 with a PowerShell quoting SyntaxError; corrected inspection and final proof exit0, no source effect/behavioral RED. Docs52/budget32/temporary excess20; existing LF→CRLF warnings on untouched registry/current-state/fastify-app. No product/test/DB/HTTP/provider execution for plan-only work.
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Revision1 PROPOSED retained; future acceptance delta/rebase not activated.31 historical groups plus12 separately proposed task-local groups PLANNED; four proposed test files remain absent/NOT_WRITTEN. Feature baseline/final NOT_RUN. No old suite totals relabeled as fresh evidence.
- **BLOCKERS:** Successor mappings/consent/unconsented-stale/replay-storage decisions and review/freeze, human G1 exact tests/source binding, executable seam dependencies and later G2 exact runtime scope. They gate dependent implementation, not completion of this planning request.
- **FOLLOW-UP TASKS:** Run read-only P2.0 A1/A2 audits against the pinned snapshot, aggregate one minimal D1–D7 proposal packet and review under proper CONTRACT/DB scope. Then explicitly rebase acceptance and seek G1; preserve scope and source protections. No runtime execution is implied by review of this plan.
- **CURRENT-STATE UPDATED:** NO; planning-only update adds no runtime/contract/DB capability and current-state remains byte-identical. Future implementation must open exact synchronization scope and update only verified facts after PASS.
- **EVIDENCE:** Ignored .recut-data/governance/CS-BE-01/execution-plan-v2-{baseline,before,candidate,candidate-r2,review,close}.json; earlier CS and CONTRACT receipts preserved. Post-review changes are final report/active summary only. Temporary ignored verification helper removed at close.

## Final report — decision packet D1–D7 audit (P2.0.1–P2.0.3)

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PREPARE / PARTIAL. P2.0.1–P2.0.3 audit and independent review completed; no runtime or test implementation authority opened.
- **SUMMARY:** Conducted read-only code audit and multi-agent coordination for P2.0.1–P2.0.3. A1 audited D1 (error layers separation), D5 (consent command wire & atomic transaction), D6 (unconsented stale completion/DN-001). A2 audited D2 (run attribution & lost observation proof), D3 (timestamp/deadline separation), D4 (metadata whitelist, storage & 7-day lazy cleanup), D7 (command replay feasibility on scripts.features without DB migration). A0 merged facts into a cohesive, code-grounded proposal packet with alternatives and tradeoffs. Independent reviewer A6 verified candidate snapshot 851c19a1b2046dd44419ad2a5cc1d9904424b3e4dff525c5f85791305bb5304c against the locked objective ledger and code citations, issuing APPROVE. G1/G2 remain unopened; no contract freeze or runtime edits performed.
- **FILES CHANGED:** tasks/CS-BE-01.md only (untracked). The 15 other incoming dirty paths remain byte-identical: contracts/README.md; docs/product/control-script-contract.md; docs/report/current-state.md; package-lock.json; package.json; server/README.md; server/src/app/bootstrap/start-backend.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; contracts/frozen/control-script-cancellation-v1.1.json; server/src/app/server/swagger.ts; tasks/BE-SWAGGER-UI-01.md; tasks/CS-CONTRACT-CANCEL-02.md; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Frontmatter authority preserved; 519 other inventoried files, 76 inventoried server/test source files and 64 prior receipts preserved. 31 matrix rows, 45 numbered steps, and six historical pins preserved. No runtime/test/AI/schema/migration/dependency/Git action or DB/provider call.
- **VALIDATION:** node scripts/check-docs.mjs (52 effective Markdown, budget 32, excess 20), node scripts/check-task-scope.mjs --task CS-BE-01 --validate (PASS), node scripts/check-task-scope.mjs --task CS-BE-01 --baseline .recut-data/governance/CS-BE-01/decision-packet-v1-baseline.json (PASS, 1 changed path: tasks/CS-BE-01.md), node scripts/contracts.mjs validate (PASS), node scripts/contracts.mjs check (PASS), node scripts/check-boundaries.mjs (PASS), git diff --check (PASS with existing LF->CRLF warnings). A6 independent review verdict: APPROVE (proposal review only; no G1/G2/freeze).
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Revision 1 PROPOSED retained; 31 historical groups plus 12 proposed cancellation/metadata groups PLANNED; four proposed test files remain NOT_WRITTEN. Feature baseline NOT_RUN.
- **BLOCKERS:** Human review and approval of the D1–D7 decision packet. Human G1 for four test paths and acceptance rebase. Resolution and freeze of wire protocol (D5) and terminal error (D6) under CS-CONTRACT-CANCEL-02. Subsequent G2 for implementation paths.
- **FOLLOW-UP TASKS:** Present reviewed D1–D7 decision packet for human approval. Route wire D5 and terminal error D6 to CONTRACT CS-CONTRACT-CANCEL-02 for formal freeze. After human approval and contract freeze, proceed to P2.1 (rebase acceptance contract) and request human G1.
- **CURRENT-STATE UPDATED:** NO; proposal-only audit adds no runtime/contract/DB capability; current-state remains byte-identical.
- **EVIDENCE:** Immutable artifacts under .recut-data/governance/CS-BE-01/: decision-packet-v1-baseline.json, decision-packet-v1-before.json, decision-packet-v1-candidate.json, decision-packet-v1-review.json, decision-packet-v1-close.json.

## Final report — decision packet revision2 (P2.0.1–P2.0.3)

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PREPARE / PARTIAL. Gói đề xuất D1–D7 Revision 2 hoàn tất đợt rà soát và đóng 4 phát hiện F1–F4; quyền thực thi runtime hoặc test implementation vẫn chưa mở (G1/G2 chưa được duyệt).
- **SUMMARY:** Đã thực hiện audit mã nguồn và điều phối A1/A2 cho đợt Revision 2. A1 audit D5 (Finding F4: attempt drift, execution binding qua `expectedAttempt`, ma trận 5 race scenarios), D1 (tách bạch 3 tầng error, tái sử dụng `WORKER_INTERRUPTED` private, không thêm `run.retryable`), D6 (unconsented stale completion DN-001, `FAILED_FINAL` với `SCRIPT_CONTEXT_STALE`, `retryable: false`). A2 audit D2 (Finding F1: tách biệt lost observation khỏi timeout, `waitForOriginalDeadlineDespiteKnownLostTracking = false`, situation & action matrix 4 nhánh, 5-tuple guard), D3 (Finding F2: timeline 5 bước từ claim đến closure, dispatch ngoài DB tx, deadline từ `dispatchAt + timeoutMs`, `latencyMs = NULL` và `cost = NULL` khi unknown), D4 (Finding F3: hóa giải nghịch lý TTL vs duplicate bằng Minimal Digest Tombstone Pruning, lazy in-band cleanup không cần cron daemon, chi tiết schema whitelist/blacklist), D7 (chứng minh command replay `scripts.features.saveReplays` tồn tại qua restart và độc lập 100% với metadata cleanup). Đã bổ sung 11 Design Test Cases (`CS-TC-REV2-001` đến `011`) với Given/When/Then chi tiết. Snapshot Revision 2 đã được chuẩn bị và chuyển A6 review độc lập với các phản ví dụ.
- **FILES CHANGED:** `tasks/CS-BE-01.md` duy nhất (untracked). 15 pre-existing dirty paths khác giữ nguyên byte-identical: `contracts/README.md`; `docs/product/control-script-contract.md`; `docs/report/current-state.md`; `package-lock.json`; `package.json`; `server/README.md`; `server/src/app/bootstrap/start-backend.ts`; `server/src/app/server/http.ts`; `server/src/fastify-app.ts`; `contracts/frozen/control-script-cancellation-v1.1.json`; `server/src/app/server/swagger.ts`; `tasks/BE-SWAGGER-UI-01.md`; `tasks/CS-CONTRACT-CANCEL-02.md`; `tests/backend-swagger.test.ts`; `tests/database/backend-swagger.test.ts`.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Quyền frontmatter giữ nguyên; 519 file được kiểm kê khác, 76 server/test source files và các receipt trước đó được bảo toàn nguyên vẹn. 31 nhóm Test Contract lịch sử, 45 bước lịch sử và sáu source pin cũ giữ nguyên. Không sửa source, test, contracts, schema/migration, FE, AI, package files, .env hoặc checker. Không Git mutation, không gọi DB/provider.
- **VALIDATION:** Offline checks đạt chuẩn (check-docs PASS, check-task-scope PASS với baseline `decision-packet-v2-baseline.json`, contracts:validate PASS, contracts:check PASS, check-boundaries PASS, git diff --check PASS). Độc lập thẩm định A6 kiểm tra snapshot candidate với counterexamples và xác nhận APPROVE (proposal review only; no G1/G2/freeze).
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Revision 1 PROPOSED được giữ làm checkpoint lịch sử; Revision 2 là candidate hiện hành; 31 nhóm lịch sử + 12 nhóm đề xuất hủy/metadata + 11 nhóm design test cases Revision 2 (`CS-TC-REV2-001` đến `011`) được quy hoạch đầy đủ; 4 test files dự kiến vẫn ở trạng thái NOT_WRITTEN. Baseline tính năng NOT_RUN.
- **BLOCKERS:** Phê duyệt của người dùng đối với gói đề xuất D1–D7 Revision 2. Quyền G1 cho 4 test paths và rebase acceptance. Đóng băng wire protocol (D5) và mã lỗi stale terminal (D6) trong task CONTRACT `CS-CONTRACT-CANCEL-02`. Quyền G2 cho implementation paths tiếp theo.
- **FOLLOW-UP TASKS:** Trình gói đề xuất Revision 2 cho human review. Chuyển quyết định wire D5 và terminal error D6 sang `CS-CONTRACT-CANCEL-02` để freeze. Sau khi được duyệt, tiến hành P2.1 rebase acceptance contract và xin quyền G1.
- **CURRENT-STATE UPDATED:** NO; cập nhật tài liệu đề xuất PREPARE không thay đổi năng lực runtime hay DB; `current-state.md` giữ nguyên byte-identical.
- **EVIDENCE:** Lưu trữ bất biến dưới `.recut-data/governance/CS-BE-01/`: `decision-packet-v2-baseline.json`, `decision-packet-v2-before.json`, `decision-packet-v2-candidate.json`, `decision-packet-v2-review.json`, `decision-packet-v2-close.json`.

<a id="direct-await-plan-revision3"></a>
## Direct-await plan revision3 — approved scope simplification, 2026-10-20

**Authority:** "tôi đồng ý. Hãy cập nhật các tài liệu và kế hoạch để tiếp tục cdoe" accepts the preceding
direct-await/no-tombstone design and document/plan synchronization. CS-CONTRACT-CANCEL-02 explicitly
opens this planning document as its sixth doc-only path; this task's own frontmatter/protected source
scope,31 historical rows,45 numbered steps and six pins remain unchanged. Source/test writers are
not opened by this synchronization. Status: PARTIAL/PREPARE; current executable tests NOT_WRITTEN,
feature baseline NOT_RUN. This is the current planning entry; older proposal packets are historical.

### Deliver the actual request flow

- One provider await produces one final outcome for that execution. A normal eligible retry is a new
  attempt/run; it is not a second delivery of R1. CANCELLED is never requeued by retry/recovery.
- Job cancellation while the original request is alive may be followed by its single late outcome.
  Under B, a still-running attributable R1 can close succeeded on valid original-input output while
  its parent remains CANCELLED and no Script/version is published. An already failed R1 stays failed.
- If the old process/connection is gone, do not invent receipt of its old response in a new process.
  No webhook/callback, durable result queue, polling/lookup, result-replay endpoint or new provider
  request is added for telemetry. Existing Profile/Angle direct awaits are placement references;
  Script runtime and its proposed provider override are still absent.
- Remove tombstone, permanent result digest and post-cleanup fingerprint-recognition requirements
  from current implementation work. Do not turn this into a generic event delivery/dedup framework.
- Keep exact project/type/job/run/attempt/eligible-state guards and authoritative transactional rereads.
  Repeated/stale internal completion must not duplicate publication, reopen terminal states or affect
  another attempt. Project row locking serializes writes; it does not prove a provider observer died.
- Only actually observable, sanitized late metadata may be retained for seven days from BE receipt/
  recording. Keep an existing receipt's expiry on repeated internal handling. Expired audit payload
  must not leave a result tombstone/digest; preserve original run/Job history and command replay.
  No actual cleanup is implemented by this update and no data is deleted now.

### Updated decision map — no additional choices silently approved

| Area | Current required behavior / next concrete output | Authority and remaining limit |
|---|---|---|
| D1 errors | Public CANCELLED has no Error/result. Separate private observation-interruption reason from HTTP retryable defaults. WORKER_INTERRUPTED is a candidate, not a human-selected Script code. | Exact private code and timeout classification still need reviewed mapping; no run.retryable field. |
| D2 attribution/liveness | Guard exact project/type/job/run/attempt/state; confirmed lost observation can close early without waiting for original deadline. Show how the actual owner establishes loss. | Missing handle/restart/free project row lock alone is insufficient. No invented supervisor or distributed safety proof; unresolved proof stays UNRESOLVED. |
| D3 time | Distinguish claim, run creation, dispatch, cancellation, local closure and metadata recording. Deadline starts at the defined dispatch boundary; no cancel/recovery reset. | Clock/persist/crash ordering remains PROPOSED. Unknown is not fabricated zero; NULL/omission is not yet a selected universal policy. Preserve known values; never clear the entire costMetadata object merely because observation was lost. |
| D4 observable metadata | Keep only minimal sanitized data actually observed; seven-day retention; no tombstone or persistent result-dedup key. Do not manufacture old result delivery. | Field whitelist/storage/cleanup cadence still need a minimal reviewed mapping. Startup/project activity alone must not be advertised as an exact deletion guarantee for idle projects. Scope cleanup to the approved metadata; leave histories/replay alone. |
| D5 consent | Binding to exact active execution is mandatory. If expectedAttempt is chosen by CONTRACT, propose it as required integer>=0, so QUEUED attempt0 is covered; missing/mismatched preconditions must not silently approve/cancel. | Field name, exact request/error/replay protocol are PROPOSED until CONTRACT approval; no optional fence bypass. Atomic approval/cancel and success-first history preservation remain. |
| D6 unconsented stale | Never publish stale output or infer user cancellation without consent. | FAILED_FINAL/SCRIPT_CONTEXT_STALE/retryable=false is a candidate only, not an approved terminal assertion. |
| D7 command replay | Existing JSONB/no schema change selected2026-10-22. Preserve accepted idempotency, original target/saved snapshots and restart semantics; actual schema has scripts.features, not scripts.content. | Follow the current JSONB delta. Exact private carrier/lookup/locking and approved no-op/no-Script consent proof remain pending. No replay-table fallback or seven-day command TTL. |

### Acceptance delta for the next test-first step — PLANNED, not executable tests

Keep the31-row original matrix and historical CC/REV2 tables intact; do not treat their stale
tombstone/replay-ingress expectations as the current oracle. A separately approved acceptance
revision must bind the current CONTRACT sources. The current task-local design delta is:

| Case | Given / When | Required outcome / dependency |
|---|---|---|
| CS-DS-001 | Normal direct request resolves once; separate eligible retry vs CANCELLED retry | One final outcome per request; eligible retry uses a distinct run/attempt, CANCELLED is not requeued. No result-redelivery service. |
| CS-DS-002 | Consent cancellation wins while provider await is in flight | Job stays CANCELLED without Error/result; valid original-input output may close still-running R1 succeeded, with no Script/scenes/version. Review wire before exact HTTP assertions. |
| CS-DS-003 | R1 was validly failed before a naturally observable late outcome | State/error/closure history and Job cancellation unchanged; no publication/promotion. No lookup/new request to collect metadata. |
| CS-DS-004 | Repeated internal completion, wrong/stale run or attempt; live request while project lock is free | Guarded writes reject/no-op as appropriate; no duplicate publication/history mutation. Free lock must not classify live observation as lost. Exact private diagnostics wait D1/D2. |
| CS-DS-005 | Observable audit metadata expires, including idle-project boundary | Seven days from BE receipt; remove only approved payload, no digest/tombstone retained. Preserve Job/run history and command replay. Exact clock/storage/cleanup and physical-deletion timing wait D3/D4; no external post-cleanup replay fixture is fabricated. |
| CS-DS-006 | Consent for QUEUED attempt0, absent fence, attempt drift, publication-first and rollback | Correct execution binding, no silent approval/cancel on missing/mismatch; preserve success-first history; rollback both operations. Required field/range/error names remain CONTRACT proposals. |

Historical REV2-005/006 (persistent duplicate identity/tombstone), optional-attempt proposal and
unapproved TIMEOUT/blanket costMetadata=NULL expectations are superseded. They are not to be deleted
from history or used to force implementation. Persistent command replay TC005/006/016 and lifecycle/
race TC011/021/023/031 remain relevant; no meaningful guard/assertion is weakened to fit code.

### Direct-await mapping packet - concrete proposals and open decisions (D1-D7)

Current PREPARE_FIX revision, 2026-10-22. Earlier all-resolved claims are withdrawn. VERIFIED means a source observation, not implemented Script behavior. APPROVED refers only to recorded human policies. Physical predicates, storage, wire, codes and clocks remain PROPOSED/UNRESOLVED. Read the PREPARE_FIX finding/authority/case table before implementation.

#### D1 — Errors và retryability
- **Hiện trạng mã nguồn (VERIFIED):**
  - *Tầng 1 (Transport Error):* `server/src/shared/errors.ts:3–11` (`AppError`), `contracts/schemas/foundation.json:11–43` (`$defs/Error`). Fastify HTTP error envelope (`code`, `message`, `details`, `requestId`, `retryable`). Cơ chế `retryable = status === 408 || status === 429 || status >= 500` tại `server/src/shared/errors.ts:7` là quy ước giao vận HTTP, không được dùng để suy diễn lỗi AI run hay Job.
  - *Tầng 2 (Public Job Error):* `contracts/schemas/foundation.json:605–623` (`$defs/Job`). Bắt buộc có `error` khi Job ở `FAILED_RETRYABLE` hoặc `FAILED_FINAL`. Cấm tuyệt đối `error` và `result` khi Job ở `CANCELLED` (`foundation.json:617` `"else": { "not": { "required": ["error"] } }`).
  - *Tầng 3 (Private aiRuns.errorCode):* `server/src/shared/database/schema.ts:112–135` (`ai_runs`), cột `error_code` (varchar 64). Bảng `ai_runs` **hoàn toàn không có cột `retryable`**. Check constraint `ai_runs_status_check` (`schema.ts:133`) chỉ cho phép `status IN ('running', 'succeeded', 'failed')` hoặc NULL.
- **Đề xuất mã lỗi cụ thể (PROPOSED):**
  - *Lost observation:* Đề xuất mã private `ai_runs.errorCode = 'AI_OBSERVATION_INTERRUPTED'`. Mã cũ `WORKER_INTERRUPTED` (`server/src/shared/persistence/postgresCreativeAngleRepository.ts:192`) chỉ là candidate kế thừa từ Angle recovery, chưa được human chọn cho Script.
  - *Timeout:* Đề xuất mã private `ai_runs.errorCode = 'AI_PROVIDER_TIMEOUT'` (căn cứ `ControlScriptErrorKind = 'provider-timeout'` tại `ai/capabilities/control-script-generation.ts:21`). Public Job Error khi timeout: `code = 'AI_PROVIDER_TIMEOUT'`, `retryable = jobs.attempt < jobs.maxAttempts`.
  - *Job CANCELLED:* Giữ nguyên quy tắc bất biến: Job CANCELLED không có `error` và không có `result`.
- **Khuyến nghị & Tradeoff:** Không thêm cột `retryable` vào `ai_runs`. Giữ nguyên schema SQL hiện có.
- **Trạng thái:** `VERIFIED` (mã nguồn/schema), `APPROVED` (quy tắc CANCELLED không error/result), `PROPOSED` (mã lỗi cụ thể cho Script).

#### D2 - Separate publication from recording the exact run outcome (F1)

**VERIFIED source:** Angle lockProject uses a project row lock (server/src/shared/persistence/postgresCreativeAngleRepository.ts:30-35). Its complete checks Job RUNNING/attempt before both run closure and artifact publication (:213-233); copying it violates option B for CANCELLED + running R1. Its beginRun config (:202-209) has no executionAttempt/dispatch/deadline fields. Actual provider await is server/src/workflows/creative-angle/service.ts:50-57 through server/src/integrations/ai/creative-angle.ts:30-33, outside repository transactions. CONTROL_SCRIPT runtime is absent; none of these physical predicates is VERIFIED runtime behavior.

**PROPOSED common association fence:** under project lock reread ownership, Job id/project/type=CONTROL_SCRIPT, run id/project/job/capability, original immutable accepted input/context and the attempt bound to this run. ai_runs has no attempt column; config.executionAttempt and its write/read protocol are proposals. Never infer R1's attempt from mutable latest Job. Validate result identity/schema/provenance/semantics against original accepted input; current context is a separate publication check. Select R1 from trusted execution association, never provider output fields.

| Write path (physical fences PROPOSED) | Eligibility reread in transaction | Permitted effects | Forbidden effects / remaining mapping |
|---|---|---|---|
| Publish normal Script | Exact association; Job RUNNING at bound attempt; R1 running; current authoritative Profile/Setup/Angle matches accepted context; valid result; publication not already committed and no newer conflicting Job | Atomically close R1 succeeded, append one draft/scenes/version and Job SUCCEEDED/result; approval explicit | No publication for CANCELLED/terminal R1/wrong execution/stale current context. All writes roll back together |
| Observe R1 after consent cancellation | Exact association; Job CANCELLED; R1 running; original observer valid; outcome follows original deadline policy, validated against accepted input | Close only R1 succeeded for valid output, failed for attributable classified failure/invalid output; only reviewed private run fields | No Script/scenes/version, Job status/result/Error/timestamp changes, retry/requeue/new Job/request. Current-context change alone is NOT provider failure. Run IO allowlist/retention UNRESOLVED; no blanket outputSnapshot grant |
| Confirm observation lost for R1 | Exact association; CANCELLED parent; R1 running; positive evidence this request observation is irretrievably lost (D3) | Close exactly R1 failed early, with reviewed private reason/local closure clock, preserving known values | Do not wait solely for deadline after confirmed loss; no remote-completion/zero-cost inference; absent proof does not qualify |
| R1 already succeeded/failed | Exact row terminal, regardless of parent/current context | Lifecycle no-op; preserve original state/error/outcome/completedAt and closure history | No reopen/overwrite. Failed R1 may receive ONLY separately reviewed naturally observed sanitized seven-day metadata (D4), never closure-field changes |
| Wrong project/type/job/run/attempt or accepted-input association cannot be established | Common fence fails; stale/unknown caller | PROPOSED reject/no-op without business writes; safe attributable private classification only | Never update guessed/latest R1/Job. Internal rejection/diagnostic needs BE review; new public code needs CONTRACT. No authority to fail an unrelated run |
| Exact R1 known; provider output taskId/provenance/shape/meaning invalid | Trusted execution association holds; validation against original input fails | Classify invalid outcome for that R1 using reviewed failure mapping; CANCELLED parent unchanged | Distinct from wrong association. Never use bad output identity to select another run; exact private codes PROPOSED |
| Exact R1, current context stale, RUNNING Job without consent | Identity valid, publication guard fails | No publication/history replacement; D6 proposes separate AI outcome and Job failure mapping | Job/code/run IO policy UNRESOLVED pending CONTRACT; never infer CANCELLED |

CANCELLED run-only closure does not require Job RUNNING or current-context equality. It requires original-input consistency and valid observation of the exact execution. Angle complete/fail/recover are audit references, not ready-made Script implementations; Angle fail's weaker run-id-only fence must not be copied.

#### D3 - Dispatch/crash protocol and original deadline (F3)

**VERIFIED:** jobs has attempt/startedAt/completedAt; ai_runs has config/status/completedAt/nullable latencyMs (server/src/shared/database/schema.ts:83-135). No durable observation owner or Script dispatch/deadline protocol exists. PROPOSED single direct-await protocol:

claim commit -> create R1 commit -> dispatch-intent commit -> call provider outside DB transaction -> guarded completion commit.

P owns the original direct await; P2 is a restarted/other process. Project locks serialize writes, not observation. All steps bind the same immutable execution. Commit-before-call must be audited for ALL Script callers before marker absence could be evidence; current source cannot establish this.

| Boundary / crash window | Committed data (PROPOSED mapping) | Observer / could request be sent? | Evidence to close exact R1; crash treatment |
|---|---|---|---|
| Before/after claim, before run creation | Before: accepted QUEUED Job/input. After: RUNNING Job, incremented attempt/claim time; no run proven until reread | P owns claim, no await in proposed flow; Job row cannot prove another caller has not created/dispatched R1 | Under lock read actual run/attempt rows. If none, do not invent R1/provider outcome. Claim-to-run crash/cancellation disposition UNRESOLVED; no cancelled retry/requeue/replacement |
| R1 created, before intent commit | R1 running, original input/proposed attempt binding; no committed intent | P owns future call. Audited commit-before-call would forbid sending, but today's missing marker cannot exclude lost commit acknowledgement/racing P/older caller | dispatchAt==null is not loss proof or authority to fail. Live P continues only under approved pre-dispatch policy; crash/unknown owner/cancellation UNRESOLVED. P2 must not resend/invent deadline |
| Intent transaction pending / commit acknowledgement lost | Either no intent or exact execution intent persisted; reread required. Proposed config keys: dispatchIntentAt, dispatchAt (logical boundary), deadlineAt, timeout budget | Only P may own call; P2 lacks handle. Commit state does not prove invocation | P must confirm committed identity before calling, never issue second call on ambiguous ack. Missing/partial binding/deadline UNRESOLVED; no guessed sent=false/lost=true or fresh timeout/request |
| Intent committed, before invocation | Exact intent + original finite deadline; no provider receipt/result | P owns; may have sent nothing. Same persisted row can occur after send | Crash cannot distinguish unsent/sent; no P2 dispatch. Proven P death proves inability to observe, but closure of possibly never-dispatched R1 remains UNRESOLVED pre-dispatch policy. Cancellation here cannot auto-send/fail R1 |
| Invocation started / direct await pending | Same intent; DB commit and network send not atomic | P owns pending promise; request may have reached provider. Free lock/restart/P2 missing handle says nothing about P | Original promise outcome closes via D2. Exact terminal observation failure with no continuing SDK retry/observer may justify failure; raw ECONNRESET/EPIPE/socket event alone does not. Positive exact-owner/request loss proof required; otherwise UNRESOLVED |
| Outcome observed in P, before completion commit | Run still running; outcome only in P memory, no durable completion | P observes original outcome; remote timing/cost only if reported | P validates original input and uses D2. Crash loses response; P2 cannot reconstruct response/metadata. Only established exact loss or approved reliable original-deadline policy can close; otherwise UNRESOLVED |
| Completion transaction rolls back | No committed terminal/publication; intent and running R1 remain | P may hold outcome; P2 cannot acquire it from DB | No partial Script/scenes/version/Job result. Further action needs valid original observer or approved exact loss/deadline mapping, no replacement request |
| Completion commits; acknowledgement lost / P dies before return | R1 terminal; normal publication commits Script/Job atomically, CANCELLED path run-only | P may reread commit; P2 has persisted history, no old response ingress | Under lock reread exact R1: terminal no-op, no duplicate publish/history rewrite. Failed R1 cannot promote; only naturally observed sanitized D4 metadata, no deadline/TTL extension |

**Minimal decisions UNRESOLVED:** exact dispatch/intent boundary and clock/timeout persistence compatible with original deadline; exclusive observer/caller and positive loss evidence; disposition of claim/run/intent-before-call crashes/cancellation. Fatal process exit cannot persist its own death; no existing supervisor proof is available. P2 must leave ambiguous branches unresolved, not advertise automatic recovery. No provider lookup/webhook/queue/durable response receipt/redelivery may fill the gap.

**Deadline candidate, PROPOSED:** if intent commit is selected as logical dispatch boundary for future calls, persist deadlineAt=dispatchAt+timeoutMs before invocation and apply only remaining budget to that call. Intent is not proof of transmission/remote start. Clock/commit skew/boundary races need approval; do not silently redefine/shorten an already dispatched request deadline. Never recompute from restart/claim/cancellation/consent/metadata receipt. Reliable original deadline exhaustion may use reviewed timeout transition; missing/untrusted deadline cannot fall back to createdAt/startedAt/cancel time or prove timeout/loss. No guarantee every scanned running row closes.

**Unknown/time policy:** distinguish Job cancellation, locally observed outcome/failure closure and metadata receipt/recording. Preserve known latency/usage/cost; unknown is not zero. Schema permits latencyMs NULL but does not mandate NULL on every timeout/loss. Exact completedAt/latency/clock/NULL/omission/config/storage/error mapping remains PROPOSED/UNRESOLVED. Local closure is not remote completion.

#### D4 — Metadata quan sát được và cleanup
- **Phạm vi Direct-await:**
  - Chỉ thu nhận dữ liệu tự nhiên quan sát được qua kết nối trực tiếp đang await.
  - Không tombstone vĩnh viễn, không persistent result digest sau 7 ngày, không webhook/callback/queue/polling re-delivery (`control-script-cancellation-v1.1.json:169–186`).
- **Whitelist & Sanitization (PROPOSED):**
  - Whitelist: `{ receivedAt, expiresAt, providerStatus, reportedUsage: { promptTokens?, completionTokens?, totalTokens? }, reportedCost?: { amount?, currency? }, evidenceDigest }`.
  - Blacklist: Cấm raw response, raw script text, scenes, prompt, credentials, secrets, raw error trace.
- **Vị trí lưu trữ:** Lưu trong `ai_runs.cost_metadata->'lateEvidence'` (JSONB hiện có tại `schema.ts:126`). Không đổi schema DB.
- **Cơ chế cleanup 7 ngày:**
  - Thời hạn: 7 ngày kể từ lúc BE nhận và ghi (`receivedAt`). Duplicate receipt giữ nguyên `receivedAt` và `expiresAt` ban đầu.
  - Trigger: In-band khi `recoverInterruptedJobs()` và `claimNextJob()`.
  - Idle projects: Cross-project sweep trong SQL (`UPDATE ai_runs SET cost_metadata = cost_metadata - 'lateEvidence' WHERE ...`) dọn sạch cả project im lặng khi có worker claim/recover. Đề xuất thêm background sweep timer 24h tối giản trong `server/src/app/bootstrap/start-backend.ts` (PROPOSED, chưa triển khai; không cài cron daemon).
  - Phân biệt Logical expiry (ẩn key khi đọc) vs Physical deletion (xóa key `lateEvidence` trong DB).
  - Ranh giới: Cleanup CHỈ xóa key `lateEvidence`, không xóa Job, ai_runs row, history, hay command replay.
- **Trạng thái:** `APPROVED` (metadata only, 7 ngày, gốc tính từ BE nhận/ghi), `PROPOSED` (whitelist, storage key, trigger).

**PREPARE_FIX D4 qualification:** whitelist (including any short-lived evidenceDigest), cost_metadata key, triggers/timer/clock/physical deletion schedule above are PROPOSED, not approved storage or a seven-day physical-deletion guarantee. No digest/tombstone survives expiry. Only naturally observable sanitized metadata; original receipt/expiry stable on rehandling. Terminal closure/history and replay untouched. Other run IO retention, including CANCELLED + succeeded R1, remains UNRESOLVED.

#### D5 - Consent bound to affected execution; replay versus fresh mutation (F2)

**Approved policy:** only effective change of authoritative upstream approval with valid explicit consent cancels related unfinished CONTROL_SCRIPT work. Draft edits, declined confirmation and rejected commands do not approve/cancel. Approval/cancellation are one transaction; generic cancel RUNNING rejection unchanged.

**VERIFIED references, not a shared protocol:** Setup confirm project-locks/rereads (server/src/shared/persistence/postgresCreativeSetupRepository.ts:189-217); Angle likewise (postgresCreativeAngleRepository.ts:128-139). Profile confirm has a pre-transaction approved early return and locks a Profile row (postgresProductProfileRepository.ts:220-232). Future uniform project locking/consent changes require explicit CONTRACT/G2 paths, not adjacent edits now.

**PROPOSED wire:** cancellationConsent={jobId,expectedContextDigest,expectedAttempt}; required Job/context and required integer attempt>=0, covering QUEUED attempt0. Propose command key/full fingerprint binding command family, owner/project, original upstream target/revision/content intent, original context and consent Job/attempt. Exact header/body names, missing-field status, conflict codes, fingerprint/receipt protocol remain CONTRACT decisions; no current endpoint supports this consent protocol. D7 recommends storage.

**PROPOSED transaction order:** authenticate/establish owned target; lock project row; reread authoritative upstream context/target and ALL active CONTROL_SCRIPT Jobs (QUEUED/RUNNING), independently of submitted Job id, plus consent-target Job. Lookup persisted command identity before classifying a fresh mutation. Apply approved operation-specific auth/context validation; historical consent-ack replay eligibility/precedence requires CONTRACT selection and never bypasses V1 save context checks. Multiple active Jobs: fail closed, do not choose one.

| Reread situation | PROPOSED decision and effects |
|---|---|
| Exact committed key + full target/fingerprint/consent receipt | Return persisted original acknowledgement/snapshot as history; no approval/cancellation/version/timestamp writes or effect on later J2. Never return latest snapshot instead. If approved auth/context replay rules fail, reject without mutation |
| Same scoped key, different target/body/context/consent | Conflict, no writes. Do not reinterpret as fresh approval. V1 save different-target/body conflict preserved; consent wire/error unresolved |
| No accepted replay; consent J1 matches active J1/current context/attempt; approval really changes authoritative input | Atomically approve + cancel only J1 + insert receipt. CANCELLED has no result/Error, fixed cancellation time; no new Job/retry/budget. Any failure rolls back all three |
| **J1 terminal, J2 active; stale confirmation targets J1; no exact accepted replay** | **Reject fresh mutation. Do not approve upstream, cancel or invalidate J2, or reuse J1 consent for J2.** Check J2 even if J1 SUCCEEDED/FAILED_FINAL/CANCELLED. Proposed 409 conflict + refresh/fresh consent; exact response/code waits CONTRACT |
| J1 terminal, no other active Job; publication won first | Otherwise-valid fresh approval may proceed only after current-context/target/revision checks. Preserve J1 SUCCEEDED/result/Script/history; new upstream approval may make Script stale for readiness. Terminal J1 alone bypasses no active/context check |
| J2 admitted after approval commits | Admission shares reviewed project lock and resolves newly committed context. Old J1 consent never cancels J2; future wiring needs G2, not VERIFIED Script behavior |
| Missing/mismatched consent, attempt/context drift, wrong owner | Fail closed, no approval/cancellation. Exact missing/conflict codes PROPOSED; ownership follows existing 404. Approval no-op does not grant cancellation permission |
| Cancellation wins before publication / transaction fault | Worker rereads CANCELLED and uses D2 run-only closure; no Script/version/Job Error/retry/requeue. Publication-first success/history preserved, then check any intervening J2. Fault rolls back approval/cancel/receipt |

Required race: J1 terminal -> J2 active -> old confirmation, both without receipt (fresh) and with a committed exact receipt (read-only replay). Same context digest/attempt number never transfers consent across Job identities.

#### D6 — Stale không có consent (DN-001)
- **Quy tắc bất biến khi context đổi mà không có consent hủy (APPROVED):**
  - No new Script/scenes/version may be published for stale output; preserve all pre-existing artifacts/history (V1 Stale Context). Zero NEW rows is the invariant, not zero historical scripts.
  - Tuyệt đối KHÔNG tự suy CANCELLED (vì user không consent, `control-script-cancellation-v1.1.json:202`).
- **Đề xuất giải quyết DN-001 (PROPOSED):**
  - *Job Terminal State:* `jobs.status = 'FAILED_FINAL'` (tránh retry lặp vô tận gây tốn chi phí).
  - *Public Job Error:* `errorCode = 'SCRIPT_CONTEXT_STALE'`, `retryable = false` (tái sử dụng mã SOT V1 tại `control-script-contract.md:101`).
  - *Private run outcome (PROPOSED):* valid original-input result may close exact running R1 succeeded; latency/output retention/storage UNRESOLVED. No unrestricted outputSnapshot grant and no promotion of terminal failed R1.
- **Bản chất khác biệt AI vs Business:**
  - Tầng AI (Stateless Compute): Hoàn thành tính toán hợp lệ theo input snapshot ban đầu -> `ai_runs.status = 'succeeded'`.
  - Tầng Business (Core Domain): Từ chối xuất bản vì context không còn current -> `jobs.status = 'FAILED_FINAL'`.
- **Trạng thái:** `APPROVED` (không publish, không tự suy CANCELLED), `PROPOSED` (Job FAILED_FINAL, SCRIPT_CONTEXT_STALE, retryable false).

> Historical D7 recommendation below is preserved for the pre-selection review checkpoint; the [current JSONB choice](#jsonb-command-replay-2026-10-22) supersedes its table/JSONB-not-selected status.

#### D7 - Persisted command replay: recommend separate DB task, no JSONB fallback

**VERIFIED:** scripts.features is JSONB, scripts.content absent, scenes separate (server/src/shared/database/schema.ts:244-284). No features.saveReplays/Script ledger exists. Generate has structural candidate jobs unique(projectId,jobType,idempotencyKey), payload/input and persisted Job identity (:83-110), not implemented Script admission proof. V1 Async Job Semantics: PUT same key/script/request returns original persisted snapshot after later edits; different target/body under that project/type/key conflicts. Ownership/current context remain checked before mutation replay.

**Recommendation (PROPOSED, not implementation-ready):** separate CS-DB-REPLAY-01 task (proposed name, not created) for command-replay table and NEW forward migration, paired with CONTRACT consent-key/replay decisions. Create no table/schema/migration now. Dependent save/consent replay tests/runtime wait for accepted storage/exact paths, or explicitly approved independent unchanged-V1 scope. Never automatically fall back to JSONB to fit current scope.

| Proposed ledger mapping | Semantics to review in DB/CONTRACT task |
|---|---|
| Namespace/key | Unique(projectId,commandFamily,idempotencyKey); owner verified through project. SAVE, CONSENT_APPROVAL and existing GENERATE Job namespaces separate. **Store/compare target; exclude it from uniqueness**, otherwise same key on different targets incorrectly succeeds. Exact names/columns are proposals |
| Original target -> result fork | PUT approved A -> new draft F stores L: originalTargetType=script/originalTargetId=A, full semantic request fingerprint/digest, accepted context, resultScriptId=F, savedRevision=1, immutable responseSnapshot. Project/family/key lookup finds L after restart although request addresses A. Normal D save r+1 stores D as both original/result target |
| Exact changing rows/fields | Save transaction changes only authorized mutable draft/scenes or inserts F/scenes, and inserts L. Approved A content/revision/features provenance/aiRunId/confirmedAt/scenes/history unchanged. Future confirmation may use allowed lifecycle supersession only. Replay reads L, changes no business/replay row |
| Consent receipt | L binds upstream target/type/revision/content intent/context + J1/attempt/consent + original acknowledgement. Approval/cancel/L insert commit/rollback together. J1 terminal/J2 active without L is fresh and rejects; exact L returns only historical ack under approved replay eligibility |
| Restart/conflict/later revision | Read L, compare original target/full fingerprint; same command returns saved r+1/F response, never overwrites r+2. Conflicting scoped key rolls back, no parallel hidden fork. Real restart/concurrent insert/fault proof after G1 on owned PostgreSQL, no in-memory durability claim |
| Retention/history | Replay is business command state, separate from AI outcome guards and D4 audit TTL. Seven-day metadata cleanup cannot delete/update L or saved response. Retention/access/size limits/FKs require DB review, no invented replay TTL |

**JSONB alternative NOT_READY/not selected:** a private features.saveReplays subkey on a mutable draft is not automatically an approved-content violation merely because it is JSONB. Actual invariants concern content/revision/context/provenance/confirmedAt and saved snapshots. For A -> F, storing original target/response on F could avoid modifying A; writing A only to record F replay is disallowed in this candidate. Discovery by original target/key, cross-target collision arbitration, post-confirmation replay writes and safe content/provenance projection have NOT been proved. Withdraw the blanket claim that JSONB necessarily mutates the approved source, without asserting feasibility. No JSONB fallback; a later alternative needs exact row/subkey/lookup and immutable-field proof.

Status: recommended DB table PROPOSED; JSONB NOT_READY; DB task/forward migration and consent protocol UNRESOLVED. Command replay remains required, independent of no-tombstone AI results and seven-day metadata expiry.

### Concrete continuation order

Storage override2026-10-22: follow the selected JSONB delta below; the former separate replay-table/forward-migration recommendation is not part of current work. All other activation/G1/G2 dependencies remain.

1. A0 prepares one compact mapping decision packet for the remaining actual D1/D2/D3/D4/D5/D6/D7
   dependencies above, with verified symbols, recommendation/tradeoff, exact touched owners/paths and
   status labels. Do not reopen tombstone design or ask the human to invent SQL column names.
2. Resolve only necessary shared wire/public terminal semantics under CS-CONTRACT-CANCEL-02's
   reviewed scope; new OpenAPI/generated/schema edits need an explicit authority revision. Current
   successor is REVIEW. Before acceptance/runtime that depends on amended semantics, require the
   applicable successor to be FROZEN with explicit activation authority, or an explicitly approved
   scope split for an unchanged V1 slice. Do not consume a hybrid V1/REVIEW contract. Unrelated optional
   mappings need not be frozen to proceed with an approved independent slice. Unknown liveness/clock/
   storage details are not asserted as approved; this document revision grants neither alternative.
3. Bind the current source-grounded Test Contract and present G1 for the exact test paths. The fourth
   application test file still needs explicit scope approval. This document update itself is not G1.
4. A2 writes the authorized API/unit/owned-PostgreSQL tests first. Use production-shared composeApp,
   explicit fake-only env and suite-owned container URI; never shared Neon/.env or live AI. Valid-owner
   missing-route404 can be RED; missing module/import/Docker/seam is UNAVAILABLE, not behavioral RED.
5. After baseline review and exact G2 source authority, implement only the existing clean-layer slices:
   domain/ports → application → persistence/AI/HTTP adapters → composition/wiring. Both injected and
   default raw providers use the same result boundary. Preserve Swagger's fifth HTTP option and all
   existing auth/Profile/Setup/Angle behavior; no placeholder modules or unrelated framework work.
6. Prove guards, transactions and both race orders on owned PostgreSQL with barriers/pg_blocking_pids,
   fault rollback and before/after snapshots; then run the applicable commands listed in revision2.
   No feature DONE without required DB/race/recovery proof. Keep scope metadata and old receipts;
   update empirical current-state only with verified facts. No Git/dependency mutation is implied.

**Handoff:** A0 owns current task prose/wiring only when authorized; read-only A1 reviews semantics,
A2 fixtures/mapping feasibility and A6 the frozen snapshot. Future source/test ownership remains as
listed in the original plan and only activates at its gate. The next agent should use this short
current delta and its approved sources, not code from the historical tombstone packet.

## Direct-await synchronization report — 2026-10-20

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PREPARE documentation synchronized under CS-CONTRACT-CANCEL-02 / PARTIAL.
- **SUMMARY:** Current revision3 records the human no-tombstone/direct-await scope and six replacement design groups; old packets/reviews remain historical. Exact lifecycle guards/command replay and test-first clean-layer sequence preserved. Explicit applicable-contract activation or approved unchanged-V1 split precedes dependent work; G1/G2 remain separate.
- **FILES CHANGED:** tasks/CS-BE-01.md locally; five related policy/task/registry/current-state documents changed under the active CONTRACT scope, fully listed in its direct-await report.514 other inventoried files and80 old receipts preserved. BE frontmatter/31 historic rows/45 steps/six pins/revision2 packet body unchanged.
- **ALLOWED PATH VIOLATIONS / OUT-OF-SCOPE CHANGES:** NONE under the explicit six-document CONTRACT revision. No test/runtime/DB/FE/AI/package/Git mutation. This is not an old BE-baseline scope replay or a BE override of shared contracts.
- **PROTECTED PATH MODIFICATIONS:** Explicit doc-only scope change for this planning file is recorded in CS-CONTRACT-CANCEL-02; no source protection removed. **CONTRACT MODIFICATIONS:** Shared REVIEW changes are reported by that task, never an ordinary BE implementation change; frozen/wire/schema/generated remain preserved.
- **VALIDATION:** Independent direct-await r2 APPROVE after P2 activation-gate/P3 validation-wording fixes; eight offline gates and preservation assertions exit0/PASS. Markdown52/budget32/excess20 and pre-existing LF→CRLF warnings. Feature tests NOT_WRITTEN, baseline NOT_RUN; no liveness/race/TTL/runtime proof inferred.
- **BLOCKERS / FOLLOW-UP TASKS:** Follow current revision3 mapping/CONTRACT gate, approved acceptance binding, G1 tests/baseline, then exact G2 implementation. No persistent result-dedup framework or speculative callback/queue/polling.
- **CURRENT-STATE UPDATED:** YES by the coordinating CONTRACT documentation sync; no capability marked implemented. Full evidence is direct-await-*.json in that task's ignored governance directory.

## Historical direct-await mapping packet coordination report — 2026-10-21

> Historical verdict only. Its all-resolved claim is superseded by PREPARE_FIX; prior APPROVE does not bind the new hash or resolve pending decisions.

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PREPARE direct-await mapping packet coordination & independent review / PARTIAL.
- **SUMMARY:** Hoàn thiện gói Direct-await mapping packet (D1–D7) theo Direct-await plan revision3 trên cơ sở khảo sát mã nguồn thực tế và schema PostgreSQL 18. A1 audit độc lập D1, D5, D6; A2 audit D2, D3, D4, D7. A0 tổng hợp, giải quyết mâu thuẫn và xây dựng ma trận 8 counterexamples. A6 thực hiện review độc lập trên candidate hash và ra phán quyết APPROVE. Giữ nguyên frontmatter/authority, 31 nhóm Test Contract, 45 bước lịch sử, 6 source pins và mọi receipt cũ. G1/G2 chưa mở, executable tests NOT_WRITTEN, baseline NOT_RUN.
- **FILES CHANGED:** tasks/CS-BE-01.md locally duy nhất (pre-existing untracked dirty path). 15 pre-existing dirty paths khác giữ nguyên byte-identical.
- **ALLOWED PATH VIOLATIONS / OUT-OF-SCOPE CHANGES:** NONE. Không có thay đổi runtime, test, contract, schema/migration, FE, AI, package files, .env hoặc checker. Không Git mutation, không gọi DB/provider.
- **PROTECTED PATH MODIFICATIONS:** NONE.
- **CONTRACT MODIFICATIONS:** NONE; các đề xuất wire field và terminal code mang nhãn PROPOSED, chờ CONTRACT CS-CONTRACT-CANCEL-02.
- **VALIDATION:** Candidate được A6 review độc lập và APPROVE trên candidateTaskHash. 7 offline verification commands (check-docs, check-task-scope validate/baseline, contracts validate/check, check-boundaries, git diff --check) PASS exit 0. Feature tests NOT_WRITTEN, baseline NOT_RUN.
- **BLOCKERS:** Cần human xem xét gói mapping packet. Cần human phê duyệt CONTRACT successor CS-CONTRACT-CANCEL-02 để freeze wire field và error code trước khi mở G1/G2.
- **FOLLOW-UP TASKS:** Sau khi human phê duyệt gói mapping và CONTRACT successor: mở G1 duyệt danh sách test files, A2 viết executable tests và chạy baseline, sau đó mở G2 triển khai runtime.
- **CURRENT-STATE UPDATED:** NO (chỉ chuẩn bị proposal kỹ thuật, chưa thay đổi capability thực tế).


<a id="prepare-fix-candidate-2026-10-22"></a>
## PREPARE_FIX candidate - 2026-10-22

Historical exact pre-storage-selection snapshot. Its F1/F2/F3 findings remain applicable; D7 recommendation and storage-dependent continuation are superseded by the human JSONB delta below. Original candidate/review receipts, including SHA256 fca99f70c17c9ed90e3db06c085237bee7af27387f08626eaeb09b52858b57fa, are preserved; no A6 verdict automatically covers this new document.

**Authority/STOP:** current human request authorizes A0 to revise only this task and create new ignored JSON in .recut-data/governance/CS-BE-01/. A1/A2/A6 are read-only, no further delegation. This is proposal preparation, not tests/runtime/DB/CONTRACT work or G1/G2. Metadata unchanged, including three historical test paths; fourth test path/server protection not activated. Keep PARTIAL, tests NOT_WRITTEN, feature baseline NOT_RUN. No provider/worker/DB/dependency/environment/Git mutation.

**Input snapshot:** raw SHA256 eda667f36dd1db9acd25e5828f1827e500ce34fa92cb794a619725bdcd753deb matched exactly; no intervening changes restored/overwritten. New immutable prepare-fix-20261022-baseline.json and prepare-fix-20261022-before.json retain original task, 520 inventoried paths and 39 prior/run-baseline receipts. Baseline covers 16 dirty paths, only this task mutable. Six old source pins remain historical, not a claim that post-Auth public OpenAPI or changed semantic docs still match; future acceptance requires explicit source rebinding.

| Finding | Correction | Source/authority | Cases after gates | Awaiting approval |
|---|---|---|---|---|
| F1 | D2 splits publication/run-only/terminal/mismatch paths; all CONTROL_SCRIPT predicates PROPOSED; D6 unrestricted IO grant removed | V1 Lifecycle/Stale Context/Async Job Semantics; REVIEW successor approvedAiRunPolicy/stable failed policy; current human F1; Angle complete is incompatible reference | PF001/002/003; DS002/003/004; TC009/010/011/023 | Physical attempt/context mapping, private diagnostics/time/run IO; D6 terminal semantics via CONTRACT |
| F2 | D5 project-locked reread of context/active Jobs, accepted replay versus fresh mutation; terminal J1 + active J2 rejects old consent | REVIEW consent/atomic/success-first policies; current human F2; Setup/Angle locks and Profile difference source-verified | PF004/005/006; DS006; TC023/031 | Consent wire/key/fingerprint/errors/historical replay eligibility CONTRACT; storage/lock wiring DB/G2 |
| F3 | D3 commit/observer/send-evidence/crash table; absent dispatchAt/restart/free lock insufficient; ambiguous pre-dispatch/liveness UNRESOLVED | Current human F3; original deadline/interruption/direct-await policies; service processNext, repository beginRun/complete | PF007/008/009/010/011; DS004; TC021/023 | Exact dispatch/deadline clock, positive observer-loss evidence, pre-dispatch crash/cancel disposition |
| Command replay | D7 separate DB replay-table task/new migration recommended; no JSONB fallback; original-target/result-fork mapping/key collisions explicit | V1 Async Job Semantics/Versioning; API idempotency conventions; database source hierarchy/safety; human section 3 | PF012; TC005/006/015/016/018/027; PF005 | DB schema/unique/forward migration authority and CONTRACT consent replay; JSONB NOT_READY |

### Additional planned counterexamples - no executable tests

All cases PLANNED / NOT_WRITTEN / NOT_RUN. Preserve historical 31 groups, 45 steps, six pins and evidence; do not rewrite them into a new oracle. Below PF001 abbreviates CS-PF-001, DS002 abbreviates CS-DS-002 and TC009 abbreviates CS-TC-009. Exact unapproved code/time/NULL/storage is not assertable before approval. Proposed mapping: pure decision tests in tests/control-script-domain.test.ts; HTTP in tests/control-script.test.ts; persistence/race/restart/fault in tests/database/control-script.test.ts. Fourth application-unit path still needs explicit G1 scope revision. Missing module/import/seam/setup is UNAVAILABLE, not behavioral RED.

| Case | Given -> When | Required invariant / pending assertion | Future proof |
|---|---|---|---|
| CS-PF-001 | RUNNING Job + exact running R1/current context/valid output -> completion, then repeated internal completion | One atomic draft/scenes/version + run/Job success; repeat no duplicate | Domain + owned DB |
| CS-PF-002 | J1 CANCELLED; exact R1 running/still observed -> valid original-input result; separate invalid/failure case | R1 succeeds/fails appropriately; zero new Script/version; Job state/result/Error/cancellation time unchanged. Current-context change alone is not invalid output | Domain + DB snapshots |
| CS-PF-003 | Terminal R1 or wrong project/type/job/run/attempt/input association -> completion; separate trusted R1/bad output identity | Terminal state/outcome/error/completedAt stable; wrong association no business write. Known R1/invalid output follows reviewed failure mapping. Failed R1 only reviewed naturally observed sanitized late metadata | Domain + DB; diagnostics pending |
| CS-PF-004 | J1 warning -> J1 ends -> J2 QUEUED/RUNNING -> old J1 consent; no accepted receipt | Locked reread detects J2, rejects without upstream approval or J2 cancellation/invalidation/new Job. Cover J1 SUCCEEDED/FAILED_FINAL/CANCELLED and same-context J2 | HTTP + real DB barriers/both admission orders |
| CS-PF-005 | Consent command committed with receipt L -> J2 starts -> exact command replay after restart; changed fingerprint variant | Return original historical acknowledgement only, zero upstream/Job/history/timestamp mutations. Different target/body/context/consent conflicts. Context replay eligibility waits CONTRACT, never silently mutate anew | HTTP + DB restart |
| CS-PF-006 | Publication-first vs cancellation-first; J2 admission; fault between approval/cancel/L writes | Preserve success/result/Script/history; cancellation-first blocks publication; fresh mutation affecting J2 needs its consent; all three writes roll back together | DB barrier/pg_blocking_pids + rollback |
| CS-PF-007 | Claim/no run or R1/no intent/dispatchAt missing -> P2 recovery | No inferred unsent/lost, invented R1 outcome or deadline. Claim-to-run/cancellation-before-call disposition UNRESOLVED | Future decision + DB boundary faults |
| CS-PF-008 | Intent commit ack ambiguous; live P may invoke -> P2 restart/missing handle/free lock | Reread committed identity; no closing live R1 or P2 resend. Intent not proof of transmission; absence not loss proof | DB barriers + controlled fake observer |
| CS-PF-009 | Intent commit -> crash immediately before vs after provider invocation | Indistinguishable persisted intent cannot prove sent/unsent. No resend/requeue/new budget. Exact loss/pre-dispatch disposition pending | Approved fault protocol; no lookup/callback/queue |
| CS-PF-010 | Transient socket event vs exact terminal observer loss; reliable original deadline before/at expiry; missing deadline | Socket event alone insufficient; confirmed loss closes exact running R1 failed early; terminal stable. No reliable clock/proof -> UNRESOLVED, no createdAt/claim/cancel fallback | Domain + DB; proof/error/time pending |
| CS-PF-011 | Outcome in P memory -> crash before completion; rollback; commit before ack lost; metadata expiry/rehandling | No reconstructed response; rollback no partial publication; committed terminal no-op. Known values preserved; sanitized metadata seven days from BE receive/record, existing expiry stable, no tombstone/raw IO | DB rollback/commit/restart; D3/D4 pending |
| CS-PF-012 | Approved A + PUT K -> fork F/r1; later F/r2/confirmed -> restart -> original A/K; K reused on other target | Return original saved F/r1; no extra fork/A mutation/r2 overwrite. Same scoped key different target/body conflicts. D4 cleanup preserves L/replay snapshots/history | HTTP + owned DB restart/key collision/fault after DB authority |

### Open decisions and continuation boundary

Documentation findings are addressed by explicit invariants and exposed gaps, not a claim all mappings are executable. UNRESOLVED: dispatch/clock and pre-dispatch crashes/cancellation; exact positive observer-loss evidence; run IO/error/time/NULL and D6 terminal mapping; D4 fields/storage/physical cleanup; consent wire/replay validation; DB command-replay design. No single-instance/supervisor claim or marker absence fills these gaps.

Smallest next decision: review D2/D3/D5/D7 recommendations under affected CONTRACT/DB authority, select only mappings needed by intended slice, and approve a separate forward replay migration task if accepted. Applicable successor must be explicitly FROZEN/activated, or an unchanged-V1 slice explicitly approved, before dependent acceptance activation. Then G1 approves Test Contract/exact test scope -> write tests/run pre-code baseline -> review baseline -> G2 approves runtime/exact paths -> implementation. Setup/import/seam failures remain UNAVAILABLE. An A6 proposal APPROVE grants none of these permissions.

A0 freezes candidate bytes for read-only A6 review. Exact raw SHA256/verdict live in new immutable candidate/review/close JSON, avoiding a self-referential task hash. Previous verdicts do not transfer; any later edit needs a new hash/review. Reviewers return findings without files/agents; only A0 edits task.


## Final report - 2026-10-22 PREPARE_FIX candidate

- **TASK:** CS-BE-01. **TYPE:** BE, documentation-only PREPARE_FIX. **STATUS:** PARTIAL.
- **SUMMARY:** Replaced active D2/D3/D5/D7 instructions and qualified D4/D6. F1 separates Script publication from exact R1 closure; F2 blocks fresh J1 consent affecting J2 and distinguishes persisted replay; F3 exposes committed dispatch/observer/crash evidence and unresolved branches. Recommend separate DB command-replay task/forward migration, no automatic JSONB fallback. Added finding/authority/test/pending-decision table and 12 planned counterexamples. No all-resolved/runtime-ready claim.
- **FILES CHANGED:** tasks/CS-BE-01.md only (pre-existing untracked path). New ignored support: .recut-data/governance/CS-BE-01/prepare-fix-20261022-baseline.json, prepare-fix-20261022-before.json, prepare-fix-20261022-audit.json, prepare-fix-20261022-validation.json, prepare-fix-20261022-candidate.json, prepare-fix-20261022-review.json, prepare-fix-20261022-close.json (candidate/review/close written at their respective immutable checkpoints). Temporary original-task comparison copy is outside repository in the permitted system temp directory; no deliverable/source there.
- **PRE-EXISTING PATHS PRESERVED:** contracts/README.md; docs/product/control-script-contract.md; docs/report/current-state.md; package-lock.json; package.json; server/README.md; server/src/app/bootstrap/start-backend.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; contracts/frozen/control-script-cancellation-v1.1.json; server/src/app/server/swagger.ts; tasks/BE-SWAGGER-UI-01.md; tasks/CS-CONTRACT-CANCEL-02.md; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts. These 15 dirty paths are separate from this task's edit; original hashes checked, no restoration or overwrite.
- **ALLOWED PATH VIOLATIONS:** NONE. **PROTECTED PATH MODIFICATIONS:** NONE. **CONTRACT MODIFICATIONS:** NONE. **OUT-OF-SCOPE CHANGES:** NONE. No source/test/FE/schema/migration/current-state/dependency/env/Git changes; old evidence retained.
- **VALIDATION:** npm.cmd run docs:check; npm.cmd run task:check -- --task CS-BE-01 --validate; npm.cmd run task:check -- --task CS-BE-01 --baseline .recut-data/governance/CS-BE-01/prepare-fix-20261022-baseline.json; npm.cmd run contracts:validate; npm.cmd run contracts:check; npm.cmd run boundaries:check; git diff --check: all exit0 in current-run offline check. Docs: 52 effective Markdown/budget32/authorized temporary excess20. Existing LF-to-CRLF warnings on contracts/README.md, docs/report/current-state.md, server/src/fastify-app.ts. Task is untracked, so supplemental original-vs-candidate git diff --no-index --check was run: exit1 (differences), empty whitespace diagnostic stdout, LF-to-CRLF warnings on compared task/temp; direct task trailing-whitespace assertion exit0. Metadata/frontmatter, 31 groups, 45 original steps, six pins, historical revision2 packet and all outside-file/earlier-receipt hashes preserved. Exact logs and final repeat/preservation/hash proof are in new JSON evidence. Contracts CLI checks V1/wire/generated drift; it does not activate or resolve the REVIEW successor.
- **DIAGNOSTICS:** rg unavailable (exit1), PowerShell fallback used. Initial overlong inline edit failed CreateProcess error206 (exit1, no process/write); first section edit failed on Unicode dash anchor (exit1 before write), corrected. One source inspection reported a nonterminating nonexistent creative-angle-provider.ts path (PowerShell exit0); actual imported creative-angle.ts read successfully. No diagnostic is a behavioral RED or feature baseline. Original-vs-candidate whitespace wrapper initially treated git no-index exit1 as failure; diagnosed as expected differences, empty whitespace diagnostics and direct assertion confirmed.
- **TEST CONTRACT:** historical revision1/31 groups retained; current design delta PROPOSED with DS/PF cases, not activated executable acceptance. **BASELINE:** NOT_RUN. **CASE COVERAGE:** feature tests NOT_WRITTEN, all new cases PLANNED/NOT_RUN. Unit/API/DB/provider/worker suites NOT_RUN; no test feature created. Review A1/A2 is source audit; A6 verdict must refer to exact final candidate hash in immutable review receipt, not any earlier APPROVE.
- **BLOCKERS:** dependent implementation waits exact dispatch/pre-dispatch/liveness and IO/error/time/NULL/cleanup decisions; consent wire/replay eligibility; D6 terminal policy; DB replay storage/forward migration authority. Applicable CONTRACT freeze/activation or approved unchanged-V1 split, G1 and G2 remain unopened. These are recorded approval boundaries, not resolved by docs checks or proposal review.
- **FOLLOW-UP TASKS:** review minimal D2/D3/D5/D7 mappings under CONTRACT/DB; proposed CS-DB-REPLAY-01 only if recommendation accepted. Then approved acceptance binding -> G1 exact test scope -> write tests/pre-code baseline -> review -> G2 exact runtime paths -> implement. Setup/import/seam failure remains UNAVAILABLE. Stop at this candidate/review package.
- **CURRENT-STATE UPDATED:** NO; explicitly outside this PREPARE_FIX scope, no capability/test/runtime change. Existing current-state gates remain unchanged.

<a id="jsonb-command-replay-2026-10-22"></a>
## Current D7 — existing JSONB command replay, selected 2026-10-22

**Human choice:** "Vì hiện tại cấu trúc DB đã chốt nên tạm thời sử dụng phương án B".
The current storage direction is existing JSONB, with no table/column/index/schema/migration change.
CS-DB-REPLAY-01 is not selected or a prerequisite for this slice. Do not silently fall back to a
new table if JSONB design is difficult; expose the exact incompatible case for review. This records
storage option B, not a second choice about AI observation option B. Runtime/tests remain unopened.

**Retention continuation:** Human selected seven days for business-command replay on2026-10-22.
The later choice "tôi chọn A" adds minimal API-command markers with the project lifetime after
snapshot expiry and rejects expired scoped-key reuse. New keys remain new commands subject to
existing guards, even for similar content. Later choices select a fixed deadline and409
IDEMPOTENCY_KEY_EXPIRED/retryable=false. On2026-10-23 "Đồng ý" approves the combined Job-sidecar,
versioned replayable/expired shape, DB recording-time refinement and startup/hourly atomic cleanup,
including possible physical deletion lag. This storage/clock/cleanup slice is no longer waiting
for a design choice; real DB proof, consent wire/historical replay and activation remain open.
No actual deletion, source/test change or G1/G2 is authorized by these policy choices.

**Existing invariants:** V1 same scoped key/target/request returns its saved snapshot after owner/
current-context checks, even after later edits. Different target/body conflicts. Preserve approved
content/revision, original accepted AI input and Job/run terminal history. Command replay is separate
from direct-await result guards and seven-day late-metadata cleanup. Do not add arbitrary command TTL,
entry-count truncation or fake Script/Job rows/provider requests to fit the selected storage.

> Historical result-Script carrier sketch below is retained from the storage-choice checkpoint. The [current detailed Job-sidecar proposal](#jsonb-replay-protocol-v1) replaces it for design review, without changing the approved JSONB medium or activating either implementation.

### JSONB protocol to review — PROPOSED, not executable proof

| Concern | Candidate mapping / obligation |
|---|---|
| Changed draft save or approved-source fork | Candidate private ledger in resultScript.features.saveReplays. For A -> F, receipt belongs to mutable F, binds original target A and returns saved F/revision1. Never rewrite A only to record F replay. Exact key/shape remains a proposal. |
| Receipt identity | Versioned private entry with command family/key, original target, full semantic request fingerprint/accepted context and immutable saved response snapshot. Exact family names/normalization remain PROPOSED and must preserve reviewed operation/type scopes. Compare target/body; do not add target to the scoped key namespace to permit cross-target key reuse. No new public request/response field. |
| Lookup and serialization | Under the same project row lock, search relevant existing project rows/receipts across all retained draft/confirmed/superseded versions, including forks; never latest-only/current-target-only/in-memory lookup. Existing project indexes may narrow reads; no new index. All writers must share this protocol because JSONB provides no new SQL unique constraint for these entries. Multiple matching records are an invariant fault, not a choice of the newest one. |
| Atomic save | Authoritative auth/context/revision checks plus receipt lookup; exact eligible replay is read-only. Fresh command atomically updates authorized draft/scenes or creates F/scenes, then records its saved snapshot. Key collision/race/fault rolls back every effect. Receipt, Script revision/version and scenes must not commit separately. |
| Later edits and confirmation | Preserve earlier saved receipts when a draft changes or becomes confirmed/superseded. Replay returns the recorded response, never the current revision and never overwrites newer state. New fork copies only intended domain/provenance fields; do not duplicate the old private ledger into every child. |
| Private/public separation | Merge private bookkeeping with existing JSONB fields; never replace it wholesale from client content. Explicit DTO projection excludes the ledger; preserve context/revision/provenance/userEdited and validated Script fields. No raw provider response, prompt or secret as command-replay telemetry. |
| Approved no-op and consent before any Script | PROOF_PENDING: unchanged approved save with a new key cannot create a fake fork; consent may occur before a result Script exists. A safe existing carrier must be designed without modifying approved source content/input/terminal history. Existing jobs.payload could only be evaluated as a private envelope with exact association and immutable-input/readers/writers proof; it is not selected here. Current projects has no JSONB settings/metadata column. Do not invent columns or silently declare these cases solved. |
| Retention and growth | Preserve the frozen saved-snapshot replay guarantee; AI metadata expiry must not remove receipts. Exact command retention/size policy remains open, with no invented eviction. Repeated replay creates no new entry, timestamp or artifact; only approved fresh commands add receipts. |

### Required JSONB cases — PLANNED / NOT_WRITTEN / NOT_RUN

| Case | Required future proof |
|---|---|
| CS-JB-001 | Draft save K -> later edit -> process restart -> K returns its old saved snapshot; newer content/revision stays intact. |
| CS-JB-002 | Approved A -> fork F -> later confirmation/fork -> original A/K resolves F's saved response; A unchanged, no duplicate copied ledger or hidden fork; another target/body with K conflicts. |
| CS-JB-003 | Same-key concurrent requests commit one effect; competing different bodies/targets with the same scoped key conflict under the project lock. Different projects remain separate; operation/family behavior follows reviewed namespace rules, not a newly assumed wire policy. Use owned PostgreSQL barriers, not sleep-only evidence. |
| CS-JB-004 | Fault between scenes/Script/receipt writes rolls back all; commit-before-response-loss followed by restart/replay returns the committed snapshot, no extra version. |
| CS-JB-005 | Confirm/supersede and later edits preserve old receipts, private JSONB never leaks in DTOs, fork does not inherit duplicate command identity; cleanup of seven-day AI metadata leaves replay/history unchanged. |
| CS-JB-006 | Prove an existing carrier for approved no-op/new key and consent with no Script, preserving original accepted input/outcome/time. Preserve both F2 branches: fresh old-J1 consent rejects active J2; eligible committed replay only returns old acknowledgement. Exact carrier/consent wire still pending. |

The chosen storage direction is settled; these physical details need design/semantic review before
being executable acceptance. Historical31 groups/45 steps/six pins and PF/DS cases remain intact.
F1/F2/F3 and the other pending lifecycle/clock/error/cleanup/consent choices are unchanged. Applicable
contract freeze/activation or an approved unchanged-V1 scope split, exact G1 test scope/baseline and
then G2 source scope still apply. Do not interpret this JSONB selection as runtime/DB proof or A6
approval of a new snapshot. Current-state synchronization is owned by CS-CONTRACT-CANCEL-02.

<a id="jsonb-replay-protocol-v1"></a>
## Detailed JSONB replay protocol v1 — PROPOSED, 2026-10-22

**Authority and scope:** "hãy bắt đầu thiết kế mục 1 và bạn có thể hỏi tôi nếu gặp khó khăn".
Design only: a concrete protocol inside existing columns, no product code/test implementation,
new DB objects/migrations, wire selection, freeze/activation or G1/G2. Storage option B is already
selected; the exact carrier/shape below needs human review. Other lifecycle/consent decisions do
not become approved merely because receipt storage is now specified.

### 1. Source facts and carrier choice

| VERIFIED source fact | Design consequence — PROPOSED |
|---|---|
| foundation.json ControlScript requires jobId; the semantic Provenance section retains generation job on edits/forks | Save can use the existing verified original generation Job, including a fork whose ID differs from Job.result.id. No new Job is needed for a synchronous save. |
| schema.ts jobs.payload is JSONB; jobs_project_status_idx begins with projectId; Script/Job public schemas are closed and expose no payload/ledger | One private ledger on existing CONTROL_SCRIPT Jobs can serve save and consent; query by project using existing indexes, with no new column/index or public field. |
| Consent already identifies an affected existing Job J1, even before generation publishes any Script | Store that command receipt on J1, avoiding fake Script/artifact allocation to host metadata. |
| Foundation Postgres createJob compares the entire existing.payload to input.payload; updateJobStatus always updates updatedAt | Neither helper is a valid receipt-only/replayed-generation seam without Script-specific handling. Do not change the generic helper or legacy Profile/Angle semantics here. |
| Angle reads payload.input separately; Script plan already requires persisted input readback and frozen JSON.stringify(inputSnapshot) digest | Keep accepted input separate from the ledger and use it unchanged for provider calls, attempts and provenance. Do not infer that Angle has implemented this protocol. |
| Repository DDL has six accepted SQL files and no CREATE TRIGGER; jobs.updatedAt is an explicit stored field | Payload-only updates can be proposed without changing public Job time. This is a source observation; actual owned-DB before/after proof is still required. |

**Recommended carrier:** jobs.payload._commandReplay, only for CONTROL_SCRIPT Jobs. It is a sibling
of immutable payload.input, never inside the input or ai_runs snapshots. There is no ledger in
scripts.features in this proposal, so confirm/fork/supersede cannot copy or discard command identity.
Use the Script's stored generation job reference and its trusted run/provenance association; verify
owner/project/type and successful generation for save. Never select the latest Job or require
Job.result.id to equal an edited fork ID. Missing/corrupt association fails closed; do not backfill
a fake Job. Consent uses the exact existing J1 and only the lifecycle branch allowed by its policy.

### 2. Stored envelope and identity

The proposed private envelope contains only fully committed successful commands, represented as
replayable receipts or compact expired markers under option A. The exact versioned codec/field
names remain proposed; a marker must be explicit and distinguishable from corrupt/missing outcome
data. An absent envelope means no entries; null/malformed/unknown versions are integrity failures,
not permission to overwrite data or pretend a command is new. The snapshot fields below apply to
replayable receipts; expired markers retain only scoped identity and processed/expiry information.

| Private entry field | Meaning |
|---|---|
| operation + key | Trusted approved operation namespace and exact existing idempotency key; save uses the frozen saveControlScript operation. Consent binding is supplied only after its wire/namespace review. |
| originalTarget | Request's original target type/id, never the new fork ID substituted into command identity. |
| request | Versioned normalized application request snapshot. Save includes expectedRevision/title/scenes exactly as parsed and validated; operation/target come from trusted routing, not client-supplied private fields. |
| contextBefore / contextAfter | Original authoritative context, plus effect context where approval changes it. These support the separate replay-eligibility policy; no new client context override. |
| outcomeVersion / outcome | Versioned core-owned immutable result snapshot, sufficient to reproduce the original resource values without reading current mutable rows. Consent outcome shape remains dependent on reviewed wire/application result. |

Lookup identity is (projectId, operation, key) across ALL retained CONTROL_SCRIPT Jobs of the project,
regardless of status, current/latest Job or receipt carrier. Target/carrier/body/context/attempt are
compared data, not extra namespace fields that permit key reuse. Two matches are an integrity fault,
even if their outcomes look alike. Same scoped key plus a different semantic request/target conflicts.

Request identity preserves the ORIGINAL submitted semantic preconditions. Do not rebuild its
expected revision, consent Job/attempt or expected context from current rows before comparing it.
Current authorization/context eligibility is a separate application check; in particular a consent
receipt can retain before/after contexts without this protocol choosing which historical ack is
eligible after later changes. Storage must not silently reinterpret a rejected receipt as a fresh command.

Use structural JSON equality on the persisted semantic request snapshot: ignore object-key ordering,
preserve array order, exact strings, types and optional absence; require finite JSON numbers and
apply no new trimming/coercion. Do not key on HTTP requestId, auth token, transient time or current
server state. No request hash is required: this avoids assigning the locale-dependent canonicalJson
helper or a new hash format as an unreviewed replay oracle. The AI provenance digest remains the
separate frozen JSON.stringify(persisted input snapshot), with its original key-order requirements.

### 3. Transaction and lock protocol

1. Authenticate, resolve the owned target and validate path/body/header according to existing error precedence. Pre-lock reads locate the project only; reread authoritative rows under its lock.
2. Begin one owned database transaction/connection; lock the project first. All Script acceptance/save/confirm/retry/cancel/publication and consent-sidecar writers must share that guard. Existing other-module patterns are references, not a claim every caller already does this.
3. Reread current context/target and perform required context checks. For save, preserve V1 order: context -> replay -> active work -> revision/lifecycle. Do not reject a valid saved replay merely because its old expectedRevision no longer equals the current revision.
4. Read and validate project-wide envelopes for the requested operation/key. Exact eligible replay returns the stored outcome with ZERO writes. Changed target/body conflicts. If policy rejects a stored receipt's eligibility, reject read-only; never fall through to a fresh mutation.
5. For a fresh command, validate active-work/revision/lifecycle/domain content and resolve the legitimate carrier. Lock needed Job rows after the project, in stable ID order if several are required; preserve the approved Job->run order where runs are involved. Never acquire Job then wait for project.
6. Apply authorized Script/scenes/fork or upstream-approval/cancellation effects, create the versioned outcome snapshot and validate its domain/JSON codec, then append exactly one receipt on the carrier in the SAME transaction. No provider call, external API or separate pool/transaction inside this unit.
7. Commit is the linearization point. Afterwards HTTP maps the saved core-owned outcome to the frozen generated DTO and validates before send. A response/network/mapping failure after commit cannot be rolled back; receipt remains for a safe retry. A snapshot-codec error before commit rolls back every effect.

Project locking is the uniqueness mechanism for these JSONB entries; existing jobs unique constraints
still protect generation admission, not save receipts. This guarantee requires every permitted writer
to honor the protocol. Do not advertise safety against ad-hoc SQL or a bypassing writer. Locks serialize
writes; they are NOT evidence of observer loss or a replacement for F3's liveness rules.

```mermaid
flowchart TD
  A[Owned and validated command] --> B[Lock project and reread context]
  B --> C{Receipt for project / operation / key?}
  C -->|Same eligible command| D[Return saved outcome - no writes]
  C -->|Different or ineligible| E[Reject or conflict - no writes]
  C -->|None| F[Check fresh preconditions and original Job]
  F --> G[Business effects and Job receipt in one transaction]
  G --> H[Commit then respond]
  G -->|Failure before commit| I[Rollback both effects and receipt]
```

### 4. Operation cases and allowed writes

| Eligible fresh operation | Carrier and atomic effects | Preserved facts |
|---|---|---|
| Changed editable draft save | Original generation Job J0; update draft/scenes/revision and append saved-result receipt | Other versions, J0 accepted input and every public Job field unchanged |
| Approved A edited into F | Same original generation J0; create F/scenes/version and append receipt binding A -> F | A and its scenes/provenance/revision/confirmation unchanged; J0 result may still reference original generation A |
| Unchanged save allowed by V1, including an otherwise eligible approved no-op | J0; receipt-only payload update, returning the same Script snapshot | No Script/scenes/version/revision/userEdited/updatedAt/confirmation write. Do not invent eligibility for a V1-forbidden lifecycle combination |
| Consent before any Script | Existing target J1; allowed upstream approval + any required J1 cancellation + receipt in one unit | No fake Script/Job/run or artifact version; original input and unrelated Job/run history unchanged |
| Publication-first consent accepted by its reviewed policy | J1 remains SUCCEEDED; approved upstream effect and private receipt only | Preserve result/stage/error/attempt/start/completion/update times and original Script/history; do not turn success into cancellation |
| Replay, key conflict, context/auth/revision rejection | No mutation | No timestamp bump, new receipt, artifact, provider request or effect on newer J2 |

A receipt-only write updates only payload._commandReplay through the persistence adapter. Preserve
all other payload keys, immutable input/context/digests and Job status/stage/result/error/attempt/
maxAttempts/identity/target/start/completion/createdAt/updatedAt. Never use updateJobStatus for it.
Future Script claim/retry/recovery/completion writers must merge/preserve the sidecar, not rebuild
the whole payload. Script generation replay compares its immutable accepted input/context projection;
calling Foundation.createJob's whole-payload comparison after receipt growth would falsely conflict.
No generic Foundation/Profile/Angle fix or adjacent runtime edit is authorized now.

Fresh old-J1 consent with active J2 still rejects under F2. A committed receipt may only produce its
old acknowledgement when reviewed consent eligibility permits it; it cannot approve/cancel again.
The storage protocol supports before/after context snapshots but does NOT choose consent headers,
body shape, operation namespace, exact acknowledgement or stale historical-replay policy. Ordinary
approval without any consent-target Job remains existing endpoint behavior, not a fabricated new
global receipt subsystem; a future broader replay contract needs its own carrier/scope review.

### 5. Architecture, privacy and retention

Domain/application own command identity, prerequisites, replay eligibility and result snapshots.
Local transaction ports can expose findCommandReceipt(operation,key), resolveGenerationCarrier and
appendCommandReceipt(carrier,receipt); names are proposals, not scaffolding. PostgreSQL adapter owns
JSONB parsing/querying/project/Job locks and path-only updates. HTTP owns generated DTO/schema mapping;
core ports import neither generated/Fastify/Drizzle/provider types nor raw database rows.

Persist a versioned domain result, not a reference to latest rows or HTTP correlation headers.
V1 mapping must preserve original IDs, content/context/provenance/revision/time and optional absence.
Build request/outcome snapshots from explicit semantic-field whitelists, never raw HTTP requests,
authorization/cookies/JWT, provider credentials, raw rows or diagnostic responses.
Exclude private payload/keys/ledger from Job/Script responses, provider input and diagnostic dumps.
User Script request/result snapshots are normal business replay data, not raw AI-provider responses
or failed-run telemetry. AI input/run snapshots and cancellation-observation fields are not receipt
storage. Seven-day AI metadata cleanup must leave this ledger and original history untouched.

Human choices on2026-10-22 select seven-day business-command request/result snapshots and option A:
remove expired snapshots while retaining minimal project/operation/key and processed/expiry
information with the project lifetime. Reject expired scoped-key reuse without re-execution,
including changed target/body; new keys are new commands subject to existing guards. Similar
content alone does not cause a replay hit. A network retry must retain its original key.
The first successful command/result commit is now the approved logical start, with no renewal on
replay; failed/rolled-back commands have no successful receipt and new keys have independent
deadlines. The2026-10-23 approval accepts DB recordedAt near the receipt write in a transaction
that must commit, even though it may precede actual commit. It also selects the existing Job-sidecar
carrier, versioned entry shape and startup/hourly atomic cleanup with physical deletion lag.
Concrete codec/SQL/scheduler implementation and DB proof remain pending. HTTP409/
IDEMPOTENCY_KEY_EXPIRED/retryable=false is approved policy, not activated wire/generated/runtime.
Frozen V1 replay remains unchanged until reviewed activation and acceptance revision. Preserve
Script content, accepted generation input/identity and Job/run history; AI late-metadata cleanup
does not implement this separate policy. No runtime deletion/count truncation is authorized.
While retained, duplicate replay stays read-only and creates no entry or public timestamp write.
This means an eligible unexpired receipt; an expired marker permits rejection only, not rebuilding
the removed result from the current Script or starting a replacement execution. AI-result digest/
tombstone/redelivery remains out of scope; this separate API-command marker is human-approved.

### 6. Failure reasoning and future acceptance — NOT_RUN

Before commit, any crash/fault rolls back both business changes and receipt; after commit, response
loss/restart returns the committed snapshot. A second same-key transaction waits for the project,
then sees the receipt; another target/body conflicts even if a different Job would hold its receipt.
Unknown/corrupt/duplicate envelopes or missing trusted generation association fail closed through
the existing safe internal-error boundary, without mutation or guessed fallback.

| Planned case | Required proof after exact G1/G2 authority |
|---|---|
| CS-RP-001 | Draft save, later edit and process restart; original request returns old saved values and leaves newer revision intact |
| CS-RP-002 | A -> F fork retains J0; receipt lookup neither requires latest Job nor Job.result.id == F; A/history unchanged |
| CS-RP-003 | Source-compatible unchanged/approved no-op returns same Script; only J0 sidecar changes, with all public times/revision/markers unchanged |
| CS-RP-004 | Consent J1 without any Script; one upstream/cancel/receipt transaction, no fake artifact/run/Job; fault rolls back all |
| CS-RP-005 | F2 fresh stale J1 versus active J2 rejection; eligible committed replay only returns old ack. Wire-dependent assertions wait CONTRACT |
| CS-RP-006 | Same-key concurrent requests serialize to one effect; cross-carrier different target/body conflicts; owned PostgreSQL barrier/pg_blocking_pids proof |
| CS-RP-007 | Existing owner, schema/header, current-context and replay-before-revision precedence; no early lifecycle return bypass |
| CS-RP-008 | Generation replay with its original key still works after receipts are added; persisted input/run inputDigest unchanged and no ledger reaches fake provider |
| CS-RP-009 | Faults before/between writes roll back; commit-before-ack/network/mapping loss followed by restart has one durable effect |
| CS-RP-010 | Unknown format, duplicated matches or bad carrier association fail safely without rewriting data or selecting latest/fake rows |
| CS-RP-011 | Receipt-only writes preserve all Job public fields/input; claim/retry/complete/cancel preserve ledger; provider completion after cancellation remains run-only |
| CS-RP-012 | Parsed request structural equality ignores key order but preserves scene order/text/types/optional absence; client ledger injection rejected; DTOs never leak it |
| CS-RP-013 | Confirm/new generation/fork/supersede and seven-day AI metadata cleanup retain saved outcomes; duplicate replay appends nothing |

The original31 groups and13 proposed cases remain historical acceptance/proposals. Their saved-
snapshot expectations require an applicable unexpired receipt after a reviewed successor activation;
they do not approve indefinite snapshot retention or rewrite frozen V1. Additional option-A cases
below are planned only; exact expiry/error/clock expectations wait the remaining decisions.
All cases PLANNED / NOT_WRITTEN / NOT_RUN. Static schema/source/fixture reasoning is design evidence,
not DB durability/concurrency or feature baseline proof. The carrier/shape above is ready for human
design review, not human-approved implementation. After approval, bind only the applicable frozen
or explicitly approved unchanged-V1 slice, obtain exact G1 to author tests/baseline, then exact G2.
Real DB proof is an acceptance obligation after implementation, not a circular prerequisite to
permission to write tests. Other lifecycle/clock/error/cleanup/consent-wire/D6 questions remain item2.

### 7. Expired commands — approved option A and planned acceptance

Human authority: "tôi chọn A" after explicit explanation of minimal command identity and new keys.
Keep a small expired-command marker with the project lifetime, not full request/result snapshots.
Project deletion/cascade functionality is not introduced. Seven-day command snapshots and the
separate seven-day late-AI metadata policy have independent scope and no inherited clock.

Proposed persistence mapping: the same project-scoped lookup recognizes both receipt and marker;
no target/carrier suffix may bypass the old key. A future cleanup atomically replaces the snapshot
with a validated marker under the existing project-before-Job lock discipline, never delete-then-
insert in separate commits. Preserve payload.input, Job/run/artifact history and public timestamps.
All Script writers must preserve either representation. This codec/cleanup mapping is a proposal,
not approved source/DB behavior. No cleanup cadence, response code or timestamp field is selected.

| Case-ID — PLANNED, NOT_WRITTEN, NOT_RUN | Required future proof |
|---|---|
| CS-EX-001 | An eligible unexpired same-key command returns its saved snapshot, with no duplicate effect or write |
| CS-EX-002 | Expired snapshot removal leaves only the minimal scoped marker, never request/scenes/result snapshots inside that marker; Script/input/history remain |
| CS-EX-003 | After compaction and restart, expired-key reuse rejects with no Script/version/Job/run/provider effect; exact error waits CONTRACT |
| CS-EX-004 | Changed target/body with the expired scoped key cannot bypass rejection, including another receipt carrier |
| CS-EX-005 | A genuinely new key with similar content is considered fresh, obeys prerequisites/revision/lifecycle/active-job rules and unchanged-save semantics |
| CS-EX-006 | Cleanup/replay races preserve one identity across atomic compaction; failures/repeated cleanup neither lose the key nor bump public history |
| CS-EX-007 | Retained markers survive subsequent Script writers and separate AI metadata cleanup; wrong-owner/corrupt marker cannot become fresh execution |
| CS-EX-008 | Expiry-boundary/clock/renewal cases and delayed cleanup obey the later approved policy; missing mapping remains UNAVAILABLE, not an invented test oracle |

HTTP maps the eventual expired-command outcome only after its exact status/code/retryable/body
is approved. FE handoff: preserve the key for a transport retry; only intentional new commands
use new keys, never automatically issue a new key to evade expiry rejection. No FE edit here.

### 8. Fixed logical deadline and proposed expired-command response

Human authority: "có, tiếp tục" approves seven days from the first successful command/result
recording, without renewal when the same command is sent again. Original commit defines the
logical deadline; restart, HTTP delivery/failure, replay and cleanup cannot move it. No-op commands
that validly commit a new receipt have that receipt's own original deadline, without changing
public Script/Job timestamps. Expiry eligibility is logical, not delayed until a cleanup job runs.
Exact stored clock/field/precision and relation to physical commit remain unresolved; a timestamp
written inside a transaction must not be presented as a proven commit instant.

CS-EX-008 now has approved logical variants: original successful commit, response lost after commit,
replay/restart without extension, rolled-back first attempt and independent new key. Physical-clock
and exact boundary/error assertions wait the remaining mapping. The eight CS-EX groups remain
PLANNED/NOT_WRITTEN/NOT_RUN; no new executable test, baseline or G1/G2 authority.

Proposed response after existing owner/request/current-context precedence: HTTP409,
IDEMPOTENCY_KEY_EXPIRED, retryable=false, existing Error fields only. No private marker/key/result
leaks and no automatic new key, replacement Job or provider call. Alternative409
IDEMPOTENCY_CONFLICT reuses a code but merges expired-history and changed-request meanings;
either needs reviewed contract activation. This preferred code/status/retryability is a proposal
for human review, not an amendment to frozen wire/generated types or implementation authority.

<a id="replay-storage-cleanup-packet-v1"></a>

### 9. Approved expired-command response and proposed storage/cleanup packet

The latest human "đồng ý, tiếp theo là gì" selects409 IDEMPOTENCY_KEY_EXPIRED/retryable=false
in the existing Error envelope after the existing owner/request/current-context precedence.
The previous section8 response/alternative is historical: the existing-code alternative is not
selected for an expired key. No private key/marker/request/result/provider diagnostic is exposed;
no automatic new key, replacement execution or public error on a CANCELLED Job is introduced.
Literal safe message wording is not frozen by this choice. V1/wire activation and G1/G2 remain open.

The following packet, prepared2026-10-23, is PROPOSED_NOT_HUMAN_APPROVED as a whole. It combines
the remaining carrier, codec, clock mapping and cleanup tradeoffs for one human design review.

| Proposed part | Concrete mapping and limits |
|---|---|
| Existing carrier | CONTROL_SCRIPT jobs.payload._commandReplay, separate from immutable payload.input. Save resolves original Script.jobId; consent resolves exact J1. No new table/column/index/migration or fake Job/Script. |
| Versioned codec | Proposed command-replay-v1 envelope with explicit replayable versus expired entries. Replayable holds operation/key, original target, normalized request, accepted context, versioned result and private recordedAt/expiresAt. Expired holds only operation/key/state and original processed/expiry information; project is the verified carrier scope. Exact field names/codec await approval. |
| Lookup | One project/operation/key namespace across all retained Script Jobs and both entry states. Different target/body cannot escape an expired key. Unknown/malformed/duplicate entries fail closed; a missing outcome is not implicitly a valid expired marker. |
| DB clock mapping | Propose capturing PostgreSQL time near the final receipt write within the transaction; recordedAt/expiresAt are durable only if it commits. UTC values, elapsed seven days and trusted current DB time under the project lock. Replay/restart/compaction preserve originals. This timestamp can precede actual commit, so the mapping refines the logical anchor and requires review; no exact physical commit timestamp is claimed. |
| Logical expiry | An eligible unexpired receipt returns its original saved snapshot. At logical expiry, an expired marker or an un-compacted expired receipt gives the approved409/code/false without any command/replay-error write. Cleanup delay never grants extra replay eligibility. |
| Maintenance | Propose an initial sweep when BE starts plus hourly sweeps while running, in bounded batches. Reuse the neutral IntervalScheduler through app lifecycle/composition; retain the existing250ms generation-dispatch behavior. No new business Job/state/queue/provider request, cron service, DB trigger or dependency. |
| Atomic compaction | Maintenance locks project then Job, rereads codec/deadline, atomically replaces only the expired snapshot entry with its marker on the same transaction/connection. Preserve accepted input/digest, Script/Job/run history and every public Job timestamp. Never delete then insert in separate commits or use generic updateJobStatus. |
| Lifecycle/failure | Stop scheduling and drain in-flight maintenance before closing the DB. Multiple processes serialize through project locks; repeated cleanup is idempotent. Rollback preserves the whole receipt, never a recognition gap. Failure reports safe diagnostics and does not re-execute commands or weaken expiry. GET/replay/error handling does not perform cleanup writes. |
| Physical deletion lag | Snapshot removal waits for a successful sweep. Offline BE, DB failure, batching/backlog or long lock waits can delay removal past seven days. Startup sweep resumes work; no strict physical seven-day maximum or guaranteed one-hour SLA is claimed. This tradeoff requires human acceptance. |
| Marker growth | Minimal markers outlive snapshots with the project lifetime; no count truncation or silent eviction. JSONB still grows with distinct commands. Project deletion/cascade is a separate unimplemented feature, not part of this packet. |

Source observations, not runtime proof: IntervalScheduler already accepts a callback/interval and
returns cancellation; startDispatcher currently ticks250ms and bootstrap supplies generation-worker
actors only. A maintenance lifecycle seam must be explicitly wired/tested in future G2; it does
not exist merely because the neutral scheduler can be reused. No new source path is approved here.

Future CS-EX acceptance variants: expired receipt rejected before physical sweep; startup/hourly
maintenance across downtime and backlog; atomic race/restart/rollback compaction; preserved public
timestamps/input/history/markers; stopped/drained scheduler; safe codec errors and no fake Jobs or
provider calls. Exact DB-clock/codec/cadence/deletion-lag assertions await approval of this packet.
Eight CS-EX groups remain PLANNED/NOT_WRITTEN/NOT_RUN; feature baseline NOT_RUN. Real PostgreSQL
proof is required after exact test/runtime authority, not a precondition to authoring tests.

### 10. Storage/clock/cleanup approved; consent transport remains a proposal

Human choice on2026-10-23: "Đồng ý" selects the complete storage/clock/cleanup packet in section9,
including the reviewed recording-time refinement and physical deletion lag. Its PROPOSED label is
now historical. Existing jobs.payload._commandReplay, original generation/consent Job association,
replayable/expired shape, private recordedAt/expiresAt from trusted DB time in a committed transaction,
fixed seven elapsed days, minimal markers/project lifetime and startup/hourly atomic maintenance
are approved design. Preserve project-before-Job locks, public timestamps/input/history and lifecycle
stop/drain; no fake Job/queue/provider call or changed generation-dispatch cadence. No source/test
authority, actual SQL/cleanup, schema change, full successor activation or G1/G2 is granted.

CS-EX maintenance/clock/lag cases can now be prepared against the selected design after exact G1.
Concrete serializers/batch tuning remain implementation details within that later authority, not
new business choices or claims that PostgreSQL/race/restart proof already exists. Original31 groups,
45-step history, six pins,13 replay and eight expiry groups remain retained and NOT_WRITTEN/NOT_RUN.

Source-grounded next direction — PROPOSED_NOT_HUMAN_APPROVED:

| Direction | Shape and tradeoff |
|---|---|
| Extend existing confirm APIs — recommended | Existing confirmProductProfile/confirmCreativeSetup/confirmCreativeAngle gain optional typed cancellation consent. A combined consent command carries a scoped Idempotency-Key and binds the path target plus exact warned Job/execution/context. One transaction approves and cancels; no new public operation. Existing no-consent confirmation is preserved where no affected active Script Job requires cancellation. |
| Dedicated atomic approve-and-cancel API | Clear separate operation but adds an endpoint/version/client integration surface; still requires the same ownership/precondition/receipt/transaction guarantees. |

Current OpenAPI declares no requestBody/Idempotency-Key on those three operations. Public Job id/
attempt and ControlScriptContext.contextDigest are candidate preconditions; exact names, queued-to-
running binding, conflict/error compatibility and historical committed-replay eligibility need
the next reviewed wire design. Neither direction/field is chosen here. Two cancel+confirm requests
cannot provide the already approved atomicity; do not propose them as an equivalent alternative.

### 11. Existing confirmation APIs selected; exact consent draft pending

Human choice on2026-10-23: "CHọn hướng mở rộng API duyệt" selects extending existing
confirmProductProfile, confirmCreativeSetup and confirmCreativeAngle operations. The section10
transport alternatives are historical; no dedicated new approve-and-cancel endpoint is selected.
This grants direction only, not body/header/error/race/replay approval, machine-source mutation,
runtime, full successor activation or G1/G2. Atomic approval/bound cancellation and F2 remain.

Proposed wire draft: optional closed body.controlScriptCancellationConsent containing jobId,
expectedAttempt and expectedContextDigest, plus the existing scoped Idempotency-Key convention
for a consent-bearing combined command. Public Job id/attempt and ControlScriptContext.contextDigest
are comparison preconditions, not internal run IDs, AI inputDigest or client context overrides.
Path target/owner/type and all authoritative inputs are resolved by BE. No-consent confirmation
must not silently cancel; preserve absent/empty-body behavior when no effective changed approval
requires cancellation. Exact body/header/compatibility/error/ack schema still needs review.

For a fresh command, lock project and reread context/active Jobs before matching the consent;
only a valid effective changed approval can cancel its bound Job and persist its receipt atomically.
Already committed replay is a separate branch; it must not cancel newer J2. Historical replay
eligibility remains open and must not be inferred merely from a matching key or terminal J1.

Next business choice: allow the same queued Job/context to progress to its first running execution
while the warning is open, or require refreshed consent on that transition. Recommendation: allow
this initial progression while rejecting different Job/context or a distinct retry execution.
Exact queued/attempt predicates remain unapproved; do not turn that recommendation into tests or
runtime. After the choice, bind exact request/response/replay semantics before activation/G1/G2.

### 12. Initial-start consent approved; consolidated wire packet for review

Human choice on2026-10-23: "tôi đồng ý với cách xử lý của bạn" approves initial queued-to-running
progression without another warning for the same Job/accepted input/context/first execution.
Different Job/current context or a distinct retry/replacement execution needs refreshed consent.
Reread under project lock and prove identity; a status/counter/delivery timestamp alone is not
proof of the first execution. Prior publication-first/history and provider-observation policies
remain unchanged. The section11 race recommendation is now selected, not an open business choice.

The [consolidated consent wire packet](../docs/product/control-script-contract.md#consent-wire-packet-v1)
is a separate PROPOSED_NOT_HUMAN_APPROVED package. It groups optional closed consent body
jobId/expectedAttempt/expectedContextDigest, scoped Idempotency-Key, preserved legacy/no-op behavior,
fresh project-locked guards and atomic approval/cancellation/receipt. It proposes existing200
ProductProfile/CreativeSetup/CreativeAngle DTOs, consent-required/stale409 codes and existing key
errors, without new acknowledgement fields or private-data leakage. Literal field/header/error/
response/replay choices are not approved by the initial-start policy approval.

Proposed replay eligibility returns a saved unexpired200 only while the stored post-effect
authoritative reference/lineage snapshot remains current. Same-context newer active J2 is never
mutated; changed post-effect context rejects consent-stale. This distinguishes old committed replay
from a fresh old-J1 consent. The trusted private reference snapshot preserves optional absence and
does not require complete ready Script context after upstream approval. That eligibility is still
a proposal, not a hidden resolution of earlier historical-replay questions.
Its proposed projection is operation-specific: Profile identity/version, Profile plus Setup, or
Profile/Setup/selected Angle lineage respectively. Existing current-validity checks remain; normal
downstream Angle selection/Script generation does not by itself invalidate an upstream ack.

Future consent variants include initial-start race, changed Job/context/retry, publication-first,
other terminal fresh consent, missing consent/key, key conflict/expiry, same-context J2 replay and
changed-post-context replay. All remain PLANNED/NOT_WRITTEN/NOT_RUN until exact accepted mapping/G1.
No original31 groups/45 steps/six pins/13 replay/eight expiry rows are rewritten; feature baseline
NOT_RUN. Physical worker/run admission/liveness/terminal/time/diagnostic mappings remain separate,
and this HTTP packet does not grant machine-source activation, G1/G2 or runtime authority.

### 13. Consent HTTP/replay design approved; remaining AI mapping frontier

Human choice on2026-10-23: "tôi đồng ý với các đề xuất của bạn", after the detailed packet
explanation, selects the consent body/key/error/existing200/per-operation post-effect replay design.
Section12's PROPOSED status is historical for those HTTP choices, not an open request to reapprove
field names or the same-context J2 rule. The list of unresolved AI-run questions in that explanation
did not contain selected answers and is not blanket approval of them.

Selected behavior: optional closed controlScriptCancellationConsent/jobId/expectedAttempt/
expectedContextDigest, scoped key on consent-bearing commands, exact body/key preserved on retry,
fresh atomic approval/eligible cancellation/receipt, existing200 DTOs and declared consent/key errors.
Relevant approved references must remain current for saved200 replay; same-context J2 is untouched,
normal downstream progress is allowed, changed relevant upstream authority rejects consent-stale.
Fresh other-terminal consent rejects stale; already committed replay remains a separate branch.
No new public acknowledgement/private-data leak, automatic replacement key/Job or generic cancel change.

Read-only source audit for remaining work: schema ai_runs has jobId, running/succeeded/failed states,
inputSnapshot/outputSnapshot/config/costMetadata JSONB, errorCode, createdAt/completedAt and nullable
latencyMs; jobs already has payload/attempt/start/end times. No dedicated ai_runs attempt column.
Foundation completeAiRun/failAiRun update by ID alone, so they cannot supply the new running-only,
exact-execution and stable-failed guarantees without an owned guarded adapter. This is not a claim
of a legacy bug, a grant to refactor old workflows or real DB proof.

Remaining groups: exact Job/attempt/run/input association; dispatch/pre-dispatch ambiguity and
positive observer-loss evidence; original deadline/closure/latency/NULL/private diagnostics and
late-AI metadata storage/cleanup; unconsented-stale terminal/run mapping. Command replay's approved
startup/hourly cleanup does not silently choose the separate AI metadata policy. No new columns,
durable result-redelivery/tombstone system, live provider or shared DB mutation is implied.

The existing D6 recommendation remains PROPOSED: stale completion without recorded valid consent
publishes no new artifact, never invents consent-CANCELLED, and may close its Job FAILED_FINAL/
SCRIPT_CONTEXT_STALE/retryable=false. Valid original-input output may finish the exact still-running
R1 succeeded while the business Job fails; failed R1 stays failed. IO/time/retention is unresolved,
with no unrestricted outputSnapshot grant. Do not turn this recommendation into an accepted oracle.

HTTP consent policy selection is not full successor activation or Test Contract/G1/G2 approval.
Original31 groups/45 steps/six pins/13 replay/eight expiry cases retained; executable feature tests
NOT_WRITTEN and baseline NOT_RUN. Prepare one remaining AI mapping packet rather than reasking
already selected HTTP/storage choices, then bind active acceptance before exact tests/runtime scope.

### 14. D6 option 1 approved — no new stale Script

Human choice on2026-10-23: "tôi chốt phương án 1". For eligible exact completion with valid
original-input output, stale current context and no valid consent cancellation, the business Job
ends FAILED_FINAL/SCRIPT_CONTEXT_STALE/retryable=false. Do not create new Script/scenes/version,
rewrite accepted input or retry that immutable stale Job; intentional new generation is allowed
after current prerequisites pass. This replaces the historical D6 PROPOSED terminal choice above.

The exact attributable still-running AI run may finish succeeded after original-input validation.
This applies to the eligible current execution, not only attempt1; stale callbacks from other
attempts may not rewrite the current Job/run. Invalid/failing observations follow the existing
failed-run/failure mapping, with joint-failure precedence/physical predicates still separate.
Already failed runs stay failed. Preserve consent-CANCELLED and existing publication-first
SUCCEEDED/artifact/history; do not allocate a hidden stale Script or overwrite other Jobs/artifacts.
Selecting a run status does not authorize raw output retention or pick IO/clock/metadata fields.

D6 business behavior is selected. Remaining packet must map exact Job/attempt/run/input binding,
dispatch/pre-dispatch ambiguity and positive observer-loss evidence, original deadline, local
closure/latency/NULL/usage/cost/private errors and separate late-AI metadata storage/cleanup. Keep
accepted DB/schema/migrations, direct await/no-result-tombstone, F1/F2/F3 and default/injected
provider validation boundaries. These technical choices are not silently approved by option1.

Prepare those mappings together, rather than reopening selected business or HTTP choices. Full
successor activation/independent review and exact G1 still precede tests/baseline, then G2 runtime.
Original31 groups/45 steps/six pins/13 replay/eight expiry rows retained; feature tests NOT_WRITTEN,
baseline NOT_RUN and real PostgreSQL/closure/privacy proof absent. No source/FE/AI implementation,
schema change, dependency, environment/Git mutation or actual cleanup is authorized by this choice.

### 15. AI-run interview policies approved — physical packet still required

Current selection2026-10-23: read [the consolidated semantic decisions](../docs/product/control-script-contract.md#ai-run-interview-approved)
and approvedAiRunInterviewPolicy before using older proposals. Human chooses pre-call distinct
runId bound to exact Job/attempt/input; sanitized metadata only for successful-unpublished output;
configurable120000ms future default; stale-first joint AI failures; keep/close an existing run failed
when proven unsent after consent cancellation, or when exact observation is positively lost even
if sent/unsent is unknown. No resend/lookup, terminal overwrite, hidden Script or inferred zero cost.

Time recording stays. Usage/token statistics, cost calculation and usage-quota features are not
current implementation/acceptance work; preserve schema and other capabilities. Detailed DB-clock/
completedAt/latency-NULL proposal is not explicitly approved by the scope choice. Existing adapters
still default30000ms; selected120000ms needs separately authorized BE configuration/AI integration.

Late-failed metadata cleanup is separately approved: first BE receipt/recording + seven days,
nonrenewing; startup/hourly maintenance may physically lag while offline/DB unavailable. Remove only
temporary metadata, preserve run/closure history. This does not select a carrier/allowlist/clock/
locking/drain protocol or seven-day lifetime for successful-unpublished metadata and all run records.

Next output is one exact physical mapping packet: existing-column private execution binding,
first-execution guards, commit/dispatch/deadline protocol and positive owner-loss evidence; diagnostic
codes/clock/NULL/IO allowlist/storage/cleanup and successful-unpublished metadata lifetime. Do not
reask selected policies or manufacture supervisor/distributed safety. Private data never enters
provider input; domain/application use ports, owned adapters do persistence and composition does DI.

Then independent review, explicit source activation/acceptance binding, G1 tests/baseline and exact
G2 runtime. Original31 groups/45 steps/six pins and all earlier packet bodies preserved; tests
NOT_WRITTEN, baseline NOT_RUN. No source/schema/migration/provider/dependency/Git or data mutation.

Planned assertions for the next activated acceptance revision (not executable tests):

| Design case | Required distinction |
|---|---|
| CS-AI-POL-01 | Same Job/input retry has another run; old outcome cannot complete the new attempt |
| CS-AI-POL-02 | Valid cancelled/stale unpublished output keeps allowed metadata, no raw generated content or hidden Script |
| CS-AI-POL-03 | Effective120s default/config is bound to original dispatch; queue/cancel/reconfigure cannot reset it |
| CS-AI-POL-04 | Proven stale plus actual AI failure gives final context-stale Job and actual run failure; CANCELLED/prior publication preserved |
| CS-AI-POL-05 | Proven-unsent cancelled run closes failed with no invocation; marker absence alone cannot select this branch |
| CS-AI-POL-06 | Proven exact lost observation closes failed even if send is unknown; restart/missing handle/free row lock alone cannot |
| CS-AI-POL-07 | Time remains in scope; no token/cost/quota implementation or invented zero figures required |
| CS-AI-POL-08 | Late-failed metadata expires without renewal; startup/hourly cleanup tolerates physical lag and preserves run/history |

<a id="ai-run-physical-packet-v1"></a>
### 16. AI-run physical mapping packet v1 revision2 — PROPOSED, admission policy selected

This is the concrete design requested by the human's2026-10-23 continuation. Earlier approved
business policies remain in force, with the later explicit PB-01 admission refinement below.
All other private shapes, clock/error choices and technical methods
below are engineer proposals, not human approval, runtime code, SQL proof, G1/G2 or a source-pin
rebase. PB-01 is selected; PB-02 still prevents full recovery implementation-readiness.

#### Intent, scope and approaches

Build the selected Control Script lifecycle on existing jobs/ai_runs JSONB and frozen IO, using
Clean Architecture/Ports & Adapters and injected fake/offline providers for future tests. Preserve
accepted input, approved Script/history, existing command-replay sidecar, all other capabilities,
schema/migrations and original acceptance evidence. No SDK call, DB operation or feature test is
executed by this packet. Token/usage/cost/quota implementation is not current acceptance work.

| Approach | Assessment and tradeoff |
|---|---|
| Per-run ai_runs.config execution envelope plus a small current-run Job pointer | Engineer recommendation: run-local audit survives retry; exact current execution can be compared under locks. Uses existing JSONB, adds no table/index. Needs strict private codecs and projection-only provider input. |
| Entire execution history embedded in jobs.payload | Existing storage but rewrites/grows the parent payload, competes with command receipts and complicates per-run cleanup. Not recommended for the full run history. |
| New execution/lease/result-delivery table or distributed queue | Outside fixed DB/direct-await authority; no fallback or automatic installation. |

These are proposal alternatives, not additional human choices already made. Source facts:
schema.ts:84/112 has jobs.attempt/payload and ai_runs.id/jobId/config/status/times but no run attempt
column; Foundation completeAiRun/failAiRun updates by run ID only; current dispatcher has an in-
process busy guard, not an owner-liveness protocol. Current provider factory supports explicit
timeoutMs; existing adapters still default30000ms, so the selected120000ms is not implemented.

#### Proposed private representation and immutable projection

Use a closed v1 envelope ai_runs.config._csExecution with these proposed fields:

| Field | Meaning / validation |
|---|---|
| v | Literal1; reject unsupported/malformed envelopes before lifecycle mutation |
| jobType, attempt | CONTROL_SCRIPT and exact positive persisted claim attempt, within jobs.maxAttempts |
| inputDigest, contextDigest | Distinct identities: frozen AI input digest versus approved public context tuple digest; never substitute one for the other |
| ownerInstanceId | Random boot-instance identity; correlation only, not evidence that an owner is alive/dead |
| phase | Private prepared/intent/invoked/closed audit phase; not a new Job/ai_runs DB status |
| timeoutMs | Positive effective value captured for this execution; default120000, no restart/config/cancel renewal |
| intentRecordedAt, invokedAtUtc, deadlineAtUtc | Optional distinct timestamps with explicit origin; absence never proves no send/lost observer; selected admission is the logical anchor; exact physical clock persistence remains proposed |
| observationClass, terminationReason | Closed internal classifications only; no raw output, prompt, SDK error string or secrets |

ai_runs.id/jobId/projectId remain the authoritative physical identifiers. Keep accepted
inputSnapshot intact and preserve existing provider/model/prompt provenance columns. In
jobs.payload._csExecutionHead propose only v/runId/attempt/inputDigest. It is the current-run pointer,
not another history ledger. It is written with claim/retry transitions; preserve payload.input,
existing context fields and _commandReplay. It never enters public DTOs or provider requests.

Input encoding matters: PostgreSQL JSONB need not return original object-key order, while frozen
AI provenance hashes JSON.stringify(input). Propose a version-bound Script-local input presentation
before Job acceptance: recursively order object keys by ECMAScript UTF-16 code-unit comparison
(a < b / a > b), preserve arrays/scalars/absence, then JSON parse/stringify consistently. Do not use
the shared canonicalJson helper for this job: its localeCompare has no fixed locale and is not a
cross-host encoding guarantee. Do not modify that legacy helper. Compute
the frozen SHA256(JSON.stringify(snapshot)) on that exact presentation. Reconstruct that same
presentation after JSONB reads, validate structurally against accepted payload.input, freeze/clone
and pass exactly that input to AI. Do not replace the frozen digest algorithm with a different
hash, hash the whole Job/config, rewrite historical inputs or trust a provider-supplied digest.
Prove JSONB-order round trips and restarts under different locales with Unicode/case/numeric
keys before adoption. No helper/legacy input change is authorized here.

Reserve config._csLateEvidence solely for the approved temporary late-failed metadata below.
Never spread config or jobs.payload into a provider. Descriptor/config snapshots contain safe
identifiers only, not API keys, arbitrary SDK options or environment values.

#### Locking, claims and first-execution proof

Every owned lifecycle/consent/publication transaction uses one connection and the same order:
project row -> type-qualified Job row -> exact ai_runs row; sort multiple Job/run IDs consistently.
Candidate discovery is advisory and does not grant a claim. No database transaction/row lock is
held across provider await. Domain/application work with local types/ports; persistence does SQL.

Claim atomically rereads current prerequisites, Job QUEUED/input/maxAttempts, increments attempt,
creates R1 running with its execution envelope and updates the exact Job head. Generate unique
runId before the call; no second run for the same committed claim. Propose the existing Angle
convention (postgresCreativeAngleRepository.ts:155-184): retry requeues without incrementing; the
next QUEUED->RUNNING claim alone increments the counter and creates the next run. Example: failed
attempt1 -> retry QUEUED/attempt1 -> claim RUNNING/attempt2/R2. Pin this precise logical retry
meaning in activated Script acceptance; do not increment twice or refactor the Angle code.

Proposed first-execution proof combines a protocol-v1 Job created by this module with initial
attempt0, its only successful claim to attempt1, the matching immutable input/head/run envelope
and serialized command history. A counter1, status transition or dispatch timestamp alone is not
proof. Generic/legacy callers may not claim or rewrite CONTROL_SCRIPT private heads. Unsupported
legacy/corrupt/duplicate associations fail closed; no repair/write from GET or replay.

Run-terminal and Job-publication predicates are separate:

- Run closure: exact project/job/type/run/attempt/head/input association, running status and
  attributable observation/proof. A terminal run never changes status/error/completedAt.
- Publication: additionally exact current Job RUNNING/attempt/head, current approved context,
  validated original-input result and no committed cancellation/other terminal result. Under the
  project lock create Script/scenes/version + Job SUCCEEDED/result + run success atomically.
- Consent-CANCELLED: close only an attributable still-running run; do not touch Job state/result/
  Error/cancellation times, Script/scenes or another run. Stale observed failures keep actual run
  failure while eligible noncancelled Job gets final SCRIPT_CONTEXT_STALE.
- Zero matching rows or rollback grants no permission to overwrite another execution or send again.
  Retrying a failed local persistence transaction with the same captured outcome is distinct from
  retrying the provider; it may only retry guarded writes and may not regenerate the result.

#### Provider invocation and the DB/network gap

One application-owned execution handle binds runId/attempt/input/descriptor/effective timeout to
one promise. Composition injects a BE-owned AI port/factory wrapping the existing stateless
capability/provider. Measure the injected provider.generate invocation through its settlement:
this includes SDK/network and provider-internal parsing/schema checks, not pure network latency.
Do not time the outer generateControlScript capability as if it excluded its validation. Capture
provider-port settlement before capability and independent BE validation; no unavailable transport
observer is presumed. The wrapper observes start/settlement without changing frozen AI IO or making
the vendor echo runId. Configure120s explicitly through existing timeoutMs; do not depend on the
current30s adapter default or introduce a DI framework/automatic SDK retry.

Proposed phases are prepare/commit run -> reread eligibility and record intent -> invoke once
outside the transaction -> observe -> validate -> guarded terminal/publication transaction.
Commit acknowledgement can be ambiguous. An intent row is not evidence of transmission, and
neither absent invokedAt nor a released project lock proves no call or observer death.

PB-01 — durable dispatch admission HUMAN_APPROVED2026-10-23:

Human reply: "Chọn mốc cấp quyền gửi như đề xuất", to the question that disclosed both
post-admission cancellation/send and the admission-to-call time included in120s.

| Variant | Definition | Tradeoff / compatibility |
|---|---|---|
| Strict actual-invocation boundary — historical alternative |120s starts at the one actual provider-port invocation; cancellation before invocation should suppress sending. An in-process monotonic timer is authoritative while the original handle lives; post-invocation metadata recording can be missing after crash. | Preserves the selected dispatch-based budget. DB approval/cancel and network invocation cannot be atomic; the exact cancellation gap and restart with missing deadline need further design. Do not claim this is solved. |
| Durable dispatch admission — selected business refinement | A short project/Job-locked transaction durably grants this exact caller one send authorization and fixes its original deadline. Cancellation before admission suppresses send; after admission the already authorized call may still start, but Job remains CANCELLED/no publication. SDK gets only remaining budget; never120 fresh seconds after a delayed commit. | Explicit refinement: includes the brief admission-to-call gap in120s, and may permit send after cancellation wins the later physical-call race. Now explicitly selected by the later human reply, superseding only these matching prior semantics. Still does not prove provider receipt or owner death, or activate physical code. |

The admission transaction must commit and bind the exact original execution/caller. A cancellation
that commits first cannot receive a send permit. If admission wins, later cancellation does not
revoke that original permit; it still fences publication and preserves Job cancellation history.
Check remaining original budget before invocation; expired/ambiguous authority cannot create a
fresh call/budget. Only the original live execution handle may consume its permit once; another
caller cannot adopt/reissue it, including after ambiguous commit acknowledgement or restart.
Exact timestamp capture may precede physical commit and stays a proposed clock mapping, not a
remote send/receipt or commit-time claim. Deadline expiry and early-result/late-persistence recovery
still need PB-02 proof; admission alone does not establish observer loss.

#### Positive observer-loss proof and honest recovery limits

Local evidence can be tied to the exact handle: cancellation won before admission and the
original caller cannot subsequently obtain/invoke a permit, or a terminally settled observation
with no continuing
SDK retry/observer. Ordinary classified provider rejection is a provider-outcome branch, not
automatic proof of remote failure/abort. A socket event before promise settlement is insufficient.

PB-02 — positive cross-restart loss proof is NOT supplied by the current source. A new boot UUID,
empty in-memory registry, restart log, available project/advisory lock or old DB session ending
cannot alone prove the old Node/provider observer stopped. A session lock can disappear on a DB
connection failure while application work remains alive. Do not invent a supervisor/heartbeat.

Propose an application port that accepts only typed evidence carrying exact owner/run/attempt and
its established terminal-observation reason, with the original adapter responsible for constructing
it. This is a type boundary, not a completed proof: current code has no trusted producer for an
unclean cross-process crash. Planned tests must exercise a live old owner while another instance
starts and loses/reconnects DB; they must not mock the proof itself to claim restart safety.

When positive proof exists, apply the already selected failed interruption closure immediately,
even with sent/unsent unknown; no wait/resend/lookup or parent revival. When proof is missing,
do not automatically close a live/newer run. Nor may an implementation advertise indefinite
running as its recovery solution. Full recovery remains blocked until exact supported ownership/
deadline reconciliation provides bounded honest closure. Recovery after an early result observed
before deadline but not committed must be accounted for too; expiry alone cannot erase it by fiat.

#### Proposed clocks, NULL and diagnostic mapping

| Value | Engineer proposal, pending packet approval |
|---|---|
| createdAt / terminal completedAt | PostgreSQL clock_timestamp() sampled near the actual write in the transaction that must commit. completedAt means BE recording of terminal closure, not remote provider completion; it may precede physical commit. |
| Provider latencyMs | Same-process monotonic elapsed time from provider.generate invocation to settlement; includes provider-internal parsing/validation. Round once to nonnegative integer within DB range. Exclude queue, claim/admission transactions, capability/BE validation after provider settlement and final persistence. Unknown/missing/pre-invocation measurement -> SQL NULL, never guessed120000. |
| Original deadline | Effective timeout bound to the selected durable admission. Proposed DB timestamp near permit write +120s (or configured value), remaining budget passed to the original call; capture/precision and pre-commit time tradeoff need packet approval. No createdAt/cancel/recovery/fresh-budget fallback or cross-process monotonic subtraction. |
| DB-clock rollback/jump / precision | UTC millisecond serialization and trusted source checks; fail closed for automatic expiry when the time basis is not reliable. Do not infer relative time from timestamps of different origins. Exact restart deadline reconciliation is part of PB-02. |
| usage / token / cost / quota | No collection/statistics/calculation/quota implementation required; existing schema/other capabilities unchanged, unknown is not0. |

Candidate private ai_runs.errorCode mapping: REQUEST_NOT_DISPATCHED for proven unsent cancellation;
WORKER_INTERRUPTED for confirmed observation loss; existing AI_PROVIDER_ERROR for observed transient
provider/timeout failures with a closed private reason TIMEOUT versus PROVIDER_FAILURE. Existing
AI_SCHEMA_INVALID / AI_PROVENANCE_MISMATCH / AI_SCRIPT_OUTPUT_INVALID keep validation meaning.
These exact private codes are PROPOSED, not new public Job errors. ai_runs has no retryable column;
do not invent one or copy a private run error into a CANCELLED Job. Valid run success clears its
own error only as part of its first running->succeeded transaction, never a terminal rewrite.

#### Output and late metadata storage/cleanup proposal

Published ordinary success retains its existing frozen artifact/provenance obligations. A valid
cancelled/stale unpublished result creates no Script/scenes/version and leaves outputSnapshot
absent/SQL NULL: discard generated content after validation. Propose retaining only existing run
history/provenance plus the execution association, with no extra successful-unpublished diagnostic
payload. This avoids a second raw/temporary output store; its lifecycle-retention mapping is still
a proposal, not approval of a new indefinite late-evidence exception.

For the narrowly approved late evidence of an already failed consent-cancelled run, propose one
bounded config._csLateEvidence object per run: v1, firstRecordedAtUtc, expiresAtUtc, outcomeClass
(VALID/INVALID/PROVIDER_FAILURE/TIMEOUT) and an optional code from the reviewed private allowlist.
No output/prompt/snippet/provider error text/request ID/output digest/token/cost/secrets, no append-
only event array, public fields, callback or new delivery path. Record only naturally observable
original-handle evidence; do not query a provider to collect it. Terminal fields/history stay fixed.

The first successful metadata write captures DB clock near final write, expiry = that original
instant +168 elapsed hours, stored UTC with consistent precision. This is a proposed physical
refinement of receipt+recording, not a proven commit timestamp; rolled-back writes leave no receipt.
An existing entry preserves its first time/expiry on repeated internal handling. At/after expiry,
drop evidence rather than renew it. While an original handle still exists it remembers this expiry;
after cleanup/restart there is no durable tombstone/digest or callback that reconstructs delivery.
Do not require permanent duplicate recognition outside the actual direct-await execution path.

Maintenance is BE-owned, injected through the existing neutral scheduler, separate from250ms
generation dispatch. Proposed tuning:100 candidates/batch, up to10 batches/tick, busy guard;
startup sweep and hourly tick, bounded backlog/physical deletion lag accepted. Candidate discovery
does not mutate/lock history. For each project batch, use one transaction with project->Job->run
lock order; reread type/codec/expiry using trusted DB time and remove only _csLateEvidence from the
current config. Preserve _csExecution, input/output/provenance, ai_runs.status/error/createdAt/
completedAt/latency and all jobs fields including updatedAt. Cleanup neither requires the run to
be the current Job head nor changes a newer execution. Do not delete whole ai_runs/Job rows.

No cleanup writes from GET/replay/rejected HTTP. On DB failure keep the entry for the next sweep;
never erase it from an unauthoritative cache. Malformed metadata is an internal anomaly, not a
reason to delete the whole config. Shutdown stops maintenance scheduling, drains its current
transaction and original execution actors, then closes the one owned pool. No hidden worker Job,
new queue, migration/index/dependency or live provider is needed for this proposal.

#### Layer/port mapping and planned proof

| Responsibility | Placement / boundary |
|---|---|
| Execution identity and publication decision | Pure domain types/policies; no Fastify/Drizzle/SDK/generated DTO imports |
| Orchestrate claim, observer, validation, completion | Application use-case with local repository/AI/observation/clock/maintenance ports |
| Lock/CAS/versioned JSONB/DB clock | Owned outbound PostgreSQL adapter; do not reuse unguarded Foundation terminal helpers |
| Frozen capability mapping / one provider invocation | Outbound AI adapter; explicit injected provider/factory/descriptor; no business DB writes from ai/ |
| Factories/runtime configuration/schedulers | app/composition and bootstrap under later exact G2; imports have no startup side effects |
| Public response | Inbound DTO mapping exposes only approved public fields, never private envelopes |

| Case | Given / trigger | Required result / future proof |
|---|---|---|
| CS-PM-001 | Same Job/input retry to another attempt | Distinct run/head; old completion cannot mutate new attempt; API + owned PostgreSQL |
| CS-PM-002 | JSONB reorder plus cross-locale restart and Unicode/case/numeric keys | Version-bound locale-independent presentation/frozen digest match; arrays/values/absence significant |
| CS-PM-003 | Concurrent claims / malformed or duplicate run association | One committed claim/run/head; no second call or silent repair; real lock barrier |
| CS-PM-004 | Consent initial QUEUED->first RUNNING versus retry | Only proven same first execution remains covered; another attempt needs consent |
| CS-PM-005 | Valid completion versus approval/cancellation in both orders | Atomic publication-first history or cancellation-first no Script; run closure separate |
| CS-PM-006 | Stale context plus timeout/invalid output, no consent | Job final context-stale, actual run failure, no artifact; existing terminal/CANCELLED untouched |
| CS-PM-007 | Cancellation before versus after committed admission / absent marker | Pre-admission suppresses call; post-admission original permit may call with remaining budget, no publication; marker absence grants nothing |
| CS-PM-008 | Intent commit acknowledgement lost; crash before/after invoke | Never resend; PB-01/PB-02 branches explicitly bound; no false sent/unsent/owner conclusion |
| CS-PM-009 | Live old observer and restarted second instance; DB disconnect | Do not close live/newer run from lock absence or registry miss; real process/barrier proof needed |
| CS-PM-010 | Result at deadline; result before deadline with delayed validation/commit | Selected PB-01 admission boundary; no inferred rule from callback ordering; PB-02 early-observation/deadline reconciliation pending |
| CS-PM-011 | Completed run then repeated/stale outcome | Terminal status/error/time stable; only allowed late metadata can change |
| CS-PM-012 | Queue/cancel/config change/restart | No reset; latency excludes queue/DB validation, NULL when unknown; no fabricated provider time |
| CS-PM-013 | Valid cancelled/stale unpublished output | outputSnapshot absent, no raw diagnostic retention/Script; normal published path unchanged |
| CS-PM-014 | Late metadata first write/rollback/duplicate/expiry | Fixed first successful record+168h, no renewal; no raw IO/digest/token/cost leak |
| CS-PM-015 | Cleanup race with receipt write/new run and backlog/DB error | Only expired temporary object removed; exact original history and current head preserved |
| CS-PM-016 | Scheduler start/overlap/stop and pool close | Startup/hourly bounded pass, no generation cadence change, drain before pool close |

All cases are PLANNED/NOT_WRITTEN; baseline NOT_RUN. Real API/unit/isolated PostgreSQL fault/race
and privacy proof is required after explicit G1; unsupported imports/Docker/setup are UNAVAILABLE,
not behavioral RED. Pin the original31 groups/45 steps/six source pins without rewriting them.

#### Review and next decision

PB-01 admission/cancellation/timeout refinement is now selected. PB-02 is an engineering proof
gap, not permission to ask the human to invent a lock algorithm. Resolve it against real supported
owner/process lifecycle and independent review; expose any necessary semantic/architecture change
as a separate proposed decision, not implicit authority. Clocks/private codecs/errors/retention
mapping remain this packet's proposals until reviewed and approved. Do not treat presentation,
documentation checks or reviewer approval as activation/G1/G2 or a full recovery-safety proof.

Primary technical references (paraphrased, not copied):
[PostgreSQL18 clocks](https://www.postgresql.org/docs/18/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT)
distinguish transaction time from clock_timestamp; [PostgreSQL18 locking](https://www.postgresql.org/docs/18/explicit-locking.html#ADVISORY-LOCKS)
describes session/transaction lock lifetime, not Node observer death; [Node22.17.1 performance](https://nodejs.org/download/release/v22.17.1/docs/api/perf_hooks.html#performancenow)
defines performance.now relative to process start. The application-liveness conclusions and private
mapping above are engineering inference/proposal, not guarantees asserted by those documents.

<a id="ai-db-failure-policy-approved"></a>
### 17. Observed DB failure — human-approved abandonment, not general restart proof

Read [the selected policy](../docs/product/control-script-contract.md#ai-db-failure-abandonment-approved)
and approvedAiRunDatabaseFailurePolicy after the historical physical packet. The human accepts
discarding a result after the original execution directly observes its required persistence
failure. Do not later promote abandoned/failed R1 because DB or provider recovers. This is a
local execution failure, not an assertion that the worker/provider died. Exact other-run/attempt
and terminal/history guards still apply.

No failure write is possible during DB outage. On reconnect reconcile ambiguous commit first:
already committed success/artifact remains success, without rewriting history; otherwise eligible
exact running R1 closes failed. If run creation never committed, do not invent a historical failed
run. Preserve parent CANCELLED fields/times; unrelated pool errors cannot fail all work. No resend.

New planned assertions (NOT_WRITTEN):

| Case | Given / when | Required distinction |
|---|---|---|
| CS-DBF-001 | Required local persistence fault, later valid AI outcome | Abandoned execution cannot publish/revive; failed may be persisted only after reconnect |
| CS-DBF-002 | Success transaction committed, acknowledgement lost | Authoritative reread preserves exact succeeded run/Job/artifact; no false failed rewrite |
| CS-DBF-003 | Older fault versus changed current attempt/head or terminal run | No overwrite of newer run/history; no all-running failure from a pool event |
| CS-DBF-004 | No committed run creation or unknown restart-only running row | No synthetic failed run or invented observed fault; restart policy remains separate |

Next genuine policy: noncancelled Job state/error/retry allowance after this fault. Do not infer
FAILED_RETRYABLE/FAILED_FINAL/public code or blanket cross-restart recovery from this selection.
The previous16-case packet/hash/review stays historical and unchanged as a body; the current
policy delta has no transferred independent approval. Keep original cases/steps/pins/frontmatter.
No tests/runtime/schema/wire/clock/code activation or G1/G2 is granted by this business choice.

Proposed noncancelled Job handling for human review (not selected): after authoritative commit
reconciliation and confirmed current prerequisites/exact association, use FAILED_RETRYABLE with
existing INTERNAL_ERROR/retryable=true while the existing attempt budget remains; user explicitly
retries the same Job, next claim creates a new run. No auto resend. Exhausted budget -> FAILED_FINAL.
Alternative: always FAILED_FINAL/INTERNAL_ERROR/retryable=false after this fault, with no retry of
the existing Job. Already terminal/CANCELLED and proven context-stale use existing policies.
Unknown context is not stale. GET Job still returns its normal DTO; the stored Job error is not
an automatic HTTP500 response. No new public field/code or token/quota feature is proposed.

<a id="db-failure-manual-retry-approved"></a>
### 18. Noncancelled Job after DB fault — option A selected

Human2026-10-23 selects A. After authoritative commit reconciliation, current prerequisites and
exact association, noncancelled/nonterminal Job may be FAILED_RETRYABLE while its existing attempt
budget remains; exhausted -> FAILED_FINAL. Preserve failed R1. Explicit user retry requeues the
same Job/input without increment, next claim increments once and creates R2. No automatic call,
new Job or cached-result promotion; preserve CANCELLED/committed success/proven-stale policy.
Exact public/private error/clock mapping is not explicitly selected by this business choice.

Planned acceptance additions (NOT_WRITTEN): CS-DBR-001 manual retry/requeue/next claim and distinct
R2 with fixed failed R1; CS-DBR-002 exhausted budget/CANCELLED/stale/committed-success precedence;
CS-DBR-003 retry request replay does not duplicate a claim/run or grant another AI request.

Next genuine business proposal, not selected: after a new BE runtime obtains exclusive Control
Script worker authority, deliberately abandon its predecessor's exact unfinished executions,
preserving committed success but accepting loss of a result only held in old memory. Close old
run failed; noncancelled Job follows the selected manual-retry policy, CANCELLED stays cancelled.
No provider lookup/resend/new run without an explicit user command. This is intentional revocation
of old publication authority, not a claim that the old process/provider physically died. Merely
starting another HTTP instance or seeing a pool error is insufficient to obtain that authority.

Engineer feasibility direction for later review: a single active CS dispatcher per DB may use
an exclusive session-level PostgreSQL advisory lock with one reserved client from the existing
pool. It would grant worker authority only, not prove observer death. The actual protocol must
bind worker writes to the owned session/epoch and prevent reconnecting old callbacks from using
an ordinary pool connection to publish after takeover. Keep provider await outside row-lock
transactions. No lease table/framework/distributed queue or current implementation is selected.
Exclusive ownership, reconnect/commit ambiguity, API cancellation and stale-writer tests must
prove this protocol before claiming PB-02 resolved; do not equate a free lock with dead Node.

Original full BE body/physical packet/review stays historical and unchanged as a prefix. No
runtime/test/schema/wire/dependency/environment/Git authority or G1/G2 follows from option A.

<a id="restart-abandonment-approved"></a>
### 19. Restart abandonment — human-selected, authority mechanism still proposed

Human2026-10-23 accepts the disclosed restart policy: after exclusive recovery authority, close
exact unfinished predecessor run failed and discard uncommitted old results, even those observed
before deadline. Preserve committed success/terminal history/newer attempts and parent CANCELLED.
Eligible current noncancelled Job uses selected explicit manual retry within budget; proven stale
context uses final context-stale. No automatic provider lookup/resend/new run. This deliberately
supersedes physical-death-proof requirements for this path, not the need for exact exclusive
terminal authority and stale-writer fencing. The section18 restart proposal is now historical.

The following v2 mechanism is engineering-owned proposal, not selected implementation. It avoids
the global session-leader option; no worker-wide leadership or connection/DB redesign follows
from the human policy. It must receive scoped review and real PostgreSQL/race proof after G1.

<a id="restart-ownership-packet-v2"></a>
### 20. Restart recovery by transactional execution revocation — PROPOSED v2

Human has selected intentional abandonment of predecessor runs after exclusive recovery authority,
including loss of uncommitted old results. This changes PB-02 from proving physical observer death
to proving serialized authority to close this exact execution and fence old writers. The following
mechanism is an engineer proposal, not runtime/SQL proof or automatic activation/G1/G2.

#### Alternatives and recommendation

| Mechanism | Tradeoff |
|---|---|
| Per-execution transactional revocation — recommended | Existing project->Job->run locks and running/attempt/head predicates choose which terminal outcome commits first. Recovery deliberately closes old run; no global worker-leader table, long session or physical-death inference. Compatible with the existing one-pool/short-transaction design. |
| Global session advisory-lock worker leader | Can grant one dispatcher a role, but requires a reserved session and every worker write bound to it. Transaction-mode poolers do not preserve session semantics, and a lost session does not prove Node died. More machinery than needed for intentionally abandoning an exact run. Not selected; no second/direct pool or connection-mode change inferred. |

Exclusive authority here is scoped to the exact execution's recovery/terminal decision under the
database locks. It is not a claim that only one Node process exists or a distributed-worker rollout.
All participating Control Script lifecycle writers must use the same owned guarded adapter and
lock order. Foundation ID-only helpers or an older unsafe Script binary are not supported writers.
Current repo has no Script runtime, so the initial implementation can enforce this consistently.

#### Admission of a recovery inventory

Create one bootId in composition, inject it through the CS application ports and record it in each
new execution's existing private envelope. It is correlation, not liveness evidence. Keep the
selected send-admission deadline/permission unchanged; recovery never consumes/resends a permit.

Only after successful canonical HTTP startup may the new CS lifecycle capture its recovery
inventory, before its own dispatcher starts claiming. Do not add CS to the legacy blanket
recoverInterruptedJobs loop that currently runs before app.listen. Leave Profile/Angle behavior
unchanged; use a CS-owned bootstrap seam/actor with the existing scheduler, same250ms cadence.
Startup/listen failure obtains no CS recovery authority and cannot abandon another instance's run.

Capture immutable candidate tuples (projectId/jobId/runId/attempt/oldBootId) for versioned
CONTROL_SCRIPT runs visible in a single read-only repeatable-read snapshot. Exclude current boot
and nonrunning/unsupported rows. This inventory, not createdAt or an inferred commit timestamp,
defines the finite old-execution set. Page within that snapshot if necessary; no provider call,
row-lock await or business write while enumerating. Respect DB statement/transaction time bounds;
on snapshot failure perform no partial takeover and do not start the CS dispatcher.

Never rescan fresh RUNNING rows into the same boot inventory after recovery has begun. A user
retry/R2 or later Job created after capture must not become an old-run candidate because another
process happens to claim it. A later retry of a failed recovery transaction uses the same tuple;
inventory is not a tombstone/result ledger and is not used to collect provider outcomes.

#### Exact recovery transaction / stale-writer fence

For each candidate, begin one transaction on one client and lock project -> type-qualified Job ->
exact ai_runs row. Freshly verify project/type/job/run linkage, accepted input/context association,
private protocol version, attempt, old owner and current execution head. Discovery grants no write.

| Fresh state | Recovery action |
|---|---|
| Run or matching Job already has committed success/artifact | Preserve it; no failure rewrite, duplicate version, republish or snapshot deletion |
| Run already failed | Preserve terminal error/completedAt/history; no failed-to-success or renewed metadata |
| Candidate Job J1's own head/attempt/identity changed, malformed/unknown protocol or missing committed run | Skip/record a private anomaly as appropriate; never infer/create an old failed run or close J1's newer execution |
| Exact old run running, Job CANCELLED | Mark only this run failed with proposed private interruption/abandonment diagnostic; keep every Job field/time/result/Error unchanged |
| Exact old run running, Job RUNNING and context proven current | Atomically run failed + Job FAILED_RETRYABLE while existing budget remains, otherwise FAILED_FINAL; explicit user retry only |
| Exact old run running, Job RUNNING and authoritative context proven stale | Atomically run failed + Job FAILED_FINAL/SCRIPT_CONTEXT_STALE/retryable=false; no inferred consent cancellation |
| Context cannot be authoritatively resolved due storage failure | Roll back; do not label context stale or show a committed failure; retry the same bounded recovery operation when DB is available |

A different current project Job J2/R2 or changed project context alone does not block run-only
closure of cancelled J1/R1 when J1's own execution association still matches. Lock/recheck J1 and
R1, close only R1, and leave J2/R2 and every J1 cancellation field/time unchanged. Current head
in these guards means the candidate Job's head, not the latest Job in the whole project.

Exact public/private diagnostics, clock/NULL serialization and error message are proposal mappings
from the earlier physical packet, not newly approved literals. Recovery's failure means BE abandons
that execution; it does not assert provider failure, remote abort, zero cost or provider completion.
This deliberately supersedes the earlier physical-death-proof requirement for this scoped path.

Commit is the point where recovery's exclusive terminal decision becomes durable. An in-memory
recovery flag or rolled-back transaction cannot authorize public failure or user retry. A lost
commit acknowledgement requires authoritative reread before any subsequent mutation. Preserve an
already committed success/failure; never replay network IO. Recovery must finish its admitted old
inventory (or fail startup/CS readiness explicitly) before this boot starts its own CS claims.

All original completion writers also lock project/Job/run and require exact current association,
running run and applicable Job publication state before mutation. They cannot use a cached Job,
ID-only completeAiRun helper, unconditional upsert, fresh run or generic pool shortcut to bypass
the predicate. Run closure and Script publication remain separate so consent-CANCELLED outcomes
are observed safely until intentional recovery actually wins.

Two real serial orders follow:

- Original success transaction commits first -> recovery rereads terminal success and preserves it.
- Recovery commits first -> old completion rereads failed/current-head mismatch and cannot change
  run status/error/time, publish Script or overwrite a newer attempt. Provider output held only in
  old memory is discarded even if received within120s, as explicitly accepted by the human.

An old process may remain alive and later claim new eligible work under the normal project claim
guards; that is a new execution, not permission to revive the abandoned one. The finite inventory
prevents the recovering boot from repeatedly killing such new work. No global process lease or
physical-death assertion is needed. The one-active-Job-per-project invariant still comes from the
same project-locked acceptance/claim protocol, not the number of Node processes.

#### Existing direct DB-fault policy, metadata and shutdown

When the original execution itself observes required DB failure, set its local abandoned flag
immediately and reject further publication from that handle. Once DB returns, reconcile unknown
commit first and apply eligible guarded failure. If the process dies with no persisted flag, a
later boot inventory and the selected intentional-abandonment policy cover that old running run.
There is no durable raw-result journal, callback/lookup/resend or attempt to reconstruct lost IO.

Old callbacks may use only the narrowly approved metadata-only audit path for eligible late failed
evidence; that path cannot alter lifecycle/head/publication fields or reset its seven-day expiry.
Cleanup remains a separate startup/hourly bounded metadata maintenance operation. No extra
retention/deletion of ordinary run history, approved input, old Script or command markers is implied.

CS shutdown stops scheduling/new claims, drains current execution/recovery/cleanup transactions,
then closes the existing pool through the canonical lifecycle. No row transaction spans provider
await. Use local pure execution/decision types and application ports; lock/CAS/JSONB stays in the
owned PostgreSQL adapter, SDK mapping stays outbound, composition injects bootId/clock/provider.

#### Source/compatibility and required proof

Verified source seams: DatabaseContext already exposes Pool/db/check/close; installed Drizzle
NodePgClient supports PoolClient; dispatcher schedules/drains actors at250ms; current bootstrap
does legacy recovery before listen and therefore needs a CS-specific post-listen admission seam.
This proposal does not modify any of those files or legacy behavior. No schema/index/migration,
dependency, environment or shared-Neon/live-provider change is authorized. Test only suite-owned
PostgreSQL with fake controlled processes after G1; never start the loaded shared-dev backend.

| Case | Required future proof (PLANNED/NOT_WRITTEN) |
|---|---|
| CS-OWN-001 | HTTP bind/startup failure does not acquire recovery authority or mutate old work |
| CS-OWN-002 | Stable inventory excludes later R2/new Jobs; cancelled J1/R1 can close after J2/R2 becomes active |
| CS-OWN-003 | Real original completion first preserves one committed artifact/run/Job success |
| CS-OWN-004 | Recovery first fences a still-live old process; no stale completion or failed-to-success |
| CS-OWN-005 | Result observed before deadline but only in old memory is intentionally lost after takeover |
| CS-OWN-006 | Cancelled J1 plus active J2: only R1 closes, J1 cancellation/J2/R2 untouched; current/budget/stale branches correct |
| CS-OWN-007 | DB disconnect/commit-ack loss reconciles committed truth; no false failure or second AI call |
| CS-OWN-008 | Skip only changed candidate-Job head/attempt/identity; protect J2 without stranding matching cancelled-J1 R1; rollback/replay safe |
| CS-OWN-009 | Unsupported codec/missing row/other jobType cannot be mass-repaired or overwritten |
| CS-OWN-010 | Late metadata/cleanup preserves lifecycle and original expiry; no raw result or token/cost |
| CS-OWN-011 | One pool, short transactions, unchanged legacy workers and deterministic stop/drain |

Use actual HTTP/application writers and owned PostgreSQL barriers for both orders and live-old-
process faults; do not mock the fencing decision or count Promise.all/sleep as lock proof. This
is a proposed solution to the earlier engineering gap under the revised business policy, not a
completed implementation/proof. Independent review, physical mapping approval and explicit source/
acceptance activation remain required before G1 tests/baseline and exact G2 runtime.

Technical references: [PostgreSQL18 row/advisory locks](https://www.postgresql.org/docs/18/explicit-locking.html)
and [Neon transaction pooling limitations](https://neon.com/docs/connect/connection-pooling).
They support the connection/lock distinctions; the execution-revocation protocol is engineering
inference/proposal and needs the listed real concurrency proof.

<a id="g1-acceptance-packet-20261024"></a>
### 21. CS-BE-01-G1-R1 — final acceptance candidate, 2026-10-24

> For agentic workers: preserve the already selected A0 writer plus read-only reviewers workflow.
> This is PREPARE only. Neither this request nor reviewer approval activates sources, grants G1,
> creates a test file, runs a feature baseline, or unlocks server/ai/schema/Git paths.

**Goal:** A source-bound API/unit/isolated-PostgreSQL commitment for the five Script operations,
reused Job APIs and selected upstream-consent/AI lifecycle/replay/cleanup behavior, before runtime.
**Architecture:** Modular Monolith with pure domain/application ports; owned HTTP/AI/PostgreSQL
adapters; composition DI. No SDK/SQL/generated DTO in the core, legacy migration or DI framework.
**Tech Stack:** Existing TypeScript/Fastify/node:test/tsx/Drizzle/PostgreSQL18/Testcontainers.
**Spec:** Original frozen V1/QA cases plus the selected policy closure, reviewed physical packet
and restart revocation v2. Activation proposal in CS-CONTRACT-CANCEL-02 is a prerequisite, not
an active oracle. Original31 groups/45 steps/six pins and all earlier packet bodies remain history.

#### Current authority and source binding

| Gate | Current state / exact consequence |
|---|---|
| Business choices | Selected in approved* policy objects; later DB-fault/manual-retry/restart policies supersede matching older loss-proof/outcome recommendations only |
| Physical mappings | This candidate proposes the remaining concrete bindings/codes/clocks below; scoped review is not human approval or SQL proof |
| CONTRACT activation A0 | Not approved/executed. Must freeze/register the selected successor and activate exactly the reviewed wire/tooling delta before dependent feature tests |
| G1 | Not granted. Four exact test files and baseline classification below are the review request; frontmatter remains unchanged |
| G2 | Not granted. No runtime path becomes writable; a later exact source-path revision is separate |

Binding artifact is acceptance-binding-r3.json in the task-local G1 evidence round: hashes of active
V1/Auth/wire/schema/fixtures/runtime/composition inputs, digests of every selected approved policy,
the exact wire patch and this acceptance section, plus source revisions of the two reviewed
physical packets. The original six pins are not overwritten. The REVIEW manifest's whole-file
hash is not used as a self-referential oracle; effective policy members and explicit override
order are pinned. After approved activation recapture the real active-source/generated hashes
and a new authority baseline; never rewrite the original baseline to look approved.

Current wire has26 operations/49 foundation definitions; five Script operations remain contract-
only. Proposed wire changes only three existing upstream confirm operations and adds two public
OpenAPI components; no foundation/AI schema/path/security/200-DTO change. Existing frozen guard
rejects each changed operation: that static witness proves activation tooling is needed, not that
the feature has behavioral RED or an active successor. Do not bypass the old guard to start G1.

#### Selected confirmation/consent wire assertions

The activated three confirm operations use the same closed optional envelope: nested
controlScriptCancellationConsent requires jobId, expectedAttempt>=0 and lowercase64-hex
expectedContextDigest. No body/{} or a header alone is not cancellation consent.

| Isolated valid-owner/context case | Expected result |
|---|---|
| Changed approval affects active Script Job, consent missing |409 SCRIPT_CANCELLATION_CONSENT_REQUIRED, retryable=false, no effects |
| Bound Job/context/attempt stale or different execution |409 SCRIPT_CANCELLATION_CONSENT_STALE, retryable=false, no effects |
| Consent present, key missing/invalid |400 IDEMPOTENCY_KEY_REQUIRED, retryable=false |
| Same scoped key/different request or target |409 IDEMPOTENCY_CONFLICT, retryable=false |
| Expired scoped key, including changed body/target |409 IDEMPOTENCY_KEY_EXPIRED, retryable=false; no automatic new key |
| Eligible fresh command or unexpired authorized replay |200 existing Profile/Setup/Angle DTO; no new acknowledgement field |

Preserve auth/owner/parser/prerequisite precedence with unrelated inputs valid. Route ownership
is distinct from an owned route carrying a foreign/unknown consent Job: the latter is a safe
binding mismatch, not permission to reveal another Job. Proven same first0->1 start may retain
consent; retry/replacement needs refreshed consent. Exact transport retry keeps original body/key.
Fresh old-J1 consent cannot cancel J2. Committed replay can return its historical200 while only
operation-relevant post-effect approved refs remain current; same-context J2 is untouched and
normal downstream progression does not stale an upstream ack. Changed relevant refs reject stale
without replay writes. Publication-first success/history stays; other newly terminal fresh binding
rejects stale. No-op eligibility may write receipt only, never cancellation or public timestamps.

#### Global constraints and review focus

- BE only; no FE/browser/Playwright/source edits. Generated shared contract changes belong only
  to separately approved activation, never the G1 test writer. No dependency/Git mutation.
- Unit/provider tests use fake/offline responses; DB suites own their container URL and cleanup.
  Never read .env as a fallback, start the shared backend, reset Neon or call live AI.
- Existing maxAttempts3 is an execution safety budget, not a token/cost quota feature. Time stays;
  usage/token/cost/quota collection/calculation is not current acceptance work; unknown is not0.
- Every required Case-ID/variant appears in the coverage ledger with test path/title, source,
  baseline/final outcome and artifact. No test.skip, changed expectations or copied production
  logic to manufacture GREEN. A group is not a claim that one assertion/test covers it.
- Focus1: public route/auth success versus Swagger listing/401 false positives -> TC001/002/025.
- Focus2: same Job/input retries and late old result -> TC021/031, PM001/011, DBR001/003, OWN004.
- Focus3: consent J1 versus new J2/replay/publication races -> CC009..012, PF004..006, RP004..007.
- Focus4: uncommitted early result, DB commit-ack loss and live old writer -> DBF001..004, OWN003..008.
- Focus5: both seven-day policies, command markers versus metadata and private leakage -> RP008..
  013, EX001..008, PM013..016, OWN010/011. They have different content/carriers/anchors/history.

#### Exact G1 file scope, still proposed

| File | Owned responsibility | Baseline treatment before runtime exists |
|---|---|---|
| tests/control-script.test.ts | Real HTTP factory/routes, auth/body/key/status/DTO/privacy and route coverage; no mocked result returned by a fake handler | Authenticated missing Script route can be behavioral RED with independent control checks |
| tests/control-script-domain.test.ts | Pure content/timing/context/transition/digest decisions from the actual future BE module | Missing module/export is UNAVAILABLE, not RED; no substitute implementation in test |
| tests/control-script-application.test.ts | Actual use cases with typed fake repository/provider/clock ports, dispatch/outcome/DB-fault/replay decisions | New fourth path requires explicit allowed_paths revision. Missing use case is UNAVAILABLE |
| tests/database/control-script.test.ts | Production-shared composeApp/startBackend, actual PostgreSQL transactions/rows/replay/faults/races/restart/cleanup | Owned harness and existing API prerequisites must work; missing routes RED, absent worker DI seam UNAVAILABLE |

Only these four files plus the orchestrator-owned task report are the proposed BE test scope.
Helpers/seed data/fake provider/barrier utilities stay local to those files or reuse existing
authorized exports. No tests/fixtures shared edit or hidden helper/source path is implied.
Module exports named below are future G2 interfaces, not files to scaffold during G1.

#### Source-grounded expected behavior for original31 groups

A=HTTP file, U=domain, P=application, D=owned DB file. Source is the original V1/QA row except
where the following current override explicitly resolves a later approved policy.

| ID | Required expectation / selected override | Mapping |
|---|---|---|
| CS-TC-001 | Missing/invalid Bearer401 safe UNAUTHORIZED, every relevant operation separately | A,D |
| CS-TC-002 | Other owner/missing owned resource404, no disclosure or CS business-row mutation | A,D |
| CS-TC-003 | Missing Profile/Setup/current selected Angle409 prerequisite code, no accepted work | A,P,D |
| CS-TC-004 | Generate {}+valid key202/Location/JobAccepted; one queued immutable input, no Script | A,D |
| CS-TC-005 | Same generation key/current context returns original Job, including completed older Job | A,P,D |
| CS-TC-006 | Same key/different resolved context409 IDEMPOTENCY_CONFLICT; no changed input | A,P,D |
| CS-TC-007 | Different active generation conflicts409 SCRIPT_GENERATION_ACTIVE; one active/project | A,P,D |
| CS-TC-008 | Generate/save missing or invalid key400 IDEMPOTENCY_KEY_REQUIRED | A,D |
| CS-TC-009 | Valid current result: one draft/scenes/version/run success/Job result atomically, no auto approval | P,D |
| CS-TC-010 | Shape/identity/provenance/semantic/config/unknown error distinctions as the typed boundary below | U,P,D |
| CS-TC-011 | Resolved DN-001: unconsented stale Job final/context-stale/nonretryable; valid run succeeds without output/Script, invalid run records failure; consent-CANCELLED/publication-first exceptions preserved | U,P,D |
| CS-TC-012 | Changed current draft save200 same ID/version, revision+1/userEdited and exact scene replacement | A,U,P,D |
| CS-TC-013 | New-key no-op save200 with no public revision/time/provenance change, private receipt allowed | A,U,P,D |
| CS-TC-014 | Concurrent saves at same revision: one success, one409 revision conflict; no partial scenes | A,D |
| CS-TC-015 | Approved edit forks new draft/revision1/parent lineage; old approval and baseline immutable | A,U,P,D |
| CS-TC-016 | Unexpired same-key save returns saved earlier snapshot, no overwrite; after7d expired-key policy applies | A,P,D |
| CS-TC-017 | Confirm latest current draft200; supersede prior approval atomically, one baseline/readiness | A,P,D |
| CS-TC-018 | Eligible approved confirm replay200 unchanged; no repeated confirmation time/version | A,P,D |
| CS-TC-019 | Stale history readable; no current approved baseline/readiness; stale mutation409 context-stale | A,U,P,D |
| CS-TC-020 | Empty/current-context state200 with exact omitted objects and derived readiness | A,P,D |
| CS-TC-021 | Explicit retry same Job/input; requeue does not increment, next claim increments once/new run; budget exhausted final; no auto resend on DB reconnect/restart | A,P,D |
| CS-TC-022 | Generic cancel remains QUEUED/FAILED_RETRYABLE/replay CANCELLED only; RUNNING409. Atomic upstream-consent cancellation is a distinct approved extension | A,P,D |
| CS-TC-023 | Scene/Script/run/Job/receipt faults roll back; commit-ack loss reconciles durable success, never duplicates it | P,D |
| CS-TC-024 | Closed/schema/body/media/UTF-8 projection limits and exact400/413/415/422 behavior | A,U,P,D |
| CS-TC-025 | Five actual Script operations/history with valid identity return expected200/202; Swagger/401 not proof | A,D |
| CS-TC-026 | Nonlatest/superseded/newer-draft guards and exact NOT_EDITABLE/NOT_CONFIRMABLE; no hidden fork | A,U,P,D |
| CS-TC-027 | Existing owner/parser/context precedence; valid replay before active/revision; consent replay uses operation-relevant post-effect projection, not full readiness | A,P,D |
| CS-TC-028 | Exact integer-ms/evidence/claim/Setup/CTA/product invariants, supported visual-only positive cases | U,P,D |
| CS-TC-029 | Public DTO/error no internal envelopes/key/raw IO/secrets; CS GET makes no business/cleanup writes | A,D |
| CS-TC-030 | Existing BE/Auth/Job behavior preserved except exactly activated optional consent extension; valid legacy no-consent remains where no affected active Script requires consent | A,D |
| CS-TC-031 | Real blocking/reread proof for claim/retry/cancel/generate/save/confirm, both owners/projects and request orders | P,D |

Literal boundary corpus remains original:0/1/20/21 scenes, millisecond tolerance1e-6, valid1.001/
27.333 boundaries within duration30, Unicode UTF-8 bytes65536/65537, closed-field injection, pointer
escapes/value/type mismatch, supplied unsafe claims in all text/directions, exact/no CTA and at
least one visible product. Schema-valid is not equivalent to domain-valid or clinical truth.

#### All later case families and historical-oracle disposition

| Required source IDs | Current oracle and override / primary mapping |
|---|---|
| CS-CC-001..012 | Atomic consent/no-op/decline, run-only observation, stable failure, metadata7d, publication/race/owner/deadline. CC005 adds selected direct-DB/restart abandonment; CC008 has no fabricated durable post-cleanup ingress. A,P,D |
| CS-DS-001..006 | Direct await only, distinct retry, cancelled/no publication, wrong association no-op, no tombstone. Free lock alone is not death; selected intentional takeover can revoke an exact old execution. P,D |
| CS-PF-001..012 | Preserve F1 run/publication and F2 fresh/replay separation. PF007..010 now use durable admission, direct DB abandonment and admitted finite recovery inventory; no missing-marker/death inference. PF011 preserves committed success, but accepts loss of old memory after takeover. PF012 replay only while unexpired/current. A,P,D |
| CS-JB-001..006 | Existing Job-sidecar carrier, no fake row/new DB object, no-op/no-Script consent, restart/concurrency/fault/privacy; command lifetime now7d plus minimal marker. A,P,D |
| CS-RP-001..013 | Operation-scoped key across retained carriers, structural equality, immutable input, receipt-only writes and no provider leakage. RP013 retains snapshots only until expiry; thereafter minimal marker/rejection, not indefinite saved-result replay. A,P,D |
| CS-EX-001..008 | Fixed seven elapsed days, no renewal, expired409 IDEMPOTENCY_KEY_EXPIRED/retryable=false, new-key fresh command, startup/hourly compaction/lag and project-lifetime marker. A,P,D |
| CS-PM-001..016 | Physical bindings/digest/DI/deadline/IO/cleanup proposal as made concrete below; PM008..010 use selected admission/restart abandonment, not the superseded physical-death gate. U,P,D |
| CS-DBF-001..004 | Local storage fault abandons; wait to persist failure until DB returns; committed success wins, newer run protected, no synthetic run. DBF004 permits only selected authorized restart revocation, not a fabricated observed DB fault. P,D |
| CS-DBR-001..003 | Manual retry within budget/same Job/new run, cancellation/stale/terminal precedence and retry replay no duplicate claim. A,P,D |
| CS-OWN-001..011 | Reviewed v2-r2 finite post-listen inventory, exact transactional revocation, live old writer/commit-unknown/two orders, cancelled J1 closure with J2 protected, startup/drain. P,D |

The eight two-digit CS-AI-POL-01..08 policy aliases are also mandatory trace labels, not eight
new behavioral oracles. Map01->PM001/DBR001/OWN004;02->PM013/CC004;03->PM012/CC012;
04->TC011/PF002;05->PM007/PF007;06->DBF001/OWN004/007;07->PM012/014;
08->PM014/015/016/OWN010. Alias03 now uses admission rather than actual invocation; alias06
allows selected DB abandonment/transactional takeover without physical-death proof.

These122 source groups plus8 policy aliases are required traceability, not130 promised test executions. Every grouped
variant must be enumerated before source code; tests may satisfy multiple source aliases only
with explicit assertions/ledger mapping. Old CS-TC-REV2-001..011 remains HISTORICAL_SUPERSEDED:
tombstone/redelivery, saved-Script replay carrier, timestamp/first-run guesses and old D6 choices
are not current oracles. Their legitimate negative intents map to CC/DS/PF/RP/EX/PM/OWN above;
do not execute an old expected tombstone/physical-death result and change current behavior to fit it.

#### Concrete physical mapping proposed for packet approval

| Concern | Proposed exact oracle / source-preserving boundary |
|---|---|
| Execution association | ai_runs.config._csExecution v1 plus jobs.payload._csExecutionHead, exact project/type/job/run/attempt/input and candidate-Job head; other active J2 does not block cancelled-J1 run-only closure |
| Input presentation | Version cs-input-utf16-v1, recursive locale-independent UTF-16 object-key ordering before acceptance/after JSONB, arrays/scalars preserved; frozen SHA256(JSON.stringify(exact snapshot)) formula unchanged; no localeCompare helper mutation |
| Context identity | Existing SHA256(JSON.stringify([schemaVersion,projectId,profileId,profileVersion,setupId,setupVersion,angleId,angleBatch,angleGenerationId])); no case normalization or substitution with inputDigest |
| Clock writes | PostgreSQL clock_timestamp near the actual write in the committing transaction, UTC millisecond serialization. May precede physical commit; completedAt is BE terminal recording, never provider completion |
| Admission budget | Persist admittedAt/deadlineAt with effective default120000ms/configured value; grant precedes invocation and later cancellation may not revoke it. Original handle only, once, no provider call after an observed required DB fault |
| Conservative local timer | After eligibility locks, capture monotonic tick immediately before permit write; local cap = tick+timeout. Before invocation read DB clock and subtract the full query round-trip, then cap remaining budget by the local monotonic remainder. This can shorten the budget slightly, never extend/reset it or include earlier queue/lock wait |
| Timeout/result boundary | Capture provider.generate settlement tick before capability/BE validation. Strictly before local deadline disarms request timer; at/after it is timeout. Later validation/DB write may occur after deadline; only selected DB abandonment/authorized takeover may discard that in-memory result |
| latencyMs | Observed provider.generate invocation-to-settlement, including provider internals but excluding claim/admission/queue/later BE validation/persistence; round once, nonnegative within DB integer bounds. Unavailable/pre-invocation/crash measurement is SQL NULL, not120000 |
| Public failure mapping | taskId -> AI_IDENTITY_MISMATCH; schema/malformed/incomplete structured response -> AI_SCHEMA_INVALID; provenance -> AI_PROVENANCE_MISMATCH; domain/64KiB projection -> AI_SCRIPT_OUTPUT_INVALID; configuration -> AI_PROVIDER_CONFIGURATION. All final unless the following classified transient rule applies |
| Provider classification | Raw default/injected ScriptProvider returns unknown to BE's own schema/identity/provenance/domain boundary. Normalize existing provider-timeout/provider-error with transient=true to AI_PROVIDER_ERROR/retryable within budget; transient=false final. Unknown unclassified failure -> INTERNAL_ERROR/final, never auto-transient. Do not use the AI capability wrapper that collapses schema/identity/quality as the BE oracle |
| DB/restart diagnostics | Required storage fault: private DB_PERSISTENCE_FAILED, public INTERNAL_ERROR/manual-retry policy. Pre-admission cancellation: private REQUEST_NOT_DISPATCHED. Authorized restart: private WORKER_INTERRUPTED with reason RESTART_ABANDONED. They are proposed literals, never CANCELLED Job.error or proof of remote failure |
| Result precedence | Preserve committed terminal success/CANCELLED first; exact eligible stale context gives final SCRIPT_CONTEXT_STALE even with AI/DB failure, while run records real cause. Unknown DB/context is not stale; rollback/guard mismatch cannot select another run |
| Unpublished valid IO | No outputSnapshot/raw generated content/hidden Script. Retain existing run provenance/lifecycle/association only; no additional successful-unpublished temporary event payload or new indefinite late-evidence store |
| Late-failed metadata | One _csLateEvidence v1 with firstRecordedAtUtc/expiresAtUtc/outcomeClass and optional allowlisted code; no raw output/prompt/requestId/digest/token/cost. First committing DB record anchors168 elapsed hours, duplicate preserves expiry; natural original-handle processing only |
| API-command receipts | Existing _commandReplay, saveControlScript/confirmProductProfile/confirmCreativeSetup/confirmCreativeAngle namespaces, key scoped by project/operation; structural equality ignores object keys only. Carrier original generation Job or consent J1, not current/fork result Script |
| Command expiry | First successful DB receipt write near final transaction write +168h, no renewal; expired scoped key rejected and snapshots compacted to minimal marker retained with project. No new key generated automatically; similar content/new key remains a new guarded command |
| Maintenance | Both approved tasks use startup/hourly bounded scheduling with no CS GET/replay/error cleanup writes;100 candidates/batch, at most10 batches/tick/busy guard are engineer tuning. Separate carriers/slices, atomic project->Job->run reread, preserve public timestamps/history. Offline/failure/backlog may delay physical removal |

The concrete DB-clock/NULL/code/representation choices in this table were not individually human-
approved; this whole packet presents them for one review/approval, not another quiz. Accounting
features remain deferred. Ordinary published-run frozen provenance/output obligations remain.

#### Test interfaces and harness plan — future G2 exports, not G1 scaffolding

Keep the already proposed pure content/context/service names. The current proposal supersedes
older conflicting port sketches only as follows:

- domain exports toMilliseconds(seconds):number and validateScriptContent(content,setup,sources):void.
- input snapshot exports prepareScriptInput(input):ResolvedScriptInput, scriptInputDigest(snapshot):string
  and scriptContextDigest(projectId,context):string. Digest hashes the exact prepared input; it
  does not hash sorted text instead of the frozen JSON.stringify formula.
- ScriptProviderFactory has readonly descriptor and forRun(timeoutMs:number):ScriptProvider; ScriptProvider has immutable
  descriptor and generate(input):Promise<unknown>. Capture descriptor before await.
- ScriptClock.monotonicMs():number and utcNow():Date; repository transaction nowDb():Promise<Date>
  supplies trusted persisted clock. Test clock never substitutes a production business outcome.
- Repository captureRecoveryInventory(bootId):Promise<readonly RecoveryCandidate[]> supplies the
  consistent finite boot tuples. readReplay namespace uses the four operationIds above; generation
  replay remains the existing Job key/context projection. Other typed tx/guard methods remain.
- ControlScriptWorker(repository,providerFactory,boundary,clock,bootId) exposes processNext() and
  recoverInterruptedJobs(inventory):Promise<number>. It is not put into legacy pre-listen recovery.
- A proposed ComposeAppOptions.controlScript dependency object (providerFactory,clock,bootId,scheduler)
  enables normal DI, not test-only methods. Existing env/database/verifier/logger options and
  their callers remain valid. Module index exports these public factory/types only, not internals.
- Module index also exports createScriptResultBoundary():ScriptResultBoundary and
  createControlScriptModule(deps:ControlScriptDependencies):ControlScriptModule. Dependencies
  contain repository/providerFactory/boundary/clock/bootId/scheduler; returned module has service/worker/
  lifecycle. ControlScriptLifecycle.afterListen():Promise<void> admits recovery and starts CS
  scheduling; stop():Promise<void> drains owned work but does not close the app-owned pool.
  ScriptScheduler is the local structural port (tick:()=>void,intervalMs:number)=>()=>void, mapped
  to the existing neutral scheduler in composition; core imports no infrastructure. The production
  composition exposes composition.controlScript only after that module exists.

ScriptResultExpectation contains acceptedInput:ResolvedScriptInput, inputDigest:string and
trusted descriptor:ScriptProviderDescriptor, so BE validates identity/provenance and all original
Setup/source semantics independently. No generated transport type enters this core record.

No current module export or DI option exists merely because it is named here. G1 uses existing
composeApp({database,env,verifier,logger}) for registration baseline. It must not cast unsupported
options into the existing API to pretend worker injection works. Provider-dependent cases stay
UNAVAILABLE until the approved G2 seam exists. Unit loaders may dynamically resolve a module URL
with a typed local interface so G1 typecheck can compile; a missing export still fails/report
UNAVAILABLE, never a skipped test, dummy module or copied domain implementation.

Static fixture vectors (arithmetic/schema witness only, not feature/DB baseline): UUID mapping
uses A101..109 and B201..209 in the original documented identity order. The proposed prepared
input presentation has2610 UTF-8 bytes for each owner. Source fixture stays unchanged.

| Owner | Prepared inputDigest | contextDigest |
|---|---|---|
| A | cd4e6c1ed4b6ea69ca67f36abfa30cc9a4ed8885eac34420d9b72ec2fcdf7c8f |4c36a6f4f49005d5bbc6c3718a6781417903d49db20c8a4955fe400729cafe7a |
| B |6c97b5da2a67528da2d3b7d5269029ff123a9f8e91f288444bc9ea02dc703f8b |748f642a472ea749871ecf13b11c608450caffaed5f407d31af5b3f001667abd |

Use these independent expected constants, not the production digest function as the oracle.
Earlier unsorted-fixture digests remain historical; do not rewrite them or accept mismatched IO.

DB harness follows the existing owned foundation-suite pattern: pinned pgvector/pgvector:0.8.6-
pg18-bookworm, container.getConnectionUri, createDatabaseContext and migrateDatabase on that
owned URI, preprovision two owners, close app/pool/container in finally/after. Use frozen fake
fixtures translated to UUIDs in test-local clones; update digest/context consistently. Do not
change protected fixtures. Compare exact ordered rows/fields and counts, not counts alone. Tests import only approved
canonical sources and local test data, never ignored .recut-data receipts/preview files as a
required execution dependency or production-code oracle.

Use SQL fault triggers inside the suite-owned DB for early-scene/late-Job and receipt rollback.
For commit-ack loss, a test-local transport wrapper executes the real COMMIT then withholds/throws
its acknowledgement; an independent real connection proves committed truth. This is not a mock
of repository success and adds no production test-only hook. Actual lock/barrier observations
must identify blocker/waiter PIDs/pg_blocking_pids/ungranted lock before releasing the coordinator.
Clock tests use deterministic unit ticks plus past/future seeded DB expiry data, not seven-day
sleep or a DB time change. Never patch global provider/composition state shared across cases.

Startup proposal: existing legacy recovery remains; successful HTTP listen -> capture/recover CS
inventory -> start CS dispatch and startup/hourly metadata maintenance. If CS inventory/recovery
cannot complete, fail startup and release owned resources rather than announce CS ready; already
committed per-run closures stay valid. Cleanup-only failure may log/retry next tick under the
accepted deletion lag. Stop schedules/HTTP, drain actors/transactions, then close the one pool.

Literal assertion examples for the future authorized test writer (not executable files now):

~~~typescript
// [CS-TC-004] owned/current generation acceptance, using the prepared real app fixture.
assert.equal(response.statusCode, 202);
assert.equal(accepted.statusUrl, '/api/v1/jobs/' + accepted.jobId);
assert.equal(response.headers.location, accepted.statusUrl);
assert.equal(after.jobs.length - before.jobs.length, 1);
assert.equal(after.scripts.length, before.scripts.length);
// [CS-OWN-006] recovery of cancelled J1/R1 with active J2/R2.
assert.equal(after.r1.status, 'failed');
assert.deepEqual(after.j1, before.j1);
assert.deepEqual(after.j2, before.j2);
assert.deepEqual(after.r2, before.r2);
~~~

#### G1 execution steps and baseline decision table — not executed now

- [ ] S1 Obtain physical-mapping approval and approved CONTRACT activation scope; activate and
  independently verify only the exact wire/tooling/generation delta in the linked activation plan.
- [ ] S2 Human explicitly revises BE allowed_paths with the fourth test file and approves G1.
  Keep all source/schema/fixtures/FE/Git protections; capture fresh source/authority inventories.
- [ ] S3 Write four test files, local helpers and a ledger enumerating required source IDs/variants.
  Tests call real HTTP/domain/use-case/persistence seams; no feature implementation or placeholder.
- [ ] S4 Establish existing auth/ownership/prerequisite/container controls independently, then run
  focused new suites before any runtime edit. Record each assertion/error and exact source hashes.
- [ ] S5 Review coverage and RED/GREEN/UNAVAILABLE causes; present a concrete separate G2 path
  proposal. Do not repair runtime or change oracles as part of G1.

Run after G1 only:
~~~powershell
node --import tsx --test tests/control-script.test.ts tests/control-script-domain.test.ts tests/control-script-application.test.ts
node --import tsx --test --test-concurrency=1 tests/database/control-script.test.ts
node --import tsx --test tests/backend-architecture.test.ts tests/auth-config.test.ts tests/auth.test.ts tests/database-config.test.ts tests/error-handling.test.ts tests/foundation.test.ts tests/backend-swagger.test.ts
node scripts/contracts.mjs validate
node scripts/contracts.mjs check
node scripts/check-boundaries.mjs
npm.cmd run typecheck
~~~

| Observed result | Classification / gate consequence |
|---|---|
| Authenticated/owned/current valid API expects200/202 but actual missing route404 | Behavioral RED after control checks pass; not a401/Swagger claim |
| Existing control case already behaves correctly | GREEN for that exact assertion only |
| Missing new domain/application/worker/DI export | UNAVAILABLE_RUNTIME_SEAM, not RED; keep the test/expectation, do not scaffold source in G1 |
| Import/syntax/dependency/Docker/permission/DB setup failure | UNAVAILABLE_SETUP; repair only authorized test harness or report, no meaningful feature RED claim |
| All new suites fail to load, no actual API behavioral assertion executed | G1 has no behavioral baseline; cannot justify G2 by claiming RED |
| Some API RED with valid owned DB controls; unit seams absent | Honest partial baseline. G2 still needs explicit scope/acceptance decision acknowledging missing runtime seams; this is not complete DB/race/semantic proof |

Coverage ledger fields: Case-ID/variant/source digest/test file/title/expected HTTP+DB before-after/
baseline command+exit/status+cause/final status+evidence. Feature baseline/final remain NOT_RUN
now. Required cases must all be meaningful GREEN before final feature acceptance; unresolved DB/
race/restart/privacy proof means PARTIAL, not DONE. Scope/governance/model checks are not a feature
baseline. Review execution method is already supplied; do not ask to choose another method.

<!-- CS-BE-01-G1-R1:end -->

## Wire activation checkpoint — 2026-10-24

Human approved only CONTRACT activation: the three confirmation operations/two public components are
now frozen in the wire-only successor, with regenerated public types and a pinned fail-closed verifier.
This does not approve the physical acceptance packet, G1/fourth test path or G2/runtime. Original
frontmatter,31 cases/45 steps/six pins and all bounded reviewed packets remain historical and unchanged.
The following actual raw source bindings supersede the preview only for future wire consumption;
these are not permission to implement. Future feature acceptance must bind the active sources after
explicit G1/design approval, preserving the old pins rather than overwriting them.

~~~json
{
  "contracts/frozen/control-script-cancellation-v1.1.json": "a1e47324b90f5c877def71ec074171eaaedd0cfe05393328e4d96a26ea749774",
  "contracts/openapi/public.json": "69bb069adbe739595032f57835db1451deef915b526a99b014635c82e2eae868",
  "contracts/generated/public.ts": "ccbf8706d121fbbf4fd090a309ea04806246c67eb4a7798279d9ade171926bfd",
  "contracts/generated/internal-ai.ts": "d203d91f4c0bca87ba9195cb45b3ec2ce7dacd68097f93216411522ae06d3531",
  "scripts/contracts.mjs": "dbe101b8b58a6e166a486efffdb1408d06f6b1ac93b28683b2a232ff7028c81d"
}
~~~

Frozen successor semantic digest: 2b650331b6582e5c0557a03402bea7b85ef9f93e0b4965e3437ab4b08f5c85a0. Feature tests NOT_WRITTEN; baseline NOT_RUN.

## Human-authorized G1 execution — 2026-10-24

Explicit user approval: “Duyệt gói kích hoạt hợp đồng và G1”. The exact CS-BE-01-G1-R1-r3 packet is accepted for test-first G1, including physical/private test oracles, four-file scope, source bindings and RED/GREEN/UNAVAILABLE treatment. Wire-only activation already exists and remains immutable; no re-freeze or rewriting freeze-time false G1/private/runtime flags. Current authority is recorded here. Original31 groups/45 steps/six pins/bounded proposal sections remain history, unchanged. Earlier PREPARE STOP is revised only for these tests/baseline and the fourth application test path. All server/AI/contracts/DB/FE/fixtures/governance/Git protections remain; G2 runtime separate. No dependency install, environment fallback, shared Neon or live provider. Two known unrelated governance lifecycle failures remain limitations. Current-state is the recorded neutral support path. A0 writes; read-only analysts/reviewer never edit.

### Active G1 source bindings

~~~json
{
  "contracts/frozen/control-script-v1.json": "44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5",
  "contracts/frozen/auth-contract-v1.json": "44092cb1beddae66644a2bcc6934a07be3bab0d31af8b1b7b358cedb54faaf33",
  "contracts/frozen/auth-contract-v2.json": "8d8a9a4963d0e9b9d86b3b7214d136c001e6fb37b227684a49512680bf716e09",
  "contracts/frozen/control-script-cancellation-v1.1.json": "a1e47324b90f5c877def71ec074171eaaedd0cfe05393328e4d96a26ea749774",
  "contracts/openapi/public.json": "69bb069adbe739595032f57835db1451deef915b526a99b014635c82e2eae868",
  "contracts/openapi/internal-ai.json": "52e97a93b72554d154fd928fdf662e3e5de3f7b6a8f22c1769a62f9c13eefe04",
  "contracts/schemas/foundation.json": "e103d8043517763b74d9a3e58eab04ba36bd8b028710c3311206d54624d23ed5",
  "contracts/fixtures/control-script-v1.json": "c2ef5a3abf739142fd2d251a266d4ae1fe732f48440eb9574a944c8858e87ae9",
  "contracts/generated/public.ts": "ccbf8706d121fbbf4fd090a309ea04806246c67eb4a7798279d9ade171926bfd",
  "contracts/generated/internal-ai.ts": "d203d91f4c0bca87ba9195cb45b3ec2ce7dacd68097f93216411522ae06d3531",
  "scripts/contracts.mjs": "dbe101b8b58a6e166a486efffdb1408d06f6b1ac93b28683b2a232ff7028c81d",
  "server/src/app/bootstrap/start-backend.ts": "3a6e037bceb6bfb2a4e610b9f1d193bbf9ce06a1cc13ba1eb3cc20c90fb1583f",
  "server/src/fastify-app.ts": "1bc35acb05cf6f3b49b617586476ef2aab0ade37a32b8ac7acc7be795a80491a",
  "server/src/shared/database/schema.ts": "f6d0b09cd2ad8d4b3ad9880871b2ffe29d1f4b0e43066b8ecc92e8b7c06fac19"
}
~~~

Original authority/inventory/content snapshots are saved directly to ordinary OS temporary storage outside the repository: C:/Users/ACER/AppData/Local/Temp/recut-cs-g1-20261024-6hfndy/before.json. The original baseline is retained byte-identically, and an authority-bound execution baseline is captured before test writes. No legacy storage path is used.

## G1 execution checkpoint — 2026-10-24

- **TASK / TYPE / STATUS:** CS-BE-01 / BE / PARTIAL. G1 test authoring and pre-code baseline recorded; runtime/feature completion not claimed.
- **SUMMARY:** Four approved test files call real HTTP/domain/application/persistence seams. API and DB suites own separate PostgreSQL18 containers and use fake/offline providers. Real auth/two-owner/upstream/physical-row/lock controls establish the baseline; no fake HTTP handler or production placeholder is created.
- **FILES CHANGED:** New tests/control-script.test.ts; tests/control-script-domain.test.ts; tests/control-script-application.test.ts; tests/database/control-script.test.ts. Updated this already dirty task and docs/report/current-state.md (recorded neutral documentation support). All other initial dirty work preserved; no new branch/commit/push/stash.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. G1 metadata revision authorizes only the fourth test path and accepted sources; all server/AI/contracts/DB/FE/fixture/governance/package/env protections retained. No schema/migration, dependency or runtime modification.
- **VALIDATION:** Final source-stable baseline exit1:232 tests,7 GREEN,225 failures comprising64 behavioral RED plus161 UNAVAILABLE_RUNTIME_SEAM;0 cancelled/setup errors/skips/TODO. Real owned/current Script route/Job dispatch requests return404 instead of expected200/202/409; activated consent envelopes are ignored by current upstream handlers (200 instead of422). Missing domain/service/worker/composition exports remain UNAVAILABLE, not RED. Seven selected existing BE test files55/55 PASS, exit0. Typecheck, focused four-file lint, contracts validate/check and boundaries exit0. Docs, metadata, original G1 inventory/authority/ownership/hash preservation and whitespace checks exit0; final validation/close receipts are retained beside the baseline. Full governance not rerun: prior activation158/160 retained with two unrelated protected LF/CRLF docs-lifecycle failures; no PASS invented.
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Human-approved CS-BE-01-G1-R1-r3.122 source groups and8 policy aliases map to232 executable variants and232 source assertion excerpts in the SHA-bound ledger below. Group tags are not complete subvariant/feature proof. Seven GREEN cases are harness/global parser/body-limit/legacy controls; no Script lifecycle GREEN.161 caller bodies are not reached because runtime seams are missing; SQL/fault/race/restart/privacy assertions remain pending. All runtime-final outcomes NOT_RUN.
- **INDEPENDENT REVIEW:** Static G1 test review found no remaining actionable issue after correcting prerequisite literals, keeping URLs in HTTP, supplying private Job/run/carrier fields and waiting for the losing claim transaction before NOWAIT. Earlier SUCCEEDED-retry/provenance concerns were retracted after source review, without weakening the source oracle. This is not runtime/SQL or full variant acceptance.
- **EVIDENCE / SETUP:** Original before.json and baseline.json are byte-preserved in ordinary OS-temp outside repo with exact HEAD/authority/content hashes. No legacy archive writes. Initial auto-review storage concern resolved by direct OS-temp writes; Windows reporter/fileURL and compiled-line source mapping were harness diagnostics, not RED. One final command was not executed during automatic-review quota failure; the later reviewed run completed. No automatic approval check was bypassed. Old preparation/baselines remain unchanged.
- **BLOCKERS:** Control Script runtime/domain/application/worker/DI is absent. G2 still requires exact source-path approval. Full SQL/race/recovery proof and remaining source-required variants must be verified after implementation; the two pre-existing governance lifecycle failures require separate GOV authority.
- **FOLLOW-UP TASKS:** Proposed G2a below is pure content/input/result validation, with8 exact source paths. Later API/repository/worker/consent/bootstrap slices need their own exact approved source scope. No implementation begins from this report or a reviewer verdict alone.
- **CURRENT-STATE UPDATED:** YES, affected phase/capability/evidence/next work replaced in place without promoting runtime.

### Proposed G2a — permission not granted

Start with pure content/timing/evidence/Setup/claim validation, deterministic input/context digests,
and an independently validated raw-result boundary. These8 files are a concrete review target,
not writable source scope. Core records/ports contain no generated DTO/Fastify/SQL/provider SDK.
Only the outbound boundary adapter consumes transport/runtime validators; index exports only real
implemented functions, with no service/worker/module placeholder. Existing64 domain/boundary tests
are the acceptance input. API64 RED and remaining missing seams intentionally await later slices.
No repository/schema/legacy/API/AI-provider/global configuration mutation belongs to this slice.

- server/src/modules/control-script/domain/model.ts
- server/src/modules/control-script/domain/errors.ts
- server/src/modules/control-script/domain/content-validation.ts
- server/src/modules/control-script/application/input-snapshot.ts
- server/src/modules/control-script/application/ports/provider.ts
- server/src/modules/control-script/application/ports/result-boundary.ts
- server/src/modules/control-script/adapters/outbound/ai/result-boundary.ts
- server/src/modules/control-script/index.ts

### Durable G1 verification record

~~~json
{
  "task": "CS-BE-01",
  "type": "BE",
  "status": "PARTIAL",
  "date": "2026-10-24",
  "phase": "G1_TESTS_AND_PRE_CODE_BASELINE_RECORDED",
  "head": "fd925d14398bf7937d46ba01ca7fb5febd8006a7",
  "branch": "feat/add-swagger-ui",
  "authority": "b9a53e74f60545c4095534a01398af6973dce584a2e241e62511311383615eaa",
  "originalBeforeSha256": "c2de94e3c30d2dad4e98a2b14f0f5f4dcda968c1b82b08d7f2dbea20d16cd229",
  "originalBaselineSha256": "75085570fe3f2c8a6d3f4b910e115e3eb2af7c877056b1f9f7c190b232fe9f8a",
  "approvedTestContract": "CS-BE-01-G1-R1-r3 plus explicit human2026-10-24 G1 approval",
  "approvedPacketSha256Lf": "c5a3e4bca5769e49a986dd2472d33c2b5103f34e0ee768fe61a00c137e9b4fcd",
  "filesChanged": [
    "tasks/CS-BE-01.md",
    "tests/control-script.test.ts",
    "tests/control-script-domain.test.ts",
    "tests/control-script-application.test.ts",
    "tests/database/control-script.test.ts",
    "docs/report/current-state.md"
  ],
  "sourceHashes": {
    "tests/control-script.test.ts": "0c69b546dd3af5dc28f9633bb28b15572fdf5d17b82c3f6aebcc7d33a13f84a8",
    "tests/control-script-domain.test.ts": "a02def836326589c05798a9d4784abe6f21519e32de91f1f22fc3a50e94d9b4a",
    "tests/control-script-application.test.ts": "9ece557db585faba1193211266e848b75372d7ca5f818cf0488a8fc46120f49d",
    "tests/database/control-script.test.ts": "bdf794c016d835c7ec4d5198b16aabb139111385233c8539b3133b8b9da4cd8a"
  },
  "baseline": {
    "artifact": "C:\\Users\\ACER\\AppData\\Local\\Temp\\recut-cs-g1-20261024-6hfndy\\baseline-final-r4.json",
    "exitCode": 1,
    "sourceStable": true,
    "counts": {
      "tests": 232,
      "failed": 225,
      "passed": 7,
      "cancelled": 0,
      "skipped": 0,
      "todo": 0,
      "topLevel": 104,
      "suites": 2
    },
    "classifications": {
      "GREEN": 7,
      "RED": 64,
      "UNAVAILABLE_RUNTIME_SEAM": 161,
      "UNAVAILABLE_SETUP": 0
    }
  },
  "existingRegressions": {
    "artifact": "C:\\Users\\ACER\\AppData\\Local\\Temp\\recut-cs-g1-20261024-6hfndy\\existing-regressions.json",
    "exitCode": 0,
    "counts": {
      "tests": 55,
      "failed": 0,
      "passed": 55,
      "cancelled": 0,
      "skipped": 0,
      "todo": 0,
      "topLevel": 41,
      "suites": 2
    }
  },
  "coverage": {
    "artifact": "C:\\Users\\ACER\\AppData\\Local\\Temp\\recut-cs-g1-20261024-6hfndy\\case-coverage-final.json",
    "sha256": "861945a988b0ad1305c9dcf95933a5f91ec403ff0e38e890b8b4787c1e4077b5",
    "sourceGroups": 122,
    "policyAliases": 8,
    "variants": 232,
    "sourceAssertionExcerptsBound": 232,
    "completeFeatureOrAllSubvariantProof": false
  },
  "review": {
    "verdict": "STATIC_G1_TEST_REVIEW_NO_ACTIONABLE_FINDINGS",
    "reviewer": "/root/review_cs_g1_tests",
    "runtimeOrSqlAcceptance": false,
    "corrections": [
      "Frozen prerequisite literals",
      "URL mapping kept at HTTP boundary",
      "Private core Job/run/carrier fixture",
      "Loser claim transaction completes before winner NOWAIT lock probe"
    ]
  },
  "setupDiagnostics": [
    "Auto-review initially rejected legacy-storage concern; direct OS-temp snapshots used safely without legacy storage",
    "Windows reporter first attempt exit7 before tests; corrected to file URL",
    "tsx compiled line1 source mapping replaced with exact AST/title binding",
    "Final run temporarily not executed due automatic approval quota; later normal reviewed rerun succeeded"
  ],
  "sourceRuntimeChanged": false,
  "contractsChanged": false,
  "schemaChanged": false,
  "canonicalGitChanged": false,
  "sharedNeonOrLiveAiUsed": false,
  "g2Approved": false,
  "proposedG2aPaths": [
    "server/src/modules/control-script/domain/model.ts",
    "server/src/modules/control-script/domain/errors.ts",
    "server/src/modules/control-script/domain/content-validation.ts",
    "server/src/modules/control-script/application/input-snapshot.ts",
    "server/src/modules/control-script/application/ports/provider.ts",
    "server/src/modules/control-script/application/ports/result-boundary.ts",
    "server/src/modules/control-script/adapters/outbound/ai/result-boundary.ts",
    "server/src/modules/control-script/index.ts"
  ],
  "currentStateUpdated": true,
  "limitations": [
    "GREEN7 are harness/global transport/legacy controls, not Script lifecycle acceptance",
    "All161 missing-seam cases preserve caller assertions but did not reach them",
    "RED owned-route controls do not prove the later foreign-owner/auth assertions were reached",
    "122 group tags and232 variants are traceability, not universal/full subvariant or SQL/race/restart/privacy proof",
    "Full governance not rerun in G1; prior wire activation had158/160, two protected docs lifecycle failures still separate GOV scope"
  ]
}
~~~


> **Historical proposal:** The following bounded G2a plan is superseded by [CS-MVP-M1](#cs-mvp-plan-20261024) as the execution roadmap. It is retained unchanged for audit; do not request a separate eight-file implementation approval.

<a id="g2a-detailed-plan-20261024"></a>
## G2a — Content, input and result boundary implementation plan — PROPOSED

> For agentic workers: preserve A0 as sole writer and read-only analysts/reviewer. After explicit
> G2a authorization, use superpowers:executing-plans task by task; one independent final review.
> This document is a plan request, not runtime authority. No source/test file is changed by planning.

**Goal:** Implement only pure Script validation, deterministic input/context identity and the independent
BE result boundary; move the existing 64 domain/boundary cases from missing-seam UNAVAILABLE to GREEN.

**Architecture:** Domain owns business records/errors/content rules. Application owns snapshot/digest
functions and local ports. The outbound AI boundary adapter alone consumes generated IO/runtime
schemas and maps checked data to core records. The module index exposes an intentional factory/types
surface, with no service/worker/HTTP/persistence placeholder or startup effect.

**Tech Stack:** Existing TypeScript, node:test/tsx, node:crypto and Buffer; existing contracts/runtime.ts
and installed Ajv through that adapter boundary. No new package/framework/DI container or provider call.

**Spec / authority:** Approved G1-R1-r3 packet21 and its human approval; frozen V1 and wire-only
cancellation successor; docs/product/control-script-contract.md (Domain/AI IO/validation allocation);
actual tests/control-script-domain.test.ts and SHA-bound G1 baseline/ledger. Later selected policies
override matching historical proposals, but lifecycle/DB/retention execution is outside this slice.
Current authority remains G1; server/** stays HARD_PROTECTED until the exact future revision below.

### Why this slice and where it stops

| Approach | Tradeoff / decision |
|---|---|
| G2a first: eight files for content/input/boundary | Recommended engineering sequence. Produces testable useful functions without SQL/worker/HTTP coupling; leaves known API errors visible. This is not yet human implementation approval. |
| Implement all API/worker/consent/replay/recovery at once | More transaction and legacy-caller changes before a pure validated kernel exists. Deferred to exact later slices, not implicitly authorized by G2a. |

VERIFIED from current G1 source/receipts: 232 variants = 7 GREEN controls, 64 behavioral RED,
161 missing-runtime seams UNAVAILABLE; selected existing regressions 55/55 PASS. The 64 cases in the
domain file are **47 content/timing/evidence**, **5 input/context/digest** and **12 result-boundary**.
No Control Script source module exists. These are pre-code facts, not future passing evidence.

G2a does not register five Script APIs or change the three consent handlers; does not implement
Jobs/attempts/runs/publication/retry/recovery/cleanup/DB locks; does not alter schemas/contracts,
generated output, AI providers, FE, bootstrap, configuration, dependencies or canonical Git state.
Timeout120s, both7-day policies and accounting deferral remain selected facts for later slices.

### Global constraints

- Current editing scope for this planning round: this task and its recorded current-state support
  only. Do not change frontmatter authority/protected paths, tests or runtime while planning.
- Future scope requires explicit eight-path G2a approval, a recorded authority revision and fresh
  original dirty-content/HEAD/ownership/source baselines before code. Preserve the G1 receipts.
- Lift only the eight enumerated source exceptions from server/**; preserve every other inventoried
  source/protection and keep unlisted new paths unauthorized. No broad server allow or silent thaw.
- Preserve original31 groups/45 steps/six pins, G1-R1-r3 bounded text and existing64 expectations.
  Test additions below are new source-derived variants, not edits to make implementation pass.
- No generated DTO/runtime/Fastify/SQL/provider SDK imports in Domain/Application. No cross-module
  deep imports, export-all barrel, copied AI capability validator or service locator.
- Use direct OS-temp evidence outside repo or this already authorized task. Never create/recreate
  banned temporary storage, a nested repository, worktree or duplicated source tree inside ReCut.
- No .env fallback, shared Neon operation, live/paid AI, installation, branch/commit/push/stash or
  unrelated governance fix. This slice needs no DB to prove its pure behavior.
- Treat errors honestly: missing target/export = UNAVAILABLE_RUNTIME_SEAM; import/setup failures =
  UNAVAILABLE_SETUP; reached wrong behavior = RED. Never add a throwing placeholder to manufacture RED.
- Keep all old static/test scope failures visible. The earlier full-governance158/160 result has
  two protected LF/CRLF lifecycle failures; do not weaken that checker or claim full PASS/DONE.

### Exact future file map and dependency order

All paths below are relative to server/src/modules/control-script/. They are absent/planned.

| File | Owner/layer | Real responsibility / dependency |
|---|---|---|
| domain/model.ts | BE / Domain | Core-owned JSON, scene/content/setup/evidence/source/input/context/provenance records consumed by real validators; no future Job/service records. |
| domain/errors.ts | BE / Domain | Safe ScriptValidationError and boundary-classification error; no HTTP status/requestId or raw provider payload. |
| domain/content-validation.ts | BE / Domain | Complete toMilliseconds and validateScriptContent; imports own model/errors only. |
| application/input-snapshot.ts | BE / Application | JSON-data copy/presentation plus exact input/context hashes; imports core types/errors and node:crypto. |
| application/ports/provider.ts | BE / port | Readonly ScriptProviderDescriptor used by the result expectation. Defer unused request/factory implementations to the worker slice. |
| application/ports/result-boundary.ts | BE / port | ScriptResultExpectation and ScriptResultBoundary with core-owned input/result types. |
| adapters/outbound/ai/result-boundary.ts | BE / adapter | Frozen IO validation, identity/provenance/domain/projection checks, checked transport-to-core mapping and detached result. |
| index.ts | BE / public module entry | Explicit createScriptResultBoundary factory and necessary type exports only. Never export concrete adapter classes or fake createControlScriptModule. |

Create each type/error/port file together with the first real function that consumes it. No empty
future module. Within the module, Domain <- Application <- Adapter; index exposes the approved
factory, not an alternate import path for core code to reach adapters.

### Interface contract for the implementer

Core types own their structural business meaning; import no generated alias to define them.
Retain complete source snapshots for evidence pointers, not just the few fields a current test reads.

| Core type | Required meaning |
|---|---|
| ScriptJsonValue | Finite JSON numbers, strings, booleans, null, ordered arrays and string-keyed objects. Optional absence is distinct from a present undefined/function/symbol value. |
| ScriptScene / ScriptContent | Frozen scene/content fields, exact nine roles; cta is a string and may be empty. Logical IDs remain strings under the existing Id rule, not a new UUID-only type. |
| ScriptSetupSnapshot / ScriptEvidenceSnapshots | Full approved Setup and authoritative Profile/Setup/selected-Angle snapshots, including optional/open voiceConfig JSON. Preserve every accepted value. |
| ResolvedScriptInput | control-script-v1, taskId/projectId and full approved Profile/Setup/selected Angle with confirmedAt. No encoder-version, Job payload, run metadata or replay sidecar added. |
| ScriptContextIdentity | profileId/profileVersion/setupId/setupVersion/angleId/angleBatch/angleGenerationId. Ignore a supplied contextDigest when computing the tuple digest. |
| ScriptProvenance / ValidatedScriptResult | Frozen provenance/result meaning in core-owned records; no persisted Script identity/status or provider raw blob. |
| ScriptProviderDescriptor | readonly provider/model/modelVersion/promptVersion/configurationVersion/simulated. model is private; provenance has modelVersion, not model. |

Cross-file signatures to preserve:

~~~typescript
// domain/content-validation.ts
toMilliseconds(seconds: number): number;
validateScriptContent(content: ScriptContent, setup: ScriptSetupSnapshot,
  sources: ScriptEvidenceSnapshots): void;

// application/input-snapshot.ts
copyScriptJson(value: unknown): ScriptJsonValue; // internal module helper, no sorting
prepareScriptInput(input: ResolvedScriptInput): ResolvedScriptInput;
scriptInputDigest(snapshot: ResolvedScriptInput): string;
scriptContextDigest(projectId: string, context: ScriptContextIdentity): string;

// application/ports/result-boundary.ts
interface ScriptResultExpectation {
  readonly acceptedInput: ResolvedScriptInput;
  readonly inputDigest: string;
  readonly descriptor: ScriptProviderDescriptor;
}
interface ScriptResultBoundary {
  assertInput(input: ResolvedScriptInput): void;
  parseResult(raw: unknown, expected: ScriptResultExpectation): ValidatedScriptResult;
}

// public factory, implemented by outbound adapter and explicitly exposed at index.ts
createScriptResultBoundary(): ScriptResultBoundary;
~~~

ScriptValidationError extends Error and carries only kind=input|content plus readonly safe
field issues (path/reason, never raw values). Domain errors do not decide HTTP422 or Job retry.
ScriptBoundaryError extends Error and has code in the four existing classifications below;
the future caller, not this validator, owns public Error/requestId/retry/Job transitions.
No new public code is introduced by choosing private structural types.

### Fixed algorithms, values and failure precedence

**Content/timing:** Require finite nonnegative seconds; reject unsafe integer-ms conversion or
abs(seconds*1000 - round(seconds*1000)) > 0.000001. Compare rounded ms thereafter. Reject a
collapsed/zero/reversed interval; first0, last exactly Setup duration, adjacent boundaries equal.
Direct domain calls still enforce scene1..20, unique IDs and order=index, including corrupted
typed fixtures. Keep field limits/enums in the frozen schema boundary rather than inventing a
second JSON Schema. Empty speech/caption remains valid; visualDirection must be nonblank.

Language/duration/CTA match the original accepted Setup; absent Setup CTA means content.cta="" and
no CTA role/isCTA. With CTA, at least one isCTA scene quotes that exact text. One visible product
is required; do not force all roles. Resolve every evidence pointer against the passed original
snapshots, never a current DB/context. Check compatible grounded material for PROOF/OFFER and
reject unsupported clinical/safety/performance assertions in every text/direction, even if an
unverified input claim repeats them. Existing frozen disclaimer wording must remain valid:
a blanket keyword ban for "lâm sàng" would reject the positive corpus. Use general source/policy
checks, not fixture IDs/product names/digest allowlists. This bounded conservative corpus is not
a universal language/clinical classifier; arbitrary natural-language constraints are not a new
NLP service in this slice. A genuinely new business policy needs its own explicit decision.

**Pointers:** Start with /; reject malformed ~ escapes; decode ~1 then ~0, use own properties only,
and bound array indices. Object keys are exact, including legitimately empty/escaped/numeric-looking
keys. Reject missing/inherited paths. Evidence string equals source string exactly; nonstrings use
JSON.stringify of the actual referenced value without re-sorting, trimming or type coercion.

**Presentation:** copyScriptJson rejects non-JSON/cyclic/accessor data without invoking getters,
dropping fields or converting values to null. Preserve ordinary JSON own keys safely as data,
including __proto__, without prototype mutation. prepareScriptInput then recursively orders object
keys by a<b/a>b UTF-16 comparison; arrays/values/absence stay fixed and caller input is unmodified.
Integer-index own keys retain native ECMAScript/JSON.stringify enumeration behavior; do not create
a competing text serializer to force lexical integer-key order. No localeCompare, NFC/trim/case
normalization, new field or replacement of the legacy shared canonical helper.

scriptInputDigest hashes UTF-8 JSON.stringify(the exact supplied snapshot); it does NOT prepare or
sort it again. Therefore the original unsorted fixture still hashes600e6c09cf40e6e420ef2f9170c3f88f308039287a79cfb5fb7df1e0bd811889.
scriptContextDigest hashes JSON.stringify(["control-script-v1",projectId,profileId,profileVersion,
setupId,setupVersion,angleId,angleBatch,angleGenerationId]); no descriptor or contextDigest member.
Prepared UUID A/B remain2610 bytes and retain the two exact input/context vectors in G1 tests.

**Boundary:** Existing provider adapters already decode their JSON text. This boundary accepts the
frozen structured result object; strings/null/arrays, including a valid JSON-text string, are invalid
result shape. Do not add permissive repairs or strip unknown fields to make a result pass.

| Order | Validation | Failure |
|---|---|---|
| 0 | Internal expected snapshot/descriptor are trusted and consistent; assertInput validates frozen approved/selected shape and project/profile/setup references without DB ownership claims | Safe ScriptValidationError(kind=input); no invented public input code or provider blame |
| 1 | Detached JSON data and frozen ControlScriptGenerationResult schema; unknown/required/enum/scalar constraints | AI_SCHEMA_INVALID |
| 2 | result.taskId equals expected.acceptedInput.taskId | AI_IDENTITY_MISMATCH |
| 3 | provider/modelVersion/promptVersion/configurationVersion/simulated/inputDigest equal trusted expectation | AI_PROVENANCE_MISMATCH |
| 4 | Pure content/evidence/Setup/claim invariants against original accepted input | AI_SCRIPT_OUTPUT_INVALID |
| 5 | UTF-8 JSON.stringify({expectedRevision:1,title:content.title,scenes:content.scenes}) <=65536 bytes | AI_SCRIPT_OUTPUT_INVALID |

Scope catches by stage: raw-output JSON-copy/schema failures map to AI_SCHEMA_INVALID; content
validation failures map to AI_SCRIPT_OUTPUT_INVALID; malformed trusted expectations stay internal
input errors. The JSON-copy helper's kind=input does not turn a raw-output shape failure into a
content error. Use contracts/runtime.ts only in the outbound adapter. Catch expected ContractViolation/domain
errors into their fixed classification; an unrelated programming error is not silently relabeled
as provider invalidity. No raw Ajv/provider text or content in safe error messages. Do not strengthen
frozen Id to UUID or Provenance.inputDigest to64hex: "untrusted" is schema-valid but mismatched
provenance; consent's64hex context rule is a different boundary. Preserve provider createdAt and
simulated values; no Date.now provenance replacement. Return fresh mapped core data with no mutable
alias to provider raw/expected snapshots. No HTTP/DB/provider request occurs in these functions.

### Review Focus — five additional source-derived test pins

All additions are PROPOSED for tests/control-script-domain.test.ts after authorization; preserve
the original64 titles/assertions and G1 hash/receipt. They add no new public behavior.

| Variant label / owner | Added assertion beyond current64 | Task |
|---|---|---|
| G2A-RF-01 / TC010,PM002 | Non-JSON values/cycles fail input validation without coercion or mutation; integer-like/Unicode keys stay deterministic; __proto__ remains own data, inherited toString is not evidence | 2 |
| G2A-RF-02 / TC010 | Valid JSON-text result is still invalid shape; bad schema+bad identity gives schema error; valid schema/bad identity beats provenance; provenance beats semantic failure | 3 |
| G2A-RF-03 / TC009,TC010 | Mutating raw result after parse cannot mutate accepted core result; expected input/descriptor remain unchanged | 3 |
| G2A-RF-04 / TC028 | ~2/trailing~ and missing/inherited/out-of-range array paths reject; escaped own keys and exact string/nonstring values pass; no decodeURI/canonical-value substitution | 1 |
| G2A-RF-05 / TC024 | Otherwise valid editable projection exactly65536 UTF-8 bytes passes,65537 fails; full-result/provenance size and JS string length are not the projection budget | 3 |

No universal claim coverage is inferred from these pins. Add the safe-disclaimer and unsafe
assertion literal counterexamples needed by the existing content corpus; do not broaden product
policy or implement a model-based reviewer.

### Task 0 — Preflight and explicit source authority (before any implementation)

**Files:** Task/current-state only until approval; then exactly the eight source exceptions above
and the existing domain test for the declared new variants. Existing other three suites are oracles,
not editing targets for this slice.

- [ ] Obtain explicit G2a implementation approval; a request for this plan or review APPROVE is not it.
- [ ] Record exact permission revision, preserve G1 test/source/policy pins and original dirty work.
  Capture a fresh G2a authority/ownership/HEAD/content inventory in ordinary OS-temp before edits;
  do not rewrite G1's baseline to match the expanded scope.
- [ ] Check actual contracts/module/test hashes against G1 and confirm no unexpected source drift.
  Run the existing domain file once; expected current result is64 missing-seam UNAVAILABLE/exit1,
  not behavioral RED. No dummy export/stub or invented RED.
- [ ] Pin added RF variants against their canonical source before writing their code. Save per-step
  actual command/results. Do not invoke Docker/migrations/backend main/live providers for preflight.
- [ ] Keep the existing execution method: A0 writes, read-only final reviewer. No new branch/worktree
  or commit step is authorized; preserve the earlier unrelated dirty paths.

### Task 1 — Pure model/errors and complete content validation (47 existing cases)

**Files:** Create domain/model.ts, domain/errors.ts, domain/content-validation.ts; add RF04 and any
source-required disclaimer witnesses only in tests/control-script-domain.test.ts.

**Interfaces:** Produces core content/setup/evidence/source records, ScriptValidationError,
toMilliseconds and validateScriptContent for Tasks2/3. No provider/Job/HTTP record added unused.

- [ ] Write the pointer/disclaimer variant assertions first. They call the real functions; keep
  original47 content cases. Note absent-module UNAVAILABLE honestly until complete exports exist.
- [ ] Implement core records/errors alongside the first usable validators; no type-only milestone
  or throwing placeholder is counted as working feature.
- [ ] Implement toMilliseconds, then complete timeline/scene/Setup/product/CTA checks using the
  fixed values above. Reject invalid input rather than repairing order/timing/content.
- [ ] Implement pure own-pointer/value/grounding/claim checks and preserve the supplied snapshots.
  Do not import or call private AI checkCandidate/generateControlScript as the BE validator.
- [ ] Run the complete domain file; at this checkpoint expect the original47 content variants GREEN,
  five snapshot and12 boundary variants still missing-seam UNAVAILABLE; new Task1 variants GREEN.
  Only claim reached behavior as RED/GREEN. Inspect failures, never change expected values to fit code.
- [ ] Check type/import boundaries for these files. This task is independently rejectable on content
  invariants even before hashes/result boundary exist.

Run: node --import tsx --test tests/control-script-domain.test.ts
Expected overall exit1 at this intermediate point because other slices remain absent, not because
a content case is allowed to stay wrong. Record per-variant results rather than console counts alone.

### Task 2 — JSON snapshot presentation and exact digests (five existing cases)

**Files:** Create application/input-snapshot.ts; extend used core JSON/input/context types and safe
input issues in model/errors; add RF01 assertions in the existing domain test.

**Interfaces:** Consumes Task1 core records/errors; produces copyScriptJson, prepareScriptInput,
scriptInputDigest and scriptContextDigest. Task3 consumes the JSON copy and exact accepted digest.

- [ ] Add finite/JSON/own-data/array-order/type/absence variants before implementation. No changes
  to the protected shared fixture or expected original/A/B digests.
- [ ] Implement JSON-data copy/validation and source-preserving presentation. Test the explicit
  UTF-16 order ['A','a','nested','z','é','中'] and native integer-key behavior independently.
- [ ] Implement the two exact SHA256 formulas; do not route scriptInputDigest through prepare or
  include _commandReplay/_csExecution/config/provider/time in a hash.
- [ ] Run the complete domain file: original47+5=52 GREEN;12 boundary variants still UNAVAILABLE;
  all new Task1/2 variants GREEN. Confirm caller input unchanged and A/B byte lengths2610.
- [ ] Review that hash/presentation has no environment/locale/clock/storage dependency and preserves
  original unsorted-fixture600e... alongside prepared A/B vectors. Do not edit legacy helpers.

### Task 3 — Ports, independent result boundary and real public factory (12 existing cases)

**Files:** Create application/ports/provider.ts, application/ports/result-boundary.ts,
adapters/outbound/ai/result-boundary.ts and index.ts; extend already-used core result/error types.
Add RF02/RF03/RF05 in the existing domain test only.

**Interfaces:** Consumes Tasks1/2 functions; produces ScriptProviderDescriptor, ScriptResultExpectation,
ScriptResultBoundary, ScriptBoundaryError and createScriptResultBoundary. The factory has no arguments,
network/default provider, app initialization or global configuration side effect.

- [ ] Add shape/combined-failure/detached-return/projection-limit assertions first. Confirm the
  exact65536/65537 fixtures satisfy frozen per-field/schema/content constraints before attributing
  rejection to projection size. No hardcoded invalid fixture disguised as a size test.
- [ ] Declare the consumed descriptor/expectation port types. Do not introduce unused provider
  factory/worker methods, SDK configuration classes or token/cost/quota types.
- [ ] Implement checked input/result mapping in the adapter with the exact precedence table.
  Preserve identity/provenance fields and input/data immutability, without whole-payload logging.
- [ ] Explicitly expose the working boundary factory/types at index.ts. No export-all or dummy
  createControlScriptModule/service/worker constructor to make other suites load.
- [ ] Run the full domain file: all original64 and new RF variants GREEN, no unavailable/skip/TODO.
  Verify identity/schema/provenance/domain codes individually; no generic invalid-output collapse.
- [ ] Import the public index and confirm it acquires no resource, calls no provider and adds no
  listener/timer/worker. Review static dependency direction manually as well as with the checker.

### Task 4 — Regression, preservation, independent review and delivery

- [ ] Run typecheck, focused changed-file lint, contracts validate/check, boundaries, docs,
  task metadata and original G2a inventory/authority preservation. Never generate contracts in G2a.
- [ ] Run the seven existing selected BE regression files from G1; expected55/55 PASS. They must
  not be weakened or replaced with new mock handlers.
- [ ] Run the unchanged232-variant corpus once at final review if owned Docker is available;
  do not run it for every pure-function edit. For the original pinned cohort only, the inferred
  target is71 GREEN /64 RED /97 missing-runtime UNAVAILABLE; added RF tests are a separate count.
  API/SQL absence is expected, not a reason to mock them GREEN or edit bootstrap. If Docker/setup
  is unavailable, record that limit and never substitute shared Neon or claim SQL proof.
- [ ] Obtain independent review bound to the exact source/test diff. Resolve real findings within
  approved scope (up to three repair cycles per issue); preserve behavior or request the exact new
  policy/path only when genuinely required.
- [ ] Re-read/update current-state in place after applicable verification, record exact commands,
  exits/warnings/coverage and source hashes; retain original G1/G2a before snapshots and receipts.
- [ ] Report G2a validation slice only. Full CS-BE-01 stays PARTIAL while API/worker/SQL/races/recovery
  remain incomplete. Stop here; later slices need exact source approval, not inherited G2a authority.

Portable final commands (to execute after implementation approval, not during planning):

~~~powershell
node --import tsx --test tests/control-script-domain.test.ts
npm.cmd run typecheck
node scripts/contracts.mjs validate
node scripts/contracts.mjs check
node scripts/check-boundaries.mjs
node scripts/check-docs.mjs
node scripts/check-task-scope.mjs --task CS-BE-01 --validate
git diff --check
~~~

Focused lint uses only the actual eight source paths and the existing domain test, with installed
eslint.cmd (no npx installation). Existing BE regression command preserves the exact seven G1
files: backend-architecture, auth-config, auth, database-config, error-handling, foundation and
backend-swagger under tests/. Original-inventory scope proof is separate from metadata validation;
use the preserved authority-bound snapshot and canonical checker rules, never an after-edit snapshot.

### Definition of done and STOP / handoff

| G2a acceptance | Required evidence |
|---|---|
| Pure validation/input/boundary | All original64 plus declared RF tests GREEN, zero missing seams/skip/TODO in that target |
| Architecture | Core owns records; only outbound adapter imports generated/runtime schemas; only real public factory/types exported |
| Compatibility/preservation | Frozen/schema/generated/AI/FE/legacy/bootstrap/package/env/Git/test expectations unchanged; exact G2a scope passes |
| Regression |55 selected existing regressions PASS; no unexpected new failures; original232 cohort outcome reported honestly |
| Review | Source-bound independent review, no unresolved material finding |
| Delivery | Current-state/task record actual slice/final limits; full feature remains PARTIAL |

STOP the affected operation for frozen-source drift, unauthorized ninth production path, required
legacy/SQL/wire/security/product-semantic change, unsafe data/Git operation or inability to preserve
original evidence. Complete independent in-scope tasks; do not downgrade source/test protections.
Missing service/worker/export outside these8 is an expected later-slice limit, not scope expansion.

Self-review completed for this proposal: all47/5/12 test categories have an owner; type/signature
consistency checked; five RF classes assigned; exact values/error precedence pinned; no implementation
body, interface-only deliverable, unused SDK wrapper or implementation approval fabricated.
Fresh read-only builder check returned "nothing important left" on the written proposal. The
stage-scoped catch clarification above resolves a self-review detail, not a new business choice.
No execution-method choice is asked again. Human review/explicit eight-path G2a approval remains
the next gate.

<!-- CS-BE-01-G2A-PLAN-20261024:end -->

## G2a planning report — 2026-10-24

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PLAN PREPARE / PARTIAL. Detailed G2a implementation proposal delivered for review; implementation permission not granted.
- **SUMMARY:** Eight exact files, three independent functional units (47/5/12 existing cases), core/adapter interface and error separation, JSON/pointer/hash/size rules, five proposed RF classes, staged commands, acceptance and stop gates. Builder reports no consequential unanswered question. Native A0 writer/read-only review method retained.
- **FILES CHANGED:** This already dirty task and docs/report/current-state.md (existing recorded documentation support). No runtime/test/fixture/contract/generated/schema/AI/FE/package/environment/Git changes. All other initial dirty paths preserved.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Current frontmatter/authority unchanged; all eight proposed source paths remain protected. No new source or test file, no dependency/branch/worktree/commit operation.
- **VALIDATION:** Planning-only docs/metadata/original inventory/scope/content/authority/whitespace and offline contracts validate/check all exit0; original573 other files, metadata and snapshot bytes are preserved. No feature or DB/provider test rerun. Final receipts are saved in the external planning round. Existing G1 baseline/test hashes were freshly matched, not relabeled as a new run. Existing Markdown57/budget32/temporary excess25 and newline notices remain applicable if emitted by final checks.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original G1 remains approved/source-bound232 (7/64/161),55 selected regressions PASS. G2a target64 and proposed RF additions are not implemented/run. Projected71 GREEN/64 RED/97 UNAVAILABLE applies only to the original cohort after future successful G2a, not current evidence or complete feature proof.
- **SELF / BUILDER REVIEW:** Spec/step/type/review-focus/proportion self-review complete. Fresh read-only builder verdict "nothing important left"; explicit catch-stage clarification recorded. No human implementation approval or runtime quality guarantee fabricated.
- **BLOCKERS:** Exact eight-path G2a source authority is still required. Known two protected governance lifecycle failures remain separate; later API/worker/SQL/race/recovery proof remains pending.
- **FOLLOW-UP TASKS:** Human reviews and explicitly authorizes the concrete G2a scope, then capture a new authority-bound baseline before any code. Do not reinterpret a planning request or static review as permission.
- **CURRENT-STATE UPDATED:** YES; next-work pointer/proposal readiness updated, G1/runtime facts unchanged.

Final proposal section SHA256(LF): e60c95d1231388c410ddfacb2339d84836651ed3917ef9d263623bcc42d0b2ee. Scope/status metadata remains the original G1 authority. No plan hash is used as a self-validating permission token.


<a id="cs-mvp-plan-20261024"></a>
## CS-MVP-M1 — One end-to-end implementation package — PLAN REVISION

> Current planning direction: user accepted the simplification and requested "tôi đồng ý, với bạn,
> hãy chỉnh lại kế hoạch". This revises the roadmap and acceptance proposal, not current runtime,
> frozen sources or test code. The old eight-file G2a gate is superseded as the execution roadmap.
> A0 remains sole writer with one final read-only review; do not request approval for each internal step.

**Goal:** Deliver the five real Script APIs with fake-provider generation, PostgreSQL persistence,
editing and confirmation. Test through API/unit/owned PostgreSQL. Keep the existing DB design.

**Architecture:** A small Clean/Hexagonal module: pure domain validation, application service/worker,
provider/repository ports, HTTP/AI/PostgreSQL adapters and composition DI. Separate responsibilities
where actually used; no empty future modules, distributed ownership protocol or framework install.

**Stack:** Existing TypeScript/Fastify/Drizzle/PostgreSQL18/node:test/tsx/Testcontainers and existing
deterministic Script provider. Fake is the explicit Script default; do not activate live providers.

**Authority:** The human approved the simplified direction, including deferring advanced work and
encapsulating snapshots. The transport/test details below are the concrete proposal for one complete
package approval before code. Existing G1 source permission is unchanged; server/** and contracts
remain protected today. No old FROZEN manifest, accepted migration or recorded baseline is rewritten.

### 1. MVP scope and supported operating model

| Keep in M1 | Defer to a later task/release |
|---|---|
| Generate fake -> validate -> atomically persist Script/scenes/run/Job -> read/edit/confirm | Consent cancellation of RUNNING Jobs and observation of cancelled executions |
| Ownership, safe DTO/errors, original approved context, immutable approval/history, revision conflicts | Seven-day command-result replay/markers, late-result metadata and hourly cleanup |
| Generation Idempotency-Key on existing jobs; basic Job GET/retry/cancel semantics | Cross-instance restart takeover, liveness evidence, boot inventory and old-writer ownership protocols |
| Simple project-row locking, atomic writes and exact Job/run/attempt/status guards | Specialized network/COMMIT-ack-loss reconciliation and exhaustive distributed fault combinations |
| Finite configurable120s attempt timeout, latency if observed, max3 attempts and explicit retry | Persisted dispatch-admission clocks, deadline round-trip calculus, token/cost/quota features |

Supported model: one backend worker process for one DB, including during restart; do not run
overlapping worker instances on different ports against that DB. Concurrent HTTP requests in that
process are still supported and must serialize correctly. This assumption is explicit, not a claim
that missing distributed recovery/fencing has been proved safe.

Draft edits are allowed. A mutation that changes the approved Script context is temporarily blocked
while a CONTROL_SCRIPT Job is QUEUED/RUNNING: changed Profile/Setup/Angle approval, and a genuinely new
Angle generation because it replaces the authoritative latest batch. Exact existing confirmation or
Angle generation replays which change nothing retain their old no-op behavior. The gate runs inside
the same project-locked transaction as the mutation; an HTTP precheck outside the transaction is not
sufficient. Result publication still rereads context and exact execution guards defensively.

### 2. Concrete MVP wire reconciliation — forward successor, not rollback

The wire-only cancellation-v1.1 is already FROZEN; it currently advertises consent. Its bytes remain
immutable. Before implementing the changed MVP behavior, activate a reviewed forward successor
proposed as contracts/frozen/control-script-mvp-v1.2.json under CS-CONTRACT-CANCEL-02 authority.
This alignment and the BE implementation are milestones inside one human-approved package.

Proposed exact semantic changes, with the same routes/operationIds and success DTOs:

| Operation | MVP request/response rule |
|---|---|
| Three upstream confirmations | Optional absent/closed{} body. Old consent envelope is unsupported in M1 and rejects422 VALIDATION_ERROR; never ignore it or imply cancellation. A valid changed approval with active Script work rejects409 SCRIPT_GENERATION_ACTIVE without effects. Unchanged valid confirmation remains200. |
| GenerateCreativeAngles | Keep generation key/replay and202 DTO. A new generation is409 SCRIPT_GENERATION_ACTIVE while Script work is active; existing read-only same-key replay stays valid. |
| SaveControlScript PUT | Keep expectedRevision/title/scenes and200 DTO; remove mandatory Idempotency-Key/replay guarantee in this MVP revision. Extra legacy header does not confer replay semantics. A duplicate changed draft request with old revision returns409 SCRIPT_REVISION_CONFLICT; a repeated fork may return409 SCRIPT_NOT_EDITABLE because its newer draft now exists. GET state/version recovers actual state after a lost response. |

This is an intentional scope/compatibility revision, not evidence that old replay tests were wrong.
An unchanged eligible save remains a no-op. Generation still requires an Idempotency-Key and must
return the original Job for the same current context; it is not removed with save-command replay.
Save/confirm still block active generation and preserve approval/lineage/current-context rules.

The successor authorizes exactly the affected five operation deltas (three confirm, Angle generate,
Script save), retaining26 operations,49 foundation definitions, Auth, internal AI IO, existing200/
202/default DTOs and immutable predecessor lineage. Keep historical consent component definitions
as deferred definitions if retaining them avoids unnecessary source churn; MVP operations do not
reference/accept them. Do not silently remove old manifests or relax the freeze guard globally.
Both operation-freeze verification and contract-only inventory checks must honor only the pinned
effective successor digest for the changed save operation; unknown overrides remain rejected.
Generate public types only after source validation. Internal generated bytes stay unchanged.

Audit actual consumers before activation. Current FE consent activation is blocked and Script
runtime absent; this is not permission to modify FE. Document unsupported consent and save-response
recovery in the semantic SOT/registry so Swagger/generated types do not promise the old behavior.

### 3. Snapshot factory: one safe application entry

Proposed sole business entry in application/input-snapshot.ts:

~~~typescript
createScriptSnapshot(rawInput: ResolvedScriptInput): ScriptSnapshot;
// ScriptSnapshot is a readonly, factory-branded bundle:
// { snapshot: ResolvedScriptInput, inputDigest: string }
// The brand belongs to the bundle/type, never to the frozen AI input JSON.
~~~

The factory validates JSON data, makes a detached deterministic snapshot and computes its digest
together. Preserve arrays/exact scalar values/absence; order object keys deterministically using
the existing UTF-16/native JSON.stringify presentation rules, not localeCompare or trim/coercion.
The bundle is immutable; pass a detached stable copy to an untrusted provider where needed.
Generation/repository/worker ports consume the bundle, not an arbitrary raw object plus separately
supplied digest. After JSONB reads reconstruct through the same factory and check the stored digest.

The same prepared snapshot is saved as accepted input, sent to the provider and used for result
validation. No caller remembers to prepare before hashing. For generation replay choose the existing
Job identity before constructing its candidate snapshot; do not create a fresh taskId and then
compare its digest with the old Job.

Preserve frozen provenance: SHA256(UTF8(JSON.stringify(exact snapshot received by AI))). No AI helper,
shared canonical-json implementation or internal schema change is needed. Keep a raw hash helper only
as an internal compatibility primitive; do not export it through the module's business entry or use
it directly in service/worker code. The600e... vector remains historical/raw compatibility evidence,
not the required digest of the normalized business factory. A/B canonical vectors remain useful.
Context digest remains the fixed frozen tuple, not a hash of the entire Job/sidecar/config.

Required factory tests: key-reordered equivalent inputs -> same bundle digest; array order/value/
type/absence changes -> different input; JSONB roundtrip -> same digest; SHA(JSON.stringify(snapshot))
equals bundle.inputDigest; exact provider input/provenance agrees. No new DB column/codec field in AI IO.

### 4. Small execution and persistence rules

- Resolve latest approved Profile/Setup and selected current Angle; keep newer unapproved drafts
  from replacing accepted references. Record one QUEUED Job/immutable snapshot before202.
- Claim under project->Job->run ordering, increment attempt once, record run ID/attempt association
  in existing JSONB and release transaction before awaiting fake provider. No new table/lease.
- Validate raw result schema -> task identity -> trusted provenance -> domain/content ->64KiB edit
  projection. Preserve separate error codes. Core knows no HTTP requestId/SQL/generated DTO/SDK.
- Publish Script/scenes/run success/CONTROL_SCRIPT Job result in one transaction after authoritative
  context/status/attempt/run reread. Rollback leaves no partial artifact. A terminal success is
  never overwritten by failure; stale or old timed-out completion cannot publish into a new attempt.
- Keep original source/provenance and one current approval. Save uses optimistic expectedRevision;
  changed approval forks a new version; confirmation atomically supersedes the prior baseline.
- Generic cancel still supports QUEUED/FAILED_RETRYABLE/repeated CANCELLED and rejects RUNNING.
  With the upstream gate, M1 does not need cancelled-running-result metadata or a receipt carrier.
- Timeout is a simple per-attempt in-memory budget starting at provider invocation. Late data for
  an already failed attempt is discarded. latencyMs is observed invocation-to-settlement or NULL
  when unknown, never a guessed120000; recording time is not remote provider completion.
- After a nonoverlapping restart and successful bind, close valid interrupted Script work failed
  according to remaining attempt budget; preserve committed success, create no synthetic run and
  do not automatically call AI again. Unknown associations fail closed/report an anomaly.
- A required DB write failure is reported safely; failure recording is best effort with exact state
  guards. If storage remains down, startup recovery after DB restoration closes interrupted work.
  No in-process reconnection/takeover guarantee is advertised. Retry is explicit and reuses Job/input.

### 5. Rebase acceptance before code, preserve the full G1 history once

Current232 variants and their7/64/161 results remain VERIFIED HISTORICAL_FULL_SCOPE_G1, not an MVP
test result or proof that all advanced work is necessary. Do not erase or rewrite those receipts.

Before editing any of the four untracked suites, preserve their complete bytes once in a proposed
approved tracked evidence file tasks/evidence/CS-BE-01-g1-baseline.json (source/hash/old authority and
case disposition), plus the existing OS-temp original snapshot. Do not rely on Git HEAD to recover
untracked source. No new Markdown/test-copy tree, no banned storage or permanent duplicate runtime.

Then revise the same four active test files to the MVP Test Contract below. Retired advanced
assertions stay in the preservation record/backlog, not as skipped/conditionally disabled tests in
the MVP suite. No npm-runner change is needed. This is an explicit human scope/version revision
before code, not deleting tests to excuse an implementation defect.

| Original source family | MVP disposition |
|---|---|
| TC001..015,017..020,024..030 | Keep fundamental intent; split TC008 to generation-key validation and revision-only save; replace TC013 receipt-only expectation by true no-op; TC027 has no save-ledger replay branch. |
| TC016; JB001..006; RP001..013; EX001..008 | Defer saved-command outcome replay/ledger/expiry/compaction. Relevant revision/idempotent no-op basics get new MVP cases instead of pretending to satisfy old snapshots. |
| TC021..023,031; DS001..006; PF001..012; PM001..016 | Split: keep simple attempt/status/context/atomicity/digest/time/isolation guards; defer consent clocks, late metadata, distributed/live-writer recovery and specialized fault protocols. |
| CC001..012; OWN001..011 | Defer consent/advanced ownership protocol as their original meaning. Draft/no-op safety, basic startup cleanup and same-instance late-attempt guards have explicit MVP cases. |
| DBF001..004; DBR001..003 | Keep basic rollback/no committed-success overwrite and manual bounded retry. Defer automatic persistence-reconnect/commit-ack-loss reconciliation and overlap-process proof. |
| G2a/RF proposals and low-level600e... test | Old eight-file approval roadmap is superseded. Reuse useful pure validation tests; factory becomes business oracle; raw digest is compatibility-only. Exotic JS-object hardening is not a new MVP service. |

### 6. MVP Test Contract v2 — before implementation

Each group must have concrete variants/assertions in the existing API/domain/application/owned-DB
files before its code. Reuse safe G1 controls; never return fake HTTP success for missing routes.
Physical fixtures follow current mappers: Profile/Setup use approved; Script approval maps confirmed.

| New group | Required acceptance |
|---|---|
| CS-MVP-001 | All five Script and three Job APIs: valid owned positive control, missing/invalid Bearer401, other-owner/unknown404, safe Error/DTO and no unwanted writes. |
| CS-MVP-002 | Missing/unapproved/incompatible prerequisites reject exact frozen codes; newer unapproved drafts do not replace approved snapshots. |
| CS-MVP-003 | Generation key same context -> same Job/input, including completion/restart; changed context ->409; no duplicate call/allocation. |
| CS-MVP-004 | Fake execution produces one draft/scenes/run/Job result atomically, with original provenance and no automatic approval. |
| CS-MVP-005 | Schema/identity/provenance/content/size failures are distinct/final as specified; only classified transient faults use retry budget. |
| CS-MVP-006 | Empty/current/stale/history reads have correct omissions/readiness and are read-only; no private input/run/key/credential leakage. |
| CS-MVP-007 | Changed draft save increments revision only, exact scene replacement, no partial write; stale revision409; lost-response retry has no saved-outcome promise. |
| CS-MVP-008 | Eligible unchanged draft/approval save preserves public fields/time/marker with no ledger write. |
| CS-MVP-009 | Changed current approval forks once; old approval immutable/usable; newer draft blocks another fork; lost fork response recovered by GET. |
| CS-MVP-010 | Confirm latest valid draft atomically makes one baseline; current approved replay unchanged; stale/superseded/nonlatest failures. |
| CS-MVP-011 | Manual retry keeps Job/input, increments only next claim/new run, max3; queued/running/succeeded retry no-op; terminal/stale guards hold. |
| CS-MVP-012 | Generic cancellation/replay rules retained; claim/cancel race cannot resurrect cancellation or let a stale timed-out run affect a new attempt. |
| CS-MVP-013 | Changed Profile/Setup/Angle confirmation and new Angle generation block during active Script work; drafts/no-ops unaffected; consent body422, no silent cancel. |
| CS-MVP-014 | Scene/final-Job/save/confirmation SQL faults rollback; actual project-lock observations prove basic concurrent generation/save/confirm/approval serialization. |
| CS-MVP-015 | Single-instance nonoverlapping restart closes valid interrupted work without resend/false success/synthetic run; malformed association and bind failure fail safely. |
| CS-MVP-016 | Factory canonical equivalence, JSONB/provider digest agreement, scalar/array integrity and input/result alias isolation. |
| CS-MVP-017 | Parser/media/UTF8 65536/65537 and domain1..20/timing/CTA/evidence/claims corpus; no claim of universal language/clinical validation. |
| CS-MVP-018 | Production-shared DI uses fake by default, one app-owned pool, no provider await inside transaction, bounded shutdown and accurate Swagger labels; legacy BE behavior/regressions preserved except the documented MVP gates. |

MVP green counts are derived after the new variants are written and run; do not reuse the old232
count or promise an arbitrary number in advance. Original old-branch baselines remain immutable.

### 7. One approval envelope, two owner authorities, no per-eight-file gates

Read the current MVP section/frontmatter, applicable source contracts/callers and active MVP tests
first. Load old G1/G2a decisions only for a concrete lineage/debugging question; do not reload the
entire historical dossier or rerun full suites after every file. Keep scope/hash outputs automated
and compact.

One future explicit package go/no-go covers the proposed semantics, test rebase, forward-contract
alignment/freezing and complete BE implementation below. Record that same approval in the existing
CONTRACT and BE tasks; execute the owner milestones sequentially without another human checkpoint
for each work unit. A0 automates one original dirty/source snapshot at package start and final checks.
If the canonical checker needs per-owner metadata bindings, derive/capture them automatically while
preserving the original inventory; a hash is not a new human decision or a replacement baseline.
Do not edit AGENTS/checkers to invent a global bypass. Ask only for genuinely new intent/owner,
protected files outside this envelope, destructive/security/paid/production effects.

Future CONTRACT scope: existing CS-CONTRACT-CANCEL-02 record; new frozen/control-script-mvp-v1.2.json;
public OpenAPI; scripts/contracts.mjs; its governance test; authorized public/internal generation;
semantic SOT/registry and task/current-state bindings. Original V1/Auth/cancellation-v1.1, foundation,
internal AI source and accepted migrations stay immutable. This is a forward version, not a thaw.

Future BE source permission is scoped to server/src/modules/control-script/** plus the exact
integration paths below, existing four Script test files, preservation evidence JSON, task and
current-state. Expected module files are model/errors/content-validation, input-snapshot, provider/
repository/result-boundary ports, service/worker use-cases, PostgreSQL/provider/result-boundary/HTTP
DTO/routes adapters and index. A real local helper inside this feature may be added without a new
eight-file approval; no new product intent, empty module or unrelated refactor follows.

Exact expected integration paths (no auth-policy change or old-module relocation):
- server/src/app/composition/backend.ts
- server/src/app/bootstrap/start-backend.ts
- server/src/fastify-app.ts
- server/src/app/server/http.ts
- server/src/app/server/swagger.ts
- server/src/shared/persistence/postgresProductProfileRepository.ts
- server/src/shared/persistence/postgresCreativeSetupRepository.ts
- server/src/shared/persistence/postgresCreativeAngleRepository.ts
- server/src/modules/product-profile/repository.ts
- server/src/modules/creative-setup/repository.ts
- server/src/modules/creative-angle/repository.ts
- server/src/workflows/generate-product-profile/service.ts
- tests/backend-architecture.test.ts
- tests/backend-swagger.test.ts
- tests/database/backend-swagger.test.ts

Three upstream repository guards use the already-owned transaction/project lock, with an optional
transaction-local query callback injected at composition; no nested independent transaction or
cross-module concrete import. Profile confirmation currently lacks the project lock and must gain
it before an authoritative reread. Setup/Angle already lock projects. Add/map only the needed typed
SCRIPT_GENERATION_ACTIVE errors; preserve existing unrelated prerequisite/lifecycle behavior.
http/swagger edits are limited to real route inventory/documentation truth; preserve auth exemptions,
Bearer enforcement, no-store and dev/production gating. Historical freeze delivery metadata stays
immutable; the served UI must not label actually registered MVP routes NOT IMPLEMENTED.

### 8. Internal work units — automatic progression after the single package approval

- [ ] M0 Align the forward contract and approve/bind MVP Test Contract v2 inside the authorized
  package. Archive complete G1 sources once, rebase tests first and record an honest pre-code baseline.
- [ ] M1 Implement real domain/validation and the branded snapshot factory/ports. Keep core independent
  of generated transport/SQL/SDK. Verify the pure target; no placeholder service or raw-hash business API.
- [ ] M2 Implement actual repository/service/fake worker with atomic acceptance/publication, revision/
  approval, basic guards and simple timeout/manual retry/restart. Run affected owned PostgreSQL cases.
- [ ] M3 Wire all five APIs/type-qualified Jobs and the transaction-local upstream gates. Exercise
  production composeApp, all operations/auth/owners and actual Swagger requests/labels.
- [ ] M4 Run full active MVP corpus, old selected BE/DB regressions, contracts/type/lint/boundaries/
  docs/scope/preservation; one independent final review and an in-place current-state update.
  Known unrelated governance failures remain explicit, not silently fixed or called PASS.

No human stop between M0..M4 for a normal in-scope implementation choice. Code/test/schema surprises
still use the existing AUTO_RESOLVE/SELF_EXPAND/HARD_STOP rules, not unlimited source access.
No Git write, provider activation, FE/schema/migration mutation is included in implementation approval.

Definition of MVP delivery: real five-API fake-provider journey passes including edit/fork/confirm,
required active MVP cases and SQL atomicity/ownership guards GREEN, no skipped required case, no
unexpected regression, correct docs/current-state and source-bound final review. Deferred production
features are plainly absent, not implied working. Advanced requirements are a later backlog and do
not block delivery of the explicitly revised MVP scope. Any known administrative DONE-retention
restriction is reported separately from verified MVP functionality; do not expand the MVP to
resolve it or claim a failing governance gate passed.

<!-- CS-BE-01-MVP-M1-PLAN-20261024:end -->

## MVP planning revision report — 2026-10-24

- **TASK / TYPE / STATUS:** CS-BE-01 / BE PLAN REVISION / PARTIAL. Simplified planning direction accepted; complete implementation package remains a review/approval target.
- **SUMMARY:** One five-API fake-provider MVP replaces per-eight-file G2a gates. Retain core validation/ownership/revision/atomicity/basic execution guards; defer consent,7-day replay/cleanup and overlap-instance takeover. One branded snapshot factory supplies matching DB/provider digest. Forward contract reconciliation and MVP test rebase are inside the same future approval envelope.
- **FILES CHANGED:** This already dirty task and docs/report/current-state.md, the existing documentation support path. Old bounded G1/G2a text/receipts, four test files and all other initial dirty work preserved; only owned current pointers/summary and new plan change.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No current metadata/source/test/frozen/generated/schema/AI/FE/package/environment/Git mutation. New manifest/evidence archive/source permission lists are proposed paths only; none created.
- **VALIDATION:** Docs, task metadata, original planning inventory/authority/owner/hash preservation, contracts validate/check and whitespace exit0.573 other files unchanged, old G1/G2a bounded packets and task metadata preserved. Markdown57/budget32/temporary excess25 and existing LF-to-CRLF notices remain. Final receipts retained in the external planning round. No feature/DB/provider tests rerun for documentation.
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Historical G1 remains232 variants (7 GREEN/64 RED/161 missing-runtime UNAVAILABLE),55 selected regressions PASS; unchanged code/hash, no new run claimed. CS-MVP-001..018 are a proposed rebased acceptance matrix; active MVP tests NOT_WRITTEN/baseline NOT_RUN. Original advanced assertions/backlog must be archived byte-for-byte before future rebase, not skipped to manufacture GREEN.
- **REVIEW:** One whole-plan read-only review: APPROVE_PLAN_ONLY, no material finding. Verified Angle generation as context-changing route and Profile project-lock gap; no runtime/freeze/implementation permission implied.
- **BLOCKERS:** Existing cancellation-v1.1/V1 promises require a forward successor before changed consent/save behavior; immutable predecessors stay unchanged. The one complete package approval must explicitly cover both owner milestones and source/test rebase. Known governance lifecycle failures remain separate from MVP functional delivery.
- **FOLLOW-UP TASKS:** Review the complete CS-MVP-M1 package once, then execute M0..M4 autonomously within declared module/integration/owner scope; ask only for a true new scope/policy/destructive/security/paid/deployment decision. No separate eight-file gate or renewed human hash review.
- **CURRENT-STATE UPDATED:** YES; accepted MVP direction, historical G1 status, pending contract alignment/test rebase and next-work package replaced in place. No implementation promotion.

<a id="cs-mvp-m1-approval-20261025"></a>
## CS-MVP-M1 package approval — 2026-10-25

**Human instruction (verbatim):** "Commit G1 trước, rồi duyệt gói CS-MVP-M1, dừng sau M0, dùng v1.2."

- **G1 preserved in Git, not an evidence JSON.** G1 tests/task/current-state are committed on
  feat/control-script-be (6b9a9eb, after cbbe668 wire v1.1 and e7ed561 docs), base origin/develop 0c714d9.
  The proposed tasks/evidence/CS-BE-01-g1-baseline.json archive is therefore unnecessary and not created;
  `git show 6b9a9eb:<path>` recovers every G1 byte. Historical 232-variant 7/64/161 receipts stay unchanged.
- **Package approved:** CS-MVP-M1 sections 1–8 (MVP scope, v1.2 wire alignment, snapshot factory,
  execution/persistence rules, test rebase, Test Contract v2 CS-MVP-001..018, owner envelopes, M0..M4).
- **Checkpoint:** stop after M0 for human review of contract v1.2 and the rebased pre-code baseline.
  M1..M4 BE source permission (server/src/modules/control-script/** plus the 15 listed integration paths)
  is recorded as approved but is applied to this frontmatter only after that review; server/** stays
  HARD_PROTECTED during M0.
- **Contract choice:** forward successor contracts/frozen/control-script-mvp-v1.2.json under
  CS-CONTRACT-CANCEL-02; cancellation-v1.1 bytes stay immutable.
- **M0 BE scope:** the four existing Script test files, this task and current-state only.
- No push, FE, schema/migration, provider activation, shared Neon or dependency change.

<a id="cs-mvp-m0-report-20261025"></a>
## CS-MVP-M1 M0 — contract v1.2, Test Contract v2 and pre-code baseline — 2026-10-25

**Status:** M0 complete; **stopped for the approved human checkpoint**. No server/ai/FE/schema source changed.

### Commits on feat/control-script-be (base origin/develop 0c714d9)

- e7ed561 docs (local-run guide), cbbe668 contract v1.1 wire, 6b9a9eb G1 tests/plan — G1 preserved in Git.
- e32d8c7 contract v1.2 (CS-CONTRACT-CANCEL-02 scope): five operation deltas, guard, regenerated public types.
- M0 test rebase commit (this record): four suites rebased to Test Contract v2.

### Test Contract v2 binding — seams the M1..M4 implementation must provide

Tests reach runtime only through these seams; a missing seam is UNAVAILABLE, never behavioral RED.

| Seam | Contract |
|---|---|
| server/src/modules/control-script/index.ts | `toMilliseconds`, `validateScriptContent(content, setup, sources)`, `scriptContextDigest(projectId, context)` (frozen tuple; ignores a supplied contextDigest), `createScriptSnapshot(raw)` → deep-frozen `{ snapshot, inputDigest }` with `inputDigest = SHA-256(JSON.stringify(snapshot))`, UTF-16 key order, arrays/values/absence preserved, non-JSON/cyclic data rejected; `createScriptResultBoundary().parseResult(raw, { snapshot, descriptor })` → detached result or an error with `code` in AI_SCHEMA_INVALID > AI_IDENTITY_MISMATCH > AI_PROVENANCE_MISMATCH > AI_SCRIPT_OUTPUT_INVALID (64 KiB editable projection). |
| composeApp options | optional `controlScript: { provider?: ControlScriptProvider; timeoutMs?: number }`; fake (DeterministicControlScriptProvider) is the default. |
| composition.workers | existing BackgroundWorker list gains `{ jobType: 'CONTROL_SCRIPT', processNext, recoverInterruptedJobs }`. |
| Physical mapping (existing tables, no schema change) | jobs.job_type CONTROL_SCRIPT; jobs.payload.input = accepted snapshot with taskId = Job id; jobs.result {kind,id,version}; jobs.error_code; one ai_runs row per attempt (status, error_code, input_snapshot = snapshot, observed latency_ms); scripts.status draft/confirmed/superseded; interrupted work → WORKER_INTERRUPTED; attempt timeout → FAILED_RETRYABLE AI_PROVIDER_ERROR. |

### File mapping and dispositions

| File | Groups | Disposition from G1 |
|---|---|---|
| tests/control-script-domain.test.ts | CS-MVP-017 content corpus, CS-MVP-016 context digest | Content/timing/evidence/claim cases kept (+2 pointer variants). Raw `600e…` digest and prepare/digest split retired (compatibility evidence only). |
| tests/control-script-application.test.ts | CS-MVP-016 factory, CS-MVP-005 boundary, CS-MVP-017 projection | Mock-port service tests retired; that behavior is proven against real HTTP/PostgreSQL instead. Boundary expectation is the bundle + descriptor. Added precedence, detached-copy, JSON-text and exact 65536/65537 cases. |
| tests/control-script.test.ts | CS-MVP-001..004, 006..013, 017, 018 | Journeys use real generate → worker → confirm instead of SQL-seeded private rows. Save key/replay cases replaced by MVP no-key/no-replay cases; consent cases replaced by 422/no-cancel and the upstream gate. |
| tests/database/control-script.test.ts | CS-MVP-003..005, 011..016, 018 | Consent, receipts/expiry/compaction, boot inventory/takeover/fencing, commit-ack-loss and late-metadata cases deferred (backlog, Git 6b9a9eb). Kept/added: atomic publication, no provider await in a transaction, failure classes, retry budget, timeout/late/stale attempt, claim/cancel race, lock-serialized gate, SQL fault rollback, concurrent saves/generations, single-instance restart. |

### Rulings recorded during M0

- Ledger/evidence live in OS temp, not inside the repository (CLAUDE.md ban); cost if wrong: none.
- G1 preserved by commit 6b9a9eb instead of a tasks/evidence JSON archive; cost: one JSON file if later required.
- CS-CG-001 now expects the v1.1 wire to be rejected as current head (v1.2 supersedes it; v1.1 digests stay asserted as the predecessor chain); CS-CG-003 runs on the canonical head.
- Confirmation body is an inline closed `{}` schema; save drops the Idempotency-Key parameter entirely.
- One seam (module index) for pure functions; composition reuses the existing worker list rather than a new `composition.controlScript` object; recovery keeps the existing `recoverInterruptedJobs` startup order.
- Unclassified (non-ControlScriptError) provider exceptions are not pinned by a test; only transient ControlScriptError and invalid output are. Cost if wrong: one later case.

### Pre-code baseline (source-stable, before any runtime edit)

Commands: `node --import tsx --test --test-reporter=tap --test-concurrency=1` on the domain+application
files, the API+DB files, then the DB file again after strengthening the lock-gate cases. TAP output and the
classifier live in OS temp (scratchpad m0/), outside the repository.

| Suite | Variants | GREEN | BEHAVIORAL_RED | UNAVAILABLE_RUNTIME_SEAM | UNAVAILABLE_SETUP |
|---|---|---|---|---|---|
| domain + application | 86 | 0 | 0 | 86 | 0 |
| API (production composeApp, owned PostgreSQL) | 68 | 1 (CONTROL) | 67 | 0 | 0 |
| DB (owned PostgreSQL, injected provider) | 24 | 2 (CONTROL) | 2 | 20 | 0 |
| **Total** | **178** | **3** | **69** | **106** | **0** |

- API RED: authenticated, owned, prerequisite-valid requests reach a missing Script route (404 instead of the
  frozen 200/202/409) and the Swagger label case still shows NOT IMPLEMENTED. No consent body is rejected yet.
- DB RED: Profile and Setup approvals return 200 although a QUEUED Script Job was committed under the project
  lock they waited on — the gate is absent. An earlier weaker lock-wait variant passed pre-code (Profile
  confirmation already blocks on its projects UPDATE), so it was replaced by this stronger oracle; the plan's
  "Profile lacks the project lock" claim is only true for the authoritative reread, not for the final write.
- UNAVAILABLE: the module index, composeApp `controlScript` option and CONTROL_SCRIPT worker do not exist.
- No skip/todo/cancel. Existing Node regressions (tests/*.test.ts without Script suites) 91/91 PASS; governance
  165/167 with the two known protected docs-layout LF/CRLF lifecycle failures (identical on origin/develop);
  contracts validate/check, typecheck, focused lint, boundaries, docs and task:check scope PASS.

Baseline-bound test SHA-256: control-script.test.ts 2fbb7a89…3c26, control-script-domain.test.ts
7d69f5e8…e4d7, control-script-application.test.ts f28fc88e…73f6, database/control-script.test.ts 64f78723…3f0b.
The API suite was rerun (1/67, unchanged) after its save helper was switched from fixture scenes to each
script's own scenes, so every edit case changes only the stated field.

**Review:** self-review only (this session spawns no subagents unless asked). An independent review of the
M0 contract/test diff is recommended before M1; it is not claimed here.

### Checkpoint

M0 stops here as approved. Next, after human review: apply the recorded M1..M4 BE source permission to this
frontmatter and implement M1 (domain/factory/boundary) → M2 (repository/service/worker) → M3 (routes,
upstream gates, composition, Swagger) → M4 (full verification, review, current-state).

<a id="cs-mvp-impl-plan-20261025"></a>
## CS-MVP-M1 M1–M4 Implementation Plan — PROPOSED 2026-10-25

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Read only this section, the [M0 report](#cs-mvp-m0-report-20261025), the [MVP plan](#cs-mvp-plan-20261024) §1–§4 and the files each task names. Do not load the historical sections of this file.

**Goal:** Turn the M0 baseline (178 variants: 3 GREEN / 69 RED / 106 UNAVAILABLE) fully GREEN by implementing the five Control Script APIs with the fake provider, PostgreSQL persistence, edit/fork/confirm, retry/cancel, upstream gates and single-instance restart recovery.

**Architecture:** New module `server/src/modules/control-script/` (Clean/Hexagonal): pure domain rules, application use-cases and ports, an outbound PostgreSQL adapter, an outbound AI adapter wrapping the existing deterministic provider, and an inbound HTTP adapter. App composition wires it next to the existing Profile/Setup/Angle services; the Script worker joins the existing worker list and dispatcher. Upstream repositories receive one injected "Script work active" check executed inside their existing project-locked transaction.

**Tech Stack:** TypeScript, Fastify, Drizzle/PostgreSQL 18, node:test + tsx, Testcontainers (Docker must run), Ajv via `contracts/runtime.ts`. No new dependency.

**Spec:** contracts/frozen/control-script-mvp-v1.2.json and docs/product/control-script-contract.md (Lifecycle, Versioning, Confirmation, Stale Context, Error Codes, Async Job Semantics, [MVP wire v1.2](../docs/product/control-script-contract.md#mvp-wire-v12)); the four M0 test files are the executable acceptance oracle.

### Global Constraints

- Tests are the oracle. Do not edit an M0 assertion to make code pass. Only add the Review Focus tests below. If an M0 test looks wrong, stop that task and report the exact case; the reviewer decides.
- Writable paths (applied by Task 0): `server/src/modules/control-script/**`, the 15 integration paths of [MVP plan §7](#cs-mvp-plan-20261024), `server/README.md`, the four Script test files, this task file and `docs/report/current-state.md`. Importing other existing files is allowed; editing them is not.
- Never modify: `contracts/**`, `database/**`, `drizzle/**`, migrations, `src/**`, `ai/**`, `tests/governance/**`, `tests/fixtures/**`, `package.json`, `package-lock.json`, `.env*`, AGENTS.md, CLAUDE.md.
- No schema/migration change; reuse `jobs`, `ai_runs`, `scripts`, `script_scenes` exactly as defined in `server/src/shared/database/schema.ts`.
- Provider: fake only (`controlScriptProvider({ provider: 'fake' })`); never read `RECUT_AI_PROVIDER` for Script, never call a live model.
- Domain/application files import only their own module's domain/application files, `server/src/shared/kernel/**` and `node:crypto` (enforced by `scripts/check-boundaries.mjs`). Generated DTOs, Fastify, Drizzle, `contracts/runtime` and `ai/**` are adapter-only.
- No provider await inside a DB transaction. All lifecycle writes lock the project row first (`select … from projects where id = $1 for update`), then the job row.
- Error envelope: throw `AppError(status, code, message)` from `server/src/shared/errors.ts`; never put raw provider text, SQL or input content in messages.
- Windows: run npm scripts as `npm.cmd`; Docker Desktop must be running for API/DB suites; never use a shared Neon `DATABASE_URL`.
- Commit after every task with the message given; end every message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.

### Physical mapping (decided; no schema change)

| Concept | Storage |
|---|---|
| Script Job | `jobs.job_type='CONTROL_SCRIPT'`, `idempotency_key`=key, `payload={ input: <accepted snapshot> }`, `max_attempts=3`, `target_type='creative-angle'`, `target_id`=angle id; RUNNING `stage='GENERATING'`; `result={ kind:'CONTROL_SCRIPT', id, version }`; `error_code`, `error_message='Control Script generation could not complete.'` |
| Active Script work | a `CONTROL_SCRIPT` job of the project with status `QUEUED` or `RUNNING` (FAILED_RETRYABLE is not active) |
| Run | one `ai_runs` row per attempt: `capability='control-script-generation'`, descriptor fields, `input_snapshot`=job input, `config={ configurationVersion, simulated, attempt, timeoutMs }`, `status running→succeeded|failed`, `error_code`, `latency_ms` (observed; NULL on timeout), `output_snapshot` = validated result on success |
| Script row | `scripts`: `version_no`, `status` draft/confirmed/superseded (DTO draft/approved/superseded), `role='control'`, `language`, `angle_id`, `parent_script_id`, `ai_run_id` = generating run (forks copy it), `confirmed_by/at`; `features={ schemaVersion:'control-script-v1', revision, userEdited, updatedAt, jobId, context, title, durationSeconds, cta }` |
| Scene row | `script_scenes`: `sort_order`=order, `start_ms/end_ms`=`toMilliseconds(seconds)`, `functional_role`, `voice_over`, `text_overlay`=onScreenText, `visual_direction`, `product_state`=productDirection, `metadata={ logicalId, cameraDirection, isCTA, evidence }`; DTO seconds = ms/1000; empty strings stay `''` |
| DTO provenance | `output_snapshot.provenance` of the row's `ai_run_id` |

### Decided rule order (the tests assume it)

- **generate:** key `^[a-zA-Z0-9_-]{1,128}$` else 400 IDEMPOTENCY_KEY_REQUIRED → `validateContract('GenerateControlScriptRequest', body)` (422) → owned project else 404 → lock project → existing job with the same key: resolved current context digest equal to the job input's context digest → replay that job (any state), otherwise 409 IDEMPOTENCY_CONFLICT → prerequisites: latest **approved** Profile (else PROFILE_NOT_CONFIRMED), latest **approved** Setup (else CREATIVE_SETUP_NOT_CONFIRMED), the **selected** Angle of the latest SUCCEEDED Angle job whose input profile/setup ids equal those (else CREATIVE_ANGLE_NOT_CONFIRMED) → active Script work → 409 SCRIPT_GENERATION_ACTIVE → insert QUEUED job, `taskId = job id`. Response 202 `{ jobId, statusUrl:'/api/v1/jobs/<id>', simulated: descriptor.simulated }` + `Location`.
- **save (PUT):** owned script else 404 → `validateContract('UpdateControlScriptRequest', body)` (422) → lock project → active work 409 SCRIPT_GENERATION_ACTIVE → context ≠ current 409 SCRIPT_CONTEXT_STALE → status superseded 409 SCRIPT_NOT_EDITABLE → `expectedRevision ≠ revision` 409 SCRIPT_REVISION_CONFLICT → title and scenes deep-equal current → return current DTO, no write → draft: not the latest project version 409 SCRIPT_NOT_EDITABLE, else content validation (422 VALIDATION_ERROR) then replace scenes, `revision+1`, `userEdited=true`, `updatedAt=now` → approved: a newer version exists 409 SCRIPT_NOT_EDITABLE, else validate then insert a new draft (`version=max+1`, `revision=1`, `parentScriptId`=approved id, same jobId/ai_run_id/context, `userEdited=true`); the approval is untouched.
- **confirm:** owned else 404 → `validateContract('ConfirmControlScriptRequest', body)` → lock → active 409 SCRIPT_GENERATION_ACTIVE → stale 409 SCRIPT_CONTEXT_STALE → approved with equal revision → return unchanged → approved/superseded otherwise or draft not latest 409 SCRIPT_NOT_CONFIRMABLE → revision mismatch 409 SCRIPT_REVISION_CONFLICT → content validation 422 → previous confirmed row(s) → superseded, this row → confirmed with `confirmed_by/at`, `features.updatedAt=now`.
- **publish (worker):** lock project → lock job: must be RUNNING with the claimed attempt, and the run `running` with `config.attempt` equal, else discard silently (stale/late) → current context digest ≠ input context → fail FINAL SCRIPT_CONTEXT_STALE → `version = max(version_no)+1`, older drafts → superseded, `parent_script_id` = latest script id (or null) → insert script, scenes, run succeeded, job SUCCEEDED + result, one transaction.
- **failure classes:** boundary codes are FAILED_FINAL; `ControlScriptError` with `transient=true` or `provider-timeout`, any non-ControlScript Error and the attempt timeout → AI_PROVIDER_ERROR retryable; `provider-configuration`/`unsupported-configuration` → AI_PROVIDER_ERROR final; DB failure while publishing → best-effort fail with code INTERNAL_ERROR retryable. Retryable becomes FINAL when `attempt >= max_attempts`.
- **Job retry/cancel (Script jobs):** same as Angle `changeJob`: cancel → CANCELLED replay, QUEUED/FAILED_RETRYABLE → CANCELLED, else 409 JOB_NOT_CANCELLABLE; retry → QUEUED/RUNNING/SUCCEEDED unchanged, FAILED_RETRYABLE with attempt < max and context current and it is the latest Script job → QUEUED, stale → 409 SCRIPT_CONTEXT_STALE, else 409 JOB_NOT_RETRYABLE.
- **Upstream gate:** inside the existing transaction, after the project lock and after the unchanged-replay check, before any other lifecycle rule: active Script work → 409 SCRIPT_GENERATION_ACTIVE. Applies to Profile confirm, Setup confirm, Angle confirm and a new Angle generation (an existing same-key Angle replay stays valid).

### Review Focus

1. Scene timing roundtrip: decimal seconds such as 1.001/27.333 must read back exactly after the ms storage — Task 6 adds `[CS-MVP-007] decimal scene boundaries round-trip exactly through storage`.
2. Two overlapping `processNext()` calls in one process must claim at most one job — Task 5 adds `[CS-MVP-012] overlapping worker ticks claim once`.
3. Empty `voiceOver`/`onScreenText` must stay `''`, never `null`, in DTOs — Task 5 adds `[CS-MVP-004] empty scene text stays empty strings`.
4. A failed newer generation must not hide the latest published Script: state keeps `script`, shows the failed `job` — Task 5 adds `[CS-MVP-006] a failed regeneration keeps the published script visible`.
5. Retry of an older FAILED_RETRYABLE job after a newer Script job exists is stale — Task 5 adds `[CS-MVP-011] retry of a superseded failed job is SCRIPT_CONTEXT_STALE`.

### File structure

All new files are under `server/src/modules/control-script/`.

| File | Responsibility |
|---|---|
| `domain/model.ts` | Core-owned records: `ScriptJson`, `ScriptScene`, `ScriptContent`, `ScriptSetupSnapshot`, `ScriptSources`, `ScriptInput`, `ScriptContext`, `ScriptProvenance`, `ScriptResult` (structural, no generated types) |
| `domain/errors.ts` | `ScriptValidationError` (`issues: { path: string; reason: string }[]`), `ScriptBoundaryError` (`code`: AI_SCHEMA_INVALID, AI_IDENTITY_MISMATCH, AI_PROVENANCE_MISMATCH, AI_SCRIPT_OUTPUT_INVALID), `ScriptLifecycleError` (codes listed in Task 4) |
| `domain/lifecycle.ts` | Pure decisions on core records: `decideSave`, `decideConfirm`, `decideJobChange` — the decided rule order lives here, not in SQL |
| `domain/content-validation.ts` | `toMilliseconds`, `validateScriptContent` |
| `application/input-snapshot.ts` | `createScriptSnapshot`, `scriptContextDigest`, `ScriptSnapshot` type |
| `application/ports/provider.ts` | `ScriptProvider` port (`descriptor`, `generate(input)`) and `ScriptProviderFailure` (normalized provider error) |
| `application/ports/repository.ts` | `ControlScriptRepository` port (Tasks 4–6) |
| `application/ports/result-boundary.ts` | `ScriptResultBoundary` port |
| `application/use-cases/control-script-service.ts` | `ControlScriptService` (HTTP-facing use-cases + worker loop) |
| `adapters/outbound/ai/result-boundary.ts` | Ajv/contract validation + mapping into core records |
| `adapters/outbound/ai/provider.ts` | `wrapControlScriptProvider` (normalizes `ControlScriptError`) and `createFakeScriptProvider` |
| `adapters/outbound/persistence/postgres-repository.ts` | `PostgresControlScriptRepository`, `hasActiveScriptWork(tx, projectId)` |
| `adapters/inbound/http/routes.ts` | `registerControlScriptRoutes(app, service)` |
| `index.ts` | explicit exports only (listed per task) |

---

### Task 0: Authority, scope and baseline check

**Files:** Modify `tasks/CS-BE-01.md` (frontmatter + record).

- [ ] **Step 1:** Confirm the human approved the M0 checkpoint in chat; quote it in a new record `## CS-MVP-M1 M1–M4 execution` at the end of this file. Without that quote, stop.
- [ ] **Step 2:** In the frontmatter add to `allowed_paths`: `server/src/modules/control-script/**`, `server/README.md` and the 15 integration paths of MVP plan §7; remove `server/**` from `protected_paths` and add back as protected: `server/src/shared/database/**`, `server/src/infrastructure/**`, `server/src/modules/auth/**`, `server/src/modules/foundation/**`. Leave every other protection.
- [ ] **Step 3:** Run `npm.cmd run task:check -- --task CS-BE-01 --validate` — Expected: `Task metadata PASS: CS-BE-01`.
- [ ] **Step 4:** Re-run the baseline once: `node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts` — Expected: 178 tests, 3 pass (exit 1). Any other count: stop.
- [ ] **Step 5: Commit** `chore(control-script): open M1–M4 source scope`.

### Task 1: Domain model, errors and content validation (M1)

**Files:** Create `domain/model.ts`, `domain/errors.ts`, `domain/content-validation.ts`, `index.ts`. Test: `tests/control-script-domain.test.ts` (all cases except the context-digest case, which Task 2 owns).

**Interfaces — Produces:**
- `toMilliseconds(seconds: number): number`
- `validateScriptContent(content: ScriptContent, setup: ScriptSetupSnapshot, sources: ScriptSources): void` — throws `ScriptValidationError`
- `index.ts` exports `toMilliseconds`, `validateScriptContent`, `ScriptValidationError`, `ScriptBoundaryError` and the model types.

- [ ] **Step 1:** Run `node --import tsx --test tests/control-script-domain.test.ts` — Expected: all UNAVAILABLE_RUNTIME_SEAM.
- [ ] **Step 2:** Implement `toMilliseconds`: reject non-finite, negative, `!Number.isSafeInteger(Math.round(s*1000))`, and `Math.abs(s*1000 - Math.round(s*1000)) > 1e-6`; return the rounded integer.
- [ ] **Step 3:** Implement `validateScriptContent`, comparing in integer ms: 1–20 scenes; `order` equals index; unique `id`; first start 0, last end = Setup `durationSeconds`, each start = previous end, every end > start; `visualDirection.trim()` non-empty; at least one `productDirection.visible`; `language`, `durationSeconds`, `cta` equal Setup (absent Setup CTA ⇒ `cta === ''` and no `isCTA` or CTA role); with a CTA, every CTA-role scene has `isCTA`, at least one `isCTA` scene contains the exact CTA in `voiceOver` or `onScreenText`; PROOF/OFFER roles need ≥ 1 evidence item; evidence pointers start with `/`, decode `~1`→`/` then `~0`→`~`, reject any other `~` escape, walk own properties only (`Object.hasOwn`), bound array indexes; `source` selects `product-profile`→profile, `creative-setup`→setup, `creative-angle`→angle; string values must equal exactly, others equal `JSON.stringify(value)`; reject in every text field (voiceOver, onScreenText, visualDirection, cameraDirection, productDirection.action) the unsafe claim patterns `/chữa khỏi|điều trị dứt điểm|vĩnh viễn|100%|chứng minh lâm sàng/i` (never a bare `lâm sàng`: safe disclaimers must pass); declared Profile `claims` are unverified input and never license these phrases (SOT: Exact editable content and validation allocation). Collect all issues, then throw one `ScriptValidationError`.
- [ ] **Step 4:** Run the domain file — Expected: every case PASS except `[CS-MVP-016] context digest…` (still UNAVAILABLE). If the disclaimer corpus in the frozen fixture fails, narrow the regex to the failing phrase only; never add fixture-specific allowlists.
- [ ] **Step 5:** `node scripts/check-boundaries.mjs` — Expected: `FE/BE/AI boundaries passed`.
- [ ] **Step 6: Commit** `feat(control-script): add pure content validation`.

### Task 2: Snapshot factory and context digest (M1)

**Files:** Create `application/input-snapshot.ts`; modify `index.ts`. Tests: `tests/control-script-application.test.ts` `[CS-MVP-016]` cases and the domain context-digest case.

**Interfaces — Produces:**
- `type ScriptSnapshot = Readonly<{ snapshot: ScriptInput; inputDigest: string }>`
- `createScriptSnapshot(raw: unknown): ScriptSnapshot`
- `scriptContextDigest(projectId: string, context: Omit<ScriptContext, 'contextDigest'> & { contextDigest?: string }): string`

- [ ] **Step 1:** Run `node --import tsx --test --test-name-pattern "CS-MVP-016" tests/control-script-application.test.ts tests/control-script-domain.test.ts` — Expected: FAIL (UNAVAILABLE).
- [ ] **Step 2:** Implement `createScriptSnapshot`: recursive copy that rejects functions, symbols, bigint, `undefined` members, non-finite numbers, non-plain objects (`Object.getPrototypeOf(v) !== Object.prototype && !== null`, so `Date` fails), accessors and cycles (WeakSet); object keys sorted with the default `Array.prototype.sort()` (UTF-16), arrays kept in order; deep-freeze the copy; `inputDigest = sha256(JSON.stringify(copy))` hex; return `Object.freeze({ snapshot, inputDigest })`. Throw `ScriptValidationError` with path issues.
- [ ] **Step 3:** Implement `scriptContextDigest` = sha256 hex of `JSON.stringify(['control-script-v1', projectId, profileId, profileVersion, setupId, setupVersion, angleId, angleBatch, angleGenerationId])`; ignores `contextDigest`.
- [ ] **Step 4:** Export both and `ScriptSnapshot` from `index.ts`; run the Step 1 command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(control-script): add branded input snapshot factory`.

### Task 3: Result boundary and provider adapter (M1)

**Files:** Create `application/ports/provider.ts`, `application/ports/result-boundary.ts`, `adapters/outbound/ai/result-boundary.ts`, `adapters/outbound/ai/provider.ts`; modify `index.ts`. Test: remaining cases of `tests/control-script-application.test.ts`.

**Interfaces — Produces:**
- `interface ScriptProviderDescriptor { readonly provider: string; readonly model: string; readonly modelVersion: string; readonly promptVersion: string; readonly configurationVersion: string; readonly simulated: boolean }`
- `interface ScriptProvider { readonly descriptor: ScriptProviderDescriptor; generate(input: ScriptInput): Promise<unknown> }`
- `interface ScriptResultBoundary { parseResult(raw: unknown, expected: { snapshot: ScriptSnapshot; descriptor: ScriptProviderDescriptor }): ScriptResult }`
- `createScriptResultBoundary(): ScriptResultBoundary` (exported from `index.ts`)
- `class ScriptProviderFailure extends Error { constructor(readonly code: 'AI_PROVIDER_ERROR', readonly retryable: boolean) }` in `application/ports/provider.ts`
- `wrapControlScriptProvider(raw: ControlScriptProvider): ScriptProvider` in `adapters/outbound/ai/provider.ts`: passes a `structuredClone` of the frozen snapshot; maps `ControlScriptError` with `transient` or kind `provider-timeout`/`provider-error` → `ScriptProviderFailure('AI_PROVIDER_ERROR', true)`, kinds `provider-configuration`/`unsupported-configuration` → `(…, false)`, `malformed-output` → `ScriptBoundaryError('AI_SCHEMA_INVALID')`, `invalid-output` → `ScriptBoundaryError('AI_SCRIPT_OUTPUT_INVALID')`, `provenance-mismatch` → `ScriptBoundaryError('AI_PROVENANCE_MISMATCH')`; any other error → `ScriptProviderFailure('AI_PROVIDER_ERROR', true)`
- `createFakeScriptProvider(): ScriptProvider` = `wrapControlScriptProvider(controlScriptProvider({ provider: 'fake' }))`

- [ ] **Step 1:** Run `node --import tsx --test tests/control-script-application.test.ts` — Expected: boundary cases FAIL.
- [ ] **Step 2:** Implement `parseResult` with stage-scoped mapping: raw not a plain object, or `validateContract('ControlScriptGenerationResult', raw)` fails → AI_SCHEMA_INVALID; `raw.taskId !== snapshot.taskId` → AI_IDENTITY_MISMATCH; provenance `provider/modelVersion/promptVersion/configurationVersion/simulated` ≠ descriptor or `inputDigest` ≠ `snapshot.inputDigest` → AI_PROVENANCE_MISMATCH; `validateScriptContent(content, snapshot.setup, snapshot)` throws → AI_SCRIPT_OUTPUT_INVALID; `Buffer.byteLength(JSON.stringify({ expectedRevision: 1, title, scenes })) > 65536` → AI_SCRIPT_OUTPUT_INVALID. Return a `structuredClone`. Unexpected errors are rethrown unchanged.
- [ ] **Step 3:** Run the application file — Expected: all PASS.
- [ ] **Step 4:** Run `node --import tsx --test tests/control-script-domain.test.ts tests/control-script-application.test.ts` — Expected: 86/86 PASS; `node scripts/check-boundaries.mjs` PASS.
- [ ] **Step 5: Commit** `feat(control-script): add independent result boundary and fake provider adapter`.

### Task 4: Acceptance, reads and composition (M2+M3 vertical slice)

**Files:** Create `application/ports/repository.ts`, `application/use-cases/control-script-service.ts`, `adapters/outbound/persistence/postgres-repository.ts`, `adapters/inbound/http/routes.ts`. Modify `server/src/app/composition/backend.ts`, `server/src/app/bootstrap/start-backend.ts`, `server/src/fastify-app.ts`, `server/src/shared/persistence/postgresCreativeAngleRepository.ts` (add `export` to `mapAngles` only), `tests/backend-architecture.test.ts` (BA-TC-003 expects three workers). Tests: API `CS-MVP-002`, `CS-MVP-003` (except the after-completion case), `CS-MVP-006` empty state.

**Interfaces — Produces:**
- `class ControlScriptService` (application layer: no generated/Fastify/SQL imports) with `getState(ownerId, projectId)`, `getVersion(ownerId, scriptId)`, `generate(ownerId, projectId, key: string, body: unknown)`, `handlesJob(ownerId, jobId): Promise<boolean>`, `getJob`, `retryJob`, `cancelJob`, `save(ownerId, scriptId, body: unknown)`, `confirm(ownerId, scriptId, body: unknown)`, `processNext(): Promise<boolean>`, `recoverInterruptedJobs(): Promise<number>`. Wire-returning methods are typed `Promise<unknown>`: the repository adapter builds and `validateContract`s each DTO and the route's `send` validates again. Request bodies are schema-validated by the inbound adapter before the service call.
- `domain/model.ts` adds `ScriptRecord { id; projectId; version; revision; status: 'draft' | 'approved' | 'superseded'; parentScriptId?: string; context: ScriptContext; content: ScriptContent; jobId: string; userEdited: boolean }`.
- `class ScriptLifecycleError extends Error { code: 'NOT_FOUND' | 'IDEMPOTENCY_CONFLICT' | 'PROFILE_NOT_CONFIRMED' | 'CREATIVE_SETUP_NOT_CONFIRMED' | 'CREATIVE_ANGLE_NOT_CONFIRMED' | 'SCRIPT_GENERATION_ACTIVE' | 'SCRIPT_CONTEXT_STALE' | 'SCRIPT_NOT_EDITABLE' | 'SCRIPT_NOT_CONFIRMABLE' | 'SCRIPT_REVISION_CONFLICT' | 'JOB_NOT_RETRYABLE' | 'JOB_NOT_CANCELLABLE' }`; the service maps NOT_FOUND → 404 and every other code → 409 with the same code.
- `interface ControlScriptCompositionOptions { provider?: ScriptProvider; timeoutMs?: number }` (default `timeoutMs` 120000).
- `composeBackend(database, foundation, env, options?: { controlScript?: ControlScriptCompositionOptions })`; `ComposeAppOptions.controlScript?: ControlScriptCompositionOptions`; `FastifyAppServices.controlScript?: ControlScriptService`; worker `{ jobType: 'CONTROL_SCRIPT', recoverInterruptedJobs, processNext }` appended after CREATIVE_ANGLE.
- `registerControlScriptRoutes(app: FastifyInstance, service: ControlScriptService): void` — synchronous `app.get/put/post` for the five paths (Fastify `:param` form), responses through `send` from `app/server/http.ts`; generate sets `Location`.

- [ ] **Step 1:** Run `node --import tsx --test --test-name-pattern "CS-MVP-00[236]" tests/control-script.test.ts` — Expected: RED (404) as in M0.
- [ ] **Step 2:** Implement repository `resolveContext(tx, projectId)` per the decided generate order, building the input `{ schemaVersion:'control-script-v1', taskId, projectId, profile, setup, angle }` from `profileDto(profileRecord(row, projectId))`, `creativeSetupRecord(row)` and the selected entry of `mapAngles(tx, projectId)`; `validateContract('ControlScriptGenerationInput', input)`; snapshot via `createScriptSnapshot`.
- [ ] **Step 3:** Implement `accept`, `state`, `version`, `getJob` (Job DTO like `angleJob`, RUNNING stage `GENERATING`, error `{ code, message, details:{}, requestId:'job_'+id, retryable }`) and the generate order. State: `currentContext` only when prerequisites resolve; `script` = highest `version_no`; `approvedScript` = confirmed row whose context digest equals current; `contextCurrent` = script context digest equals current; `controlledVariantsReady` = approvedScript present; `job` = latest Script job by `created_at`. Validate every DTO with `validateContract` before returning.
- [ ] **Step 4:** Wire composition, `ComposeAppOptions`, `FastifyAppServices`, routes, and Job routing in `fastify-app.ts`: `jobService` checks `controlScript.handlesJob` first, then Angle, then Profile. Update BA-TC-003 to `['PRODUCT_PROFILE', 'CREATIVE_ANGLE', 'CONTROL_SCRIPT']`.
- [ ] **Step 5:** Run the Step 1 command — Expected: those cases PASS. Then `node --import tsx --test tests/backend-architecture.test.ts` — Expected: PASS; and `node --test tests/governance/api-contracts.test.mjs` — Expected: 11/11 (its static count of 21 `app.<method>` routes in fastify-app.ts must hold, so Script routes stay in `routes.ts`).
- [ ] **Step 6: Commit** `feat(control-script): accept generation and serve Script state`.

### Task 5: Worker execution, failures, retry/cancel and recovery (M2)

**Files:** Modify `control-script-service.ts`, `postgres-repository.ts`, `routes.ts` (none expected), add Review Focus tests 2–5 to `tests/control-script.test.ts` / `tests/database/control-script.test.ts`. Tests: API `CS-MVP-001` job operations, `004`, `011`, `012`, `018` provider; DB `003`, `004`, `005`, `011`, `012`, `015`, `016`, `018`.

**Interfaces — Consumes:** Task 3 `ScriptResultBoundary`, `ScriptProvider`, `ScriptProviderFailure`; Task 4 repository/service. **Produces:** `decideJobChange(input: { status: string; attempt: number; maxAttempts: number; operation: 'retry' | 'cancel'; contextCurrent: boolean; isLatest: boolean }): 'unchanged' | 'cancel' | 'requeue'` (throws `ScriptLifecycleError`), repository `claim()`, `beginRun(job, descriptor, timeoutMs)`, `complete(job, runId, result, latencyMs)`, `fail(job, runId, code, retryable, latencyMs | null)`, `recover()`, `changeJob(jobId, ownerId, 'retry'|'cancel')`.

- [ ] **Step 1: Add Review Focus tests** (they must fail first):

```typescript
// tests/database/control-script.test.ts
it('[CS-MVP-012] overlapping worker ticks claim once', async t => {
  const f = await controlled(t, { gated: true }), ready = await readyProject();
  const accepted = await generate(f, ready);
  const [a, b] = [f.process(), f.process()];
  await within(f.called(), 5000, 'provider invocation');
  f.release();
  assert.deepEqual((await Promise.all([a, b])).sort(), [false, true]);
  assert.equal((await runRows(accepted.id)).length, 1);
});
it('[CS-MVP-006] a failed regeneration keeps the published script visible', async t => {
  const f = await controlled(t), ready = await readyProject(), { script } = await succeeded(f, ready);
  f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'temporary', true) });
  await generate(f, ready); await f.process();
  const state = await scriptState(f, ready);
  assert.equal(state.script?.id, script.id); assert.equal(state.job?.state, 'FAILED_RETRYABLE');
});
it('[CS-MVP-011] retry of a superseded failed job is SCRIPT_CONTEXT_STALE', async t => {
  const f = await controlled(t), ready = await readyProject();
  f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'temporary', true) });
  const old = await generate(f, ready); await f.process();
  f.set({ kind: 'ok' }); await generate(f, ready); await f.process();
  const response = await retry(f, old.id);
  assert.equal(response.statusCode, 409); assert.equal(response.json().code, 'SCRIPT_CONTEXT_STALE');
});
// tests/control-script.test.ts
it('[CS-MVP-004] empty scene text stays empty strings', async () => {
  const ready = await readyProject(), { script } = await generated(ready);
  const scenes = structuredClone(script.content.scenes); scenes[0]!.onScreenText = ''; scenes[0]!.voiceOver = '';
  const saved = (await save(script, { scenes })).json<Script>();
  assert.equal(saved.content.scenes[0]!.onScreenText, ''); assert.equal(saved.content.scenes[0]!.voiceOver, '');
});
```

(The last case passes only after Task 6; keep it in this commit — it is RED until then.)
- [ ] **Step 2:** Run `node --import tsx --test tests/database/control-script.test.ts` — Expected: FAIL/UNAVAILABLE.
- [ ] **Step 3:** Implement `processNext`: `working` flag (return false if busy); `claim()` = `for update skip locked` oldest QUEUED Script job, set RUNNING, `attempt+1`, `stage='GENERATING'`, `started_at`; then outside any transaction `beginRun`, `performance.now()`, `Promise.race([provider.generate(snapshot copy), timeout(timeoutMs)])` (clear the timer after settle); on value → `boundary.parseResult` → `complete`; on error → `ScriptBoundaryError` final with its code, `ScriptProviderFailure` with its `retryable`, timeout `AI_PROVIDER_ERROR` retryable, anything else (e.g. a DB error in `complete`) `INTERNAL_ERROR` retryable → `fail`. If the deterministic provider's own output is rejected by `validateScriptContent`, the BE rule is too strict: fix the rule, never `ai/**`. A late provider settlement after the race is ignored. `complete` follows the decided publish order; `fail` updates only `status='RUNNING' and attempt=<claimed>`.
- [ ] **Step 4:** Implement `recover()` like Angle `recover()` with code `WORKER_INTERRUPTED` for every RUNNING Script job (runs `running` → failed; no run created); and `changeJob` per the decided retry/cancel rules (lock project → lock job).
- [ ] **Step 5:** Run `node --import tsx --test tests/database/control-script.test.ts` and `node --import tsx --test --test-name-pattern "CS-MVP-0(01|04|11|12|18)" tests/control-script.test.ts` — Expected: all PASS except DB `CS-MVP-013`/`014` save-confirm cases and the empty-text case (Tasks 6–7).
- [ ] **Step 6: Commit** `feat(control-script): execute, fail, retry, cancel and recover Script jobs`.

### Task 6: Save, fork and confirm (M2+M3)

**Files:** Modify `control-script-service.ts`, `postgres-repository.ts`, `routes.ts`; add Review Focus test 1. Tests: API `CS-MVP-001` save/confirm, `006` current/stale, `007`–`010`, `017`; DB `CS-MVP-014`.

**Interfaces — Produces:** in `domain/lifecycle.ts`, `decideSave(input: { script: ScriptRecord; request: { expectedRevision: number; title: string; scenes: ScriptScene[] }; activeWork: boolean; currentContextDigest?: string; latestVersion: number; sources: ScriptSources }): { kind: 'noop' } | { kind: 'update' | 'fork'; content: ScriptContent }` and `decideConfirm(input: { script: ScriptRecord; expectedRevision: number; activeWork: boolean; currentContextDigest?: string; latestVersion: number; sources: ScriptSources }): 'noop' | 'confirm'`, both in the decided order and calling `validateScriptContent` (its `ScriptValidationError` becomes 422 in the service).

- [ ] **Step 1: Add the Review Focus test** to `tests/control-script.test.ts`:

```typescript
it('[CS-MVP-007] decimal scene boundaries round-trip exactly through storage', async () => {
  const ready = await readyProject(), { script } = await generated(ready);
  const scenes = structuredClone(script.content.scenes);
  scenes[0]!.endSeconds = 1.001; scenes[1]!.startSeconds = 1.001;
  const saved = await save(script, { scenes });
  assert.equal(saved.statusCode, 200, saved.body);
  const read = (await assembled.app.inject({ url: '/api/v1/control-scripts/' + script.id, headers: auth })).json<Script>();
  assert.equal(read.content.scenes[0]!.endSeconds, 1.001); assert.equal(read.content.scenes[1]!.startSeconds, 1.001);
});
```

- [ ] **Step 2:** Run `node --import tsx --test --test-name-pattern "CS-MVP-0(07|08|09|10|17)" tests/control-script.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implement `save` and `confirm` exactly in the decided order. Content validation uses the generating run's `input_snapshot` (setup and sources) and maps `ScriptValidationError` to `AppError(422, 'VALIDATION_ERROR', …, { issues })` with path/reason only. Scenes are replaced in the same transaction (delete then insert). Any thrown error rolls back the whole transaction.
- [ ] **Step 4:** Run Step 2 command, then the full API file and `node --import tsx --test --test-name-pattern "CS-MVP-014" tests/database/control-script.test.ts` — Expected: all PASS except API `CS-MVP-013` and the Swagger case.
- [ ] **Step 5: Commit** `feat(control-script): save, fork and confirm Scripts`.

### Task 7: Upstream gates, confirmation bodies and Swagger truth (M3)

**Files:** Modify `server/src/shared/persistence/postgresProductProfileRepository.ts`, `postgresCreativeSetupRepository.ts`, `postgresCreativeAngleRepository.ts`, `server/src/modules/product-profile/repository.ts`, `server/src/modules/creative-setup/repository.ts`, `server/src/modules/creative-angle/repository.ts`, `server/src/workflows/generate-product-profile/service.ts`, `server/src/app/composition/backend.ts`, `server/src/fastify-app.ts`, `server/src/app/server/swagger.ts`. Tests: API `CS-MVP-013`, `CS-MVP-018` Swagger; DB `CS-MVP-013`; `tests/backend-swagger.test.ts`, `tests/database/backend-swagger.test.ts` unchanged and green.

**Interfaces — Produces:** `hasActiveScriptWork(tx, projectId): Promise<boolean>` exported from the persistence adapter and `index.ts`; each upstream repository constructor gains an optional last parameter `scriptWorkActive: (tx: Transaction, projectId: string) => Promise<boolean> = async () => false`; composition passes `hasActiveScriptWork`. New error codes: `CreativeSetupStateError` code union adds `'SCRIPT_GENERATION_ACTIVE'`; `CreativeAngleStateError` union adds it; product-profile gets `class ProductProfileConfirmationError extends Error { code: 'SCRIPT_GENERATION_ACTIVE' }` mapped by `ProductProfileApplicationService.confirmProfile` to `AppError(409, 'SCRIPT_GENERATION_ACTIVE', …)`.

- [ ] **Step 1:** Run `node --import tsx --test --test-name-pattern "CS-MVP-013" tests/control-script.test.ts tests/database/control-script.test.ts` — Expected: FAIL.
- [ ] **Step 2:** Profile confirm: inside its transaction first `select id from projects where id = owned.projectId for update`, reread the profile (approved ⇒ return unchanged), then the gate, then the existing writes. Setup confirm: gate after the `current.status === 'approved'` no-op. Angle confirm: gate after `chosen.status === 'selected'` no-op, before every other check; Angle `start`: gate after the same-key replay branch.
- [ ] **Step 3:** In `fastify-app.ts` add `assertEmptyConfirmationBody(body: unknown)` used by the three confirm routes before the service call: `undefined` or a plain object with zero own keys passes; anything else throws `AppError(422, 'VALIDATION_ERROR', 'Confirmation accepts only an empty JSON object.')`.
- [ ] **Step 4:** In `swagger.ts` label an operation `[NOT IMPLEMENTED]` only when it is contract-only **and** `!app.hasRoute({ method, url: path.replace(/\{(\w+)\}/g, ':$1') })`.
- [ ] **Step 5:** Run Step 1 command plus `node --import tsx --test tests/backend-swagger.test.ts tests/database/backend-swagger.test.ts tests/control-script.test.ts` — Expected: all PASS (backend-swagger apps without the Script service keep the five labels).
- [ ] **Step 6: Commit** `feat(control-script): gate upstream changes and document live Script routes`.

### Task 8: Full verification, review and delivery (M4)

**Files:** Modify `tasks/CS-BE-01.md`, `docs/report/current-state.md`, `server/README.md` (FUTURE Control Script line → implemented placement, keep under the 800-token guide limit).

- [ ] **Step 1:** Run and record exits: `node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts` (Expected: 178 + 6 Review Focus cases, all PASS, 0 skip); `npm.cmd test`; `npm.cmd run db:test`; `npm.cmd run typecheck`; `npm.cmd run lint`; `node scripts/contracts.mjs check`; `node scripts/check-boundaries.mjs`; `npm.cmd run docs:check`; `npm.cmd run test:governance` (Expected: only the two known docs-layout lifecycle failures); `npm.cmd run task:check -- --task CS-BE-01 --base 85eaaa7`; `git diff --check`.
- [ ] **Step 2:** Request the independent whole-branch review (the human said the planner reviews after coding); fix Critical/Important findings with a failing test first.
- [ ] **Step 3:** Update `server/README.md`, then replace the affected current-state facts in place (phase, capabilities, CS-BE-01 row, validation row, next work) and append the final report to this task with every standard field.
- [ ] **Step 4: Commit** `feat(control-script): deliver MVP backend and verification record`.

### Self-review

- Spec coverage: every CS-MVP group maps to Tasks 1–7; deferred features (consent, replay, takeover) have no task by design.
- Known limitation kept visible: the five Script operations keep their frozen `x-recut-delivery: contract-only` metadata; flipping it is a later CONTRACT task. The static governance route count stays 21 because Script routes live in the module adapter.
- Two known governance lifecycle failures remain out of scope.

## CS-MVP-M1 M1 execution — 2026-10-25

### Explicit human authorization

"Tôi đã xem và duyệt checkpoint M0 (contract v1.2 + Test Contract v2 + baseline 178 case). Cho phép thực hiện M1 = Task 0–3 của kế hoạch CS-MVP-M1 M1–M4, chỉ trong server/src/modules/control-script/**. Không làm M2–M4."

Baseline HEAD: `8fc7ef3`; branch: `feat/control-script-be`; initial working tree clean.
Original task SHA-256: `8d566b3f5c372c1e0310c8dd70bebdde096bc6a9a2a228dc3686722d85452c8e`.

Scope: M1 Task 0–3 only: authority/baseline, pure model/errors/content validation,
input snapshot/context digest, provider/result ports and outbound AI adapters, explicit exports.
Only the nine source paths specified by the human instruction may change; task edits are limited
to frontmatter and this appended record. M2–M4, tests, contracts, database, AI, FE, other server
files and dependencies are excluded. No branch creation, worktree, source copy, push or merge.
Current-state stays unchanged until M4 per the explicit milestone instruction.

Ruling: Apply the current instruction's narrower M1 paths and Task 0–3 boundary — explicit human
milestone authority supersedes the broader implementation plan — using the broader scope would
modify protected paths and implement unauthorized milestones.
Ruling: Use the canonical repository and OS temporary evidence — explicit repository/worktree ban
and milestone scope override skill workspace defaults — an extra tree would violate the contract.

### Task 0 checkpoint and blocked report

TASK: CS-BE-01
TYPE: BE
STATUS: BLOCKED at Task 0.4; M1 is NOT complete. M2–M4 not started.
SUMMARY: Recorded the exact M0 review authorization and narrowed frontmatter to the approved M1
module scope. Metadata passed. The mandatory pre-code baseline differs from the approved 178/3
checkpoint because the owned PostgreSQL setup is unavailable. Stopped before Task 0.5 and all
source implementation, as explicitly required.
FILES CHANGED: tasks/CS-BE-01.md only (frontmatter + this appended M1 execution record).
PRE-EXISTING CHANGES: NONE (initial working tree clean).
ALLOWED PATH VIOLATIONS: NONE.
PROTECTED PATH MODIFICATIONS: NONE; the explicit frontmatter revision is authorized by Task 0.2.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.
TEST CONTRACT: M0 Test Contract v2; four Script test files unchanged.
BASELINE: 178 tests / 0 pass / 86 fail / 92 cancelled / 0 skipped / 0 todo; exit 1.
This is NOT the required 178 tests / 3 pass. Both API/DB suites failed their setup hook with
UNAVAILABLE_SETUP: owned HTTP/PostgreSQL harness. Setup failure is not behavioral RED.
CASE COVERAGE: M1 target 89 GREEN / 69 RED / 20 UNAVAILABLE_RUNTIME_SEAM NOT reached or claimed.
The 86 pure cases have no module runtime; the other 92 cases were cancelled by setup failures.

VALIDATION:

| Command | Exit | Observed result |
|---|---|---|
| npm.cmd run task:check -- --task CS-BE-01 --validate | 0 | Task metadata PASS after the frontmatter edit |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts | 1 | 178 tests, 0 pass, 86 fail, 92 cancelled, 0 skip/todo; 2 setup-hook failures; duration 60971.4362 ms |
| docker info --format '{{.ServerVersion}}' | 1 | Access is denied opening //./pipe/dockerDesktopLinuxEngine |
| npm.cmd run docs:check | 0 | Documentation PASS; 57 effective Markdown, steady-state budget 32, authorized task excess 25 |
| npm.cmd run task:check -- --task CS-BE-01 --base 8fc7ef3 | 0 | PASS; one changed path, this task record; path scope only |
| git diff --check | 0 | PASS |

Task 0.1–0.3 complete; Task 0.4 blocked; Task 0.5 and Tasks 1–3 NOT_RUN.
No commit, staging, branch creation, push or merge. HEAD remains 8fc7ef3.
Domain/application/fake-provider checks, typecheck, lint, boundaries, contracts and Node regressions
were NOT_RUN: implementation did not start after the mandatory baseline HARD_STOP.
The baseline TAP output was captured in the command's OS sandbox temp and its summary was read.
That sandbox-temp path was unavailable to a subsequent command; no durable raw-log availability is claimed.

BLOCKERS: The execution sandbox cannot access the Docker Desktop Linux engine named pipe.
The owned PostgreSQL harness therefore cannot establish the required baseline; the evidence does
not establish whether Docker Desktop is stopped. No shared DATABASE_URL was used or modified.
DECISION NEEDED: No product/scope decision. Restore Docker engine access for this execution
environment, then rerun Task 0.4 and require the exact 178/3 baseline before proceeding.
FOLLOW-UP: Resume Task 0.4, then commit Task 0 and implement Tasks 1–3 if the gate matches.
M2 = Task 4–5 remains a later milestone and is not authorized in this execution.
CURRENT-STATE UPDATED: NO (explicitly deferred to M4).

Ruling: Stop before the Task 0 commit and all runtime code after the baseline mismatch — the
human instruction makes the exact 178/3 checkpoint mandatory — proceeding would lose the approved
pre-code baseline and treat infrastructure failure as implementation evidence.

### Baseline retry after human .env update — 2026-10-25

The human requested another attempt after editing .env. Its contents were neither read nor printed;
no environment file was changed by this execution. Existing task edits were preserved.

TASK: CS-BE-01 / TYPE: BE / STATUS: BLOCKED at Task 0.4; M1 incomplete; M2–M4 not started.
SUMMARY: Repeated the exact four-suite baseline; Docker access and PostgreSQL setup remain unavailable.
FILES CHANGED: tasks/CS-BE-01.md only (this retry record appended to the existing M1 execution section).
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE.

VALIDATION (retry):

| Command | Exit | Actual result |
|---|---|---|
| docker info --format '{{.ServerVersion}}' | 1 | Access is denied opening //./pipe/dockerDesktopLinuxEngine |
| npm.cmd run task:check -- --task CS-BE-01 --validate | 0 | Task metadata PASS; npm warns about unknown env config http-proxy |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts | 1 | 178 tests, 0 pass, 86 fail, 92 cancelled, 0 skipped/todo; duration 11771.494 ms |

CASE COVERAGE: All 86 pure-case failures report UNAVAILABLE_RUNTIME_SEAM: control-script/index.ts.
The two API/DB suite hooks report UNAVAILABLE_SETUP: owned HTTP/PostgreSQL harness; their 92 tests
are cancelled. No behavioral RED or M1 target 89/69/20 is claimed from this setup-blocked run.
BLOCKERS: Docker Desktop Linux engine named-pipe access is denied in the execution sandbox.
FOLLOW-UP: Restore engine access for this execution environment and rerun Task 0.4; require 178/3
before Task 0.5 and source work. M2 = Task 4–5 remains outside the current authorization.
CURRENT-STATE UPDATED: NO (deferred to M4). No source/test/contract edits, commit, push or merge.
The existing baseline-stop ruling remains unchanged; changing .env does not waive that gate.

### Task 0.4 resumed from human-run baseline — 2026-10-25

The human pasted the actual output of the exact four-suite command run in CMD at
D:\Hoclaptrinh\PBL6\recut outside the agent sandbox. Observed: 178 tests, 2 suites,
3 pass, 175 fail, 0 cancelled, 0 skipped, 0 todo, duration 36098.4794 ms. All three
owned PostgreSQL/upstream CONTROL tests passed. This matches the required pre-code 178/3 gate.
No exit-code line was supplied: exit 1 is INFERRED from the failed Node tests, not directly observed.
The four test SHA-256 values still match the original M0 baseline locally; HEAD is 8fc7ef3.
This human-run evidence supersedes the baseline blocker for implementation; Docker access from
the agent sandbox itself remains unverified/unavailable and full final SQL verification needs
an environment with engine access. Earlier setup-failed attempts remain preserved above.

Ruling: Accept the human-pasted exact-command 178/3 run as pre-code baseline evidence — the human
ran the prescribed command in the canonical path and all three setup controls passed; local HEAD
and four immutable test hashes still match — if run against different unreported source, baseline
attribution could be wrong; final SQL verification must remain explicitly attributed.

Task 0.1–0.4 complete; proceed with the authorized Task 0.5 commit, then Tasks 1–3 only.

### M1 continuation — verified oracle conflict and Git blocker — 2026-10-25

TASK: CS-BE-01
TYPE: BE
STATUS: BLOCKED; M1 incomplete, M2–M4 not started.
SUMMARY: Rechecked the canonical branch/HEAD, tried the authorized Task 0.5 commit, and audited
M1 frozen IO before implementation. Git cannot create its index lock. Independently, an existing
M0 projection fixture contradicts the frozen scene schema. The explicit human STOP condition for
an apparently incorrect M0 test applies; no source implementation was started.
FILES CHANGED: tasks/CS-BE-01.md only (authorized frontmatter and appended M1 execution records).
PRE-EXISTING PATHS: tasks/CS-BE-01.md was already dirty from this execution's earlier authorized
records when this continuation began; all earlier content was preserved. The human's .env edits
were neither read nor changed.
ALLOWED PATH VIOLATIONS: NONE.
PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.
TEST CONTRACT: M0 Test Contract v2; all four test files remain unchanged.
BASELINE: Human-run exact four-suite command: 178 tests, 3 pass, 175 fail, 0 cancelled/skipped/todo;
three owned PostgreSQL/upstream controls PASS. Duration 36098.4794 ms. Exit 1 remains INFERRED
because the pasted output contains no exit-code line.
CASE COVERAGE: Required M1 89 GREEN / 69 RED / 20 UNAVAILABLE_RUNTIME_SEAM NOT reached or claimed.

#### Verified frozen-schema / test conflict

Affected cases in tests/control-script-application.test.ts:196:
- [CS-MVP-017][CS-MVP-005] editable projection of exactly 65536 UTF-8 bytes passes.
- [CS-MVP-017][CS-MVP-005] editable projection of exactly 65537 UTF-8 bytes fails.

The original sized() helper at line 180 initializes cameraDirection to an empty string.
After its padding loop, scenes 10–19 still have cameraDirection === '' for BOTH target sizes.
contracts/schemas/foundation.json $defs.ControlScriptScene.properties.cameraDirection is
{ type: 'string', minLength: 1, maxLength: 300 }. Camera direction is optional, but a present
empty string is invalid. A source-grounded diagnostic extracted the original sized() function
verbatim, transpiled it with the existing TypeScript package, and called the unchanged
validateContract('ControlScriptGenerationResult', result). Both fixtures fail minLength at
/content/scenes/10/cameraDirection through /content/scenes/19/cameraDirection.

Consequences with the prescribed stage order: both fixtures must fail AI_SCHEMA_INVALID at
stage 1. The first test expects acceptance; the second expects AI_SCRIPT_OUTPUT_INVALID at the
later projection stage. Neither expectation can hold for these original fixtures without
changing the fixture, weakening the frozen schema, or bypassing required schema validation.

Concrete proposal for HUMAN REVIEW ONLY, not applied to any test file:
In sized(), replace cameraDirection: '' with cameraDirection: 'Cố định'. Keep all expectations,
both exact byte targets, and the frozen schema unchanged. An in-memory copy of the helper with
this one replacement produced BOTH exact sizes (65536 and 65537) and passed the unchanged frozen
result schema. This diagnostic does not claim end-to-end result-boundary acceptance.

A second intermediate-gate nuance: the domain test loader requires scriptContextDigest for every
test, so its Task 1 run cannot show all content tests GREEN while that export is absent until
Task 2. This does not invalidate the final domain assertions; no placeholder or test change
has been introduced to work around it.

#### Validation actually executed in this continuation

| Command / diagnostic | Exit | Actual evidence |
|---|---|---|
| git status --short; git branch --show-current; git rev-parse --short HEAD | 0 | feat/control-script-be, 8fc7ef3, only this task record dirty |
| docker info --format '{{.ServerVersion}}' | 1 | Access is denied opening //./pipe/dockerDesktopLinuxEngine |
| git add -- tasks/CS-BE-01.md | 128 | Unable to create .git/index.lock: Permission denied; conditional git commit was not reached |
| PowerShell here-string piped to node --import tsx --input-type=module: exact original sized() + validateContract | 0 | Diagnostic succeeds in confirming both fixtures are SCHEMA=FAIL with ten minLength errors each; not a feature PASS |
| PowerShell here-string piped to node --import tsx --input-type=module: in-memory proposed helper correction + validateContract | 0 | Exact 65536 and 65537 byte projections both SCHEMA=PASS; original test bytes unchanged |

Original application-test SHA-256 after both probes:
f28fc88e1b8a119dbcd9c96525ba623005d3f10f5a58df8160a7d7f2cc3f73f6.
Runtime/type/lint/full SQL verification is NOT_RUN after this STOP; no runtime source exists yet.

BLOCKERS:
1. The two M0 projection fixtures need narrow human-authorized correction in the otherwise
   prohibited test file; BE schema validation must not be weakened to accommodate them.
2. The current sandbox denies Git index writes; no commit was created. Docker pipe access is
   independently still denied, although the human demonstrated working Docker outside the sandbox.
FOLLOW-UP: Human decision on the one fixture correction above; restore Git/Docker access to the
execution environment (or perform required Git/SQL steps outside it), then resume Task 0.5 and
Tasks 1–3. M2 = Task 4–5 remains a later, unauthorized milestone.
CURRENT-STATE UPDATED: NO (explicitly deferred to M4).

Ruling: Stop implementation on the verified projection-oracle conflict — the human explicitly
requires STOP if an M0 test appears wrong, and frozen schema validation has priority — continuing
would require an unauthorized test edit or incorrectly accepting schema-invalid output.
Ruling: Prepare the smallest fixture correction only in memory, retaining exact size assertions
and all source bytes — make the new decision concrete and reviewable without editing protected
tests — if this correction is semantically insufficient, later boundary checks must still expose it.

Post-record checks for this continuation: npm.cmd run docs:check -> exit 0 (57 effective Markdown,
budget 32, authorized excess 25); npm.cmd run task:check -- --task CS-BE-01 --validate -> exit 0;
npm.cmd run task:check -- --task CS-BE-01 --base 8fc7ef3 -> exit 0 (only this task path changed);
git diff --check -> exit 0. Warnings: npm unknown env config http-proxy and Git LF-to-CRLF.
All four original test hashes still match M0. HEAD 8fc7ef3, staging empty, no source module created.

### Resume after reviewer correction — 2026-10-25

Reviewer commit c4663046f54c608f3dfe0c9517036cd2c0f206aa changes only the projection fixture
cameraDirection default and its explanation; all assertions remain unchanged. This is reviewer-owned
pre-existing work, not an implementation-agent test modification. Original baseline HEAD 8fc7ef3
remains recorded; resume HEAD is c466304.

Ruling: tiếp tục sau khi reviewer sửa fixture ở c466304 — fixture 65536/65537 trước đó vi phạm cameraDirection minLength 1 — cái giá nếu sai: không có

Ruling: The existing test loaders require all module exports before any case executes, so the
intermediate Task 1/2 suites remain UNAVAILABLE until later M1 exports exist — preserve the oracle
and avoid placeholder exports; verify the complete suites once Task 3 exists — cost if wrong:
intermediate case-level feedback is delayed until the complete real entry is present.

### M1 source implementation and verification report — 2026-10-25

TASK: CS-BE-01
TYPE: BE
STATUS: BLOCKED at final M1 acceptance/commits. Task 1–3 source implemented; M1 is not declared
complete because the required exact-fixture fake-provider smoke fails upstream of BE validation,
SQL verification is unavailable in the sandbox, and Git writes are denied. M2–M4 not implemented.
SUMMARY: Added the pure module model, safe errors, aggregate content validation, detached deeply
frozen JSON snapshot/digest factory, context digest, provider/result ports, independent ordered
result boundary and explicit fake/provider adapters. Domain/application 86/86 PASS; typecheck,
focused lint, boundaries and contract drift PASS. Reviewer fixture correction c466304 is preserved.
No service/repository/worker/routes/composition/upstream gate/Swagger scaffolding or placeholder export.

FILES CHANGED (implementation-agent paths; exact):
- server/src/modules/control-script/domain/model.ts
- server/src/modules/control-script/domain/errors.ts
- server/src/modules/control-script/domain/content-validation.ts
- server/src/modules/control-script/application/input-snapshot.ts
- server/src/modules/control-script/application/ports/provider.ts
- server/src/modules/control-script/application/ports/result-boundary.ts
- server/src/modules/control-script/adapters/outbound/ai/result-boundary.ts
- server/src/modules/control-script/adapters/outbound/ai/provider.ts
- server/src/modules/control-script/index.ts
- tasks/CS-BE-01.md (frontmatter + appended M1 execution records only)

PRE-EXISTING WORK: tasks/CS-BE-01.md already contained this execution's uncommitted authority and
blocked reports. Reviewer commit c466304 changed tests/control-script-application.test.ts only;
that committed correction is not an implementation-agent file edit. HEAD remains c466304.
ALLOWED PATH VIOLATIONS: NONE.
PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.
TEST CONTRACT: M0 v2 plus the reviewer-owned fixture correction in c466304; all assertions unchanged.
BASELINE: Human-run pre-code 178 tests / 3 pass / 175 fail / 0 cancelled/skipped/todo, as attributed
above. The reviewer changed fixture content afterward without changing assertions or test counts.

VALIDATION (commands and actual exits):

| Command | Exit | Actual result |
|---|---|---|
| git add -- tasks/CS-BE-01.md | 128 | .git/index.lock Permission denied; conditional Task 0 commit not reached |
| docker info --format '{{.ServerVersion}}' | 1 | Docker named-pipe Access is denied |
| node --import tsx --test tests/control-script-domain.test.ts (before code) | 1 | 50 tests, 0 pass, 50 missing-runtime failures |
| same domain command after Task 1 | 1 | 50 unavailable: test loader requires the Task 2 context-digest export for every case |
| node scripts/check-boundaries.mjs (after Task 1) | 0 | PASS |
| node --import tsx --test --test-name-pattern 'CS-MVP-016' tests/control-script-application.test.ts tests/control-script-domain.test.ts (after Task 2) | 1 | 17 tests, 1 pass, 16 unavailable: application loader also requires the Task 3 boundary export |
| node --import tsx --test tests/control-script-domain.test.ts (after Task 2) | 0 | 50/50 PASS |
| node --import tsx --test tests/control-script-application.test.ts (before Task 3) | 1 | 36 missing-boundary failures |
| node --import tsx --test tests/control-script-domain.test.ts tests/control-script-application.test.ts (after Task 3) | 0 | 86/86 PASS, 0 skip/cancel/todo |
| node --import tsx --test --test-name-pattern 'CS-MVP-016' tests/control-script-application.test.ts tests/control-script-domain.test.ts (final) | 0 | 17/17 PASS |
| npm.cmd run typecheck | 0 | PASS |
| ./node_modules/.bin/eslint.cmd on the nine new .ts files | 0 | PASS, no lint warnings |
| node scripts/check-boundaries.mjs (final source) | 0 | FE/BE/AI boundaries PASS |
| node scripts/contracts.mjs check | 0 | public and internal-ai drift checks PASS |
| npm.cmd run docs:check | 0 | 57 effective Markdown, budget 32, authorized excess 25 |
| npm.cmd run task:check -- --task CS-BE-01 --base 8fc7ef3 | 0 | PASS; 11 paths include the pre-existing reviewer test delta plus 10 implementation-agent paths |
| git diff --check | 0 | PASS |
| node --import tsx --test on every tests/*.test.ts except control-script* (default sandbox temp) | 1 | 91 tests, 86 PASS / 5 FAIL: four legacy Foundation rename EPERM failures and one downstream HTTP INTERNAL_ERROR |
| same regression command with TEMP/TMP scoped to an explicitly writable OS temp directory | 0 | 91/91 PASS, 0 skip/cancel/todo; no source/test changes |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts | 1 | 178 tests: 86 PASS / 0 test FAIL / 92 cancelled, two UNAVAILABLE_SETUP suite hooks; duration 71490.13 ms |
| exact-fixture fake-provider -> boundary one-off (command below) | 1 | ScriptProviderFailure AI_PROVIDER_ERROR, retryable=false; raw provider rejects before producing output |
| direct raw provider diagnosis against original fixture and detached snapshot | 0 | Both throw ControlScriptError kind unsupported-configuration, same static claim-safety rejection; confirms this is not a BE-validator rejection |
| manual getter/__proto__/aggregation checks via node --import tsx --input-type=module | 0 | Getter never invoked, own __proto__ retained as frozen data without changing prototype, multiple semantic issues aggregated |

Regression log retained in OS temp:
C:\Users\ACER\AppData\Local\Temp\recut-cs-m1-regression-e5a266e5950845959323a567a63c2b13\regression.tap.
Warnings: npm unknown env config http-proxy, npm update notice (no installation performed), Git
LF-to-CRLF notices, docs' existing authorized temporary excess. The protected tests/contracts/AI/FE
have no implementation-agent diff against c466304. Three unchanged test hashes still match M0;
reviewer-corrected application-test SHA-256 is
1f0c264c4adc1671be3d0fa643e2d3e9ad809a74c8a93ce8882511a3745cdce5.

Exact one-off smoke executed from the repository root using a PowerShell here-string piped to
node --import tsx --input-type=module (no test file created):

```typescript
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createFakeScriptProvider, createScriptSnapshot, createScriptResultBoundary }
  from './server/src/modules/control-script/index.ts';
const fixture = JSON.parse(readFileSync('contracts/fixtures/control-script-v1.json', 'utf8'));
const snapshot = createScriptSnapshot(fixture.input);
const provider = createFakeScriptProvider();
const raw = await provider.generate(snapshot.snapshot);
const parsed = createScriptResultBoundary().parseResult(raw, { snapshot, descriptor: provider.descriptor });
assert.equal(parsed.taskId, snapshot.snapshot.taskId);
assert.equal(parsed.provenance.inputDigest, snapshot.inputDigest);
console.log('FAKE_PROVIDER_BOUNDARY_PASS scenes=' + parsed.content.scenes.length);
```

The expected success line was NOT printed. Calling the existing raw
controlScriptProvider({ provider: 'fake' }).generate(...) directly fails for BOTH original fixture
input and the snapshot copy with kind unsupported-configuration and static message:
Selected promise, identity or CTA needs claim-safety review before offline generation.
The provider's existing unsafeCopy predicate matches angle.candidate.proofDirection. This is an
AI-owned input-acceptance issue before BE content validation. The wrapper correctly maps that
existing error to AI_PROVIDER_ERROR / retryable=false, as required. No live provider was used.
Changing BE validation cannot make the upstream provider emit a result, and swallowing this error
would violate the prescribed mapping. The current scope prohibits fixing ai/** or fixtures.

CASE COVERAGE: All 86 pure M1 cases are VERIFIED GREEN. Required full M1 89 GREEN / 69 RED /
20 UNAVAILABLE_RUNTIME_SEAM remains TODO VERIFY outside the sandbox; it is not inferred from a
setup-cancelled run. No SQL/API completion or complete M1 acceptance is claimed.
BLOCKERS:
- Existing fake provider rejects the mandated fixture input before output; requires reviewer/AI
  owner resolution without weakening BE validation, test expectations or error classification.
- .git writes are denied, so Task 0/1/2/3 planned commits were not created. All nine source files
  remain untracked; task changes remain unstaged. No alternate Git write route was attempted.
- Docker named-pipe permission prevents final owned SQL/API verification in this environment.
FOLLOW-UP: Review the fake-provider/fixture incompatibility, obtain working Git/Docker execution,
then rerun the mandated smoke/full suite and create the four planned commits from exact approved
paths. Stop after Task 3; M2 = Task 4–5 remains a later milestone, not implemented here.
CURRENT-STATE UPDATED: NO (explicit human instruction defers this to M4).

Ruling: Complete reversible module source and runnable checks while Git commits are blocked —
the user explicitly authorized finishing M1, and source paths remain writable — cost if wrong:
review/integration must reconstruct the intended per-task commits from uncommitted work.
Ruling: Use a fresh directory under the explicitly writable Windows OS temp root for regression
TEMP/TMP — default sandbox temp atomic rename failed with EPERM; no test/source policy change —
cost if wrong: default-temp behavior is not proved; both initial failure and final 91/91 are retained.
Ruling: Stop acceptance on the raw fake-provider rejection, retaining its required error mapping —
original input fails in AI before BE validation and AI/fixture edits remain prohibited — cost if
wrong: M1 approval waits for reviewer/AI-owner resolution rather than hiding the incompatibility.
Review: self-review only; no independent source review or commit success is claimed. Source imports,
actual exports, stage-scoped errors and JSON data-descriptor handling were inspected against the
approved plan. The external reviewer remains responsible for the requested final review.

Post-report verification: docs:check, metadata --validate, original-base scope check and
 git diff --check all exit 0; source remains unchanged since the passing 86-case/type/lint checks.
Named initial default-temp regression failures (all PASS on the explicitly writable-temp rerun),
all in tests/foundation.test.ts:
- durable commands replay across restart, preserve versions and reject owner/payload conflicts
- retryable failure reuses job; cancellation and restart recovery are durable
- invalid AI output cannot create a business artifact
- transient retry budget is bounded and a second repository owner is rejected
- HTTP startup, generated client, errors, authorization and async response contract

Final inventory: 9 untracked module source files + modified task record; no staged files or new
commits; HEAD c466304. The reviewer-owned test commit is the only test delta against original
8fc7ef3. No implementation-agent test, AI, schema, contract, FE or other server modification.

<a id="cs-mvp-m1-review-20261025"></a>
## CS-MVP-M1 M1 review — 2026-10-25 (reviewer)

**Verdict:** M1 accepted after one review fix. Agent work committed unchanged as 0ecd946 (its sandbox
could not write .git/index.lock); the fix is a separate commit.

**Blocker disposition (provider smoke):** The frozen fixture's `angle.candidate.proofDirection`
("Demo trực quan, không khẳng định lâm sàng") is a disclaimer containing "lâm sàng"; the AI-owned
deterministic provider refuses every "lâm sàng" by design (`unsafeCopy`), so it never produces output
for that fixture. Real Angle output cannot contain the term (`riskyAngleClaim` filters proofDirection),
so production journeys are unaffected. Not a BE defect; no ai/** or fixture change. Smoke rerun with only
that field replaced: deterministic output passes the BE boundary (6 scenes), with and without Setup CTA.
The M1 prompt's "use the frozen fixture" smoke instruction was the reviewer's error.

**Finding fixed (Important):** `validateScriptContent` allowed an unsafe phrase whenever a Profile
`claims` entry contained it. The SOT forbids promoting declared user claims to clinical/performance
proof; the exception came from this plan's Task 1 text (now corrected). Test
"[CS-MVP-017] an unverified Profile claim does not license the same unsafe assertion" RED → GREEN.

**Reviewed without finding:** ordered boundary codes and stage-scoped catches; detached result; deep-
frozen snapshot without getter execution, UTF-16 key order, array-hole/extra-property rejection;
own-property JSON pointer walk with array bounds; provider error normalization; explicit index exports;
domain/application import boundaries.

**Verification (reviewer machine, Docker available):** four Script suites 178 = 89 GREEN / 69 RED /
20 UNAVAILABLE_RUNTIME_SEAM, 0 setup (before the fix; the fix touches only domain rules not reached by
API/DB cases); domain + application 87/87 after the fix (one added case); typecheck, focused lint,
boundaries, contracts check, task:check scope (--base 8fc7ef3) PASS.

**Minor (deferred):** non-enumerable own data properties become enumerable in the snapshot copy;
null-prototype objects are copied with Object.prototype. Neither occurs in JSON-derived input.

**Next:** M2 (Tasks 4–5) needs its own prompt and the 15 integration paths opened in the frontmatter.


## CS-MVP-M1 M2 execution — 2026-10-25

### Explicit human authorization

"Tôi đã xem review M1 (0ecd946, 7897181) và duyệt. Cho phép thực hiện M2 = Task 4–5 của kế hoạch CS-MVP-M1 M1–M4: phần nhận yêu cầu tạo Script, đọc state/version/Job, nối composition, worker, phân loại lỗi, timeout, retry/cancel và khôi phục sau restart. Không làm Task 6 (save/fork/confirm), Task 7 (cổng chặn upstream, body confirm, Swagger) và M4."

Original HEAD: 006d0d1; branch feat/control-script-be; initial working tree clean.
Original task SHA-256: bcd640b7090f03fb9d0f2c0bfac58db0ee0bf9b472932b7b418978e8ad02aec6.
Scope: M2 Task 4–5 only, within the exact paths and per-file restrictions in the human instruction.
M1 is reviewed and must be reused. No save/fork/confirm routes or placeholders, upstream gates,
confirmation-body policy or Swagger changes. No dependency installation, shared Neon, AI/contract/
schema/fixture edits, worktree, .recut-data, branch creation, push or merge. Current-state is deferred
to M4. All mutation-capable tests must own their Testcontainers database.
Frontmatter expanded only as explicitly requested in Step 0.2; implementation remains gated by
Step 0.4: exactly 179 tests / 90 pass before runtime edits.

### Task 0.4 baseline result and STOP

TASK: CS-BE-01
TYPE: BE
STATUS: BLOCKED at M2 Task 0.4. M1 remains reviewed/approved; M2 Task 4–5 not started.
SUMMARY: Verified canonical branch feat/control-script-be at HEAD 006d0d1 with an initially clean
working tree, loaded only the requested active plan/review sections and mandatory safety context,
recorded exact human M2 authorization and updated frontmatter as requested. Metadata PASS.
The mandatory pre-code baseline does not meet 179 tests / 90 pass because API/DB Testcontainers
setup is unavailable in the sandbox. Honor the explicit baseline STOP before runtime/test edits.
FILES CHANGED: tasks/CS-BE-01.md only (Step 0.2 frontmatter + this appended M2 execution record).
PRE-EXISTING DIRTY PATHS: NONE. Reviewed M1/reviewer commits are unchanged.
ALLOWED PATH VIOLATIONS: NONE.
PROTECTED PATH MODIFICATIONS: NONE; frontmatter protection revision is explicitly authorized.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.

VALIDATION:

| Command | Exit | Actual result |
|---|---|---|
| git status --short; git branch --show-current; git rev-parse --short HEAD | 0 | Initial tree clean, feat/control-script-be, 006d0d1 |
| npm.cmd run task:check -- --task CS-BE-01 --validate | 0 | Task metadata PASS: CS-BE-01 after Step 0.2 |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts | 1 | 179 tests, 87 pass, 0 test fail, 92 cancelled, 0 skipped, 0 todo, 2 setup-hook failures; duration 15367.5311 ms |
| docker info --format '{{.ServerVersion}}' | 1 | Access is denied opening //./pipe/dockerDesktopLinuxEngine |
| npm.cmd run docs:check | 0 | PASS; existing temporary documentation excess remains authorized |
| npm.cmd run task:check -- --task CS-BE-01 --base 006d0d1 | 0 | PASS, task record is the only changed path; path scope only |
| git diff --check | 0 | PASS |

Baseline used an explicitly writable OS temp directory for TEMP/TMP, as permitted:
C:\Users\ACER\AppData\Local\Temp\recut-cs-m2-baseline-aed1254ddf0040eeb8a9f68b22ecf169.
Full baseline TAP retained at that directory's baseline.tap. Both suite failures report
UNAVAILABLE_SETUP: owned HTTP/PostgreSQL harness. These are not behavioral RED results.
No Neon/shared DATABASE_URL, .env inspection/edit, migration/reset or live AI call was used.

CASE COVERAGE: 179 total / 87 GREEN / 0 test FAIL / 92 setup-cancelled. The expected 90 GREEN
cannot be claimed: the three owned PostgreSQL/upstream CONTROL tests did not execute successfully.
There are no executed failing test-case names to map to the Task 5.4 allowed-failure list; the
API/DB setup failures prevent those cases running. No Task 4/5 acceptance or runtime-seam outcome
is inferred from cancellation. Four Review Focus tests have NOT been added before the baseline gate.

NOT_RUN: Step 0.5 git commit, Task 4 implementation/tests, Task 5 Review Focus tests/implementation,
worker-list audit/change, final Node/DB regressions, typecheck/lint/boundaries/contracts/API-governance
checks. No commit/staging was attempted after the baseline STOP; no push or merge.
BLOCKERS: The agent sandbox cannot open the Docker Desktop Linux engine named pipe. As a result,
the baseline gate cannot be established in this execution environment. No product decision is needed.
FOLLOW-UP: Restore Docker access for this environment, or have the reviewer run the exact Step 0.4
command outside the sandbox and supply the 179/90 result with exit 1 and no setup failures; bind that
evidence to HEAD 006d0d1 before resuming Step 0.5 and Task 4–5. M3 = Task 6–7 remains out of scope.
CURRENT-STATE UPDATED: NO (explicitly deferred to M4; current snapshot was read, not rewritten).

Ruling: Stop at the explicit Step 0.4 baseline mismatch rather than implement against setup-cancelled
cases — the human STOP says any count other than 179/90 must stop; the later environmental guidance
does not explicitly waive this pre-code gate — cost if wrong: M2 waits for external/working baseline
proof rather than advancing unverified database behavior.
Ruling: Set TEMP/TMP only for the baseline process to an explicitly writable OS temp directory —
the human permits this mitigation for temp EPERM — cost if wrong: default-sandbox-temp behavior is
not verified; the chosen evidence directory is recorded for reproducibility.

### M2 resumed execution — 2026-10-25

Human authorization above is reaffirmed by the current Task 4–5 instruction. Baseline HEAD remains
006d0d14a3c472faa0769edc1ef601493e203e15 on feat/control-script-be. The only pre-existing dirty path
was this task, SHA-256 AD8870A8B63A3210A27CB602E4019AE815803C15820342427AD1F0FCBB351B8F;
its complete content is preserved. Frontmatter already matches Step 0.2; metadata validation exits 0
with `Task metadata PASS: CS-BE-01`.

Step 0.4 rerun with officially elevated Docker access: 179 tests / 90 pass / 89 fail / 0 cancelled /
0 skipped, exit 1, 49147.6938 ms. The baseline gate is satisfied; the preceding sandbox-only STOP
is historical evidence. No runtime source/test edits preceded this run. Full TAP and original task:
`C:\Users\ACER\AppData\Local\Temp\recut-cs-m2-20261025-980b2c23`.

Ruling: Use official tool permission escalation for the owned-container baseline — the human
authorizes these tests and Docker access is verified outside the sandbox — cost if wrong:
the sandbox-only environment is not verified; no shared database or existing container is used.
Ruling: Use the real OS temp directory for elevated test processes — sandbox TEMP is virtualized
and its path was not found by the elevated process, so the first launch did not run Node — cost
if wrong: evidence is split between OS and sandbox temp; original bytes are retained in both.

Task 0.5: `git add -- tasks/CS-BE-01.md` exited 128: `fatal: Unable to create
'D:/Hoclaptrinh/PBL6/recut/.git/index.lock': Permission denied`. Commit was not reached. Per the
human environment instruction, do not remove locks or escalate Git; retain uncommitted changes
through Task 5 for reviewer commits. No index, branch, push or merge mutation succeeded.

Task 4 checkpoint: focused API 22 tests / 19 pass / 3 fail, exit 1; failures are current/stale/
historical reads (needs Task 6 confirm), same key after completion and same key after upstream
context change (both call the not-yet-implemented worker). BA 12/12 exit 0; boundaries exit 0 after
the authorized inbound error-mapping fallback; API-contract governance 11/11 exit 0 on its separate
rerun. The first governance invocation accidentally overlapped BA; it is not the isolated evidence.
Task 4 commit deferred under the same Git blocker. Task 5 RED: DB 27 tests / 2 pass / 25 fail;
the three new DB Review Focus tests fail because processNext is not implemented. New empty-text
API case separately 1 test / 0 pass / 1 fail. Both exit 1, no setup cancellations.

Ruling: Move AppError translation to inbound routes and the generic-Job inbound facade — boundaries
rejects shared/errors from application, and the human explicitly permits this fallback — cost if
wrong: application callers observe pure module errors and HTTP callers require the facade.
Ruling: BA-TC-006's two-worker array is an injected fixture, not an assertion on composeBackend's
production worker list — grep and source inspection show BA-TC-003 is the only production-list
assertion — cost if wrong: another production-list expectation could be missed; BA remains unedited
apart from the authorized BA-TC-003 line and its 12 tests pass.
Ruling: Project-first claim discovery precedes a Job FOR UPDATE SKIP LOCKED inside the same
transaction — locking the Job first would invert the required write lock order — cost if wrong:
a concurrent cancellation can make a tick return false while other projects still have queued work;
the next dispatcher tick polls again in the approved single-worker operating model.

### M2 final report — 2026-10-25 — STOP for oracle review

TASK: CS-BE-01
TYPE: BE
STATUS: PARTIAL — M1 remains reviewed. M2 code is implemented but does NOT meet acceptance;
the explicit oracle STOP was reached. It is not truthful to report M1–M2 complete.
Task 6–8 / M3–M4 are NOT_STARTED.

SUMMARY: Added three Script HTTP routes (generate/state/version), approved-context acceptance,
immutable canonical input/digest storage, DTO reads, composition and generic Job routing. Added
project-first claim/publication/failure/recovery, per-service overlap protection, finite timeout,
attempt/run guards, safe errors, retry/cancel and pure lifecycle decisions. Reused M1 unchanged
except the explicitly requested errors extension and public exports. Added exactly the four
Task 5 Review Focus tests; no existing Script assertion was changed. All three new DB Review
Focus cases pass. Save/confirm routes and placeholders, upstream gates and Swagger changes
were not added. The full Script run exposes a reproducible existing-test isolation conflict and
one additional unresolved concurrency-observer failure outside the permitted failure list.
No further runtime repair was attempted after confirming the oracle STOP.

FILES CHANGED (15, exact repository-relative paths):
- server/src/app/bootstrap/start-backend.ts
- server/src/app/composition/backend.ts
- server/src/fastify-app.ts
- server/src/modules/control-script/adapters/inbound/http/routes.ts (new)
- server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts (new)
- server/src/modules/control-script/application/ports/repository.ts (new)
- server/src/modules/control-script/application/use-cases/control-script-service.ts (new)
- server/src/modules/control-script/domain/errors.ts
- server/src/modules/control-script/domain/lifecycle.ts (new)
- server/src/modules/control-script/index.ts
- server/src/shared/persistence/postgresCreativeAngleRepository.ts (export keyword only)
- tasks/CS-BE-01.md (pre-existing authorized frontmatter/M2 record preserved; resumed report appended)
- tests/backend-architecture.test.ts (BA-TC-003 expected array only)
- tests/control-script.test.ts (one new test, 6 additions / 0 deletions)
- tests/database/control-script.test.ts (three new tests, 25 additions / 0 deletions)

PRE-EXISTING DIRTY PATHS: tasks/CS-BE-01.md only, initial SHA-256 and preserved original recorded
above. All other 14 changed paths are task-local. No unrelated work was reverted.
ALLOWED PATH VIOLATIONS: NONE; task scope reports exactly these 15 paths.
PROTECTED PATH MODIFICATIONS: NONE after the explicitly authorized frontmatter protection revision.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.
TEST CONTRACT: M0 Test Contract v2 / four existing Script suites, reviewer fixture commits c466304
and 006d0d1, accepted M1 domain/application code, plus exactly four verbatim Task 5 Review Focus cases.
BASELINE: HEAD 006d0d1, 179 total / 90 pass / 89 fail, exit 1, zero cancelled/skipped.

VALIDATION (full TAP is retained under the OS evidence directory below):

| Command / evidence | Exit | Actual result |
|---|---|---|
| git branch --show-current; git rev-parse HEAD; git status --short | 0 | feat/control-script-be; 006d0d14a3c472faa0769edc1ef601493e203e15; initial dirty task only |
| npm.cmd run task:check -- --task CS-BE-01 --validate | 0 | Task metadata PASS: CS-BE-01 |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts (baseline) | 1 | 179 total / 90 pass / 89 fail / 0 cancelled / 0 skipped; baseline.tap |
| git add -- tasks/CS-BE-01.md | 128 | Unable to create D:/Hoclaptrinh/PBL6/recut/.git/index.lock: Permission denied |
| Step 0.5 / Task 4 / Task 5 commits | NOT_RUN | No commit created; staging failed. No Git escalation, lock deletion, push, merge or branch change |
| node --import tsx --test --test-name-pattern "CS-MVP-00[236]\|CONTROL" tests/control-script.test.ts (Task 4) | 1 | 22 / 19 pass / 3 fail; task4.tap; worker/confirm dependencies recorded above |
| node --import tsx --test tests/backend-architecture.test.ts | 0 | 12/12 PASS |
| node scripts/check-boundaries.mjs (first Task 4 invocation) | 1 | Rejected application import of shared/errors; authorized inbound fallback applied, subsequent checks PASS |
| node --import tsx --test tests/database/control-script.test.ts (Task 5 RED) | 1 | 27 / 2 pass / 25 fail; task5-red-db.tap; three new DB tests fail before worker code |
| node --import tsx --test --test-name-pattern "empty scene text stays empty strings" tests/control-script.test.ts (RED) | 1 | 1 / 0 pass / 1 fail; task5-red-api.tap |
| node --import tsx --test tests/database/control-script.test.ts (Task 5) | 1 | 27 / 21 pass / 6 fail; task5-db-1.tap; zero cancelled |
| node --import tsx --test tests/control-script.test.ts (Task 5) | 1 | 69 / 22 pass / 47 fail; task5-api-1.tap; zero cancelled |
| node --import tsx --test --test-name-pattern "without writes: (generate\|version)" tests/control-script.test.ts | 1 | 2 / 1 pass / 1 fail; version fails at generated draft is published; oracle-api-pair.tap |
| node --import tsx --test --test-name-pattern "without writes: version" tests/control-script.test.ts | 0 | 1/1 PASS without a source/assertion change; oracle-api-single.tap |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts (final) | 1 | 183 / 130 pass / 53 fail / 0 cancelled / 0 skipped; 76430.1136 ms; final-script.tap |
| node --import tsx --test <12 root tests/*.test.ts files excluding control-script*> | 0 | 91/91 PASS, 0 skipped; 58227.0303 ms; regression-node.tap |
| npm.cmd run db:test | 1 | 67 total / 61 pass / 6 fail, all 6 from control-script; every other DB case 40/40 PASS; 68504.8605 ms; regression-db.tap |
| npm.cmd run typecheck | 0 | PASS |
| ./node_modules/.bin/eslint.cmd <all 15 changed paths from git diff + untracked> | 0 | 0 errors, 1 warning: task Markdown ignored because no matching ESLint configuration |
| node scripts/check-boundaries.mjs (final code) | 0 | PASS; static boundaries only, runtime indirection still needs review |
| node scripts/contracts.mjs check | 0 | public and internal-ai checks PASS |
| npm.cmd run docs:check | 0 | 57 effective Markdown, budget 32, authorized temporary excess 25 |
| node --test tests/governance/api-contracts.test.mjs (final, isolated) | 0 | 11/11 PASS, 0 skipped; 10123.828 ms; final-api-contracts.tap |
| npm.cmd run task:check -- --task CS-BE-01 --base 006d0d1 | 0 | 15 exact changed paths PASS; path scope only |
| git diff --check | 0 | PASS; existing LF-to-CRLF working-copy notices for errors.ts, index.ts, task and two Script suites |

Command expansion for the Node regression used rg --files tests -g '*.test.ts', retained only
direct children tests/*.test.ts, removed control-script*, and passed the 12 resulting paths as
separate PowerShell arguments to node --import tsx --test. No dependency installation occurred.
The first elevated baseline launch could not find the sandbox-virtual TEMP path and did NOT run
Node; the OS-temp rerun above is the actual baseline. Docker access used official tool escalation;
all mutation-capable database suites created/stopped their own PostgreSQL containers. No .env
load/edit, Neon/shared-dev/Compose database mutation, real AI call, schema or migration edit occurred.
The first Task 4 governance run overlapped BA accidentally; only the separate rerun and final
isolated run establish the requested isolated governance evidence.

CASE COVERAGE:
- Existing M1 domain/application: 87/87 PASS.
- Script API: 69 total / 22 pass / 47 fail.
- Script DB: 27 total / 21 pass / 6 fail.
- Combined: 183 / 130 pass / 53 fail; 0 cancelled / skipped / todo.
- Of 53 failing names, 42 match the human Task 5.4 permitted-failure list and 11 do not.
  Matching a permitted name is scope classification only: some fail early because of the
  isolation conflict, so this is not proof that their only missing behavior is Task 6–7.
- Three new DB Review Focus cases are GREEN (overlap / failed regeneration visibility / older
  retry stale). The new empty-text save case remains RED and is permitted until Task 6.
- Every failing name and its whitelist disposition is listed in the table below.

BLOCKERS:
1. VERIFIED oracle isolation conflict. tests/control-script.test.ts shares one suite database/app,
   has no beforeEach cleanup/drain, and generated() at lines 117–121 processes only one global Job.
   The owned positive "generate" case at lines 213–241 leaves a second QUEUED Script Job. In the
   next "version" case, claim() correctly selects that older project's Job by createdAt/id before
   the new version fixture's Job. Thus version alone passes 1/1, but generate then version gives
   1 pass / 1 fail at "generated draft is published". Both exact, unchanged-test commands above
   reproduced this. Altering worker scheduling or draining arbitrary Jobs to fit the test would
   contradict the approved oldest-QUEUED/one-claim semantics. Human STOP: "Một test có sẵn có vẻ
   sai, hoặc chỉ pass được nếu sửa assertion." No oracle/fixture change was made.
2. UNRESOLVED outside-whitelist DB case: [CS-MVP-014] concurrent generations with different keys
   allocate exactly one Job fails inside observedProjectLock() at the assertion "Every contender
   must block on the project lock before release", before checking the admission outcome.
   That helper counts direct pg_blocking_pids(holder) waiters only. A queued-lock graph is a
   hypothesis for reviewer investigation, not verified here; no claim that the test or runtime
   admission behavior is correct is made. The same observer assertion also occurs in the
   permitted generation/changed-Setup concurrency case. No repair was attempted after blocker 1.
3. Git staging is unavailable in the sandbox (.git/index.lock Permission denied). HEAD is still
   006d0d1; all 15 paths remain uncommitted. Reviewer must inspect and commit after the oracle
   decision and a clean scoped rerun. The three requested commit subjects remain NOT_CREATED.

FOLLOW-UP: Reviewer resolves API suite isolation without weakening assertions and audits the
concurrent project-lock observer; authorize exact test/helper edits separately. Then rerun M2
acceptance on this preserved diff and address any genuine in-scope failures before accepting M2.
After accepted M2, M3 = Task 6–7; do not advance now. Task 8 / M4 remains deferred.
CURRENT-STATE UPDATED: NO (explicit human instruction: leave it for M4).

Ruling: Stop runtime changes once the unchanged-test isolation conflict is reproduced — the
human explicitly requires STOP for an apparently incorrect existing test — cost if wrong:
M2 remains unaccepted pending reviewer verification rather than forcing test-specific scheduling.
Ruling: Keep changes uncommitted after the first index-lock denial — the human delegates commits
to the reviewer in this environment — cost if wrong: the reviewer must reconstruct the three
planned commit boundaries from the task checkpoints; no history/index workaround was attempted.
Ruling: Continue only independent validation and this required report after the oracle STOP —
this preserves concrete review evidence without changing behavior or the oracle — cost if wrong:
the full failing suites are rerun, but no acceptance claim or additional feature scope follows.

Earlier resumed-execution Rulings remain part of this report: official Docker escalation, real
OS temp after virtualization, inbound AppError mapping, BA fixture interpretation, and
project-before-Job claim ordering. Their reasons and costs are recorded immediately above.

Evidence directory: C:\Users\ACER\AppData\Local\Temp\recut-cs-m2-20261025-980b2c23.
Original sandbox task copy/diff:
C:\Users\ACER\AppData\Local\Packages\sandbox.{99684a1a-de5a-4aec-af9e-3f098bc56ab4}\AC\Temp\recut-cs-m2-980b2c231196412bb6cf071e7a941d09.
No .recut-data directory, worktree or duplicated repository source tree was created.

#### Final failing cases — exact TAP names

API = tests/control-script.test.ts; DB = tests/database/control-script.test.ts.
PERMITTED cites the exact family/name condition in human Task 5.4. STOP means outside that list.

| Suite | Exact failing case name | Task 5.4 disposition |
|---|---|---|
| API | [CS-MVP-006] current, stale and historical reads are read-only and leak no private data | PERMITTED: API 006 named historical-read case |
| API | [CS-MVP-001] owned positive control, then 401/404 without writes: version | STOP: outside permitted list |
| API | [CS-MVP-001] owned positive control, then 401/404 without writes: save | PERMITTED: API 001 save/confirm only |
| API | [CS-MVP-001] owned positive control, then 401/404 without writes: confirm | PERMITTED: API 001 save/confirm only |
| API | [CS-MVP-001] owned positive control, then 401/404 without writes: jobRead | STOP: outside permitted list |
| API | [CS-MVP-001] owned positive control, then 401/404 without writes: jobRetry | STOP: outside permitted list |
| API | [CS-MVP-001] owned positive control, then 401/404 without writes: jobCancel | STOP: outside permitted list |
| API | [CS-MVP-003] same key after completion returns the original Job without another provider call | STOP: outside permitted list |
| API | [CS-MVP-003] the same key after an upstream context change is 409 IDEMPOTENCY_CONFLICT | STOP: outside permitted list |
| API | [CS-MVP-004] empty scene text stays empty strings | PERMITTED: new API empty-text save case |
| API | [CS-MVP-004] fake execution publishes one draft, scenes, run and Job result with original provenance | STOP: outside permitted list |
| API | [CS-MVP-007] changed draft save increments revision only and replaces the exact scenes; no key needed | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] stale revision and a lost-response duplicate are 409 SCRIPT_REVISION_CONFLICT without writes | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] an ignored legacy Idempotency-Key header confers no replay | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] domain-invalid edited content is 422 with no partial write | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: language | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: durationSeconds | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: cta | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: context | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: provenance | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: status | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: version | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-007] closed save rejects server-owned override: ownerId | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-008] unchanged eligible save is a no-op preserving every public field and row | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-008] unchanged save of the current approval is a no-op, not a fork | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-009] a changed approval forks once; the approval stays immutable and current | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-010] confirm makes exactly one current baseline; replay is unchanged; mismatches fail | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-010] confirming a fork supersedes the prior approval; superseded history cannot change | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-010] stale context blocks confirmation before revision checks | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-011] retry of queued or succeeded Script work is an unchanged replay | STOP: outside permitted list |
| API | [CS-MVP-012] queued Script work cancels once, replays CANCELLED and is never claimed | STOP: outside permitted list |
| API | [CS-MVP-013] changed Profile/Setup/Angle approval and new Angle generation are blocked while Script work is active | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: profile {"unknown":true} | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: profile {"controlScriptCancellationConsent":null | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: profile {"controlScriptCancellationConsent":{"jo | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: setup {"unknown":true} | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: setup {"controlScriptCancellationConsent":null | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: setup {"controlScriptCancellationConsent":{"jo | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: angle {"unknown":true} | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: angle {"controlScriptCancellationConsent":null | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-013] confirmation body other than {} is 422 and never cancels: angle {"controlScriptCancellationConsent":{"jo | PERMITTED: API 013 named upstream/body case |
| API | [CS-MVP-017] UTF-8 incoming save body boundary: 65536 bytes | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-017] UTF-8 incoming save body boundary: 65537 bytes | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-017] transport failure has the safe envelope: INVALID_JSON | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-017] transport failure has the safe envelope: JSON_REQUIRED | PERMITTED: all API cases of this Case-ID |
| API | [CS-MVP-018] production composition uses the deterministic fake provider by default | STOP: outside permitted list |
| API | [CS-MVP-018] Swagger documents registered Script routes without a NOT IMPLEMENTED label | PERMITTED: API 018 Swagger only |
| DB | [CS-MVP-013] generation and a changed Setup approval serialize on the project lock | PERMITTED: DB 013 named upstream/serialization case |
| DB | [CS-MVP-013] profile approval rereads Script activity after acquiring the project lock | PERMITTED: DB 013 named upstream/serialization case |
| DB | [CS-MVP-013] setup approval rereads Script activity after acquiring the project lock | PERMITTED: DB 013 named upstream/serialization case |
| DB | [CS-MVP-014] a confirmation fault preserves the old approval and the new draft exactly | PERMITTED: DB 014 named confirm/save case |
| DB | [CS-MVP-014] concurrent saves with the same revision have one winner and one revision conflict | PERMITTED: DB 014 named confirm/save case |
| DB | [CS-MVP-014] concurrent generations with different keys allocate exactly one Job | STOP: outside permitted list |

<a id="cs-mvp-m2-review-20261025"></a>
## CS-MVP-M1 M2 review — 2026-10-25 (reviewer)

**Verdict:** M2 (Tasks 4–5) accepted. All 11 "outside the permitted list" failures were reviewer-authored
M0 test defects, not runtime defects; the agent's STOP was correct.

**Test defects fixed (reviewer, M0 authorship):**
- API isolation: the API suite shares one database without truncation, so a prior case's QUEUED Job
  is the oldest and is claimed first (correct worker rule). `generated()` now ticks until its own Job
  finishes (`drainUntilDone`); "never claimed"/"nothing queued" assertions drain the queue and then check
  this project's rows instead of `processNext() === false`. Affected: CS-MVP-001 version/job×3, 003×2,
  004, 011, 012, 013 (unchanged confirmations), 018 provider.
- Lock observer: with row locks a second waiter queues behind the first waiter, so
  `pg_blocking_pids` of the second returns the first waiter, not the holder; the helper now counts every
  Lock waiter of the suite-owned database. Fixes DB "concurrent generations…" (and the Task 6 save case).

**Withdrawn reviewer finding:** a late provider rejection after the attempt timeout does not raise an
unhandled rejection — `Promise.race` attaches handlers to every input. The test written to prove it
("a provider failure after the attempt timeout is contained") passed before any change; kept as a
regression guard. No runtime change in this review.

**Reviewed without finding:** project-then-Job locking everywhere; claim discovery without a row lock
then project lock + `skip locked`; JSONB snapshot rebuild with stored digest and taskId/projectId binding;
publish guards (RUNNING + claimed attempt + running run with config.attempt); stale context fails final
SCRIPT_CONTEXT_STALE; version/parent/superseded drafts; one transaction per publish; recover() per Job;
decideJobChange rules; inbound AppError mapping (boundaries forbid shared/errors in application);
composition fake default, three workers, Job routing order; 21-route static count preserved.

**Minor (deferred):** `changeJob('retry')` on a corrupt payload rewrites any status, including SUCCEEDED,
to FAILED_FINAL; only reachable through manual DB corruption. A claim tick can return false when its
candidate was locked/cancelled between discovery and lock while other Jobs are queued (agent ruling).

**Verification (reviewer machine, Docker 28.4.0):** four Script suites 184 = 144 pass / 40 fail,
0 cancelled; every failing name is in the Task 5.4 permitted list (save/fork/confirm, upstream gate,
confirmation body, Swagger, DB 013 gate cases, DB 014 confirm/save). Typecheck, focused lint,
boundaries PASS. Agent-reported (unchanged code since): Node regressions 91/91, db:test non-Script 40/40,
BA 12/12, api-contracts 11/11, contracts/docs/scope/diff PASS.

**Next:** M3 = Task 6 (save/fork/confirm) and Task 7 (upstream gates, confirmation body, Swagger).

## CS-MVP-M1 M3 execution — 2026-10-25

### Explicit human authorization

"Tôi đã xem review M2 (1b93581, bcaa58f) và duyệt. Cho phép thực hiện M3 = Task 6–7 của kế hoạch CS-MVP-M1 M1–M4: lưu bản nháp, fork bản đã duyệt, confirm Script; cổng chặn SCRIPT_GENERATION_ACTIVE trong confirm Profile/Setup/Angle và tạo Angle mới; body confirm khác {} trả 422; Swagger không gắn nhãn NOT IMPLEMENTED cho route đã đăng ký. Không làm M4."

Baseline HEAD: 90165ee1ca3f8113a0e8ef1cfd00d1202e4ec1e4; branch feat/control-script-be;
initial working tree clean. Scope: M3 Task 6–7 only, exact human-listed paths/restrictions.
No M2 worker/generate/retry/cancel rule changes, existing assertion edits, contracts/schema/AI/FE,
dependency installation, shared database use, current-state/README update, branch change,
worktree, .recut-data, push, merge or M4 branch review. Temporary evidence uses OS-managed TEMP.
Frontmatter narrowed only for the seven explicitly added M3 paths; allowed-path checks still
restrict upstream root files to repository.ts, and all existing other workflow paths remain protected.

### Task 0 checkpoint

Metadata validation: exit 0, Task metadata PASS: CS-BE-01.
Baseline command: node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts.
Actual process exit 1: 184 total / 87 pass / 0 test failures / 97 setup-cancelled / 0 skipped,
14184.5499 ms. API/DB baseline: NOT_RUN — sandbox không có Docker. This is not behavioral RED.
docker info --format '{{.ServerVersion}}' exits 1: Access is denied opening
//./pipe/dockerDesktopLinuxEngine. No Docker escalation, shared DB or alternative test target.
Human Step 0.4 explicitly permits continuation on this environment failure.

Evidence TEMP:
C:\Users\ACER\AppData\Local\Packages\sandbox.{446508f0-2b03-4c7f-a1fe-036cf4c8060e}\AC\Temp\recut-cs-m3-c147c163abbe42e09a8616f15f999148
Baseline TAP: baseline.tap in that directory.

### Task 6–7 implementation checkpoint

Step 0.5 staging failed with exit 128: Unable to create
D:/Hoclaptrinh/PBL6/recut/.git/index.lock: Permission denied. No commit was reached.
Task 6 and Task 7 commits are deferred under this same blocker; no Git escalation or lock removal.

Task 6 added exactly the verbatim decimal round-trip test. Its attempted pre-code run exited 1:
70 tests / 0 pass / 0 test failures / 70 setup-cancelled. It is NOT_RUN, not behavioral RED.
Task 6 API selection: exit 1, 70 setup-cancelled; DB 014 selection: exit 1, 28 setup-cancelled.
Task 7 pre-code 013 selection: exit 1, 98 setup-cancelled. All are Docker setup limitations.
Task 6 and initial Task 7 typecheck/boundaries pass. Upstream Node regression selection:
41/41 PASS, exit 0, zero skips/cancellations.

The first automatically assigned sandbox TEMP namespace disappeared between command invocations;
the attempted redirected decimal test then did not launch Node. A stable explicit OS temp
directory was created and verified readable in a later command:
C:\Users\ACER\AppData\Local\Temp\recut-cs-m3-20261025-c147c163
All later TAP/probe evidence uses that directory. The initial baseline statistics above are
preserved from the tool output; its sandbox-private full TAP is no longer accessible.

Ruling: Continue M3 implementation with owned PostgreSQL behavior NOT_RUN — the human expressly
allows this on sandbox Docker denial — cost if wrong: reviewer must run all DB gates before
accepting M3; static/HTTP-only proof cannot establish transaction or locking behavior.
Ruling: Narrow protected directory globs while retaining exact allowed paths — the human opens
only named upstream repository/service files, and every other current workflow file stays
protected — cost if wrong: metadata is only a path gate; semantic scope still requires exact diff
inspection, and no other root file is authorized.
Ruling: Rebuild validation sources from the generating ai_runs.input_snapshot — JSONB key order
differs from accepted canonical serialization — cost if wrong: evidence-value checks could reject
valid edits or lose provenance consistency; no Job payload/current upstream object substitutes it.
Ruling: Add a JSON media check only to the two new Script mutation routes — unchanged CS-MVP-017
expects text/plain to return 415; a real HTTP-only probe reproduced 422 before the fix and asserts
415 JSON_REQUIRED afterwards (exit 1 to exit 0) — cost if wrong: non-JSON bodies receive 415 before
schema validation; http.ts and the M2 generate route remain untouched.
Ruling: Accept zero-key objects with Object.prototype or null prototype in upstream confirmation
body checks, counting all own keys with Reflect.ownKeys — both represent an empty JSON object and
non-JSON prototypes/arrays are rejected — cost if wrong: a non-HTTP null-prototype caller can pass
the empty-body check; HTTP still supplies parsed JSON.
Ruling: Query Angle Script activity before existing context resolution, bypassing only same-key
start or an already-selected confirmation — the current human instruction explicitly pins this
precedence over the older plan ordering — cost if wrong: active-work conflicts take precedence
over legacy prerequisite errors on changed operations.
Ruling: Keep M2 worker/generate/retry/cancel bodies unchanged and add separate save/confirm helpers —
M3 explicitly forbids altering M2 behavior — cost if wrong: scene mapping has local duplication,
which is preferable to an unauthorized M2 refactor in this milestone.

### M3 final report — 2026-10-25

TASK: CS-BE-01
TYPE: BE
STATUS: PARTIAL — M1–M2 accepted; M3 implementation handed off within Task 6–7 scope.
M3 PostgreSQL acceptance is NOT_RUN in this sandbox, not VERIFIED complete. M4 is NOT_STARTED.

SUMMARY: Added pure save/confirm lifecycle decisions with structural equality independent of object
key order. Added project-locked save/update/fork/confirm transactions, canonical reconstruction of
the generating Run input, exact millisecond scene writes, revision/parent/provenance preservation
and inbound content-error mapping. Registered PUT save and POST Script confirm synchronously in
the module adapter. Upstream composition injects activity callbacks; changed Profile/Setup/Angle
confirmations and new Angle generation check Script activity under their project lock, preserving
existing no-op/replay branches. Upstream confirmations accept only an absent body or an empty
plain JSON object. Swagger labels contract-only operations only when their routes are absent.
Added exactly one permanent test: the verbatim Task 6 decimal scene round-trip case.
M2 function/method texts are preserved; no worker/generate/retry/cancel rule change or M4 review.

FILES CHANGED (19, exact repository-relative paths; all modified, no new repository files):
- server/src/app/composition/backend.ts
- server/src/app/server/swagger.ts
- server/src/fastify-app.ts
- server/src/modules/control-script/adapters/inbound/http/routes.ts
- server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts
- server/src/modules/control-script/application/ports/repository.ts
- server/src/modules/control-script/application/use-cases/control-script-service.ts
- server/src/modules/control-script/domain/lifecycle.ts
- server/src/modules/control-script/domain/model.ts
- server/src/modules/control-script/index.ts
- server/src/modules/creative-angle/repository.ts
- server/src/modules/creative-setup/repository.ts
- server/src/modules/product-profile/repository.ts
- server/src/shared/persistence/postgresCreativeAngleRepository.ts
- server/src/shared/persistence/postgresCreativeSetupRepository.ts
- server/src/shared/persistence/postgresProductProfileRepository.ts
- server/src/workflows/generate-product-profile/service.ts
- tasks/CS-BE-01.md (authorized frontmatter revision and appended M3 record only)
- tests/control-script.test.ts (exactly the new round-trip test, 9 additions / 0 deletions)

PRE-EXISTING DIRTY PATHS: NONE at HEAD 90165ee1ca3f8113a0e8ef1cfd00d1202e4ec1e4.
ALLOWED PATH VIOLATIONS: NONE.
PROTECTED PATH MODIFICATIONS: NONE after the expressly authorized Task 0.2 protection revision.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.
TEST CONTRACT: existing four Script suites, reviewer corrections c466304 / 006d0d1 / bcaa58f /
90165ee, plus exactly the Task 6 Review Focus test. No existing assertion or test helper was edited.

VALIDATION:

| Command / check | Exit | Actual result |
|---|---|---|
| git status --short; git branch --show-current; git rev-parse HEAD | 0 | Initially clean; feat/control-script-be; 90165ee1ca3f8113a0e8ef1cfd00d1202e4ec1e4 |
| npm.cmd run task:check -- --task CS-BE-01 --validate | 0 | Task metadata PASS: CS-BE-01 |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts (baseline before added test/runtime) | 1 | 184 total / 87 pass / 0 test fail / 97 cancelled / 0 skipped; 14184.5499 ms. DB/API NOT_RUN — sandbox không có Docker |
| docker info --format '{{.ServerVersion}}' | 1 | Access is denied opening //./pipe/dockerDesktopLinuxEngine; no escalation/workaround |
| git add -- tasks/CS-BE-01.md | 128 | Unable to create .git/index.lock: Permission denied |
| chore(control-script): open M3 scope | NOT_RUN | Commit not reached after staging failed |
| node --import tsx --test --test-name-pattern "decimal scene boundaries round-trip exactly through storage" tests/control-script.test.ts (before runtime) | 1 | 70 total / 0 pass / 0 test fail / 70 setup-cancelled / 0 skipped; 4568.1522 ms; NOT_RUN, not RED; task6-before.tap |
| node --import tsx --test --test-name-pattern "CS-MVP-0(01\|06\|07\|08\|09\|10\|17)" tests/control-script.test.ts | 1 | 70 / 0 pass / 0 test fail / 70 setup-cancelled; 4128.7592 ms; DB/API NOT_RUN; task6-api.tap |
| node --import tsx --test --test-name-pattern "CS-MVP-014" tests/database/control-script.test.ts | 1 | 28 / 0 pass / 0 test fail / 28 setup-cancelled; 4337.9354 ms; NOT_RUN; task6-db.tap |
| feat(control-script): save, fork and confirm Scripts | NOT_RUN | Commit deferred under index-lock denial; no retry/escalation |
| node --import tsx --test --test-name-pattern "CS-MVP-013" tests/control-script.test.ts tests/database/control-script.test.ts (before Task 7) | 1 | 98 / 0 pass / 0 test fail / 98 setup-cancelled; 3648.0472 ms; NOT_RUN; task7-before.tap |
| node --import tsx --test --test-name-pattern "CS-MVP-01[38]" tests/control-script.test.ts tests/database/control-script.test.ts | 1 | 98 / 0 pass / 0 test fail / 98 setup-cancelled; 3615.3993 ms; NOT_RUN; task7-script.tap |
| node --import tsx --test tests/backend-swagger.test.ts tests/database/backend-swagger.test.ts | 1 | 6 total / 5 pass / 1 setup failure / 0 cancelled/skipped; existing Node Swagger 5/5 PASS; DB SWG-006 NOT_RUN; task7-swagger.tap |
| node --import tsx --test tests/product-profile.test.ts tests/creative-setup.test.ts tests/creative-angle.test.ts tests/job-regression.test.ts tests/error-handling.test.ts | 0 | 41/41 PASS, zero cancelled/skipped; task7-upstream.tap |
| feat(control-script): gate upstream changes and document live Script routes | NOT_RUN | Commit deferred under index-lock denial; no push/merge |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts (final) | 1 | 185 total / 87 pass / 0 executed test failures / 98 setup-cancelled / 0 skipped; 22283.9535 ms; final-script.tap |
| node --import tsx --test <12 direct tests/*.test.ts paths excluding control-script*> | 1 | 91 total / 79 pass / 12 fail / 0 cancelled/skipped; 11 Auth unavailable/503 + 1 legacy foundation real-listener fetch failure; regression-node.tap |
| npm.cmd run db:test | 1 | 68 total / 0 pass / 1 setup failure / 62 cancelled / 5 existing infrastructure skips; all database behavioral coverage NOT_RUN; regression-db.tap |
| npm.cmd run typecheck | 0 | PASS after final code changes |
| ./node_modules/.bin/eslint.cmd <all 19 git diff --name-only HEAD paths> | 0 | 0 errors, 1 warning: task Markdown has no matching ESLint configuration |
| node scripts/check-boundaries.mjs | 0 | PASS; domain/application imports stay inward, upstream repositories do not import control-script |
| node scripts/contracts.mjs check | 0 | public and internal-ai PASS |
| node --test tests/governance/api-contracts.test.mjs (isolated, after all other tests ended) | 0 | 11/11 PASS, 0 cancelled/skipped; 6834.6258 ms; api-contracts.tap |
| npm.cmd run docs:check | 0 | 57 effective Markdown / steady budget 32 / authorized temporary excess 25 |
| npm.cmd run task:check -- --task CS-BE-01 --base 90165ee | 0 | Exactly 19 task-local paths PASS; path scope only |
| git diff --check | 0 | PASS; Git emits LF-to-CRLF notices for nine touched files, no whitespace errors |
| HTTP-only save text/plain probe against actual HTTP factory/routes | 1 then 0 | Before fix: 422 != expected 415. After fix: 415 JSON_REQUIRED PASS; no service repository or database invocation |
| HTTP-only Swagger registration probe against buildFastifyApp | 0 | Five registered Script operations have no NOT IMPLEMENTED label or injected contract-only description; no service/database invocation |
| Independent real loopback HTTP fetch probe | 1 | fetch failed; cause EACCES, confirming a sandbox networking restriction |
| Scoped M2 source-preservation check using TypeScript AST text and git show 90165ee:<path> | 0 | 30 named M2 functions/methods byte-equal; m2-preservation.log. This is scope verification, not M4 branch review |

Node regression path expansion used rg --files tests -g '*.test.ts', retained direct children of
tests/, excluded control-script*, and passed the resulting 12 arguments to node. Lint expansion
used git diff --name-only HEAD. No dependency install or environment/config file load/edit.
No alternative database, Neon/shared-dev mutation, migration, Compose change or real AI call.
The first redirected decimal invocation with the expired sandbox TEMP path did not launch Node;
the later stable-temp invocation above is the actual attempt.

CASE COVERAGE:
- Target is 185/185 Script PASS with 0 skip/cancel. It has NOT been established in this sandbox.
- Final Script run: 185 total / 87 pass / 0 executed-case fail / 98 cancelled / 0 skipped.
  The 87 passing cases are the existing domain/application suites; do not interpret them as
  save/fork/confirm or database-gate proof. All API/DB cases, including the new round-trip test,
  empty scene text, concurrency and rollback cases, are NOT_RUN.
- Requested upstream Node selection: 41/41 PASS.
- All root Node tests: 79/91 PASS, 12 failing names listed below; no failures hidden as skips.
- Existing Node Swagger: 5/5 PASS. Canonical-composition DB SWG-006 cannot start its container.
- db:test: 0/68 pass, 1 setup failure / 62 cancelled / 5 environment skips; no DB PASS claim.
- No existing assertion was rewritten. The one new permanent test has 9 additions / 0 deletions.
- HTTP transport and registered Swagger probes establish only their stated transport/documentation
  behavior. They do not replace PostgreSQL acceptance or canonical-composition DB SWG-006.

BLOCKERS:
1. Docker named-pipe access is denied by the sandbox. Thus owned Testcontainers, transaction
   rollback/serialization, source freshness and complete save/fork/confirm journeys remain NOT_RUN.
   The exact human continuation exception is applied; no meaningful behavioral RED/GREEN inferred.
2. Sandbox loopback fetch is denied (independent probe cause EACCES). The full Node run has 11 Auth
   failures reporting unavailable/503 and one legacy foundation fetch failure at foundation.test.ts:159,
   before the modified Fastify routes are used. The same networking restriction is the supported
   explanation, but those 12 tests are still FAIL, not PASS. Auth, networking configuration and the
   legacy HTTP factory were not changed; rerun in the reviewer's functioning environment.
3. Git staging cannot create .git/index.lock. No requested commit was created. HEAD remains
   90165ee on feat/control-script-be; the complete 19-file diff is retained uncommitted.

FOLLOW-UP: Reviewer runs the exact M3 commands outside the restricted Docker/loopback environment,
requires 185/185 Script, all 91 Node and all 68 DB tests passing with no skips/cancellations, and
checks/commits the preserved Task 0 / Task 6 / Task 7 changes. Resolve any genuine M3 failure within
the approved boundary; do not modify M2 rules or existing assertions without the required decision.
After successful M3 acceptance, M4 = Task 8 (full branch review/final delivery and living snapshot).
CURRENT-STATE UPDATED: NO — explicitly deferred to M4; server/README.md is also unchanged.

Ruling: Use an explicit stable OS temp path instead of the disappearing per-invocation sandbox
TEMP namespace — a later invocation could not find the earlier path — cost if wrong: the initial
baseline full TAP is unavailable, so its actual tool-output statistics are retained in this task;
all later TAPs are in the stable path.
Ruling: Keep all three commits deferred after the first index-lock denial — the human explicitly
delegates commits to the reviewer in this environment — cost if wrong: reviewer must split the
preserved diff into the planned commit boundaries; no Git workaround is attempted.
Ruling: Report Auth/legacy-listener regressions as actual FAIL and leave their code unchanged —
those paths are outside M3 and loopback EACCES is independently reproduced — cost if wrong:
reviewer still must establish that these are environment-only failures before accepting M3.

The seven implementation Rulings recorded in the preceding checkpoint are part of this report:
Docker continuation, exact metadata protection narrowing, generating-Run snapshot reconstruction,
JSON media handling, empty-body object definition, Angle gate precedence and M2 text preservation.
Their reasons and costs are retained verbatim above. No M4 full-branch review was performed.

Stable evidence directory:
C:\Users\ACER\AppData\Local\Temp\recut-cs-m3-20261025-c147c163

#### Failing case names — final Node regression and DB setup

The 98 Script API/DB cancellations are NOT_RUN, not executed failing test cases. Full names are
retained in final-script.tap. The final Node run has exactly the following 12 failing cases:
- AUTH-BE-TC-001: Valid JWT yields verified sub as request.ownerUserId with 200/201 response
- AUTH-BE-TC-002: Invalid, forged, expired, malformed tokens are rejected with 401 UNAUTHORIZED
- AUTH-BE-02-TC-003: Token missing iat, with future iat, exceeding maxTokenAge TTL (900s), or non-finite exp/iat is rejected with 401
- AUTH-BE-02-TC-014: Cross-owner access returns 404 NOT_FOUND, never 403, with zero tenant leakage
- AUTH-BE-TC-006: JWT user_metadata claims are strictly ignored; ownerUserId derived only from sub
- AUTH-BE-02-TC-008: Healthy JWKS with unknown kid returns 401, cold JWKS outage returns 503, and key rotation via HTTP injection returns 201
- AUTH-BE-TC-009: Policy A allows token until exp, and rejects with 401 past exp + clockTolerance
- AUTH-BE-TC-011: Sending an invalid replacement token does not taint or invalidate a valid token
- AUTH-BE-02-TC-012: Error responses contain standard envelope with details: {}, requestId matches X-Request-Id, and secrets/SQL/stack are never logged or leaked across 401, 409, 503, and 500
- AUTH-BE-02-TC-001: Trusted-key JWT without exp claim is rejected with 401 UNAUTHORIZED and details: {}
- AUTH-BE-02-TC-007: Warm cache bounds remote JWKS fetches during cooldown for multiple unknown-kid tokens
- HTTP startup, generated client, errors, authorization and async response contract

Additional actual test-level failure in both the combined Swagger command and db:test:
- SWG-006: canonical composition gates local documentation and documentation reads leave owned PostgreSQL unchanged — NOT_RUN, container startup unavailable.

DB suite hook failures cancel their descendants; they are not independent behavioral failures.
No skipped/cancelled/unrun gate is marked DONE or PASS.

<a id="cs-mvp-m3-review-20261025"></a>
## CS-MVP-M1 M3 review — 2026-10-25 (reviewer)

**Verdict:** M3 (Tasks 6–7) accepted without change. The agent's NOT_RUN results were sandbox limits
(Docker Access is denied, loopback EACCES, .git/index.lock); on the reviewer machine every gate ran.

**Verification (reviewer machine, Docker 28.4.0, HEAD 90165ee + agent diff):**
- four Script suites 185/185 PASS, 0 fail/cancel/skip (domain, application, API, owned-PostgreSQL)
- Node regressions (tests/*.test.ts without Script) 91/91, including the Auth/startup cases that failed
  only in the sandbox
- npm run db:test 68/68 (Script DB, Auth, Foundation, Job regression, Swagger DB)
- typecheck exit 0; lint 0 errors (20 pre-existing warnings); boundaries, contracts check, docs PASS;
  api-contracts 11/11 (21-route static count kept); governance 165/167 with only the two known
  docs-layout lifecycle failures; task:check --base 90165ee PASS; git diff --check clean

**Reviewed without finding:** decideSave/decideConfirm order matches the decided rules (active → stale →
superseded → revision → no-op → editability → content); order-insensitive structural equality for no-op;
save/fork/confirm in one project-locked transaction with sources rebuilt from the generating run's JSONB
input; fork leaves the approval untouched and copies job/run/context; confirm supersedes prior approvals;
JSON-only bodies (415) and 422 issues limited to path/reason; gate positions (Profile locks the project
first and rereads; Setup after its no-op; Angle confirm/start right after the project lock, before
context(), with same-key/selected no-ops preserved); callbacks injected by composition, no upstream import
of the Script module; Swagger labels only unregistered contract-only operations.

**Minor (deferred):** none new. Earlier deferred minors (M1 snapshot enumerability, M2 corrupt-payload
retry and claim tick) stand.

**Next:** M4 = Task 8 — final verification record, server/README.md placement update, current-state.

## CS-MVP-M1 M4 execution — 2026-10-25

### Explicit human authorization

"Tôi đã xem review M3 (828c34a, 521d320) và duyệt. Cho phép thực hiện M4 = Task 8 của kế hoạch CS-MVP-M1 M1–M4: chạy kiểm chứng toàn bộ, cập nhật server/README.md và docs/report/current-state.md, viết báo cáo cuối của CS-BE-01 và chuẩn bị gói review toàn nhánh. Không sửa code runtime, test, contract hay schema."

Baseline HEAD: 521d32004be788d821762f8f32073e2862f6978b; branch feat/control-script-be;
branch base origin/develop 0c714d9; initially clean worktree.
M4 edits are restricted to server/README.md (exactly two lines), affected in-place facts in
docs/report/current-state.md, and this task's authorized README metadata/M4 report.
No runtime/test/contract/schema edit, branch creation, push, merge, PR, subagent or author review
of the whole branch. CS-BE-01 and CS-CONTRACT-CANCEL-02 remain PARTIAL.
MVP delivered; DONE cần review lifecycle GOV riêng.

Evidence is kept in C:\Users\ACER\AppData\Local\Temp\recut-cs-m4-20261025-521d320.
Reviewer-host M3 results (185/185 Script, 91/91 Node, 68/68 DB) are source-bound to
the M3 review at cs-mvp-m3-review-20261025. Fresh M4 checks will be labeled separately;
sandbox-blocked checks will not be represented as PASS.

### Whole-branch review package — prepared, not reviewed by the author

Scope for the independent reviewer: origin/develop 0c714d9 through committed HEAD 521d320,
plus this M4 documentation-only working diff. The human decides whether to open a PR into develop.
No subagent/author whole-branch review, push, merge or PR was performed. This package does not
turn milestone-specific M1–M3 reviews into independent whole-branch approval.

#### Commit attribution

- Agent implementation checkpoints: 0ecd946 (M1), 1b93581 (M2), 828c34a (M3), preserved for review.
  Original sandbox limits and subsequent host acceptance remain in the milestone records.
  These labels describe implementation provenance, not Git author identity.
- Reviewer fixture/oracle corrections: c466304 (projection fixture), 006d0d1 (JSONB digest),
  bcaa58f (API isolation/draining, lock observer, Review Focus delivery and late-rejection guard),
  90165ee (serialize when Setup confirmation wins). No runtime workaround was used for these.
- Reviewer safety fix: 7897181 (unverified Profile claims cannot license unsafe assertions),
  including the sixth Review Focus case. M3 acceptance record: 521d320.
- Approved CONTRACT work under CS-CONTRACT-CANCEL-02: cbbe668 (historical cancellation-v1.1),
  e32d8c7 (current frozen MVP wire v1.2/generated/public guard alignment), not BE-owned changes.
- Earlier branch documents/test authority: e7ed561 (local-run documentation), 6b9a9eb (G1),
  85eaaa7 (M0 Test Contract v2/baseline), 8fc7ef3 (M1–M4 plan).
- M4 expected commit: docs(control-script): record MVP delivery, guide and current-state (M4).
  Actual staging/commit result is recorded below. A post-M4 snapshot cannot be fabricated when
  staging is denied; the reviewer reruns these commands after committing the preserved diff.

#### git log --oneline 0c714d9..HEAD

Committed snapshot at 521d320; M4 stays separate until committed.

~~~text
521d320 docs(control-script): record the M3 review and host verification
828c34a feat(control-script): save, fork and confirm Scripts; gate upstream changes (M3)
90165ee test(control-script): fix the serialize oracle when the Setup confirmation wins
bcaa58f test(control-script): add M2 Review Focus cases and fix suite isolation
1b93581 feat(control-script): accept generation, serve state and run Script jobs (M2)
006d0d1 test(control-script): hash the stored snapshot in factory key order
7897181 fix(control-script): never license unsafe phrases through declared claims
0ecd946 feat(control-script): add M1 pure core — validation, snapshot and result boundary
c466304 test(control-script): keep the projection-size fixture schema-valid
8fc7ef3 docs(control-script): add M1-M4 implementation plan for a coding agent
85eaaa7 test(control-script): rebase acceptance to MVP Test Contract v2 (M0)
e32d8c7 feat(contracts): freeze Control Script MVP wire successor v1.2
6b9a9eb test(control-script): add G1 test-first suites and pre-code baseline record
cbbe668 feat(contracts): freeze wire-only Control Script cancellation successor v1.1
e7ed561 docs: add local backend startup and troubleshooting guide
~~~
#### git diff --stat 0c714d9..HEAD

Literal committed snapshot at 521d320, excluding uncommitted M4 documentation.

~~~text
 README.md                                          |   59 +
 contracts/README.md                                |  128 +
 .../frozen/control-script-cancellation-v1.1.json   | 1077 ++++
 contracts/frozen/control-script-mvp-v1.2.json      |   91 +
 contracts/generated/public.ts                      |  103 +-
 contracts/openapi/public.json                      |  668 ++-
 docs/product/control-script-contract.md            |  813 +++
 docs/report/current-state.md                       |   16 +-
 scripts/contracts.mjs                              |  144 +-
 server/README.md                                   |    2 +
 server/src/app/bootstrap/start-backend.ts          |    4 +-
 server/src/app/composition/backend.ts              |   17 +-
 server/src/app/server/swagger.ts                   |    7 +-
 server/src/fastify-app.ts                          |   34 +-
 .../control-script/adapters/inbound/http/routes.ts |   60 +
 .../adapters/outbound/ai/provider.ts               |   36 +
 .../adapters/outbound/ai/result-boundary.ts        |   38 +
 .../outbound/persistence/postgres-repository.ts    |  433 ++
 .../control-script/application/input-snapshot.ts   |   61 +
 .../control-script/application/ports/provider.ts   |   22 +
 .../control-script/application/ports/repository.ts |   29 +
 .../application/ports/result-boundary.ts           |    9 +
 .../use-cases/control-script-service.ts            |   85 +
 .../control-script/domain/content-validation.ts    |   92 +
 server/src/modules/control-script/domain/errors.ts |   33 +
 .../src/modules/control-script/domain/lifecycle.ts |   60 +
 server/src/modules/control-script/domain/model.ts  |  118 +
 server/src/modules/control-script/index.ts         |   16 +
 server/src/modules/creative-angle/repository.ts    |    2 +-
 server/src/modules/creative-setup/repository.ts    |    2 +-
 server/src/modules/product-profile/repository.ts   |    7 +
 .../persistence/postgresCreativeAngleRepository.ts |   11 +-
 .../persistence/postgresCreativeSetupRepository.ts |    5 +-
 .../postgresProductProfileRepository.ts            |    9 +-
 .../workflows/generate-product-profile/service.ts  |   14 +-
 tasks/BE-DEVELOPER-GUIDE-01.md                     |   27 +
 tasks/CS-BE-01.md                                  | 5275 ++++++++++++++++++++
 tasks/CS-CONTRACT-CANCEL-02.md                     | 1093 ++++
 tests/backend-architecture.test.ts                 |    2 +-
 tests/control-script-application.test.ts           |  203 +
 tests/control-script-domain.test.ts                |  169 +
 tests/control-script.test.ts                       |  623 +++
 tests/database/control-script.test.ts              |  567 +++
 tests/governance/control-script-contract.test.mjs  |  377 +-
 44 files changed, 12521 insertions(+), 120 deletions(-)
~~~
#### Runtime paths, grouped without source changes in M4

| Group | Git status from 0c714d9 | Exact path |
|---|---|---|
| Composition/bootstrap/HTTP/Swagger | M | server/src/app/bootstrap/start-backend.ts |
| Composition/bootstrap/HTTP/Swagger | M | server/src/app/composition/backend.ts |
| Composition/bootstrap/HTTP/Swagger | M | server/src/app/server/swagger.ts |
| Composition/bootstrap/HTTP/Swagger | M | server/src/fastify-app.ts |
| Control Script module | A | server/src/modules/control-script/adapters/inbound/http/routes.ts |
| Control Script module | A | server/src/modules/control-script/adapters/outbound/ai/provider.ts |
| Control Script module | A | server/src/modules/control-script/adapters/outbound/ai/result-boundary.ts |
| Control Script module | A | server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts |
| Control Script module | A | server/src/modules/control-script/application/input-snapshot.ts |
| Control Script module | A | server/src/modules/control-script/application/ports/provider.ts |
| Control Script module | A | server/src/modules/control-script/application/ports/repository.ts |
| Control Script module | A | server/src/modules/control-script/application/ports/result-boundary.ts |
| Control Script module | A | server/src/modules/control-script/application/use-cases/control-script-service.ts |
| Control Script module | A | server/src/modules/control-script/domain/content-validation.ts |
| Control Script module | A | server/src/modules/control-script/domain/errors.ts |
| Control Script module | A | server/src/modules/control-script/domain/lifecycle.ts |
| Control Script module | A | server/src/modules/control-script/domain/model.ts |
| Control Script module | A | server/src/modules/control-script/index.ts |
| Upstream ports/persistence/Profile error mapping | M | server/src/modules/creative-angle/repository.ts |
| Upstream ports/persistence/Profile error mapping | M | server/src/modules/creative-setup/repository.ts |
| Upstream ports/persistence/Profile error mapping | M | server/src/modules/product-profile/repository.ts |
| Upstream ports/persistence/Profile error mapping | M | server/src/shared/persistence/postgresCreativeAngleRepository.ts |
| Upstream ports/persistence/Profile error mapping | M | server/src/shared/persistence/postgresCreativeSetupRepository.ts |
| Upstream ports/persistence/Profile error mapping | M | server/src/shared/persistence/postgresProductProfileRepository.ts |
| Upstream ports/persistence/Profile error mapping | M | server/src/workflows/generate-product-profile/service.ts |
#### Complete branch file inventory

This includes separately authorized CONTRACT work and earlier documentation, not only BE runtime.
M4 adds no runtime/test/contract/schema delta relative to 521d320.

| Status | Exact path |
|---|---|
| M | README.md |
| M | contracts/README.md |
| A | contracts/frozen/control-script-cancellation-v1.1.json |
| A | contracts/frozen/control-script-mvp-v1.2.json |
| M | contracts/generated/public.ts |
| M | contracts/openapi/public.json |
| M | docs/product/control-script-contract.md |
| M | docs/report/current-state.md |
| M | scripts/contracts.mjs |
| M | server/README.md |
| M | server/src/app/bootstrap/start-backend.ts |
| M | server/src/app/composition/backend.ts |
| M | server/src/app/server/swagger.ts |
| M | server/src/fastify-app.ts |
| A | server/src/modules/control-script/adapters/inbound/http/routes.ts |
| A | server/src/modules/control-script/adapters/outbound/ai/provider.ts |
| A | server/src/modules/control-script/adapters/outbound/ai/result-boundary.ts |
| A | server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts |
| A | server/src/modules/control-script/application/input-snapshot.ts |
| A | server/src/modules/control-script/application/ports/provider.ts |
| A | server/src/modules/control-script/application/ports/repository.ts |
| A | server/src/modules/control-script/application/ports/result-boundary.ts |
| A | server/src/modules/control-script/application/use-cases/control-script-service.ts |
| A | server/src/modules/control-script/domain/content-validation.ts |
| A | server/src/modules/control-script/domain/errors.ts |
| A | server/src/modules/control-script/domain/lifecycle.ts |
| A | server/src/modules/control-script/domain/model.ts |
| A | server/src/modules/control-script/index.ts |
| M | server/src/modules/creative-angle/repository.ts |
| M | server/src/modules/creative-setup/repository.ts |
| M | server/src/modules/product-profile/repository.ts |
| M | server/src/shared/persistence/postgresCreativeAngleRepository.ts |
| M | server/src/shared/persistence/postgresCreativeSetupRepository.ts |
| M | server/src/shared/persistence/postgresProductProfileRepository.ts |
| M | server/src/workflows/generate-product-profile/service.ts |
| M | tasks/BE-DEVELOPER-GUIDE-01.md |
| A | tasks/CS-BE-01.md |
| A | tasks/CS-CONTRACT-CANCEL-02.md |
| M | tests/backend-architecture.test.ts |
| A | tests/control-script-application.test.ts |
| A | tests/control-script-domain.test.ts |
| A | tests/control-script.test.ts |
| A | tests/database/control-script.test.ts |
| M | tests/governance/control-script-contract.test.mjs |
#### Review Focus ownership and final coverage

The plan contributes five Review Focus cases; the accepted M1 safety fix adds the sixth.
The reviewer retained one already-GREEN regression guard. These explain 178+6+1=185.

| Focus / guard | Owning file and test |
|---|---|
| Decimal timing round-trip | tests/control-script.test.ts — [CS-MVP-007] decimal scene boundaries round-trip exactly through storage |
| Overlapping ticks | tests/database/control-script.test.ts — [CS-MVP-012] overlapping worker ticks claim once |
| Empty scene text | tests/control-script.test.ts — [CS-MVP-004] empty scene text stays empty strings |
| Prior publication after failed regeneration | tests/database/control-script.test.ts — [CS-MVP-006] a failed regeneration keeps the published script visible |
| Retry of superseded failed Job | tests/database/control-script.test.ts — [CS-MVP-011] retry of a superseded failed job is SCRIPT_CONTEXT_STALE |
| Additional M1 safety focus | tests/control-script-domain.test.ts — [CS-MVP-017] an unverified Profile claim does not license the same unsafe assertion |
| Regression guard, GREEN before change | tests/database/control-script.test.ts — [CS-MVP-005] a provider failure after the attempt timeout is contained |

Reviewer-host M3: all 185 PASS, zero fail/cancel/skip. Fresh M4 sandbox results appear separately.

#### Deferred minors — reviewer text copied verbatim

M1
~~~text
**Minor (deferred):** non-enumerable own data properties become enumerable in the snapshot copy;
null-prototype objects are copied with Object.prototype. Neither occurs in JSON-derived input.
~~~

M2
~~~text
**Minor (deferred):** `changeJob('retry')` on a corrupt payload rewrites any status, including SUCCEEDED,
to FAILED_FINAL; only reachable through manual DB corruption. A claim tick can return false when its
candidate was locked/cancelled between discovery and lock while other Jobs are queued (agent ruling).
~~~

M3
~~~text
**Minor (deferred):** none new. Earlier deferred minors (M1 snapshot enumerability, M2 corrupt-payload
retry and claim tick) stand.
~~~

#### Original agent Rulings M1–M3 — verbatim archive, not new authority

All 31 Rulings are extracted only from each execution section, ending before its review.
Historical dispositions remain in those reviews; an old M2 escalation ruling does not override
the current prohibition on sandbox workarounds. M4 Rulings are in the final report below.

M1
~~~text
Ruling: Apply the current instruction's narrower M1 paths and Task 0–3 boundary — explicit human
milestone authority supersedes the broader implementation plan — using the broader scope would
modify protected paths and implement unauthorized milestones.
~~~

M1
~~~text
Ruling: Use the canonical repository and OS temporary evidence — explicit repository/worktree ban
and milestone scope override skill workspace defaults — an extra tree would violate the contract.
~~~

M1
~~~text
Ruling: Stop before the Task 0 commit and all runtime code after the baseline mismatch — the
human instruction makes the exact 178/3 checkpoint mandatory — proceeding would lose the approved
pre-code baseline and treat infrastructure failure as implementation evidence.
~~~

M1
~~~text
Ruling: Accept the human-pasted exact-command 178/3 run as pre-code baseline evidence — the human
ran the prescribed command in the canonical path and all three setup controls passed; local HEAD
and four immutable test hashes still match — if run against different unreported source, baseline
attribution could be wrong; final SQL verification must remain explicitly attributed.
~~~

M1
~~~text
Ruling: Stop implementation on the verified projection-oracle conflict — the human explicitly
requires STOP if an M0 test appears wrong, and frozen schema validation has priority — continuing
would require an unauthorized test edit or incorrectly accepting schema-invalid output.
~~~

M1
~~~text
Ruling: Prepare the smallest fixture correction only in memory, retaining exact size assertions
and all source bytes — make the new decision concrete and reviewable without editing protected
tests — if this correction is semantically insufficient, later boundary checks must still expose it.
~~~

M1
~~~text
Ruling: tiếp tục sau khi reviewer sửa fixture ở c466304 — fixture 65536/65537 trước đó vi phạm cameraDirection minLength 1 — cái giá nếu sai: không có
~~~

M1
~~~text
Ruling: The existing test loaders require all module exports before any case executes, so the
intermediate Task 1/2 suites remain UNAVAILABLE until later M1 exports exist — preserve the oracle
and avoid placeholder exports; verify the complete suites once Task 3 exists — cost if wrong:
intermediate case-level feedback is delayed until the complete real entry is present.
~~~

M1
~~~text
Ruling: Complete reversible module source and runnable checks while Git commits are blocked —
the user explicitly authorized finishing M1, and source paths remain writable — cost if wrong:
review/integration must reconstruct the intended per-task commits from uncommitted work.
~~~

M1
~~~text
Ruling: Use a fresh directory under the explicitly writable Windows OS temp root for regression
TEMP/TMP — default sandbox temp atomic rename failed with EPERM; no test/source policy change —
cost if wrong: default-temp behavior is not proved; both initial failure and final 91/91 are retained.
~~~

M1
~~~text
Ruling: Stop acceptance on the raw fake-provider rejection, retaining its required error mapping —
original input fails in AI before BE validation and AI/fixture edits remain prohibited — cost if
wrong: M1 approval waits for reviewer/AI-owner resolution rather than hiding the incompatibility.
Review: self-review only; no independent source review or commit success is claimed. Source imports,
actual exports, stage-scoped errors and JSON data-descriptor handling were inspected against the
approved plan. The external reviewer remains responsible for the requested final review.
~~~

M2
~~~text
Ruling: Stop at the explicit Step 0.4 baseline mismatch rather than implement against setup-cancelled
cases — the human STOP says any count other than 179/90 must stop; the later environmental guidance
does not explicitly waive this pre-code gate — cost if wrong: M2 waits for external/working baseline
proof rather than advancing unverified database behavior.
~~~

M2
~~~text
Ruling: Set TEMP/TMP only for the baseline process to an explicitly writable OS temp directory —
the human permits this mitigation for temp EPERM — cost if wrong: default-sandbox-temp behavior is
not verified; the chosen evidence directory is recorded for reproducibility.
~~~

M2
~~~text
Ruling: Use official tool permission escalation for the owned-container baseline — the human
authorizes these tests and Docker access is verified outside the sandbox — cost if wrong:
the sandbox-only environment is not verified; no shared database or existing container is used.
~~~

M2
~~~text
Ruling: Use the real OS temp directory for elevated test processes — sandbox TEMP is virtualized
and its path was not found by the elevated process, so the first launch did not run Node — cost
if wrong: evidence is split between OS and sandbox temp; original bytes are retained in both.
~~~

M2
~~~text
Ruling: Move AppError translation to inbound routes and the generic-Job inbound facade — boundaries
rejects shared/errors from application, and the human explicitly permits this fallback — cost if
wrong: application callers observe pure module errors and HTTP callers require the facade.
~~~

M2
~~~text
Ruling: BA-TC-006's two-worker array is an injected fixture, not an assertion on composeBackend's
production worker list — grep and source inspection show BA-TC-003 is the only production-list
assertion — cost if wrong: another production-list expectation could be missed; BA remains unedited
apart from the authorized BA-TC-003 line and its 12 tests pass.
~~~

M2
~~~text
Ruling: Project-first claim discovery precedes a Job FOR UPDATE SKIP LOCKED inside the same
transaction — locking the Job first would invert the required write lock order — cost if wrong:
a concurrent cancellation can make a tick return false while other projects still have queued work;
the next dispatcher tick polls again in the approved single-worker operating model.
~~~

M2
~~~text
Ruling: Stop runtime changes once the unchanged-test isolation conflict is reproduced — the
human explicitly requires STOP for an apparently incorrect existing test — cost if wrong:
M2 remains unaccepted pending reviewer verification rather than forcing test-specific scheduling.
~~~

M2
~~~text
Ruling: Keep changes uncommitted after the first index-lock denial — the human delegates commits
to the reviewer in this environment — cost if wrong: the reviewer must reconstruct the three
planned commit boundaries from the task checkpoints; no history/index workaround was attempted.
~~~

M2
~~~text
Ruling: Continue only independent validation and this required report after the oracle STOP —
this preserves concrete review evidence without changing behavior or the oracle — cost if wrong:
the full failing suites are rerun, but no acceptance claim or additional feature scope follows.
~~~

M3
~~~text
Ruling: Continue M3 implementation with owned PostgreSQL behavior NOT_RUN — the human expressly
allows this on sandbox Docker denial — cost if wrong: reviewer must run all DB gates before
accepting M3; static/HTTP-only proof cannot establish transaction or locking behavior.
~~~

M3
~~~text
Ruling: Narrow protected directory globs while retaining exact allowed paths — the human opens
only named upstream repository/service files, and every other current workflow file stays
protected — cost if wrong: metadata is only a path gate; semantic scope still requires exact diff
inspection, and no other root file is authorized.
~~~

M3
~~~text
Ruling: Rebuild validation sources from the generating ai_runs.input_snapshot — JSONB key order
differs from accepted canonical serialization — cost if wrong: evidence-value checks could reject
valid edits or lose provenance consistency; no Job payload/current upstream object substitutes it.
~~~

M3
~~~text
Ruling: Add a JSON media check only to the two new Script mutation routes — unchanged CS-MVP-017
expects text/plain to return 415; a real HTTP-only probe reproduced 422 before the fix and asserts
415 JSON_REQUIRED afterwards (exit 1 to exit 0) — cost if wrong: non-JSON bodies receive 415 before
schema validation; http.ts and the M2 generate route remain untouched.
~~~

M3
~~~text
Ruling: Accept zero-key objects with Object.prototype or null prototype in upstream confirmation
body checks, counting all own keys with Reflect.ownKeys — both represent an empty JSON object and
non-JSON prototypes/arrays are rejected — cost if wrong: a non-HTTP null-prototype caller can pass
the empty-body check; HTTP still supplies parsed JSON.
~~~

M3
~~~text
Ruling: Query Angle Script activity before existing context resolution, bypassing only same-key
start or an already-selected confirmation — the current human instruction explicitly pins this
precedence over the older plan ordering — cost if wrong: active-work conflicts take precedence
over legacy prerequisite errors on changed operations.
~~~

M3
~~~text
Ruling: Keep M2 worker/generate/retry/cancel bodies unchanged and add separate save/confirm helpers —
M3 explicitly forbids altering M2 behavior — cost if wrong: scene mapping has local duplication,
which is preferable to an unauthorized M2 refactor in this milestone.
~~~

M3
~~~text
Ruling: Use an explicit stable OS temp path instead of the disappearing per-invocation sandbox
TEMP namespace — a later invocation could not find the earlier path — cost if wrong: the initial
baseline full TAP is unavailable, so its actual tool-output statistics are retained in this task;
all later TAPs are in the stable path.
~~~

M3
~~~text
Ruling: Keep all three commits deferred after the first index-lock denial — the human explicitly
delegates commits to the reviewer in this environment — cost if wrong: reviewer must split the
preserved diff into the planned commit boundaries; no Git workaround is attempted.
~~~

M3
~~~text
Ruling: Report Auth/legacy-listener regressions as actual FAIL and leave their code unchanged —
those paths are outside M3 and loopback EACCES is independently reproduced — cost if wrong:
reviewer still must establish that these are environment-only failures before accepting M3.
~~~



### Final CS-BE-01 delivery report — M4, 2026-10-25

TASK: CS-BE-01
TYPE: BE
STATUS: PARTIAL — CS-MVP-M1 MVP delivered and verified on the reviewer host;
DONE requires separate GOV lifecycle review. MVP delivered; DONE cần review lifecycle GOV riêng.

SUMMARY: M0 Test Contract v2 and the frozen forward wire successor are preserved; accepted M1–M3
deliver the fake-provider Control Script backend across five APIs, persistence/lifecycle, worker,
Job retry/cancel, restart recovery, upstream gates and truthful Swagger labels. M4 changes only
two backend-guide lines, affected current-state facts and this task's README permission/report.
The guide is 3199 normalized UTF-8 bytes, ceil(bytes/4)=800, with all mandatory headings/phrases.
Historical current-state gate rows, M0 baseline and the CS-CONTRACT-CANCEL-02 PARTIAL row are
preserved. The independent whole-branch review package is prepared above; no author/subagent
whole-branch review was substituted. No PR, push, merge or branch change.

FILES CHANGED:
- Whole committed branch 0c714d9..521d320: 44 exact paths listed in the package above, including
  25 runtime paths grouped as 14 Control Script module / 7 upstream / 4 composition-bootstrap-HTTP.
- Agent implementation checkpoints: 0ecd946, 1b93581, 828c34a. Reviewer fixture/oracle corrections:
  c466304, 006d0d1, bcaa58f, 90165ee; reviewer safety fix 7897181 and acceptance record 521d320.
  Separate CONTRACT/documentation checkpoints are identified in the attribution ledger above.
- Exact M4 task-local paths: server/README.md (2 added lines / 2 removed lines only),
  docs/report/current-state.md (affected in-place facts and one validation row), tasks/CS-BE-01.md
  (only the authorized README frontmatter delta and appended M4 execution/report/package).
- Initial dirty paths: NONE. No new repository file or runtime/test/contract/schema delta in M4.

ALLOWED PATH VIOLATIONS: NONE for this M4 three-file diff.
PROTECTED PATH MODIFICATIONS: NONE after the explicitly authorized server/README.md protection change.
CONTRACT MODIFICATIONS: CS-BE-01 and M4 NONE. The branch contains separately authorized
CS-CONTRACT-CANCEL-02 wire work: current frozen v1.2 at e32d8c7 and historical v1.1 at cbbe668.
Existing frozen contract-only metadata is intentionally unchanged by BE; its update is a later
CONTRACT task, along with the Public Endpoints prose in docs/product/control-script-contract.md.
OUT-OF-SCOPE CHANGES: NONE by M4; the full branch inventory transparently includes prior
CONTRACT/governance/local-run documentation under their separate authority.

TEST CONTRACT: v2, CS-MVP-001..018, four Script suites, reviewed oracle corrections listed above.
BASELINE: M0 178 = 3 GREEN / 69 behavioral RED / 106 unavailable runtime seams / 0 unavailable setup;
zero skipped/todo/cancelled. M0 evidence is preserved, not replaced by fresh sandbox setup failures.
CASE COVERAGE: reviewer-host final 185/185 Script with zero fail/cancel/skip, including six Review
Focus cases and one already-GREEN late-provider-rejection guard (178+6+1=185). Their exact names,
owning files and provenance are mapped above. Reviewer-host regression Node 91/91 and db:test 68/68.
Fresh M4 evidence below does not relabel a blocked/cancelled test as a behavioral PASS.

VALIDATION — fresh M4, with raw process exits and environment classification:

| Command | Exit | Actual M4 result |
|---|---|---|
| npm.cmd run task:check -- --task CS-BE-01 --validate (Step 0) | 0 | Task metadata PASS after opening only server/README.md |
| node --test tests/governance/docs-layout.test.mjs | 1 | 25 total / 23 pass / 2 fail / 0 skip/cancel; only the known LF/CRLF reviewed FE/GOV closure cases; 108777.315 ms; docs-layout.tap |
| node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts | 1 | 185 total / 87 pass / 0 executed-case fail / 98 cancelled / 0 skipped; 37045.2319 ms. API/DB NOT_RUN — sandbox Docker denial; script.tap |
| npm.cmd test | 1 | 248 total / 166 pass / 12 fail / 70 cancelled / 0 skipped. API NOT_RUN (Docker); 11 Auth unavailable/503 and 1 legacy-listener fetch failure affected by sandbox loopback; npm-test.tap |
| npm.cmd run db:test | 1 | 68 total / 0 pass / 1 setup failure / 62 cancelled / 5 environment skips. All DB behavioral coverage NOT_RUN — sandbox Docker; db-test.tap |
| npm.cmd run typecheck | 0 | PASS |
| npm.cmd run lint | 0 | 0 errors, 20 existing react-refresh warnings, including the pre-existing ignored review-candidate copy |
| node scripts/check-boundaries.mjs | 0 | PASS |
| node scripts/contracts.mjs validate | 0 | public and internal-ai PASS; no generation/mutation |
| node scripts/contracts.mjs check | 0 | public and internal-ai PASS |
| node --test tests/governance/api-contracts.test.mjs (isolated) | 0 | 11/11 PASS, 0 skip/cancel; 6932.7632 ms; api-contracts.tap |
| npm.cmd run test:governance | 1 | 167 total / 164 pass / 3 fail / 0 skip/cancel; two known docs-layout failures plus one junction-creation EPERM/NOT_RUN; 207878.648 ms; governance.tap |
| npm.cmd run docs:check | 0 | 57 effective Markdown, steady budget32, authorized temporary excess25; no DONE promotion |
| npm.cmd run task:check -- --task CS-BE-01 --validate (Step 3) | 0 | PASS |
| npm.cmd run task:check -- --task CS-BE-01 --base 521d320 | 0 | Exactly three M4 paths PASS, current-state recognized as documented supporting change; path scope only |
| npm.cmd run task:check -- --task CS-CONTRACT-CANCEL-02 --validate | 0 | PASS; PARTIAL retained |
| git diff --check | 0 | PASS; existing LF-to-CRLF notice for task file only |
| docker info --format '{{.ServerVersion}}' | 1 | Access is denied opening //./pipe/dockerDesktopLinuxEngine; docker-access.log |
| Independent owned loopback HTTP probe | 1 | fetch failed, cause EACCES; loopback.log |
| node --test --test-name-pattern "external storage refuses junction/symlink escapes and non-regular baseline artifacts" tests/governance/task-scope.test.mjs (assigned TEMP mitigation) | 1 | 1 total / 0 pass / 1 infrastructure failure. Git cannot write the assigned-temp fixture .git/config; fails before junction assertion. NOT_RUN; symlink-assigned-temp.tap |
| Scope/history preservation audit | 0 | Exactly three paths; README changed lines5/54 only, 3199 bytes/800 tokens; every pre-existing validation row retained byte-for-byte after LF normalization; contract PARTIAL row and owner/evidence tail unchanged |
| M4 commit | See Step 6 record below | Only server/README.md, docs/report/current-state.md and tasks/CS-BE-01.md are eligible for staging |

The two known governance failures are:
- LF: only exact reviewed FE/GOV DONE records retain closure
- CRLF: only exact reviewed FE/GOV DONE records retain closure

The additional fresh governance case is:
- external storage refuses junction/symlink escapes and non-regular baseline artifacts
  Stable OS TEMP allows its Git fixture, but junction creation throws EPERM. Assigned sandbox TEMP
  was tried as permitted; Git fixture initialization instead reports .git/config Permission denied.
  Neither run executes the intended guard assertion. It is NOT_RUN, not a new product/checker defect
  or a third pre-existing accepted failure. No symlink workaround, elevation or test modification.

No fresh M4 runtime PASS is claimed for Docker/loopback-blocked portions. The accepted 185/185,
91/91 and 68/68 figures are explicitly reviewer-host M3 evidence at unchanged runtime HEAD 521d320.
No mutation-capable test targeted shared Neon/Compose, no live AI/provider call, dependency install,
migration, schema change, .env edit, .recut-data creation or in-repo duplicate source/worktree occurred.

BLOCKERS: No unresolved blocker to the accepted MVP. Two pre-existing governance lifecycle
failures require separate GOV scope. Fresh M4 reruns additionally have sandbox Docker/loopback and
junction/Git-fixture permission limits; those gates remain NOT_RUN locally, with actual failures
retained above rather than hidden. Independent whole-branch review and administrative DONE review
are still pending, not represented as completed.

FOLLOW-UP TASKS:
1. Independent whole-branch review and PR into develop only when the human decides.
2. Separate CONTRACT task for five historical contract-only metadata tags and Public Endpoints prose.
3. FE Script integration and cross-layer/E2E validation.
4. Separate GOV lifecycle DONE review, retaining CS-BE-01 / CS-CONTRACT-CANCEL-02 as PARTIAL.
5. Deferred consent cancellation, seven-day replay/expiry/cleanup and multi-instance takeover;
   distinct Angle/Auth/deployment tasks and the permanent .recut-data ban remain unchanged.

CURRENT-STATE UPDATED: YES — affected facts replaced in place, one MVP bullet and one validation
row added, historical evidence/M0/contract status preserved. Reviewer evidence and M4 results are
separately labeled. No unverified live AI, FE/E2E, distributed-worker or production claim was added.

Ruling: Use source-bound reviewer-host M3 results for delivered MVP facts and separate every fresh
M4 sandbox result — the human approved that review and the runtime is unchanged at 521d320 —
cost if wrong: this M4 sandbox cannot independently reproduce the full runtime acceptance.
Ruling: Keep exactly the two supplied README replacements without shortening — the normalized
guide is 3199 bytes / 800 estimated tokens and its routed test passes — cost if wrong: only one
byte of heuristic headroom remains, so a later edit must recheck the guide budget.
Ruling: Replace the affected opening/negative Script clauses and existing Swagger/V1/guide facts
as well as the named runtime-pending sentence — leaving them would contradict accepted M3 —
cost if wrong: wording changes cover these directly affected clauses; historical rows remain intact.
Ruling: Treat only the exact two known LF/CRLF closure failures as the human's permitted baseline —
both are explicitly named by this task and the M0/M3 evidence — cost if wrong: no blanket exemption
exists for another non-environment failure; status remains PARTIAL and no checker is weakened.
Ruling: Mark the additional junction test NOT_RUN after data-backed permission diagnosis and one
assigned-TEMP retry — EPERM in stable TEMP and fixture Git-config denial in assigned TEMP are
sandbox failures, not assertion mismatches — cost if wrong: reviewer must rerun this case normally;
fresh local governance is 164/167, not the host's 165/167.
Ruling: Bind the review package to the actual committed HEAD and separate the M4 working diff —
a task cannot invent its own future commit hash, and the human explicitly permits commit handoff
on index.lock denial — cost if wrong: reviewer refreshes log/stat after committing M4.
Ruling: Prepare evidence and scope/history checks without an author/subagent whole-branch review —
the human reserves that decision for the reviewer — cost if wrong: independent branch approval
remains outstanding; milestone reviews are not silently promoted to whole-branch approval.

All 31 historical agent Rulings M1–M3 and all three reviewer Minor paragraphs are copied verbatim
in the package above; the seven current M4 Rulings complete the M1–M4 decision record.

#### Fresh M4 failing Node case names

The 70 npm-test Script cancellations and 98 four-suite API/DB cancellations are NOT_RUN,
not executed failing Script cases. The 12 actual npm-test Node failures are:
- AUTH-BE-TC-001: Valid JWT yields verified sub as request.ownerUserId with 200/201 response
- AUTH-BE-TC-002: Invalid, forged, expired, malformed tokens are rejected with 401 UNAUTHORIZED
- AUTH-BE-02-TC-003: Token missing iat, with future iat, exceeding maxTokenAge TTL (900s), or non-finite exp/iat is rejected with 401
- AUTH-BE-02-TC-014: Cross-owner access returns 404 NOT_FOUND, never 403, with zero tenant leakage
- AUTH-BE-TC-006: JWT user_metadata claims are strictly ignored; ownerUserId derived only from sub
- AUTH-BE-02-TC-008: Healthy JWKS with unknown kid returns 401, cold JWKS outage returns 503, and key rotation via HTTP injection returns 201
- AUTH-BE-TC-009: Policy A allows token until exp, and rejects with 401 past exp + clockTolerance
- AUTH-BE-TC-011: Sending an invalid replacement token does not taint or invalidate a valid token
- AUTH-BE-02-TC-012: Error responses contain standard envelope with details: {}, requestId matches X-Request-Id, and secrets/SQL/stack are never logged or leaked across 401, 409, 503, and 500
- AUTH-BE-02-TC-001: Trusted-key JWT without exp claim is rejected with 401 UNAUTHORIZED and details: {}
- AUTH-BE-02-TC-007: Warm cache bounds remote JWKS fetches during cooldown for multiple unknown-kid tokens
- HTTP startup, generated client, errors, authorization and async response contract

The db:test setup failure is:
- SWG-006: canonical composition gates local documentation and documentation reads leave owned PostgreSQL unchanged — NOT_RUN, owned Docker container setup denied.

The remaining DB descendants are 62 cancelled cases and 5 existing environment skips.
No test/checker was edited or skipped by the M4 agent to change these results.

### Step 6 — actual commit result and final handoff binding

Final docs/check metadata/scope (base 521d320), CS-CONTRACT-CANCEL-02 metadata and diff checks
all exit 0 after the complete package/report was written. Staging the exact three permitted files:

git add -- server/README.md docs/report/current-state.md tasks/CS-BE-01.md

exits 128: fatal: Unable to create 'D:/Hoclaptrinh/PBL6/recut/.git/index.lock': Permission denied.
The requested commit command was NOT_RUN because staging failed. No lock was deleted, no
permission escalation attempted and no index/history workaround used. All three files remain
uncommitted for the reviewer.

Actual final HEAD remains 521d32004be788d821762f8f32073e2862f6978b on feat/control-script-be.
Thus the literal git log/stat above is still the exact committed snapshot after the attempt;
no M4 commit hash exists to add. Reviewer should commit only these three files with subject
"docs(control-script): record MVP delivery, guide and current-state (M4)" and refresh the log/stat
for the independent whole-branch review. No push, merge, PR or branch creation occurred.
CS-BE-01 / CS-CONTRACT-CANCEL-02 remain PARTIAL. CURRENT-STATE UPDATED: YES.

<a id="cs-mvp-final-review-20261025"></a>
## CS-MVP-M1 whole-branch final review — 2026-10-25 (reviewer)

**Range:** origin/develop 0c714d9..1629240 on feat/control-script-be. **Verdict:** ready for a PR into
develop at the human's decision. Self-review by the plan author (no independent sub-agent was requested);
each milestone was reviewed separately (M1/M2/M3 sections above), so this pass checks cross-milestone
consistency, integration surfaces and the M4 documentation.

**Host verification of the final tree (Docker 28.4.0):** npm test 248/248 (all tests/*.test.ts, Script
API suite included); npm run db:test 68/68; governance 165/167 with only the two known docs-layout
lifecycle failures present on origin/develop; docs PASS; task:check --base 521d320 PASS. Earlier on the
same runtime code: four Script suites 185/185, typecheck, lint 0 errors, boundaries, contracts check,
api-contracts 11/11. The M4 sandbox NOT_RUN results were environment limits only.

**Cross-cutting checks without finding:**
- FE compatibility: FE confirmation calls send no body (transport omits body/Content-Type), so the new
  "{} only" rule cannot reject them; public types regenerated from v1.2 still typecheck in src/.
- Auth/ownership: all Script routes sit behind the global Bearer hook; every repository read/write joins
  owner_user_id; unknown/foreign IDs are 404.
- Errors: 4xx envelopes carry codes only; 422 issues expose path/reason, never raw content or SQL.
- Runtime: fake provider is the only Script provider; no new env variable, dependency, schema or migration;
  dispatcher runs the CONTROL_SCRIPT worker through the existing worker list with recovery before listen.
- Docs: server/README.md at 800 estimated tokens with all required headings/phrases; current-state facts
  match the recorded evidence and keep CS-BE-01/CS-CONTRACT-CANCEL-02 PARTIAL.

**Deferred minors (exhaustive):** M1 snapshot copy makes non-enumerable own data properties enumerable and
drops null prototypes; M2 `changeJob('retry')` on a corrupt payload can rewrite SUCCEEDED to FAILED_FINAL;
M2 a claim tick may return false while other Jobs are queued after a lock race.

**Reviewer test corrections during M1–M3 (M0 authorship defects):** c466304 schema-valid projection
fixture; 006d0d1 JSONB key-order digest oracle; bcaa58f API suite isolation and row-lock waiter count;
90165ee serialize oracle when the Setup confirmation wins. One reviewer runtime fix: 7897181 (declared
claims never license unsafe phrases).

**Follow-ups (not started):** PR into develop (human decision); CONTRACT task for the five operations'
contract-only metadata and the semantic Public Endpoints section; FE Script integration and E2E; GOV
lifecycle review for DONE; deferred consent/replay/takeover backlog.
