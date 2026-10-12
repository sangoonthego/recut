# Control Script V1 — testcase checklist trước CS-BE-01

Nguồn: [Control Script SOT](../../product/control-script-contract.md),
[freeze manifest](../../../contracts/frozen/control-script-v1.json),
[public IO](../../../contracts/openapi/public.json), [schemas](../../../contracts/schemas/foundation.json).
Đọc theo [backend testcase workflow](../backend-test-contract.md).

Đây là starter matrix từ approved semantics. CS-BE-01 chưa được kích hoạt bởi tài liệu này.
Tất cả case đang SPECIFIED; automated test mapping là NOT_WRITTEN, baseline/final là NOT_RUN.
Task BE thực thi phải chốt fixtures, test files/assertions và baseline trước product code.
Nếu source chưa xác định một chi tiết cần assert, ghi UNRESOLVED thay vì tự thêm API/error/state.

## Fixture và trace conventions

- Dùng dữ liệu trong [frozen fixtures](../../../contracts/fixtures/control-script-v1.json),
  owned project và approved Profile/Setup/selected Angle riêng trong DB test; không dùng Neon chung.
- Trừ case cố tình làm lỗi, auth, body và Idempotency-Key hợp lệ để kiểm thử đúng business condition.
- Concurrent writes dùng key khác nhau; replay dùng cùng key và request/context ban đầu.
- A là approval hiện hành, D là latest draft, r là revision; không giả định mọi project mới ở version 1.
- Mỗi test dùng Case ID trong title; thêm source section/test path/baseline/final vào active task.

## Case matrix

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

## Định nghĩa nghiệm thu CS-BE-01

Case expectations theo source đã chốt, test baseline được lưu trước code, required HTTP/domain/DB
assertions GREEN trên dữ liệu isolated và regression Profile/Setup/Angle còn PASS. Kết quả Script AI
offline không chứng minh HTTP/persistence/E2E; feature end-to-end cần FE/INTEGRATION riêng.
Policy render khi đóng tab chưa thuộc Script contract, nên testcase Script không tự thêm CANCELLING
hay đổi điều kiện cancel RUNNING. Thay đổi đó cần media/execution CONTRACT khi đến chặng tương ứng.
