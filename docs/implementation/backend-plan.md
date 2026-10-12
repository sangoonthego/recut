# Kế hoạch BE — Generation MVP

> Kế hoạch giao việc, ngày 2026-10-08; baseline đã đọc: develop, commit ff3a94a.
> Thứ tự và nghiệp vụ thuộc [roadmap](implementation-roadmap.md), [pipeline](../product/pipeline-contract.md)
> và các contract đã freeze. Tài liệu này không thay thế các nguồn đó.
> Task lập kế hoạch: [BE-PLAN-01](../../tasks/BE-PLAN-01.md). Các task tương lai bên dưới là PROPOSED;
> cần task spec có phạm vi trước khi triển khai, theo [quy tắc tasks](../../tasks/README.md).

## 1. Mục tiêu và điểm xuất phát

Đầu ra BE của MVP là một chuỗi có thể truy vết: Product/Profile đã duyệt → Setup → Angle →
Control Script đã duyệt → evidence/hypothesis/intervention → experiment → Control + A/B/C →
validation → render → export package sẵn sàng cho controlled testing.
Package ghi đúng điều gì thay đổi và điều gì bị khóa; kết quả chiến dịch và winner cần một nghiệp vụ
đo lường riêng. Hoàn thành BE phải được phân biệt với hoàn thành FE/integration của cả feature.

Baseline được xác nhận bằng tài liệu và truy vết source; các PASS lịch sử trong
[current-state](../report/current-state.md) không phải test đã chạy lại trong task lập kế hoạch:

| Phần | Hiện trạng | Hệ quả cho kế hoạch |
|---|---|---|
| Product/Profile, Setup, Angle | Có backend và PostgreSQL repositories; 21 public operation được đăng ký | Tái sử dụng các module và contract hiện hành |
| Đăng ký / đăng nhập | `/auth` chỉ là UI mô phỏng; backend ánh xạ một dev token tới một user cố định, chưa có session thật | Lập track Supabase Auth/JWT trước tích hợp công khai nhiều người dùng |
| Control Script | Năm public operation đã FROZEN; chưa có BE runtime/persistence/worker | Chặng BE chính tiếp theo là CS-BE-01 |
| Script AI | Capability/provider và evaluation offline đã có trong CS-AI-01 | BE gọi handoff đã có và tự validate đầu ra; live quality chưa được chứng minh |
| Real Angle AI | Adapter có, mock-validated; BE còn yêu cầu deterministic template và chưa compose real provider | Activation là task BE/INTEGRATION riêng, không cản Script với provider offline |
| Jobs | PostgreSQL business records, in-process dispatcher, retry/recovery hiện hành | Mở rộng dispatch theo feature; chưa cần chuyển toàn bộ sang queue mới để làm Script |
| Variant planning | Có pure domain seam; chưa có durable public workflow | Cần contract/persistence mới sau Intervention |
| Media, video, render/export | Chưa có production ingestion hoặc generation pipeline | Có contract gates và phụ thuộc AI/media trước runtime |

Các phiên bản hiện có và UI/demo liên quan được giữ qua regression checks. Những finding nền tảng
khác trong current-state được tách task theo mức ảnh hưởng, tránh một lượt refactor toàn bộ backend.

## 2. Phân công và nguyên tắc giao việc

| Chủ sở hữu | Đầu ra |
|---|---|
| CONTRACT / shared review | Public/internal IO, lifecycle, errors, compatibility, logical persistence mapping; review rồi freeze |
| BE | Domain/use cases, HTTP adapters, repository transactions, jobs, validation authoritative và backend/DB tests |
| AI | Structured capability, model/provider/render implementation và evaluation; không ghi business DB |
| FE | Generated public client, editor/query/polling/recovery và hiển thị trạng thái |
| INTEGRATION | Kết nối các phần đã thực hiện, kiểm tra consumer readiness và browser E2E |

Code BE mới theo [code organization](../architecture/code-organization.md): module domain →
application/use-cases + ports → inbound HTTP/outbound persistence/AI adapters → composition.
Domain không import Fastify/Drizzle/generated transport types. Các điểm nối legacy chỉ được sửa
khi cần cho feature; không di chuyển mọi module để khớp cây thư mục.

