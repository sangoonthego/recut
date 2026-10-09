# Kế hoạch giao agent — sửa lỗi Job trước Control Script

Task [JOB-REGRESSION-BE-01](../../tasks/JOB-REGRESSION-BE-01.md) hiện **PARTIAL**: có runtime sửa
cancel/mapper và unit tests; PostgreSQL proof còn thiếu. Phần kế hoạch ban đầu bên dưới được giữ
để tham chiếu phạm vi, không phải chỉ thị activate lại một DRAFT hoặc viết lại source đã sửa.

**Handoff thực hiện tiếp:** [kế hoạch remediation](job-regression-remediation-plan.md),
[JOB-REGRESSION-BE-02 — DRAFT](../../tasks/JOB-REGRESSION-BE-02.md) và
[testcase bổ sung](../quality/job-regression-remediation-test-contract.md).
Giữ [original 15-case oracle](../quality/job-regression-test-contract.md); không coi legacy unit
PASS là PostgreSQL acceptance. Prompt giao thực hiện hiện tại nằm trong kế hoạch remediation.

## 1. Kết quả cần đạt

Người dùng hủy Job Profile đang FAILED_RETRYABLE phải nhận 200 CANCELLED. DB xóa current error fields
cùng lúc đổi state; đọc lại Job/project không trả 500. Mapper chỉ phát error ở failure states,
giữ result ở SUCCEEDED. Hủy không được vượt điều kiện nếu worker đã chuyển Job sang RUNNING.

Chỉ sửa repository Profile và Job mapper hiện tại, thêm tests riêng. Giữ API/schema, retry budget,
ownership, historical AI runs và quy tắc không cancel RUNNING. P0 hoàn thành trước khi giao CS-BE-01
theo [kế hoạch BE tổng quát](backend-plan.md).

## 2. Trình tự agent thực hiện

### Bước 0 — Activate, audit và ghi baseline

Khi nhận chỉ thị triển khai rõ ràng, ghi authorization trong Context của task, chuyển ACTIVE.
Đọc required_reading, scoped AGENTS/README và contracts. Audit lại source, git commit, dirty worktree;
không ghi đè các thay đổi migration/test-policy có sẵn. Ghi hash matrix để oracle có thể đối chiếu.

Trong workspace này Git cần process-local trust cho scope checker; không sửa global config:

```powershell
$env:GIT_CONFIG_COUNT='1'
$env:GIT_CONFIG_KEY_0='safe.directory'
$env:GIT_CONFIG_VALUE_0='D:/Hoclaptrinh/PBL6/recut'
npm.cmd run task:check -- --task JOB-REGRESSION-BE-01 --validate
npm.cmd run task:check -- --task JOB-REGRESSION-BE-01 --snapshot .agent-runs/job-regression-be-01/scope-baseline.json
Get-FileHash docs/quality/job-regression-test-contract.md -Algorithm SHA256
```

Capture trước test/runtime edits; status activation là administrative bước chuẩn bị. Scope baseline
chỉ so content delta của task, không xác nhận code có đúng hoặc testcase có chạy trước implementation.

### Bước 1 — Viết tests trước runtime code

Tạo tests/job-regression.test.ts cho mapper/schema và real HTTP injection. Tạo
tests/database/job-regression.test.ts cho persistence/lifecycle/concurrency thật.
Mỗi title có JR-TC-ID; fixtures valid và expected values độc lập implementation.

Chạy hai focused commands trong task spec, lưu baseline theo từng case. Case lỗi hiện tại phải fail
vì assertion hành vi; cases đúng sẵn ghi GREEN. Không bắt buộc mọi case RED.
Docker/import/setup lỗi ghi UNAVAILABLE rồi sửa harness trong scope; không gọi đó là bằng chứng bug.

DB dùng Testcontainers riêng, fake AI, không dùng .env/Neon chung. Không chạy npm run dev:server
hay db:migrate trên URL shared để tạo fixture. Suite tự teardown container/pool.

### Bước 2 — Sửa persistence tối thiểu

Trong cancelProductProfileJob, ghi CANCELLED + stage NULL + error fields NULL + timestamps atomically.
Bảo vệ eligibility/owner tại mutation bằng conditional update hoặc transaction lock.
Nếu trạng thái thay đổi giữa read và write, reread và classify để trả đúng replay/conflict/404.
Không đổi eligible states, attempt/input/history, không thêm migration hoặc worker system.

### Bước 3 — Sửa mapper theo state

jobDto phát error khi status là FAILED_RETRYABLE/FAILED_FINAL và có errorCode; bỏ property error
ở các state khác. Giữ failure retryable và success result. Không fabricate field thiếu trong
corrupted failure, không tắt outbound validation. GET legacy rows không tự ghi DB.

Chạy focused tests sau mỗi thay đổi cần thiết; meaningful RED là lý do tiếp tục sửa trong scope.

### Bước 4 — Verification và review

Chạy final regression/gates của task sau focused PASS. Kiểm tra cả hai GET recovery paths,
retry → success, owner/auth/reject/replay và real PostgreSQL competing claim/cancel.
Review diff: hai runtime files chỉ delta cần thiết, test assertions giữ oracle, contracts/migrations
và unrelated dirty files không đổi. Ghi actual counts/warnings, phân biệt unrun với PASS.

Docker unavailable vẫn có thể hoàn thành unit phần độc lập; PostgreSQL/race proof thiếu thì task PARTIAL.
Routine failure chẩn đoán theo execution budget, không tự triển khai adjacent features để làm xanh.

### Bước 5 — Đóng task

Sau applicable gates PASS, reread current-state để giữ concurrent updates; thay finding Job đã stale
bằng kết quả verified và next step CS-BE-01 nếu phù hợp. Report đủ standard fields, Test Contract hash,
case mapping, baseline/final evidence và scope comparison limits; status DONE chỉ khi đủ acceptance.

## 3. Prompt ban đầu — đã được thay bằng handoff BE-02

Prompt dưới đây là tham chiếu lịch sử của lần giao BE-01; dùng prompt trong
[remediation plan](job-regression-remediation-plan.md) cho lần thực hiện tiếp theo.

```text
Thực hiện JOB-REGRESSION-BE-01 theo tasks/JOB-REGRESSION-BE-01.md.
Tôi cho phép activate task DRAFT này và triển khai đúng scope của nó.
Đọc AGENTS và required_reading; bảo toàn dirty worktree và capture content baseline.
Pin Test Contract docs/quality/job-regression-test-contract.md bằng hash.
Viết và chạy testcase JR-TC-001..015 trước khi sửa runtime, lưu behavioral RED/GREEN thật.
Sau đó sửa persistence/mapper tối thiểu; giữ frozen API/schema và các state/retry semantics.
Dùng Testcontainers DB riêng và fake AI; không dùng .env/shared Neon cho mutation tests.
Không nới oracle, sửa contract/migration, làm Control Script hoặc adjacent refactor.
Hoàn thành focused + regression/gates, review diff/scope, cập nhật current-state khi verified PASS,
và report standard fields với baseline/final case coverage. Thiếu DB/race proof thì PARTIAL.
```

## 4. Bàn giao sau P0

Đầu ra là bug fix + tests/evidence, không phải chỉ checklist PASS. Sau P0, chuẩn bị scope/task
CS-BE-01 và testcase riêng cho 5 Control Script endpoints + 3 Job endpoints dùng lại. Không kích hoạt
Control Script trong task này hoặc suy ra rằng toàn bộ backend đã hoàn thành.
