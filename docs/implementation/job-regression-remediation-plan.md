# Kế hoạch hoàn thiện P0 Job regression

Task triển khai [JOB-REGRESSION-BE-02](../../tasks/JOB-REGRESSION-BE-02.md) hiện **DRAFT**.
Oracle: [JR-TC-001..015](../quality/job-regression-test-contract.md) giữ nguyên và
[JRR-TC-001..010](../quality/job-regression-remediation-test-contract.md) bổ sung.
Đây là kế hoạch; chưa sửa code hoặc thực thi các race testcase mới.

## 1. Điểm xuất phát và kết quả cần đạt

BE-01 đã sửa cancel transaction/error clearing và mapper, hiện PARTIAL. Review lại xác nhận root
tests 57/57 PASS; PostgreSQL chưa chạy vì Docker offline. Test HTTP gắn JR-TC-001 đang kỳ vọng 500;
queued fixture của ownership case làm worker lấy sai Job ở retry case; race test chưa kiểm soát thứ tự.
Repository simulation còn chứng minh retry đọc FAILED_RETRYABLE rồi ghi đè CANCELLED thành QUEUED.
Mô phỏng này chưa phải PostgreSQL reproduction.

Đầu ra cần có: cancel HTTP 200 + DB/history đúng; retry/cancel không phục hồi Job đã hủy bằng snapshot
cũ; testcase độc lập; concurrency có bằng chứng thứ tự; tất cả required cases/gates PASS. Không đổi
API, eligible states, retry budget, auth, mapper đã đúng hoặc triển khai Control Script.

## 2. Phạm vi file và gate giao việc

| File | Việc được làm trong BE-02 |
|---|---|
| server/src/shared/persistence/postgresProductProfileRepository.ts | Bảo vệ retry eligibility tại mutation; giữ cancel/claim semantics |
| tests/job-regression.test.ts | Thêm positive cancel qua real service/mapper; giữ negative validator guard riêng |
| tests/database/job-regression.test.ts | Cô lập fixtures, valid artifacts/history, full retry replay, controlled race cases |
| tasks/JOB-REGRESSION-BE-02.md | Authorization/status/evidence/report của lần thực hiện mới |
| docs/report/current-state.md | Chỉ cập nhật kết quả runtime đã verified sau acceptance |

BE-01/report và v1 matrix giữ nguyên để truy vết. BE-02 DONE là bằng chứng đóng các gap P0; không sửa
lịch sử BE-01 thành có DB baseline/PASS. Nếu cần đổi oracle/contract ngoài plan, xử lý đúng authority.

## 3. Thứ tự triển khai và đầu ra mỗi bước

### Bước 0 — Nhận task, audit và ghi snapshot

Agent chỉ activate DRAFT khi được giao triển khai rõ ràng; ghi human directive vào Context. Đọc
required_reading/scoped AGENTS/README, audit repo hiện tại, giữ mọi dirty changes đã có. Không dùng
snapshot của lần cũ hoặc tự nhận sáu file dirty toàn repo đều do task mình tạo.

```powershell
$env:GIT_CONFIG_COUNT='1'
$env:GIT_CONFIG_KEY_0='safe.directory'
$env:GIT_CONFIG_VALUE_0='D:/Hoclaptrinh/PBL6/recut'
npm.cmd run task:check -- --task JOB-REGRESSION-BE-02 --validate
npm.cmd run task:check -- --task JOB-REGRESSION-BE-02 --snapshot .agent-runs/job-regression-be-02/scope-baseline.json
Get-FileHash docs/quality/job-regression-test-contract.md -Algorithm SHA256
Get-FileHash docs/quality/job-regression-remediation-test-contract.md -Algorithm SHA256
```

Gate: actual task/contract hashes, initial content baseline, case-to-test mapping và paths rõ ràng.

### Bước 1 — Làm môi trường test có thể kiểm chứng