Mọi artifact generation giữ input snapshot, context identity, source versions và trusted provenance.
Schema-valid chưa đủ: BE còn kiểm tra ownership, nguồn facts, timing, locks và lifecycle.

## 3. Thứ tự thực hiện

| Chặng | Task dự kiến | Phụ thuộc | Đầu ra BE / gate chuyển chặng |
|---|---|---|---|
| P0 — Job regression | JOB-REGRESSION-BE-02 DONE; BE-01 PARTIAL là báo cáo lịch sử | Error/Job contract hiện tại | Cancel/retry, HTTP và isolated PostgreSQL concurrency/history PASS |
| A0 — Auth người dùng thật | AUTH-CONTRACT-01 → AUTH-BE-01 + AUTH-FE-01 → AUTH-INTEGRATION-01 | Supabase Auth/JWT/JWKS đã ACCEPTED trong tech-stack; còn thiếu lựa chọn sign-in/session cụ thể | Đăng ký, đăng nhập, session và phân quyền hai user thật PASS trước public FE/BE integration |
| P1 — Control Script | CS-BE-01 | CS-CONTRACT-01 FROZEN, CS-AI-01 handoff | Năm route, jobs, draft/revision/version/confirm, stale guards hoạt động và DB tests PASS |
| Luồng độc lập — real Angle | CA-BE-REAL-01 hoặc task INTEGRATION hẹp | Reviewed grounding/claim-safety acceptance, adapter AI đã có | Real provider có thể compose rõ ràng, private errors được map; không thay thế output lỗi bằng fake |
| P2 — Context, References, Intervention | CONTEXT-INTERVENTION-CONTRACT-01 → REASONING-BE-01 | Approved Control Script | Evidence có nguồn; một intervention gắn đúng hypothesis/target/allowed change |
| P3 — Experiment và Variant Plan | VARIANT-CONTRACT-01 → VARIANT-BE-01 | P2; public/internal contract mới FROZEN | Control + A/B/C và version lineage persist; structural diff chỉ ra một biến được đổi |
| P4 — Media và Video Execution | MEDIA-EXEC-CONTRACT-01 → MEDIA-BE-01, VIDEO-ORCH-BE-01 | P3; media/AI capability được bàn giao | File tạm, private BE–AI execution, hủy/fencing, raw artifacts và failures rõ ràng |
| P5 — Output Validation và Render | MEDIA-QUALITY-CONTRACT-01 → VALIDATION-RENDER-BE-01 | P4; validator/compositor AI/media | Output có evidence validation; chỉ artifact đủ điều kiện đi đến final MP4 |
| P6 — Compare, Export và Integration | EXPORT-CONTRACT-01 → COMPARE-EXPORT-BE-01 → GEN-INTEGRATION-01 | P5; consumer FE đã sẵn sàng | Một package pin đúng versions/renders, đủ manifest và file, toàn luồng được kiểm chứng |

P1 tương ứng roadmap Phase 3; P2 là Phase 4–5; P3 là Phase 6; P4 là Phase 7;
P5 là Phase 8–9; P6 là Phase 10. P0 là hồi quy nền tảng, A0 là gate identity trước khi
mở tích hợp FE/BE cho người dùng thật; cả hai không tạo thêm product phase.
CONTRACT và INTEGRATION là công việc có chủ sở hữu riêng, không phải quyền sửa schema/FE/AI của task BE.

### A0 — Đăng ký, đăng nhập và phiên người dùng thật

Hiện chưa thể xem `/auth` là đăng nhập: form email, Google/Apple/SSO và sign-up đều gọi
`handleAuthSuccess`, hiện toast rồi chuyển trang mà không có tài khoản hay session. `server/src/main.ts`
đăng ký đúng một `RECUT_DEV_TOKEN` với một local owner; Vite proxy tự gắn token dev nếu request chưa có
Authorization. BE kiểm tra owner của Project/Job đúng cho identity dev đó, nhưng chưa xác minh JWT,
chưa hỗ trợ hai người dùng thật đăng ký/đăng nhập. Public contract cũng chưa có operation auth.

