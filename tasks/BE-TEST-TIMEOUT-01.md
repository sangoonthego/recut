---
task_id: BE-TEST-TIMEOUT-01
task_type: BE
owner: BE
feature: Backend test reliability - BA-TC-001 child process time limit
status: ACTIVE
allowed_paths:
  - tasks/BE-TEST-TIMEOUT-01.md
  - tests/backend-architecture.test.ts
protected_paths:
  - contracts/**
  - src/**
  - ai/**
  - server/**
  - database/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/governance/**
  - tests/auth-config.test.ts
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
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/quality/qa-strategy.md
  - tests/backend-architecture.test.ts
referenced_contracts: []
---
# BE-TEST-TIMEOUT-01 — Hết giờ giả ở BA-TC-001

## Objective
Chấm dứt `spawnSync ... ETIMEDOUT` ở ca `BA-TC-001: importing canonical factories with invalid
runtime environment has no startup effects` khi máy đang tải nặng, không làm yếu điều ca này chứng minh.

## Context
Ca này chạy một tiến trình con nạp ba factory của backend với môi trường runtime không hợp lệ, rồi
kiểm tra không có tín hiệu nào được đăng ký, không có `setInterval` nào chạy và tiến trình tự thoát.
Giới hạn 15 giây chỉ để bắt trường hợp treo, nhưng khi máy bận thì lần nạp bình thường cũng vượt mức đó.

Số đo trước khi sửa (Windows, 12 luồng, Node 22.17.1, tsx 4.23.13, commit `6b31a05`):

| Điều kiện | Thời lượng | Kết quả |
|---|---|---|
| Tiến trình con chạy riêng, cache tsx có sẵn | 2,3–3,3 s | PASS |
| Tiến trình con chạy riêng, cache tsx trống, file đã trong bộ nhớ đệm OS | 2,3–2,6 s | PASS |
| Lần nạp đầu ngay sau khi chép `node_modules` | 27,2 s | Vượt 15 s nếu có giới hạn |
| `--test-concurrency=1` | 3,6 s | PASS |
| `--test-concurrency=4` | 4,0 s | PASS |
| `npm test` thường, 8 lượt | 5,8–9,3 s | 8/8 PASS |
| 2 `npm test` cùng lúc | 11,8–13,2 s | 2/2 PASS |
| 3 `npm test` cùng lúc | 14,0–15,3 s | 1/3 ETIMEDOUT |
| 4 `npm test` cùng lúc | >15 s | 4/4 ETIMEDOUT |
| 4 `npm test` cùng lúc, nâng giới hạn từ ngoài test | 20,8–41,3 s | 4/4 không ETIMEDOUT |
| 6 `npm test` cùng lúc, nâng giới hạn từ ngoài test | 25,3–55,0 s | 6/6 không ETIMEDOUT |

Nguyên nhân: tranh chấp CPU và đĩa, không phải trình biên dịch. Cache tsx trống không làm chậm hơn
(11 tiến trình song song: 8,0 s so với 8,4 s). Tiến trình con nạp 79 file TypeScript và các gói nặng;
tsx chỉ thêm khoảng 0,3 s trên 1,5 s nạp gói. Bộ test mặc định chạy 11 file cùng lúc, và file này
đứng thứ 10 nên nằm ngay đợt nạp đầu tiên, khi máy bận nhất.

## Audit Before Change
Xác nhận dòng `timeout: 15_000` vẫn là giới hạn duy nhất của tiến trình con và commit nền vẫn chứa file test.

## Scope
Đổi `timeout: 15_000` thành `timeout: 120_000` ở đúng lời gọi `execFileSync` của ca này, kèm một dòng
chú thích nêu giới hạn này chỉ bắt trường hợp treo. 120 giây là khoảng gấp đôi mức cao nhất đã đo (55 s).

## Out of Scope
- Sửa `tests/auth-config.test.ts`, dù `AUTH-BE-02-TC-004` cũng hết giờ ở 4 `npm test` cùng lúc.
- Đổi `--test-concurrency` hay `package.json`, thêm retry, tách file test, lazy import trong `server/`.
- Sửa lệch `package-lock.json` khiến `npm ci` lỗi.

## Allowed Paths
`tasks/BE-TEST-TIMEOUT-01.md`, `tests/backend-architecture.test.ts`.

## Protected Paths
Như `protected_paths` ở frontmatter. Không có đường dẫn hỗ trợ dự kiến.

## Implementation Requirements
- Giữ nguyên toàn bộ nội dung script con và mọi assert. Không xóa, không skip, không nới lỏng.
- Vẫn giữ một giới hạn hữu hạn, vì lần nạp bị treo phải làm ca này thất bại.
- Diff của file test chỉ gồm dòng `timeout` và một dòng chú thích.

## Stop Conditions
HARD_STOP nếu ca này vẫn hết giờ ở 120 giây, hoặc nếu phải sửa ngoài Allowed Paths. Không tăng giới hạn
tiếp mà không xin duyệt, vì khi đó vấn đề không còn là biên độ an toàn.

## Validation Commands
```text
npm.cmd run task:check -- --task BE-TEST-TIMEOUT-01 --validate
npx.cmd --no-install tsx --test tests/backend-architecture.test.ts
npm.cmd test                      # 10 lượt liên tiếp
4 npm.cmd test cùng lúc           # 3 đợt, chỉ xét BA-TC-001
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run task:check -- --task BE-TEST-TIMEOUT-01
git diff --check
```

Thử đột biến trên `server/src/app/server/http.ts` của một bản xuất tạm trong thư mục tạm của hệ điều hành,
ngoài repo, để `server/**` của task không bị chạm tới; xóa bản xuất khi xong:
1. Thêm `process.on('SIGINT', () => {})` lúc import: ca này phải FAIL ở assert.
2. Thêm `setInterval(() => {}, 1000)` lúc import: ca này phải FAIL với `worker started on import`.
3. Thêm một timer giữ tiến trình sống lúc import (dùng `setTimeout` dài): ca này phải FAIL ETIMEDOUT ở 120 giây.

Không chạy `db:migrate`, `dev:server`, `test:e2e`; không đọc giá trị `.env`.

## Acceptance Criteria
- 10 lượt `npm test` liên tiếp: 0 ETIMEDOUT ở BA-TC-001.
- 3 đợt 4 `npm test` cùng lúc: 0 ETIMEDOUT ở BA-TC-001. `AUTH-BE-02-TC-004` có thể vẫn lỗi ở mức tải này;
  ghi vào báo cáo, không tính là FAIL của task.
- Cả ba đột biến đều làm ca này thất bại.
- Báo cáo có bảng số đo trước và sau.
- Không cập nhật `docs/report/current-state.md`: thay đổi chỉ ở biên độ an toàn của test, không đổi hành vi runtime.

## Final Report Format
Theo [task report](README.md#final-report).

## Test Contract
N/A: task chỉ đổi giới hạn phát hiện treo của một test, không đổi hành vi miền, HTTP hay DB. Ý nghĩa của BA-TC-001
được giữ bằng ba đột biến ở Validation Commands. Số đo trước khi sửa ở Context là baseline tại `6b31a05`; file test
và `package.json` không đổi từ đó đến nền `16c2bd9`.

## Authorization
Chủ repo duyệt đề xuất ngày 2026-10-31 với câu trả lời nguyên văn: "Duyệt 120 giây". Nền thực hiện: `16c2bd9` của
`feat/admin-p0`, trên nhánh `fix/be-test-timeout-01`.

## Active teamwork summary

- ACCEPTED 2026-10-31 6c89410 — chủ repo đồng ý merge bản sửa ("Merge và gỡ") theo commit `6c89410` (`test(backend): raise BA-TC-001 child process limit to 120 seconds`). Đã đối chiếu trong worktree: diff file test 2 dòng thêm, 1 dòng xóa; `tests/backend-architecture.test.ts` 12/12, `task:check --validate`, `task:check`, `docs:check`, `git diff --check` đều exit 0. Lượt tải nặng và ba đột biến lấy từ báo cáo của phiên thực hiện, chưa chạy lại độc lập. Còn lại: `AUTH-BE-02-TC-004` vẫn lỗi 4/12 lượt ở 4 `npm test` cùng lúc. File task giữ `ACTIVE`, chờ lifecycle review.
- 2026-10-31: task `ACTIVE` sau khi được duyệt. Kết quả kiểm chứng được báo trong phiên thực hiện.