`docker version` phải có Client + Server; `docker info` xác nhận Linux engine hoạt động. Nếu cần,
khởi động Docker Desktop đã cài, đợi engine ready, chẩn đoán WSL/context theo tình trạng thật.
Không tải PostgreSQL riêng hoặc đổi image/dependencies để né lỗi chưa chẩn đoán.

Tests tự tạo Testcontainers PostgreSQL 18/pgvector theo harness hiện có, dùng URI của container,
migrations hiện tại và fake AI. Không gọi db:up/db:migrate/db:reset với .env/Neon chung. Container
thuộc test có thể reset fixture; phải xác minh context của container trước reset và await cleanup.

Nếu TEMP mặc định bị EPERM, đặt TEMP/TMP vào .agent-runs/job-regression-be-02/tmp. Nếu local HTTP
loopback bị sandbox chặn, chẩn đoán rồi chạy lại test cục bộ qua cơ chế permission hiện có; không
đổi assertions, skip test hoặc gọi lỗi setup là behavioral RED. Docker không sẵn sàng: UNAVAILABLE,
tiếp tục phần độc lập; chưa được claim DB PASS/DONE hoặc sửa retry trước baseline hợp lệ cần thiết.

Gate: DB test bootstrap/migrations/teardown chạy được, không kết nối shared Neon.

**Phụ thuộc docs gate đã phát hiện:** `docs:check` hiện fail vì local links trong
`.agents/teamwork/ORIGINAL_REQUEST.md` và `.agents/teamwork/tester_verify_1/skills/testing/SKILL.md`.
Các file có trước plan này và nằm trong protected_paths của BE-02. Follow-up GOV hẹp cần sửa links
đúng root mà giữ nội dung/authority lịch sử; không phải backend feature hoặc quyền sửa governance
của agent BE. Có thể làm tests/runtime độc lập trong scope, nhưng final full docs gate cần được
giải quyết bằng task GOV được giao riêng; không xóa artifact hoặc nới checker để claim PASS.

### Bước 2 — Sửa test mapping và fixture trước code nghiệp vụ

1. Giữ test inject DTO sai → 500 như validator guard riêng. Thêm positive cancel dùng real service,
   jobDto và Fastify injection → 200; explicit fake repository chỉ chứng minh HTTP/mapping.
2. Reset test-owned projects/jobs/artifacts giữa cases sau khi await actors/workers; giữ seeded owners
   nếu chọn reset projects CASCADE. Không clear DB từ env. Có thể dùng per-test isolated DB tương đương.
3. Seed ProductInput/ArtifactRef/failure history hợp lệ. So snapshot input/result/error/run history
   trước và sau cancel/reject/replay; count từ 0 đến 0 không đủ chứng minh history được giữ.
4. Retry happy path: QUEUED replay, pause valid fake provider sau claim để kiểm tra RUNNING replay,
   release để SUCCEEDED rồi replay. Claim exact target; giữ ID/input, tăng attempt đúng một lần,
   đúng một successful artifact/run mới. Chạy case riêng và toàn suite để bắt dependency thứ tự.

Gate: tests compile, mỗi JR/JRR ID có assertions đúng level; không coi negative 500 là cancel PASS.

### Bước 3 — Dựng controlled DB race và chạy baseline

Theo protocol trong additive matrix, dùng coordinator transaction và actor connections riêng;
ghi PIDs, Job ID, lock wait/phase và timeout. Chứng minh cả hai ordering của retry/cancel và claim/cancel.
Kiểm tra tất cả Promise outcomes; claim Job khác, timeout hoặc actor ordering không đạt phải fail rõ.

Chạy hai focused commands của task và lưu baseline trước runtime edit. Cancel/mapper đã đúng có
thể GREEN. Test mới cancel-wins/overlapping-retry phải bắt stale overwrite của requeue hiện tại;
record assertion failure thực tế, không dựng RED bằng syntax/import hoặc tự đảo source về phiên bản cũ.

Gate: behavioral RED cho retry resurrection trên PostgreSQL và baseline GREEN/RED của preserved cases;
Docker unavailable ghi thiếu proof và dừng phần runtime phụ thuộc baseline, không đóng task.