[Tech-stack](../engineering/tech-stack.md) đã chấp nhận Supabase Auth, xác minh JWT/JWKS ở backend
và `users.id = sub`, với owner checks trên BE và chưa có team tenancy. Với hướng này, đăng ký/đăng nhập
do Supabase Auth + FE thực hiện; không tự sáng tạo `/register` và `/login` trong Fastify. Public bearer
scheme, user onboarding và session semantics cần một task CONTRACT riêng trước khi BE/FE thay đổi bảo mật.

| Task dự kiến / owner | Phạm vi cần chốt hoặc thực hiện | Gate nghiệm thu |
|---|---|---|
| AUTH-CONTRACT-01 / shared CONTRACT | Chốt phương thức đăng ký/đăng nhập v1, xác thực email/khôi phục, claims `iss`/`aud`/`sub`, hết hạn/refresh/logout, JWKS/key rotation, lỗi public, tạo bản ghi user và dev-mode compatibility | Contract/security review rồi freeze; không giả định các nút Google/Apple/SSO đã khả dụng |
| AUTH-BE-01 / BE | Xác minh access JWT bằng nguồn khóa đáng tin; dùng `sub` đã xác thực làm owner ID; tạo/đồng bộ `users` theo policy đã chốt; giữ 401/404 và owner checks trên mọi route | Testcase-first cho token hợp lệ/giả mạo/hết hạn/sai issuer/audience, hai user, cross-owner, rotation và lỗi an toàn; không lưu password trong DB ReCut |
| AUTH-FE-01 / FE | Nối `/auth` với Supabase Auth, session/refresh/logout, gắn access token vào public client, bảo vệ route thực; chỉ hiển thị provider thật đã cấu hình | Đăng ký/đăng nhập và refresh hoạt động qua UI; không còn toast thành công giả; không đưa secret server vào bundle |
| AUTH-INTEGRATION-01 / INTEGRATION | Nối FE–BE theo contract đã chốt; tắt tự gắn dev token ở Vite proxy trong real-auth mode; chứng minh hai owner độc lập | Browser + HTTP/DB: user A không đọc/sửa tài nguyên B; session hết hạn/đăng xuất có hành vi đúng contract; không dev-token fallback ở chế độ người dùng thật |

Chính sách phương thức sign-in đầu tiên, xác thực email, recovery và hiệu lực của JWT đã cấp sau
logout cần được review ở AUTH-CONTRACT-01; không suy ra những quy tắc đó từ UI hiện tại.
AUTH-CONTRACT/BE/FE/INTEGRATION là các task khác chủ sở hữu, không phải quyền full-stack của kế hoạch BE.
CS-BE-01 vẫn có thể triển khai và kiểm thử với dev identity hiện hành; auth thật là gate trước khi
công bố luồng FE/BE cho nhiều tài khoản hoặc gọi MVP có đăng ký/đăng nhập hoạt động.

## 4. P0 — Làm ổn định đường Job được dùng lại

Finding ban đầu: cancelProductProfileJob giữ errorCode/errorMessage và jobDto phát error ở CANCELLED,
vi phạm Job schema. BE-01 đã sửa cancel/mapper; BE-02 đã tái hiện retry stale-write trên PostgreSQL,
sửa atomic eligibility và kiểm chứng hai chiều race. Tất cả 25 JR/JRR cases PASS; docs dependency
đã được task GOV-LINK-REPAIR-01 sửa và BE-02 đóng DONE theo current-state.

Evidence đã hoàn thành: [remediation plan](job-regression-remediation-plan.md),
[JOB-REGRESSION-BE-02 — DONE](../../tasks/JOB-REGRESSION-BE-02.md),
[original 15-case oracle](../quality/job-regression-test-contract.md) và
[10 nhóm testcase bổ sung](../quality/job-regression-remediation-test-contract.md).
Giữ [kế hoạch ban đầu](job-regression-be-plan.md)/BE-01 evidence để truy vết. Job P0 không còn là
dependency chưa hoàn thành của CS-BE-01; task Script vẫn cần scope/test contract riêng.

Các finding về compatibility wrapper, Id/UUID, Profile current-input retry, Setup round-trip và
polling FE được triage riêng. Chỉ xử lý trong CS-BE-01 khi thực sự là dependency thuộc scope đã giao;
còn lại ghi follow-up. Test lỗi cần được chẩn đoán, không tự nới contract để làm xanh.

