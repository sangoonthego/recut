---
task_id: ADMIN-INT-01
task_type: INTEGRATION
owner: GOV
feature: Admin P0 end-to-end integration with its own harness - owned database, two identities, fake AI provider
status: READY
allowed_paths:
  - tasks/ADMIN-INT-01.md
  - tests/e2e/admin.config.ts
  - tests/e2e/admin-harness/**
protected_paths:
  - contracts/**
  - database/**
  - scripts/**
  - docs/**
  - src/**
  - server/**
  - ai/**
  - tests/*.test.ts
  - tests/database/**
  - tests/frontend/**
  - tests/governance/**
  - tests/e2e/*.spec.ts
  - tests/e2e/baseline-server.ts
  - tests/e2e/baseline-teardown.ts
  - tests/e2e/baseline.config.ts
  - tests/e2e/product-flow.ts
  - tests/e2e/workflow-visual-qa.ts
  - playwright.config.ts
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/ADMIN-PLAN-01.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - .agents/skills/testing/SKILL.md
referenced_contracts:
  - contracts/openapi/public.json
---
# ADMIN-INT-01 — Kiểm thử tích hợp end-to-end admin và harness riêng

## Objective

Xác nhận luồng admin chạy xuyên FE → BE → DB bằng **harness E2E riêng của admin**: dựng DB do test sở hữu, backend với hai danh tính khác nhau (admin và marketer), provider fake và frontend đã build. Kịch bản: đăng nhập admin fixture, xem Tổng quan, khóa và đổi role một user fixture, thấy audit tương ứng; user thường bị chặn cả ở UI và API.

Đây là task kiểm thử tích hợp (`tests/e2e/**` thuộc FE nên task là INTEGRATION, `cross_layer_mutation: true`); chỉ viết test và test support, **không sửa code sản phẩm**.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (đã duyệt). Task này là một lát nhỏ của kế hoạch chia task; không thêm ý định sản phẩm mới.
- Phụ thuộc: [ADMIN-BE-05](ADMIN-BE-05.md), [ADMIN-BE-06](ADMIN-BE-06.md), [ADMIN-BE-09](ADMIN-BE-09.md), [ADMIN-BE-10](ADMIN-BE-10.md), [ADMIN-FE-02](ADMIN-FE-02.md) (E01 cần trang Tổng quan), [ADMIN-FE-04](ADMIN-FE-04.md), [ADMIN-FE-05](ADMIN-FE-05.md).
- Start gate: Chỉ bắt đầu khi (1) mọi task phụ thuộc đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (task CONTRACT: `FROZEN` đúng revision và digest ghi trong báo cáo cuối; task BE/FE: báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`; không đánh dấu `DONE` giả để qua phụ thuộc), (2) người dùng nói rõ "bắt đầu ADMIN-INT-01". Trạng thái `READY` nghĩa là đã chuẩn bị, không tự cấp lệnh chạy. Mỗi lúc chỉ một task ghi vào cùng một tập file. Task này nằm trong vùng HARD_STOP auth/security theo [AGENTS](../AGENTS.md): ngoài điều kiện bắt đầu chung, người dùng phải xác nhận rõ đã duyệt phần phân quyền trước khi chạy.
- Mọi endpoint, bảng, mã lỗi là PROPOSED cho tới khi task contract/DB liên quan hoàn tất.

## Audit Before Change

1. Ghi dirty baseline và hash nội dung các path đang thay đổi; giữ nguyên thay đổi không liên quan (hiện có `CLAUDE.md`).
2. Đọc [QA strategy](../docs/quality/qa-strategy.md) và xác nhận lại các sự thật dưới đây (đã đối chiếu khi viết task; ghi lại nếu khác):
   - `playwright.config.ts` khởi động `npm run dev:server` (nạp `.env`, có thể ghi vào `DATABASE_URL` đang nạp) và `vite preview` với `RECUT_DEV_TOKEN`, `reuseExistingServer: false`; `npm run test:e2e` = `npm run build && playwright test`.
   - Chế độ `AUTH_MODE=dev` (`server/src/infrastructure/config/runtime.ts`) ánh xạ **một** token tới **một** `ownerId` cố định, nên không thể có hai danh tính nếu chỉ thay `DATABASE_URL`.
   - Chế độ `AUTH_MODE=supabase` xác minh JWT qua JWKS; `startBackend(env, { allowInsecureHttpForTesting })` (`server/src/app/bootstrap/start-backend.ts`) cho phép issuer/JWKS `http` cục bộ khi test. Đây là đường dự kiến cho hai danh tính (TODO VERIFY: tests/auth hiện có đã dựng JWKS giả như thế nào để mirror cách đó).
   - Frontend gắn token qua auth port (`src/api/client.ts`, `src/infrastructure/auth/supabase-auth.ts`); 401 đi về `/auth`. TODO VERIFY: dạng session mà FE cần để vào `/app`.
   - Cấu hình mặc định có `testDir: ./tests/e2e` nên mọi `*.spec.ts` ở đó chạy dưới runner mặc định (dev token, một user); spec admin vì thế **không** đặt ở đó.
3. Xác nhận ownership: chỉ sửa test và test support trong `tests/e2e/admin.config.ts` và `tests/e2e/admin-harness/**`.

## Scope

### Harness (test support, thuộc task này)

1. **DB do test sở hữu.** Testcontainers PostgreSQL 18 + pgvector (như `tests/database/*`), áp migration `0000`–`0006` bằng đúng đường migration của repo. Harness **không** đọc `.env`, không dùng `DATABASE_URL` đang nạp trong môi trường; nó tự sinh URL từ container và từ chối chạy (fail fast, trước khi mở bất kỳ kết nối nào) nếu URL thực dùng không trỏ vào container đó.
2. **Hai (ba) danh tính thật.** Backend khởi động bằng `startBackend` (không dùng `npm run dev:server`) với `AUTH_MODE=supabase`, một máy chủ JWKS cục bộ do harness phục vụ trên cổng riêng và các JWT ký bằng khóa test: `admin`, `marketer` (đích của khóa/đổi role) và `marketerBlocked` (kiểm tra bị chặn). Không dùng dev token một-user.
3. **Provider fake.** Đặt `RECUT_AI_PROVIDER=fake` tường minh trong env của harness; không có khóa thật, không gọi mạng ngoài; harness khẳng định cấu hình provider trước khi chạy.
4. **Cấu hình môi trường.** Env được dựng tường minh (không kế thừa `.env`), cổng riêng cho backend, JWKS và frontend (không dùng 3001/5173; `strictPort`, `reuseExistingServer: false`), và build frontend đã có trước khi chạy test (xem Validation Commands: `npm run build` đứng trước Playwright).
5. **Gắn danh tính vào trình duyệt.** Ưu tiên chèn `Authorization` bằng `context.route('**/api/**')` theo danh tính của từng test; nếu FE yêu cầu session đúng định dạng của nó để vào `/app`, dựng session đó trong `storageState`. Nếu không thể mà không sửa code sản phẩm → HARD_STOP.
6. **Seed hợp lệ.** Provision từng danh tính bằng cách gọi `GET /api/v1/me`; cấp admin đầu tiên bằng CLI `grant-first-admin` ([ADMIN-BE-06](ADMIN-BE-06.md)) trên DB của harness; dữ liệu project/job/AI run tạo qua API công khai với provider fake. Nếu API công khai không dựng đủ, được import helper seed có sẵn trong `tests/database` (chỉ đọc) và phải ghi lý do trong báo cáo. Không sửa DB bằng tay.
7. **Teardown.** Dừng frontend, backend, JWKS và container; xử lý `SIGINT`/`SIGTERM` theo cách `baseline-server.ts` làm trên Windows; kiểm tra các cổng được giải phóng và không còn tiến trình mồ côi.
8. **Cách ly khỏi runner mặc định.** Cấu hình riêng `tests/e2e/admin.config.ts` (mẫu `baseline.config.ts`) với `testDir: ./tests/e2e/admin-harness` và `testMatch: /.*\.e2e\.ts/`; spec đặt đuôi `.e2e.ts`. Không sửa `playwright.config.ts` hoặc `package.json`; việc thêm script npm thuộc TOOLING và ngoài task này. Chạy `npm run test:e2e` mặc định không được gom spec admin.

### Kịch bản

- (E01) admin xem Tổng quan có số liệu khớp fixture; (E02) admin khóa rồi mở khóa user, thấy dòng audit, user đang bị khóa gọi API nhận 401; (E03) admin đổi role user lên admin và hạ lại, tự hạ quyền bị chặn, còn đúng một admin hoạt động khi thử tự hạ; (E04) `marketer` mở `/app/admin` bị chuyển hướng và gọi API trực tiếp nhận 403.
- Chạy ở viewport desktop và 375px cho E01 và E02.

## Test Contract

Case-ID E01–E04 lấy từ phần Test Contract của [ADMIN-PLAN-01](ADMIN-PLAN-01.md); E05–E06 là case harness định nghĩa trong task này.

| Case-ID | Kiểm tra | Test |
|---|---|---|
| ADM-E01 | Admin vào `/app/admin` và thấy số liệu Tổng quan khớp dữ liệu fixture | `tests/e2e/admin-harness/admin-flow.e2e.ts` |
| ADM-E02 | Khóa/mở khóa user có audit; user bị khóa không gọi được API | `tests/e2e/admin-harness/admin-flow.e2e.ts` |
| ADM-E03 | Đổi role lên/xuống admin; tự hạ quyền bị chặn; luôn còn admin hoạt động | `tests/e2e/admin-harness/admin-flow.e2e.ts` |
| ADM-E04 | `marketer` bị chặn ở UI (chuyển hướng) và ở API (403) | `tests/e2e/admin-harness/admin-flow.e2e.ts` |
| ADM-E05 | Harness từ chối chạy khi URL DB không phải DB do container của harness tạo (kể cả khi môi trường nạp `DATABASE_URL`/`.env`), và khẳng định provider là `fake` | `tests/e2e/admin-harness/admin-harness.e2e.ts` |
| ADM-E06 | Hai danh tính thật: cùng `GET /api/v1/me` trả `admin` cho admin và `marketer` cho marketer; token không hợp lệ nhận 401; không dùng dev token một-user | `tests/e2e/admin-harness/admin-harness.e2e.ts` |

## Out of Scope

Sửa code sản phẩm (FE/BE/contract/DB), chạy trên DB shared-dev, thêm script npm hoặc sửa `playwright.config.ts`/`package.json` (TOOLING), cập nhật `docs/report/current-state.md` (đang có marker xung đột; chuyển cho ADMIN-GOV-CLOSE-01 theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate)).

## Allowed Paths

Theo frontmatter (đường dẫn chính dự kiến, không phải danh sách dự đoán đầy đủ). Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` kèm lý do trước khi sửa, theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng.

## Implementation Requirements

1. Chỉ chạy với DB do harness tạo trên Testcontainers; không dùng URL Neon đang nạp, không đọc `.env`.
2. Viết ADM-E05/E06 trước và thấy RED đúng lý do; rồi E01–E04.
3. Lỗi tích hợp phát hiện được ghi lại và chuyển thành task owner tương ứng, không sửa chéo trong task này.

## Stop Conditions

HARD_STOP nếu: URL DB thực dùng không phải DB do harness tạo; cần sửa code sản phẩm, `playwright.config.ts` hoặc `package.json` (kể cả để có hai danh tính hay gắn session vào FE); cần dependency mới; cần provider thật hoặc tốn phí; hoặc chưa có lệnh "bắt đầu" của người dùng.

## Validation Commands

```bash
npm run build
npx --no-install playwright test --config tests/e2e/admin.config.ts
npx --no-install playwright test --list
npm run typecheck
npm run lint
npm run boundaries:check
npm run docs:check
npm run task:check -- --task ADMIN-INT-01 --validate
npm run task:check -- --task ADMIN-INT-01
git diff --check
```

`npm run build` chạy **trước** Playwright (frontend preview phục vụ bản build). Lệnh `--list` mặc định phải **không** liệt kê test admin. Báo cáo exit code thực tế của từng lệnh; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi. Lỗi nền có từ trước được liệt kê riêng.

## Acceptance Criteria

- E01–E06 GREEN trên backend + DB do harness sở hữu, hai danh tính thật, provider fake.
- Runner mặc định (`npm run test:e2e`) không đổi hành vi và không gom spec admin; `playwright.config.ts` và `package.json` không đổi.
- Teardown sạch: không còn tiến trình, container hay cổng treo sau khi chạy.
- Mọi lỗi tích hợp phát hiện được liệt kê kèm task owner đề xuất.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report).

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê các sự kiện cần ghi vào snapshot (hành vi, bảng, contract, số kiểm kê đã đổi), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate); `docs/**` được bảo vệ trong task này.

## Active teamwork summary

- 2026-10-27: task được chuẩn bị từ ADMIN-PLAN-01 đã duyệt; `READY`, chưa chạy. Chưa sửa code, contract hay schema.
- 2026-10-27, sửa theo review kế hoạch chia task: giao rõ harness riêng (DB do test sở hữu, hai danh tính thật qua JWKS cục bộ, provider fake, env tường minh, seed, teardown, cổng riêng) thay vì chỉ kiểm tra `DATABASE_URL`; spec đổi sang đuôi `.e2e.ts` ở `tests/e2e/admin-harness/` để runner mặc định không gom; `npm run build` đứng trước Playwright; thêm phụ thuộc ADMIN-FE-02; thêm ADM-E05–E06; bảo vệ `src/**`, `server/**`, `ai/**`.