### Bước 4 — Sửa retry tối thiểu

Ưu tiên transaction/row lock theo cách cancel đang dùng: lock owned Product Profile Job, đọc state
authoritative rồi classify. Equivalent conditional update có state predicate + reread cũng được,
miễn testcase đúng và outcomes không thay đổi. Không đọc state rồi UPDATE chỉ theo ID.

| State authoritative | Retry outcome giữ nguyên |
|---|---|
| FAILED_RETRYABLE | 200 QUEUED, same ID/input, clear current stage/errors; không tăng attempt |
| QUEUED / RUNNING / SUCCEEDED | 200 replay cùng Job; không cập nhật timestamps/input/attempt/artifact |
| CANCELLED / FAILED_FINAL | 409 JOB_NOT_RETRYABLE, không ghi |
| Foreign owner / missing / wrong Job type | 404 NOT_FOUND, không lộ/ghi dữ liệu |

Cancel thắng → retry phải đọc CANCELLED và reject. Retry thắng → queued Job vẫn có thể bị cancel
theo rule hiện có; cuối cùng CANCELLED. Không thêm hành vi cancel RUNNING hay worker architecture mới.

Gate: focused retry race chuyển RED → GREEN, tất cả preserved cases vẫn đúng; không nới oracle.

### Bước 5 — Chạy verification đầy đủ và review

Chạy focused suites rồi các gates trong task: root tests, full db:test, contracts validate/check,
lint/typecheck/AI smoke, boundaries/docs/db check/build/scope/diff. Ghi actual test counts/warnings.
Review cả valid fixtures, no-write snapshots, actor cleanup, lock order và không paid/live AI calls.

Không cho PASS chỉ vì đủ số dòng test hay tên Case ID. Đối chiếu every JR/JRR expectation với actual
assertion và log. Re-run khi có source/test changes hoặc failures mới; không lặp gates vô ích khi đã ổn.

### Bước 6 — Nghiệm thu và cập nhật state

Chỉ BE-02 DONE khi PostgreSQL concurrency/history, all required cases và final gates PASS. Reread
current-state trước edit, sửa finding hiện tại bằng kết quả verified, trỏ BE-02 cho P0 completion;
BE-01 report PARTIAL và baseline lịch sử vẫn nguyên. Sau P0 mới chuẩn bị scope CS-BE-01.

Thiếu DB/race proof → PARTIAL với CASE NOT_RUN/UNAVAILABLE và command cần chạy tiếp. Nêu rõ loại
evidence: unit, HTTP, real DB; không dùng danh hiệu auditor làm thay thế điều kiện kỹ thuật.

## 4. Prompt giao agent

```text
Triển khai JOB-REGRESSION-BE-02 theo tasks/JOB-REGRESSION-BE-02.md.
Tôi cho phép activate task DRAFT này, đúng scope và acceptance đã định.
Đọc AGENTS/required_reading, preserve dirty work và capture baseline mới.
Pin cả original JR matrix và additive JRR matrix. Giữ báo cáo BE-01/v1 oracle nguyên vẹn.
Sửa mapping test 500 vs positive cancel; isolate DB fixtures; seed valid artifacts/non-empty history;
thêm full retry replay và controlled real-DB races bằng observed lock barriers.
Chạy baseline trước runtime edit, phải tái hiện retry resurrection bằng assertion thật trên PostgreSQL.
Sau đó sửa atomic retry eligibility tối thiểu, không đổi API/states/replay/budget/mapper.
Chỉ test trên Testcontainers riêng/fake AI; không mutate .env/shared Neon hoặc migrations.
Chạy focused + full required gates; review every JR/JRR assertion và report actual results.
DB/race proof thiếu thì PARTIAL. Chỉ cập nhật current-state/DONE khi đủ final verified acceptance.
Không triển khai Control Script, adjacent refactor hoặc tự sửa protected paths.
```

Prompt là mẫu để người dùng giao thực hiện tiếp; việc lưu prompt trong plan không activate task.