## 5. P1 — Work packages cho CS-BE-01

Nguồn thực thi: [Control Script semantics và handoff](../product/control-script-contract.md),
[freeze manifest](../../contracts/frozen/control-script-v1.json),
[public OpenAPI](../../contracts/openapi/public.json),
[internal AI OpenAPI](../../contracts/openapi/internal-ai.json).

### CS.1 — Domain, mapping và validation

- Nạp approved Profile/Setup và selected Angle trên server; tính contextDigest theo đúng tuple đã freeze.
- Kiểm tra source pointers/values, product/claim/CTA grounding, role/order/ID/timeline và setup-owned fields.
- Dùng quy tắc millisecond và giới hạn edit projection 64 KiB đúng SOT; không sửa hoặc làm tròn output lỗi thành hợp lệ.
- Mapping approved public ↔ confirmed DB; revision/userEdited/context/updatedAt/jobId lưu typed JSONB trong scripts.features.
- Dùng scripts/script_scenes/ai_runs và schema hiện có. Revision không đòi hỏi thêm cột; task này không có migration.

Gate: validation và mapping có positive/negative tests; không phụ thuộc provider cụ thể trong domain.

### CS.2 — Repository và transaction

- Project-level locking cho cấp version, active generation, draft replacement và confirmation.
- Draft edit giữ ID/version, tăng revision chỉ khi nội dung đổi; optimistic expectedRevision chặn lost update.
- Edit approved tạo draft ID/version mới và parentScriptId; old approval còn dùng được tới khi bản mới được confirm.
- Context được kiểm tra lúc nhận lệnh, commit kết quả, save, confirm và retry; upstream đổi không làm mất history.
- Job + immutable input được chấp nhận atomically; successful AI run + scenes/script + Job result được commit cùng transaction.
- Replay của PUT trả persisted result snapshot đúng semantics; failed run không cấp artifact version.

Gate: PostgreSQL tests chứng minh concurrency, rollback, monotonic version, một current approval và restart recovery.

### CS.3 — Application, Jobs và AI boundary

- Gọi capability/factory Script đã bàn giao bằng adapter BE; độc lập kiểm tra schema, semantic safety và trusted provenance.
- Mở rộng ba Job endpoint/dispatcher/mapper để nhận CONTROL_SCRIPT, giữ nguyên Profile/Angle semantics.
- Retry cùng Job/input, tối đa ba attempts theo contract; malformed/stale output không tạo artifact.
- Cho phép đọc/cancel/history của stale job theo SOT; giữ điều kiện cancel hiện hành trong chặng Script.
- Generation/save/confirm xử lý conflicting active work đúng mã lỗi; readiness suy ra từ current-context approved baseline.

Gate: invalid/transient/interrupted/replayed execution có kết quả đúng, không duplicate script hoặc rò private errors.

### CS.4 — Năm HTTP operation

| Method | Path dưới /api/v1 |
|---|---|
| GET | /projects/{projectId}/control-script |
| POST | /projects/{projectId}/control-scripts/generate |
| GET | /control-scripts/{scriptId} |
| PUT | /control-scripts/{scriptId} |
| POST | /control-scripts/{scriptId}/confirm |

Bearer/ownership, closed bodies, safe errors, Idempotency-Key và response/status dùng nguyên frozen DTO.
State endpoint phục hồi script/approval/job, lịch sử đọc theo ID; không tự thêm list endpoint hoặc workspace mới.

### CS.5 — Acceptance và activation

HTTP + PostgreSQL tests phải bao phủ: prerequisites, cross-owner 404, strict input/output, same-key replay/conflict,
hai generation đồng thời, hai save cùng revision, approved fork, confirm/replay, stale context trước/sau AI,
invalid evidence/timing/claim/provenance, retry/crash và baseline/readiness sau reconnect.

Backend DONE chỉ khi các gate backend/DB cần thiết đã PASS. Nếu môi trường DB chưa kiểm chứng được, ghi
IMPLEMENTED / verification PARTIAL. Mock AI không chứng minh model quality hay Script E2E.
Trước public activation phải kiểm tra các consumer đóng với ArtifactRef.kind=CONTROL_SCRIPT. FE editor/polling
và việc nối lại Angle page vào approved server state là dependency của FE/INTEGRATION, không sửa trong task BE.

