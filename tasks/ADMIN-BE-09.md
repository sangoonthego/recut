---
task_id: ADMIN-BE-09
task_type: BE
owner: BE
feature: Admin statistics part 3 - AI run statistic queries and the complete overview endpoint
status: READY
allowed_paths:
  - tasks/ADMIN-BE-09.md
  - tests/admin-route-delivery.test.ts
  - server/src/modules/admin/**
  - tests/admin-stats-ai.test.ts
  - tests/database/admin-stats-ai.test.ts
  - tests/admin-stats-overview.test.ts
  - tests/database/admin-stats-overview.test.ts
  - server/src/fastify-app.ts
  - server/src/app/composition/backend.ts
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
# ADMIN-BE-09 — Thống kê lần gọi AI

## Objective

Triển khai truy vấn thống kê AI run theo S-AI-01…04 (số AI runs theo capability/provider/model/provenance, tỷ lệ lỗi, độ trễ p50 p95), rồi lắp ghép use case `GetOverview` từ bốn nhóm thật (`users`, `projects` từ [ADMIN-BE-07](ADMIN-BE-07.md); `jobs` từ [ADMIN-BE-08](ADMIN-BE-08.md); `aiRuns`) và đăng ký endpoint hoàn chỉnh `GET /api/v1/admin/stats/overview`. Đây là lần đầu overview được mở.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-07](ADMIN-BE-07.md), [ADMIN-BE-08](ADMIN-BE-08.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-09". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Nhớ A8: `config.simulated` được ghi bởi Control Script và Creative Angle, còn Product Profile thì không (luôn `unknown`).

## Scope

- Giao route: đăng ký `GET /api/v1/admin/stats/overview` và, trong cùng thay đổi, thêm key tương ứng vào `DELIVERED` của `tests/admin-route-delivery.test.ts` (từ lúc đó route là bắt buộc, theo [giao route](ADMIN-PLAN-01.md#route-delivery)).
- Lắp ghép overview từ bốn nhóm dữ liệu thật cùng một kỳ `[from, to)`; không dùng khung rỗng hay số giả; `range` sai → 422.
- Nhóm theo `capability`, `provider`, `model`, `provenance`; trường NULL của schema được gom thành nhóm `null`, không bị loại.
- Provenance: `config->>simulated` = `true` → `simulated`; `false` → `real`; thiếu hoặc NULL → `unknown` (không bao giờ là `real`).
- Đếm `succeeded`, `failed`, `running`, `unknownStatus`; `failureRate = failed ÷ (succeeded + failed)`, `running` và status NULL không vào mẫu số; mẫu số 0 → `null`.
- Độ trễ p50/p95 chỉ dòng `latency_ms` không NULL, kèm `sampleCount`. Đây là số AI runs, không khẳng định bằng số HTTP request đã gửi.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T25 | `latency_ms` NULL bị loại khỏi p50/p95 và `sampleCount` nhưng vẫn được đếm | `tests/database/admin-stats-ai.test.ts` |
| ADM-T26 | `simulated` = true/false/thiếu vào ba nhóm `simulated`/`real`/`unknown`; thiếu không bao giờ là `real` | `tests/database/admin-stats-ai.test.ts` |
| ADM-T31 | Run `running`, status NULL, capability/provider/model NULL: không vào mẫu số; trả ở `running`/`unknownStatus`; nhóm NULL vẫn xuất hiện | `tests/database/admin-stats-ai.test.ts` |
| ADM-T86 | Mọi operation task này đăng ký đã nằm trong `DELIVERED` và được kiểm tra: route tồn tại, gọi không token trả 401 `UNAUTHORIZED` | `tests/admin-route-delivery.test.ts` |
| ADM-T20 | Overview trên DB chỉ có admin fixture (qua HTTP): số đếm đúng, tỷ lệ/phân vị `null`, mảng rỗng ở cả bốn nhóm | `tests/database/admin-stats-overview.test.ts` |
| ADM-T21 | Overview trên bộ dữ liệu mẫu có đủ job và AI run: bốn nhóm khớp từng giá trị, không có nhóm nào rỗng khi DB có dữ liệu | `tests/database/admin-stats-overview.test.ts` |
| ADM-T29 | `range` không hợp lệ trên overview → 422 | `tests/admin-stats-overview.test.ts` |

## Out of Scope

Danh sách AI run (ADMIN-BE-10), token/chi phí, sửa Product Profile để ghi `simulated`, FE.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Viết test trước; truy vấn trên Testcontainers.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/admin-stats-ai.test.ts
npx tsx --test tests/database/admin-stats-ai.test.ts
npx tsx --test tests/admin-stats-overview.test.ts
npx tsx --test tests/database/admin-stats-overview.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-09 --validate
npm run task:check -- --task ADMIN-BE-09
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- Mọi case GREEN; không có trường token/chi phí nào trong DTO.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: lắp ghép và đăng ký endpoint overview hoàn chỉnh từ bốn nhóm thật; thêm phụ thuộc BE-07.
