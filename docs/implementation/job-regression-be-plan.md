# Job retry/cancel — Backend đã nghiệm thu

> [JOB-REGRESSION-BE-02](../../tasks/JOB-REGRESSION-BE-02.md#closure-report--2026-10-09) đã DONE.
> Tài liệu này gộp kế hoạch BE ban đầu và handoff remediation thành hướng dẫn bảo trì ngắn.
> [BE-01 PARTIAL lịch sử](../../tasks/JOB-REGRESSION-BE-01.md) được giữ nguyên, không viết lại baseline cũ.

## 1. Kết quả đã kiểm chứng

Cancel qua real service/mapper trả 200 CANCELLED; transaction xóa current stage/error fields,
giữ input, attempt, AI history và lineage. Mapper chỉ phát result khi SUCCEEDED, error khi
FAILED_RETRYABLE/FAILED_FINAL. Legacy CANCELLED GET bỏ stale error trong DTO, không tự ghi DB.

Retry khóa owned/type-qualified row bằng FOR UPDATE, đọc lại state authoritative trong transaction.
Stale retry không phục hồi CANCELLED thành QUEUED; claim/cancel ordering giữ đúng eligibility.

## 2. Invariants và nguồn testcase

| State / tình huống | Kết quả giữ nguyên |
|---|---|
| Retry FAILED_RETRYABLE | 200 QUEUED, cùng ID/input; clear current stage/errors, không tăng attempt |
| Retry QUEUED/RUNNING/SUCCEEDED | Replay cùng Job, không ghi lại timestamp/input/attempt/artifact |
| Retry CANCELLED/FAILED_FINAL | 409 JOB_NOT_RETRYABLE, không ghi |
| Cancel RUNNING | 409 JOB_NOT_CANCELLABLE, giữ state/history |
| Foreign owner/missing/wrong Job type | 404 NOT_FOUND, không lộ/ghi dữ liệu |
| Retry/cancel hoặc claim/cancel đồng thời | Ordering được quan sát bằng PostgreSQL locks; không dùng sleep để suy ra bằng chứng |

Oracle chuẩn: [JR-TC-001..015](../quality/job-regression-test-contract.md) và
[JRR-TC-001..010](../quality/job-regression-remediation-test-contract.md). Không đổi expected behavior
để khớp implementation, không bỏ assertions negative validator hoặc tự thêm cancel RUNNING.

## 3. Bằng chứng và kiểm tra khi bảo trì

BE-02 đã tái hiện PostgreSQL RED cho stale retry resurrection và duplicate timestamp writes trước fix.
Closure 2026-10-09: unit/HTTP 13/13, PostgreSQL 17/17, toàn bộ 25 JR/JRR acceptance IDs PASS.
Full DB retest 2026-10-16 là 38/38 gồm Job regression; đó không phải baseline lịch sử của BE-01.
Các command, scope baselines và cảnh báo đầy đủ nằm trong task report gốc, không được gán lại cho lần dọn docs.

Chỉ khi có thay đổi BE behavior mới, chuẩn bị Test Contract/baseline và chạy focused suites rồi affected gates:

~~~text
node --import tsx --test tests/job-regression.test.ts
node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts
~~~

Dùng owned Testcontainers, fake AI, fixtures hợp lệ và AI history không rỗng. Quan sát pg_blocking_pids /
pg_locks để chứng minh request bị chặn đúng row; kiểm tra mọi Promise outcome và actor cleanup.
Không dùng shared Neon cho mutation tests; missing DB runtime là UNAVAILABLE, không phải behavioral RED/PASS.

## 4. Bàn giao sau P0

Không activate lại các prompt BE-01/BE-02 cũ: P0 đã nghiệm thu. Giữ unique role reports/architect guidelines
và task metadata tại đường dẫn hiện có; chỉ các bản sao briefing/progress/dispatch/task/skill BE được dọn.
CS-BE-01 cần task và testcase riêng theo [backend plan](backend-plan.md); việc dọn này không sửa source,
schema, retry budget, API, FE hay AI. Các finding legacy khác được giữ là follow-up riêng.

<!-- Compatibility anchors for existing BE references. -->
<a id="kế-hoạch-giao-agent--sửa-lỗi-job-trước-control-script"></a>
<a id="1-kết-quả-cần-đạt"></a>
<a id="2-trình-tự-agent-thực-hiện"></a>
<a id="bước-0--activate-audit-và-ghi-baseline"></a>
<a id="bước-1--viết-tests-trước-runtime-code"></a>
<a id="bước-2--sửa-persistence-tối-thiểu"></a>
<a id="bước-3--sửa-mapper-theo-state"></a>
<a id="bước-4--verification-và-review"></a>
<a id="bước-5--đóng-task"></a>
<a id="3-prompt-ban-đầu--đã-được-thay-bằng-handoff-be-02"></a>