## 6. P2–P3 — Evidence đến một experiment có kiểm soát

Trước triển khai, CONTRACT chốt context/reference/candidate IO và mapping dữ liệu trên Database V1.
BE lấy features từ approved Control, truy hồi corpus Beauty/Skincare được bàn giao và persist reference lineage.
Rank/similarity là retrieval evidence, không phải uplift đã đo. Embedding model/dimension chưa chốt thì ghi gate
cần quyết định; không tự cố định vector dimension, ANN index hoặc dựng một vector database khác.

Intervention candidate có observation, evidence/reference, hypothesis, target region, changed variable,
allowed values/changes và locks. Selection hoặc experiment creation phải chốt một bộ hợp lệ atomically.
Experiment pin approved Control và nguồn context; Control/A/B/C dùng cùng hypothesis/intervention.
Giá trị cụ thể của mỗi variant nằm trong specification của variant theo contract được chốt.

Same Control/intervention → thêm variant version cùng experiment; đổi Control/intervention → experiment mới.
Regenerate giữ parent lineage; replay Job không cấp thêm version. Pure controlled-plan seam hiện có là tài liệu
tham chiếu/testable logic, chưa thay thế durable workflow. Không bắt đầu compute đắt trước structural diff PASS.

Gate: relational/context checks, locks, source provenance, selection và regeneration được kiểm chứng bằng DB
tests; Control tồn tại và được giữ nguyên; chưa có winner/outcome trước một nghiệp vụ test hoàn thành.

## 7. P4 — Các yêu cầu media/execution đã được người dùng xác nhận

| Yêu cầu từ cuộc trao đổi | Điều cần ghi vào contract trước triển khai |
|---|---|
| BE và AI server riêng | Private transport, service authentication, capability IO, task/attempt identity, timeout và lỗi |
| Binary chỉ dùng tạm | Asset metadata vẫn persist; media availability/expiry độc lập với trạng thái business artifact |
| Đóng tab thì dừng render đang chạy | Render Job gắn một phiên cụ thể; close best effort + lease expiry dự phòng; không hủy vì chỉ chuyển tab |
| Tiết kiệm RAM/compute/storage | Size/concurrency/runtime limits, bounded retries, cleanup và không persist video/base64 vào snapshots |

Đây là intent đã xác nhận, không phải các enum/endpoint mới đã freeze. Tech-stack hiện hướng tới S3 target;
internal AI hiện in-process và Job hiện từ chối cancel RUNNING. MEDIA-EXEC-CONTRACT-01 phải làm rõ
MVP policy/compatibility trước khi BE sửa wire/lifecycle. Kế hoạch này không đổi các nguồn hiện hành.

BE giữ authoritative Job; AI chỉ giữ execution state tạm và trả structured output. Input media phải stream
hoặc dùng scoped reference mà AI server đọc được; browser blob URL không là input URL cho server.
Task/attempt identity và conditional commit chặn late result sau cancel/retry. Đánh dấu cancelled chỉ khi
có bằng chứng execution đã dừng; mất ACK phải có trạng thái/recovery policy rõ ràng.

BE lỗi/restart phải có orphan-execution deadline hoặc lease tương đương. Không cần mặc định cả bộ generic
task/heartbeat endpoint từ đề xuất cũ; contract chọn cơ chế nhỏ nhất chứng minh được stop/recovery.
Tiếp tục tách business idempotency khỏi compute deduplication: một artifact commit không chứng minh
model chỉ được chạy một lần.

File đang dùng không bị cleanup giữa execution. Sau khi phiên kết thúc, chỉ metadata/history còn bền;
không hứa media có thể xem/download lại. Retry cần file đã mất phải báo availability và yêu cầu input mới.
Các job văn bản và ba Job endpoint hiện hành không bị đổi mặc định bởi policy của render.

Gate: task cancellation thật, duplicate submission, late response, timeout, BE/AI interruption, media expiry,
owner/session isolation và memory bounds được kiểm chứng qua executor fake rồi qua media runtime thực.
AI capability hoặc model implementation do AI task bàn giao; BE không tự viết/training model.

