# Original User Request

## 2026-10-08T12:57:44Z

# Teamwork Project Prompt — Launched

> Status: Launched
> Goal: Craft prompt → get user approval → delegate to teamwork_preview
> Requested team: 3 agents (Architect, Coder, Tester) với quy trình cộng tác: Architect (Kế hoạch & Lưu ý kiến trúc) → Tester (Tạo 15 nhóm testcase trước & ghi baseline) → Coder (Sửa mã nguồn theo spec) → Tester (Kiểm tra, rà soát, phản hồi lặp) → Architect (Rà soát kiến trúc & nghiệm thu cuối cùng).

Sửa lỗi hồi quy Backend Job (cancellation state/error reset, mapper error isolation, worker claim race protection, và kiểm chứng retry/concurrency/ownership trên PostgreSQL Testcontainers) tuân thủ nghiêm ngặt task JOB-REGRESSION-BE-01 và Test Contract 15 nhóm testcase.

Working directory: D:/Hoclaptrinh/PBL6/recut
Integrity mode: development

## Team Structure & Collaboration Protocol
Requested team in user's words:
- **Architect Agent**: Rà soát kiến trúc, đảm bảo tuân thủ AGENTS.md và task spec, lên kế hoạch chi tiết, theo dõi ranh giới `allowed_paths`, thực hiện nghiệm thu tổng thể và cập nhật `docs/report/current-state.md`.
- **Tester Agent**: Lập 15 nhóm testcase trước theo Test Contract (`docs/quality/job-regression-test-contract.md`), chạy kiểm tra pre-change baseline ghi nhận lỗi, test mã nguồn do Coder cung cấp, phản hồi lặp lại cho Coder nếu có lỗi và báo cáo cho Architect khi tất cả đã PASS.
- **Coder Agent**: Lập trình sửa lỗi tại `server/src/shared/persistence/postgresProductProfileRepository.ts` và `server/src/workflows/generate-product-profile/mappers.ts` theo đúng phân công, sửa lỗi phản hồi từ Tester cho đến khi đạt yêu cầu.
- **Handoff Sequence**: Architect → Tester (testcase-first) → Coder (code fix) → Tester (kiểm tra & feedback loop) → Architect (rà soát cuối & nghiệm thu).

## Reference Materials
- Task Specification: [tasks/JOB-REGRESSION-BE-01.md](../../tasks/JOB-REGRESSION-BE-01.md)
- Implementation Plan: [docs/implementation/job-regression-be-plan.md](../../docs/implementation/job-regression-be-plan.md)
- Test Contract: [docs/quality/job-regression-test-contract.md](../../docs/quality/job-regression-test-contract.md)
- Planning Task Report: [tasks/JOB-REGRESSION-PLAN-01.md](../../tasks/JOB-REGRESSION-PLAN-01.md)
- Repository Contract: [AGENTS.md](../../AGENTS.md)

## Requirements

### R1. Testcase-First Implementation & Baseline
Tester thiết lập bộ automated tests bao quát đủ 15 nhóm testcase theo `docs/quality/job-regression-test-contract.md` trên Testcontainers PostgreSQL trước khi sửa code sản phẩm, ghi nhận baseline kiểm chứng bug.

### R2. Job Cancellation & Race Condition Fix
Coder sửa đổi `server/src/shared/persistence/postgresProductProfileRepository.ts`:
- Khi cancel: cập nhật trạng thái Job sang CANCELLED và xóa đồng thời `errorCode`/`errorMessage`.
- Xử lý race condition an toàn khi worker vừa claim Job.

### R3. Mapper Error & Result Isolation
Coder sửa `server/src/workflows/generate-product-profile/mappers.ts`:
- Chỉ trả `error` ở trạng thái thất bại (FAILED/CANCELLED).
- Giữ nguyên `result` hợp lệ khi Job thành công (COMPLETED).

### R4. Multi-scenario Verification & Invariants
Tester kiểm thử toàn diện các kịch bản: cancel, read-back, retry → success, ownership và concurrency trên PostgreSQL riêng biệt bằng Testcontainers.

### R5. Architectural Review & Governance Compliance
Architect rà soát diff, đảm bảo không vi phạm `allowed_paths`, chạy `boundaries:check`, xác nhận 15 testcase groups PASS và cập nhật `docs/report/current-state.md` khi đủ bằng chứng nghiệm thu.

## Acceptance Criteria

### Test & Bug Verification
- [ ] 15/15 nhóm testcase trong Test Contract được tự động hóa và PASS hoàn toàn trên Testcontainers PostgreSQL.
- [ ] Pre-fix baseline được ghi nhận trung thực (chứng minh bug tái hiện trước khi sửa).
- [ ] Toàn bộ regression test suite của server PASS, không gây hồi quy tính năng cũ.

### Scope & Policy Compliance
- [ ] Chỉ sửa các file nằm trong `allowed_paths` của task JOB-REGRESSION-BE-01 (`tasks/JOB-REGRESSION-BE-01.md`, `postgresProductProfileRepository.ts`, `mappers.ts`, test files, `current-state.md`).
- [ ] Tuyệt đối không thay đổi `protected_paths`, contracts schema hoặc database migrations.
- [ ] `docs/report/current-state.md` được cập nhật chính xác sau khi tất cả kiểm thử PASS.
- [ ] Báo cáo nghiệm thu cuối cùng tuân thủ cấu trúc Final Report quy định tại `tasks/README.md`.
