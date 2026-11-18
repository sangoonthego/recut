---
task_id: AIK-GOV-CLOSE-01
task_type: INTEGRATION
owner: GOV
feature: Close the admin-managed AI provider key feature - update living SOT facts (current-state, database README, env example, CLAUDE adapter) and record the lifecycle decision for the AIK task set
status: ACTIVE
allowed_paths:
  - tasks/AIK-GOV-CLOSE-01.md
  - tasks/AI-KEYS-PLAN-01.md
  - docs/report/current-state.md
  - database/README.md
  - .env.example
  - CLAUDE.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/migrations/**
  - database/schema/**
  - tests/**
  - scripts/**
  - .agents/**
  - .github/**
  - AGENTS.md
  - README.md
  - server/README.md
  - tasks/README.md
  - tasks/AIK-CONTRACT-01.md
  - tasks/AIK-CONTRACT-02.md
  - tasks/AIK-CONTRACT-03.md
  - tasks/AIK-DB-01.md
  - tasks/AIK-DB-APPLY-01.md
  - tasks/AIK-BE-01.md
  - tasks/AIK-BE-02.md
  - tasks/AIK-BE-03.md
  - docs/architecture/**
  - package.json
  - package-lock.json
  - .env
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-BE-02.md
  - tasks/AIK-BE-03.md
  - tasks/AIK-CONTRACT-03.md
  - tasks/AIK-DB-APPLY-01.md
  - docs/report/current-state.md
  - database/README.md
  - contracts/README.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/delivery-registry.json
---
# AIK-GOV-CLOSE-01 — Đóng tính năng key AI do admin quản lý

## Objective

Chín task triển khai của tính năng đã `ACCEPTED`, từ AIK-CONTRACT-01 đến AIK-DB-APPLY-01. Task này đưa các sự thật mới vào tài
liệu sống và chốt vòng đời của bộ task AIK:

1. `docs/report/current-state.md`: thêm tính năng key AI, sửa các câu đã sai về đích Neon và migration `0008`.
2. `database/README.md`: sửa câu snapshot mới nhất (đang ghi `0006_snapshot.json`, 24 bảng).
3. `.env.example`: thêm `RECUT_CREDENTIAL_KEY` (chỉ chỗ trống và hướng dẫn, không giá trị).
4. `CLAUDE.md`: sửa số bảng, số migration và danh sách module theo layout đích.
5. `AI-KEYS-PLAN-01.md`: ghi đóng tính năng và quyết định vòng đời.

Không đổi code, contract, schema hay test.

## Context

- Nguồn: [AI-KEYS-PLAN-01](AI-KEYS-PLAN-01.md) mục "Document retention" và báo cáo cuối của từng task, mục `CURRENT-STATE UPDATED`.
- **Vòng đời task (quyết định của task này):** giữ cả 10 file task AIK ở `status: ACTIVE` kèm dòng `ACCEPTED`, **không** đổi sang
  `DONE` và **không** xóa. Lý do:
  - `scripts/check-docs.mjs` chỉ chấp nhận `DONE` cho các ID trong `reviewedDoneTasks` hoặc có reviewed closure hash; thêm ID cần một
    lifecycle review riêng và sửa tooling (`tasks/README.md` mục "Retention and lifecycle cleanup policy").
  - `AIK-CONTRACT-02` đang `FROZEN` và là nguồn của thiết kế DB logic, không được gỡ.
  - Gỡ (retire) task chỉ hợp lệ sau khi quy tắc riêng đã vào SOT; task này mới làm bước đó.
  Gỡ hoặc ghi nhận `DONE` cho bộ AIK là việc của một lifecycle review riêng nếu người dùng muốn (đề xuất `AIK-LIFECYCLE-REVIEW-01`).
- **`server/README.md` không sửa:** file đang đúng giới hạn khoảng 800 token mà `docs-layout.test.mjs` kiểm, và là hướng dẫn cấu trúc
  chung chứ không ghi tính năng; sự thật về module `ai-credentials` vào `current-state.md`. `README.md` gốc đã cập nhật ở AIK-DB-APPLY-01.
- **Start gate:**
  - `tasks/AIK-DB-APPLY-01.md` có dòng `ACCEPTED 2026-11-18 b0e1d7d`.
  - `git status --short` rỗng.
  - Người dùng nói rõ "bắt đầu AIK-GOV-CLOSE-01".

## Audit Before Change

Đã kiểm khi viết task (2026-11-18, HEAD `5f4b067`); agent phải kiểm lại.

| # | Sự thật | Nguồn |
|---|---|---|
| G1 | `current-state.md` dòng 98 gọi đích của `.env` là "user-created child branch" có 6 migration + 1 migration và 23 bảng. AIK-DB-APPLY-01 đã xác minh có thẩm quyền (`neon.branch_id = br-sweet-boat-b3p9u3p9`) rằng đích là **shared-dev**, có 9 migration, 27 bảng | `docs/report/current-state.md:98`, `tasks/AIK-DB-APPLY-01.md` |
| G2 | `current-state.md` dòng 105 ghi "physical migration `0008` not yet created, owned by `AIK-DB-01`" và "`0006_product_media` … not applied to shared-dev"; cả hai đã sai (`0008` có từ `084ce80`; shared-dev đã có `0007`, `0008`) | `current-state.md:100–107` |
| G3 | Các dòng lịch sử nói về "isolated Neon child branch" (dòng 22, 24, 83, 117) là bằng chứng của task khác. Task này **không** viết lại chúng; chỉ thêm một câu nêu rõ chúng chưa được đối chiếu với kết quả G1 | `current-state.md` |
| G4 | `current-state.md` chưa có dòng nào về tính năng key AI | grep `AIK`, `ai-credentials` |
| G5 | `database/README.md` dòng 25–26: "The latest `0006_snapshot.json` is the generated baseline for the approved 24-table model"; snapshot mới nhất là `0008_snapshot.json` (27 bảng) | `database/README.md`, `database/migrations/meta/` |
| G6 | `.env.example` chưa có `RECUT_CREDENTIAL_KEY`, cũng chưa có `XKIRO_API_KEY`, `GROQ_API_KEY` (resolver dùng làm key dự phòng) | `.env.example` |
| G7 | `CLAUDE.md` ghi "Drizzle schema (23 tables) and six accepted … migrations" và "Only `modules/foundation/` and `modules/control-script/` follow the target … layout". Thực tế 27 bảng, 9 migration; module có đủ `domain/`, `application/`, `adapters/`: `admin`, `ai-credentials`, `control-script`, `foundation`, `generation-context`, `product-media` | `CLAUDE.md:56,59`, `ls server/src/modules` |
| G8 | Owner: `docs/**`, `README.md` là DOCS; `database/**` là BE; `.env.example` là TOOLING; `CLAUDE.md`, `tasks/**` là GOV. Vì vậy task là `INTEGRATION` với `cross_layer_mutation: true` | `docs/architecture/app-architecture.md:108–148` |
| G9 | Lỗi nền: `docs:check` 23 lỗi (24 dòng) ở FE-LANDING-LANGUAGE-01, GROQ-DEMO-01, TOOL-UI-INSPECT-01, `src/features/landing-language/README.md`; `test:governance` 34 fail ở `docs-layout.test.mjs`; test đăng ký Fastify trong `api-contracts.test.mjs` có thể timeout 15 s lần đầu khi `tsx` khởi động lạnh | AIK-CONTRACT-03, AIK-DB-APPLY-01 |

Việc agent phải làm trước khi sửa:

1. Ghi dirty baseline (`git status --short` rỗng) và SHA-256 của 6 file trong `allowed_paths`.
2. Kiểm lại G1–G9. Đọc mục `CURRENT-STATE UPDATED` trong báo cáo cuối và các dòng `ACCEPTED` của từng task AIK để lấy commit và số liệu.
3. Chạy baseline Validation Commands, ghi exit code.

## Scope

### 1. `docs/report/current-state.md` (sửa tại chỗ, đây là snapshot chứ không phải changelog)

- **Verified implemented capabilities:** thêm một gạch đầu dòng ngắn cho tính năng key AI, liên kết tới `tasks/AI-KEYS-PLAN-01.md`.
  Nội dung phải đúng các sự thật sau và không thêm gì chưa được xác minh:
  - Module `server/src/modules/ai-credentials/`: key mã hóa AES-256-GCM bằng khoá chính `RECUT_CREDENTIAL_KEY`, lịch sử đổi key
    append-only, bảng sức khỏe provider.
  - Mỗi job AI lấy key khi bắt đầu: DB trước, rồi `.env`; không có key thì job fail `AI_PROVIDER_NOT_CONFIGURED` (retryable),
    không rơi về `fake`. Không đặt `RECUT_CREDENTIAL_KEY` thì hành vi y như trước và không chạm bảng AIK.
  - Bốn route admin `/api/v1/admin/ai-providers…` (`delivered` từ AIK-CONTRACT-03); không response nào trả key đầy đủ.
  - Bằng chứng: commit của từng task (`f0910dc`, `797e3a5`, `544327a`, `b370141`); test chạy trên Testcontainers và upstream giả.
  - Giới hạn: chưa gọi nhà cung cấp thật; endpoint `/models` của xkiro chưa xác minh (TODO VERIFY T1); chưa có giao diện admin.
- **Infrastructure readiness, đoạn Neon:**
  - Thay câu ở dòng 98 bằng sự thật G1: đích của `.env` là shared-dev (`br-sweet-boat-b3p9u3p9`, endpoint `ep-noisy-snow-b36io6e9`),
    xác minh có thẩm quyền ngày 2026-11-18; 9 migration; 27 bảng; `0007` và `0008` được áp ngoài quy trình ngày 2026-11-16, không
    rollback vì chỉ cộng thêm; ba bảng AIK rỗng.
  - Thêm một câu (G3): các bản ghi lịch sử trong file này gọi đích là "isolated Neon child branch" chưa được đối chiếu với kết quả trên.
  - Sửa đoạn dòng 100–107 cho đúng G2: `0007` và `0008` đã có trên shared-dev; migration `0008` do AIK-DB-01 tạo (`084ce80`). Giữ
    nguyên các câu khác về snapshot repair và thiết kế DB logic.
- **Next work:** thêm một mục ngắn: chủ repo gửi thông báo nhóm về shared-dev (nếu chưa gửi); xác minh `/models` của xkiro cần ủy
  quyền gọi thật; giao diện admin (`AIK-FE-01`) đang hoãn; lifecycle review cho bộ task AIK là tùy chọn.
- Không sửa dòng nào khác. Không đánh dấu PASS cho gate chưa chạy.

### 2. `database/README.md`

- Chỉ sửa câu ở dòng 25–26: snapshot mới nhất là `0008_snapshot.json`, nền cho mô hình 27 bảng. Giữ nguyên ý "future generation
  does not recreate those tables". Không sửa phần khác.

### 3. `.env.example`

Thêm một khối chú thích, **không có giá trị**, đặt sau khối provider AI hiện có:

```text
# Optional AI provider keys used by Qwen (xkiro) and Groq selections; server-side only.
# XKIRO_API_KEY=
# GROQ_API_KEY=
# Optional admin-managed AI provider keys stored encrypted in the database.
# Unset: the key store is off and keys come only from the *_API_KEY lines (unchanged behavior).
# Set: 32 random bytes in standard base64, e.g. node -e "console.log(require('crypto').randomBytes(32).toString('base64'))".
# Losing it means re-entering every stored key; never commit or share a real value.
# RECUT_CREDENTIAL_KEY=
```

Không sửa dòng nào khác của file.

### 4. `CLAUDE.md`

- Dòng mô tả `database/`: 27 bảng và chín migration đã nhận.
- Dòng mô tả `server/`: liệt kê đúng các module có layout đích theo G7 (kiểm lại bằng `ls` trước khi ghi); giữ nguyên phần về legacy.
- Không sửa phần nào khác.

### 5. `tasks/AI-KEYS-PLAN-01.md`

- Dòng 7 của bảng Delivery plan (`AIK-GOV-CLOSE-01`): thêm liên kết và trạng thái.
- Thêm mục nhật ký đóng tính năng: danh sách 9 task và commit `ACCEPTED`; quyết định vòng đời (giữ `ACTIVE`, không `DONE`, không xóa, lý
  do ở Context); các việc còn mở (thông báo nhóm, TODO VERIFY T1, `AIK-FE-01` hoãn, lifecycle review tùy chọn).
- Plan giữ `status: ACTIVE`.

## Test Contract

Task tài liệu và quản trị, không đổi hành vi: không có test sản phẩm mới. Bằng chứng là đọc lại và các cổng kiểm tra.

| Case-ID | Kiểm tra | Bằng chứng |
|---|---|---|
| AIK-G01 | `current-state.md` có gạch đầu dòng tính năng key AI, đúng các ý ở Scope 1, có liên kết hoạt động; không khẳng định gọi thật hay giao diện | Đọc lại, `docs:check` |
| AIK-G02 | `current-state.md` không còn câu nói đích `.env` là branch con 23 bảng, không còn "`0008` not yet created" hay "not applied to shared-dev" cho `0006_product_media`/`0007`; có câu G3 | `grep` |
| AIK-G03 | `database/README.md` ghi `0008_snapshot.json` và 27 bảng; không đổi gì khác | `git diff` |
| AIK-G04 | `.env.example` có đúng khối Scope 3, chỉ chú thích, không giá trị; các dòng cũ giữ nguyên | `git diff`, `grep -E "^RECUT_CREDENTIAL_KEY="` trả rỗng |
| AIK-G05 | `CLAUDE.md` ghi 27 bảng, chín migration, danh sách module khớp `ls`; không đổi gì khác | `git diff` |
| AIK-G06 | Plan có mục đóng tính năng với 9 commit `ACCEPTED` khớp dòng `ACCEPTED` trong từng file task | Đối chiếu |
| AIK-G07 | Không file task AIK nào bị đổi, xóa hay chuyển `DONE` | `git status`, `git diff --name-only` |
| AIK-G08 | `docs:check` và `test:governance` không có lỗi mới so với G9 | Exit code, danh sách lỗi |

## Out of Scope

- Sửa code, contract, schema, migration, test, script, `server/README.md`, `README.md`, `AGENTS.md`, `tasks/README.md`.
- Đổi trạng thái, sửa hay xóa các file task AIK khác; thêm ID vào `reviewedDoneTasks`.
- Viết lại các bản ghi lịch sử về branch con trong `current-state.md`.
- Truy cập Neon dưới bất kỳ hình thức nào; gửi thông báo nhóm.

## Allowed Paths

Theo frontmatter. Mỗi file chỉ sửa đúng chỗ ở mục Scope tương ứng.

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. `.env` không đọc, không sửa.

## Implementation Requirements

1. Làm Audit Before Change, ghi kết quả vào Active teamwork summary.
2. Sửa theo thứ tự Scope 1 → 5; sau mỗi file chạy `npm run docs:check`.
3. Chạy toàn bộ Validation Commands và đối chiếu AIK-G01–G08.
4. Giữ `status: ACTIVE`, dừng chờ người dùng chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu:
- sự thật cần ghi không có bằng chứng trong báo cáo, dòng `ACCEPTED` hay repo (không được tự suy ra số liệu);
- `docs:check` hay `test:governance` có lỗi mới mà chỉ sửa được bằng cách đổi file ngoài `allowed_paths`;
- cần đổi trạng thái hay xóa task AIK khác;
- chưa có lệnh "bắt đầu AIK-GOV-CLOSE-01".

Không bao giờ: đọc hay in `.env`; ghi giá trị khoá thật vào `.env.example`; `git stash`; tạo `.recut-data/` hay worktree lồng; stage,
commit, push, đổi nhánh; đổi `status` sang `DONE` hay tự ghi `ACCEPTED`.

## Validation Commands

```bash
npm run docs:check
npm run test:governance
npm run task:check -- --task AIK-GOV-CLOSE-01 --validate
npm run task:check -- --task AIK-GOV-CLOSE-01
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật; lỗi nền G9 liệt kê riêng và chứng minh không tăng. Nếu
test đăng ký Fastify timeout lần đầu, chạy lại riêng `node --test tests/governance/api-contracts.test.mjs` và ghi cả hai kết quả.

## Acceptance Criteria

- `current-state.md`, `database/README.md`, `.env.example`, `CLAUDE.md` ghi đúng sự thật đã xác minh, không bí mật, không khẳng định quá
  bằng chứng.
- Plan có mục đóng tính năng và quyết định vòng đời; 9 file task AIK khác không đổi.
- AIK-G01–G08 đạt; không lỗi mới ở `docs:check`, `test:governance`.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm diff ngắn từng file và bảng AIK-G01–G08. `CURRENT-STATE UPDATED`: `YES`.

## Active teamwork summary

- ACCEPTED 2026-11-18 3c93c50 (người dùng duyệt trong chat: "Chấp nhận, commit"). Kiểm lại: đúng 6 file; 16 commit trích dẫn đều
  tồn tại; `.env.example` không có dòng gán giá trị; danh sách module khớp `ls`; `docs:check` chỉ 23 lỗi nền; `test:governance` 34 fail
  ở `docs-layout.test.mjs` cộng một lần timeout 15 s ở `api-contracts.test.mjs` (chạy lại pass trong 4,4 s). Ghi chú: mã case AIK-D01–D04
  của AIK-CONTRACT-03 trùng tiền tố với AIK-D01–D10 của AIK-CONTRACT-02 (lỗi đặt tên khi viết task, không sửa ở đây).
- 2026-11-18: viết task theo dòng 7 của AI-KEYS-PLAN-01 sau khi AIK-DB-APPLY-01 `ACCEPTED` (b0e1d7d); `READY`, chưa chạy. Audit G1–G9
  làm khi viết task. Quyết định: giữ cả bộ task AIK ở `ACTIVE` (checker từ chối `DONE` chưa qua lifecycle review), không sửa
  `server/README.md` (đang đúng giới hạn khoảng 800 token), loại task `INTEGRATION`/`GOV` vì `database/README.md` thuộc BE và `.env.example`
  thuộc TOOLING.
- 2026-11-18 (Start gate & Audit Before Change, nhánh `feat/change_apikey_AI`, `HEAD 9b8e0f9`):
  - Start gate đạt: `tasks/AIK-DB-APPLY-01.md` có `- ACCEPTED 2026-11-18 b0e1d7d`; `git status --short` rỗng; người dùng lệnh
    `bắt đầu AIK-GOV-CLOSE-01`. Đổi frontmatter `status: READY` → `ACTIVE`.
  - SHA-256 trên đĩa của 6 file trong `allowed_paths` trước khi sửa:
    - `tasks/AIK-GOV-CLOSE-01.md`: `d606288479dd1e975be43904de37f30be0c3475ba151846d14f1c3917e8d7fb4`
    - `tasks/AI-KEYS-PLAN-01.md`: `000551cff4e8b408be07bbb7b8d66c8ae7d8337dd33211e7398fc78c32f68889`
    - `docs/report/current-state.md`: `508fa600453b02a6ff24d3faa848e4775b808836673ffda208d182eda4c48050`
    - `database/README.md`: `006486a7c14d26d9c2aa374252c4da0fbdf3f88bb059b352c64352d457b08bbd`
    - `.env.example`: `6e5194b34269c8f8dc9d8af58ecf7a1bbb14da595318cc43f823a6aeb46df767`
    - `CLAUDE.md`: `fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7` (`i/lf w/lf`)
  - Kiểm lại G1–G9 trên repo:
    - G1–G4 (`docs/report/current-state.md`): dòng 98 gọi đích `.env` là "user-created child branch" với 6+1 migration và 23 bảng; dòng 104–105 ghi `0006_product_media` chưa áp lên `shared-dev` và "`0008` not yet created"; các dòng lịch sử 22, 24, 83, 117 vẫn gọi đích là "isolated/separate Neon child branch" (giữ nguyên, chỉ thêm câu G3); chưa có mục về tính năng key AI (`AIK`/`ai-credentials`).
    - G5 (`database/README.md`, `database/migrations/meta/`): dòng 25–26 vẫn ghi `0006_snapshot.json` và 24 bảng; trên đĩa có 9 migration SQL (`0000`–`0008`), `_journal.json` có 9 entry, snapshot mới nhất là `0008_snapshot.json` với `Object.keys(s.tables).length = 27`.
    - G6 (`.env.example`): chưa có `XKIRO_API_KEY`, `GROQ_API_KEY`, `RECUT_CREDENTIAL_KEY`.
    - G7 (`CLAUDE.md`, `server/src/modules`): `CLAUDE.md:56,59` ghi 23 bảng, 6 migration và chỉ `foundation`/`control-script` theo layout đích; thực tế 27 bảng, 9 migration, và 6 module có đủ `domain/`, `application/`, `adapters/` là `admin`, `ai-credentials`, `control-script`, `foundation`, `generation-context`, `product-media` (`auth` có `domain/ infrastructure`; `creative-angle`, `creative-setup`, `experiment`, `job`, `product`, `product-profile` phẳng).
    - G8 (`docs/architecture/app-architecture.md:108-148`): khớp ownership (`docs/**` DOCS, `database/**` BE, `.env.example` TOOLING, `CLAUDE.md`/`tasks/**` GOV).
    - Ghi nhận đối chiếu số lượng task AIK trong repo (`git log` + `tasks/AI*`): tổng 10 file (`AI-KEYS-PLAN-01.md` tại `47ea446`, 8 task từ `AIK-CONTRACT-01` đến `AIK-DB-APPLY-01` gồm 7 dòng `ACCEPTED` + 1 `FROZEN` commit `03e2dd3` của `AIK-CONTRACT-02`, và `AIK-GOV-CLOSE-01.md` tại `9b8e0f9`).
  - Baseline Validation Commands (sau khi đổi `status: ACTIVE` trên `AIK-GOV-CLOSE-01.md`):
    - `npm.cmd run docs:check`: exit `1` (`24` dòng output gồm header `Documentation FAIL:` + `23` lỗi nền G9 ở `src/features/landing-language/README.md`, `tasks/FE-LANDING-LANGUAGE-01.md`, `tasks/GROQ-DEMO-01.md`, `tasks/TOOL-UI-INSPECT-01.md`).
    - `npm.cmd run test:governance`: exit `1` (`411` tests: `377` pass, `34` fail — tất cả `34/34` fail nằm trong `tests/governance/docs-layout.test.mjs`, không timeout).
    - `npm.cmd run task:check -- --task AIK-GOV-CLOSE-01 --validate`: exit `0`.
    - `npm.cmd run task:check -- --task AIK-GOV-CLOSE-01`: exit `0` (`1` changed path: `tasks/AIK-GOV-CLOSE-01.md`).
    - `git diff --check`: exit `0`.
- 2026-11-18 (Triển khai Scope 1 → 5 và đối chiếu AIK-G01–G08):
  - Thực hiện tuần tự Scope 1 → 5, chạy `npm.cmd run docs:check` sau mỗi file (đều thoát `1` với đúng `23` lỗi / `24` dòng nền G9, không phát sinh lỗi mới):
    1. `docs/report/current-state.md`: thêm gạch đầu dòng tính năng key AI vào `## Verified implemented capabilities` (liên kết `../../tasks/AI-KEYS-PLAN-01.md`, không khẳng định gọi thật hay giao diện admin); thay dòng 98 bằng sự thật G1 (`shared-dev` `br-sweet-boat-b3p9u3p9`, `ep-noisy-snow-b36io6e9`, 9 migration, 27 bảng, `0007`/`0008` áp ngoài quy trình ngày 2026-11-16, không rollback, 3 bảng AIK rỗng) kèm câu G3 về các bản ghi lịch sử "isolated/separate Neon child branch"; cập nhật đoạn dòng 100–107 đúng G2 (`0007_product_media` và `0008_ai_provider_keys` đã có trên `shared-dev`, `0008` do `AIK-DB-01` `084ce80` tạo); thêm mục `8.` ở `## Next work` (thông báo nhóm `shared-dev`, TODO VERIFY T1 `/models` của xkiro, `AIK-FE-01` hoãn, lifecycle review tùy chọn). Không sửa dòng nào khác.
    2. `database/README.md`: chỉ sửa dòng 25–26 sang `0008_snapshot.json` và mô hình 27 bảng, giữ nguyên phần còn lại.
    3. `.env.example`: chỉ chèn đúng khối chú thích ở Scope 3 (`XKIRO_API_KEY`, `GROQ_API_KEY`, `RECUT_CREDENTIAL_KEY`) sau khối provider AI hiện có, không giá trị.
    4. `CLAUDE.md`: chỉ sửa dòng 56 (6 module `admin`, `ai-credentials`, `control-script`, `foundation`, `generation-context`, `product-media` có `domain/ application/ adapters/`, giữ nguyên phần legacy) và dòng 59 (`27 tables`, `nine accepted, immutable SQL migrations`).
    5. `tasks/AI-KEYS-PLAN-01.md`: cập nhật dòng 7 bảng Delivery plan sang `ACTIVE` và thêm `### Nhật ký đóng tính năng` vào `## Active teamwork summary` (liệt kê đầy đủ commit và trạng thái thực tế của 8 task từ `AIK-CONTRACT-01` đến `AIK-DB-APPLY-01` — gồm 7 `ACCEPTED` và `AIK-CONTRACT-02` `FROZEN` tại `03e2dd3` — cùng `AIK-GOV-CLOSE-01`, quyết định vòng đời giữ `ACTIVE`/`FROZEN`, các việc còn mở); giữ `status: ACTIVE`.
  - Đối chiếu AIK-G01–G08: tất cả `PASS` (chi tiết báo cáo cuối). Không sửa file nào ngoài 6 `allowed_paths`; 8 file `tasks/AIK-*.md` trong `protected_paths` giữ nguyên hoàn toàn (`AIK-CONTRACT-02` `FROZEN`, 7 file khác `ACTIVE` kèm dòng `ACCEPTED`); chưa đổi `status` của `AIK-GOV-CLOSE-01.md` khỏi `ACTIVE`. Chạy lại đầy đủ Validation Commands sau lần sửa cuối này.