## 8. P5–P6 — Validation, final render và export

Các gate riêng: plan-valid → raw-generated → output-validated → final-render-ready → export-ready.
Tên field/status thật phải được chốt trong contract; đây chỉ là các điều kiện xử lý, không thêm public enum.
Generation success không suy ra locked-variable preservation. Validator AI/media bàn giao evidence; BE áp dụng
acceptance policy và persist kết quả. Trường hợp không xác minh được một lock phải được trình bày rõ,
không tự gán PASS. FAIL không đi thẳng đến export; WARNING có policy review rõ ràng.

Render/composition áp dụng cùng policy lên Control/A/B/C, giữ offer/CTA/product/voice và các locks tương ứng.
Kiểm tra lại output sau audio/caption/overlay để tránh render tự thêm một biến thử nghiệm. Record render attempts,
codec/duration/dimensions/checksum/provenance theo mapping đã duyệt; retry không cấp nhầm variant version.

Compare là read projection của một experiment, gồm changed values, locks, validation và version/render identity.
Export pin các IDs đó trong manifest; không lấy latest động khi download. Package gồm Control/A/B/C,
experiment/validation/manifest và final render metadata. Media expired có phản hồi rõ; export lịch sử không
giả vờ vẫn còn binary. Các reference/read models phục vụ FE được chốt cùng CONTRACT, không expose table CRUD.

Gate: kiểm chứng file thực, container/codec, manifest integrity, authorization, idempotent export, expiry,
recovery và toàn bộ byte/reference lineage. Không đưa performance winner/causal uplift vào test-ready package.

## 9. Cách nghiệm thu và theo dõi

Mỗi task BE có đổi hành vi thực hiện audit → [Test Contract](../quality/backend-test-contract.md)
và automated-test baseline → implementation → validation → review → report. Case IDs nối kịch bản
đã chốt với API/domain/DB assertions; không sửa kỳ vọng để làm code sai qua test. Chạy các gate
phù hợp trong [development conventions](../engineering/development-conventions.md) và [QA](../quality/qa-strategy.md):
contract validate/check, boundaries/scope, lint/typecheck, affected Node tests, DB journal và PostgreSQL
integration tests khi có persistence; media smoke cho file thật; browser/E2E thuộc FE/INTEGRATION.
Không chạy migration/reset dữ liệu thật như một bước kiểm tra tài liệu; migrations forward-only cần scope riêng.

Đọc lại current-state trước khi ghi; chỉ cập nhật facts đã kiểm chứng của task đã thực hiện. DONE của BE,
DONE của AI offline và DONE của cả feature phải được ghi riêng. Frozen contract không đồng nghĩa có route runtime.
Mỗi task có output, failure/recovery evidence, exact changed paths và follow-up ngoài scope.

## 10. Hành động tiếp theo và phần sau MVP

Job P0 đã DONE qua BE-02; task BE tiếp theo là CS-BE-01. Task Script phải pin freeze manifest và
storage mapping hiện có; không tạo lại API Setup/Angle hoặc đổi năm endpoint Control Script. FE chuẩn bị
consumer/editor theo cùng contract; AI đã có handoff offline. CA-BE-REAL-01 là luồng độc lập với reviewed
safety policy, không cần live provider để nghiệm thu CS backend bằng executor offline.

Song song, chuẩn bị AUTH-CONTRACT-01 rồi phân việc AUTH-BE/FE/INTEGRATION theo mục A0. Gate auth
thật phải PASS trước khi công bố tích hợp nhiều người dùng; dev token chỉ phục vụ local/demo/test.

Sau mỗi contract gate mới được freeze, giao implementation task BE tương ứng, rồi phối hợp FE/AI qua
integration gate. Danh sách task trong tài liệu này chưa cấp quyền triển khai mọi chặng.

Distributed pg-boss worker, rate limits/observability/deployment, workspace aggregate và các nhu cầu
campaign outcomes/payment/admin được lập task sau theo nhu cầu/roadmap. AUTH không là dependency của
CS-BE-01 trong môi trường dev nhưng là gate trước public multi-user integration. Kế hoạch không ấn định deadline cho video/model khi
chưa có capability, hardware và evaluation được bàn giao.
