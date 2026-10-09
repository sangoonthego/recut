# Backend Test Contract — testcase trước implementation

> SOT: chuẩn bị testcase, baseline trước code và truy vết nghiệm thu cho công việc BE.
> Không sở hữu: wire schema, nghiệp vụ feature, thiết kế DB hoặc quyền sửa file.
> Phụ thuộc: [AGENTS](../../AGENTS.md), [task rules](../../tasks/README.md),
> [contract lifecycle](../../contracts/README.md), [QA](qa-strategy.md).
> Áp dụng từ BE-TEST-FIRST-01, 2026-10-08. Không tạo bằng chứng RED hồi tố cho task đã hoàn thành.

## 1. Test Contract có vai trò gì?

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

## 2. Nội dung phải chuẩn bị trước code

Mỗi BE task có mục Test Contract, chứa matrix hoặc link case document nằm trong phạm vi task.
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

## 3. Các nhóm case cần xem xét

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

## 4. Quy trình trước và sau implementation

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

## 5. Bảo vệ kỳ vọng và dữ liệu kiểm thử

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

## 6. Bàn giao và ví dụ

BE report thêm: TEST CONTRACT (path/revision), BASELINE, CASE COVERAGE và các case NOT_RUN/UNAVAILABLE.
Mỗi required Case ID phải có test mapping và kết quả thật. Không có blocker chỉ vì test ban đầu đỏ
đúng lỗi đã được task yêu cầu sửa; đó là bằng chứng để tiếp tục implementation trong scope.

Dùng [BE task template](../../tasks/_templates/BE-task.md). [Control Script testcase checklist](examples/control-script-testcases.md)
là ví dụ được suy ra từ contract frozen; chưa phải implementation task, automated tests hay bằng chứng GREEN.
