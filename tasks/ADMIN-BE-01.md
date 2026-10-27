---
task_id: ADMIN-BE-01
task_type: BE
owner: BE
feature: Align backend operation-inventory test with the approved admin public contract
status: READY
allowed_paths:
  - tasks/ADMIN-BE-01.md
  - tests/backend-swagger.test.ts
  - tests/admin-route-delivery.test.ts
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
# ADMIN-BE-01 — Căn lại test kiểm kê operation theo contract admin

## Objective

Sau ADMIN-CONTRACT-01, `public.json` có thêm 10 operation admin nên `tests/backend-swagger.test.ts` (kỳ vọng 26 operation, 5 contract-only) lỗi. Căn kỳ vọng theo contract đã duyệt, không theo code. Đây là task nhỏ để không để `npm test` đỏ.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-CONTRACT-01](ADMIN-CONTRACT-01.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-BE-01". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [backend guide](../server/README.md), skill backend và mục Module boundaries/catalog trong [app-architecture](../docs/architecture/app-architecture.md); phân loại owner/layer của mọi file mới trước khi tạo. Module admin dùng layout đích `domain / application/{use-cases,ports} / adapters/{inbound,outbound}` như `server/src/modules/control-script`.
3. Đọc kết quả của các task phụ thuộc; dùng đúng operation, schema và mã lỗi của contract đã duyệt (`contracts/openapi/public.json` và manifest admin). Không tự thêm field, endpoint hay mã lỗi.
4. Chạy baseline các lệnh ở Validation Commands trước khi sửa và ghi kết quả; lỗi nền có từ trước (ví dụ marker xung đột trong `docs/report/current-state.md`) được liệt kê riêng.
5. Viết Test Contract bên dưới thành test trước, chạy để thấy RED có ý nghĩa (không phải lỗi cấu hình), rồi mới viết code. Không sửa kỳ vọng cho khớp với code.
6. Đọc `x-recut-delivery` và cách ADMIN-CONTRACT-01 phân loại 10 operation mới (contract-only hay không) và số liệu inventory mà task đó đã báo cáo; dùng đúng các con số và quy tắc đó.

## Scope

- Tạo `tests/admin-route-delivery.test.ts` (BE sở hữu): đọc danh sách 10 operation từ manifest `admin-contract-v1` đã `FROZEN`, chứa hằng `DELIVERED` (ban đầu rỗng) và cờ `COMPLETE` (ban đầu `false`). Với mỗi operation trong `DELIVERED` (hoặc cả 10 khi `COMPLETE`), test dựng app bằng đúng đường lắp ráp mà `tests/backend-swagger.test.ts` dùng và khẳng định route tồn tại và gọi không token trả 401 `UNAUTHORIZED`. Đây là quy tắc "khi nào route admin bắt buộc có": từ thay đổi đăng ký route của task giao nó, theo [giao route](ADMIN-PLAN-01.md#route-delivery).
- Viết checker thuần `checkRouteDelivery(app, delivered, manifestOperations, complete)` và ca âm trên app giả: route đã bàn giao nhưng thiếu → thất bại; `complete` mà thiếu bất kỳ operation nào → thất bại; operation lạ trong `DELIVERED` → thất bại.
- Cập nhật các khẳng định số operation (và số contract-only nếu operation admin được phân loại như vậy) theo contract đã duyệt.
- Giữ nguyên mọi kiểm tra khác (`$ref` hợp lệ, summary "NOT IMPLEMENTED" cho operation contract-only nếu áp dụng).
- Không đổi test ở nơi khác; nếu test khác cũng lỗi vì số liệu admin, ghi lại thay vì sửa.

## Test Contract

Case-ID lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (Given/When/Then ở đó là nguồn; bảng dưới chỉ ánh xạ sang test của task này).

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-T66 | Số operation và số contract-only trong test khớp contract admin đã duyệt; các kiểm tra khác giữ nguyên | `tests/backend-swagger.test.ts` |
| ADM-T86 | Test giao route chạy xanh với `DELIVERED` rỗng; mỗi operation được liệt kê phải tồn tại và trả 401 khi không token | `tests/admin-route-delivery.test.ts` |
| ADM-T87 | Ca âm: operation nằm trong `DELIVERED` nhưng route bị bỏ (app giả) thì checker thất bại; operation lạ cũng thất bại | `tests/admin-route-delivery.test.ts` |
| ADM-T88 | Ca âm: `COMPLETE = true` nhưng thiếu bất kỳ trong 10 operation thì checker thất bại | `tests/admin-route-delivery.test.ts` |

## Out of Scope

Mọi code `server/`, mọi file contract, các test khác. Route thật chưa tồn tại ở task này nên `DELIVERED` giữ rỗng.

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Chạy `npx tsx --test tests/backend-swagger.test.ts` trước khi sửa để ghi baseline lỗi đúng lý do (đếm operation).
2. Sửa kỳ vọng theo số liệu từ báo cáo ADMIN-CONTRACT-01; không đặt con số "cho khớp" nếu chưa đối chiếu với contract.

## Stop Conditions

HARD_STOP nếu: cần sửa `contracts/**`, `src/**`, `ai/**`, migration đã áp dụng hoặc nguồn đóng băng; cần thêm field, endpoint hay mã lỗi ngoài contract đã duyệt; mâu thuẫn trong ADMIN-PLAN-01; cần chạm DB shared-dev hoặc URL Neon đang nạp (chỉ dùng Testcontainers hoặc DB local được ủy quyền); cần cài dependency mới; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npx tsx --test tests/backend-swagger.test.ts
npx tsx --test tests/admin-route-delivery.test.ts
npm run typecheck
npm run lint
npm test
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-BE-01 --validate
npm run task:check -- --task ADMIN-BE-01
git diff --check
```

Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- `backend-swagger.test.ts` GREEN và vẫn kiểm tra `$ref` cùng summary contract-only.
- `npm test` không còn lỗi do số operation; mọi lỗi nền khác được liệt kê riêng.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm TEST CONTRACT, BASELINE, CASE COVERAGE và các case hoãn.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: thêm `tests/admin-route-delivery.test.ts` (DELIVERED/COMPLETE, ADM-T86–T88) để route admin trở thành bắt buộc theo từng lần giao; chạy ngay sau CONTRACT-01, trước DB-01.
