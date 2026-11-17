---
task_id: AIK-DB-APPLY-01
task_type: INTEGRATION
owner: SHARED
feature: Read-only verification of the Neon database that already received migrations 0007 and 0008 by mistake (authoritative branch identity, ledger, full catalog against the 0008 snapshot) and documentation of the verified state
status: READY
allowed_paths:
  - tasks/AIK-DB-APPLY-01.md
  - database/README.md
  - README.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/schema/**
  - database/migrations/**
  - tests/**
  - scripts/**
  - docs/**
  - .agents/**
  - .github/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - compose.yaml
  - drizzle.config.ts
  - tsconfig*.json
  - .gitignore
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-DB-01.md
  - tasks/ADMIN-DB-APPLY-01.md
  - database/README.md
  - server/src/shared/database/config.ts
  - scripts/db/inspect.ts
  - docs/report/current-state.md
referenced_contracts:
  - database/migrations/meta/0008_snapshot.json
  - database/migrations/meta/_journal.json
---
# AIK-DB-APPLY-01 — Xác minh chỉ đọc DB Neon đã có `0007`/`0008`

## Objective

Ngày 2026-11-16, `0007_product_media` và `0008_ai_provider_keys` bị áp nhầm lên DB Neon mà `.env` đang trỏ tới (sự cố ghi ở
[AIK-DB-01](AIK-DB-01.md)). Vì vậy task này **không áp migration nào**. Nó chỉ làm ba việc:

1. **Xác định có thẩm quyền** DB đó là branch nào: `shared-dev` dùng chung, hay một branch con riêng của chủ repo.
2. **Xác minh chỉ đọc** trạng thái DB: sổ cái 9 migration, toàn bộ cấu trúc so với `0008_snapshot.json`, trigger, số dòng.
3. **Ghi nhận:** cập nhật `database/README.md` và `README.md` theo sự thật đã xác minh. Nếu là `shared-dev`, soạn sẵn thông báo
   gửi nhóm (chủ repo tự gửi).

Không có thao tác ghi nào lên Neon trong task này.

## Context

- **Mâu thuẫn cần giải quyết trước tiên.** Hai nguồn trong repo nói khác nhau về endpoint `ep-noisy-snow-b36io6e9`:
  - [ADMIN-DB-APPLY-01](ADMIN-DB-APPLY-01.md) (2026-10-31) ghi endpoint này thuộc project `tiny-pond-22967474`, branch
    **`shared-dev`** (`br-sweet-boat-b3p9u3p9`), "do chính Neon báo qua kết nối trực tiếp".
  - `docs/report/current-state.md` (dòng 98, 117) gọi DB mà `.env` đang chọn là **branch con do người dùng tạo**.
  - Sự cố AIK-DB-01 ghi đích là `ep-noisy-snow-b36io6e9-pooler…/neondb`.

  Nếu endpoint thuộc `shared-dev`, thì `0007` và `0008` đã có trên DB dùng chung của cả nhóm từ 2026-11-16 mà **chưa báo nhóm**.
  Agent không được suy ra câu trả lời từ tên host, tên DB hay tài liệu; phải lấy từ Neon (Audit, bước 4).
- Trạng thái đã biết sau sự cố (kiểm chỉ đọc ngày 2026-11-16): 9 dòng `drizzle.__drizzle_migrations`; `0007` và `0008` cùng
  `xmin` 35841 (cùng một transaction); 27 bảng; ba bảng AIK 0 dòng; 2 `products` có sẵn, `product_media` 0 dòng. Hash `0006` trên
  Neon (`339c36d6…`) là bản CRLF của file; bản LF ở local là `b96902f0…`; migrator chấp nhận cả hai.
- Backend hiện tại (sau AIK-BE-02) **không chạm** bảng AIK khi không đặt `RECUT_CREDENTIAL_KEY` (E1), nên DB có hay không có `0008`
  đều không làm hỏng runtime hiện tại; chỉ `db:inspect` và `db:migrate` của code cũ bị ảnh hưởng (bảng tổ hợp ở Scope C).
- Quy tắc bộ nhớ của chủ repo: lệnh DB phải mang `DATABASE_URL` trên cùng dòng kèm bước chặn host. Ở task này **cấm hẳn**
  `db:migrate`; mọi kết nối Neon chỉ đọc và phải chặn host theo endpoint đã xác minh (Scope A).
- **Start gate:**
  - `tasks/AIK-CONTRACT-03.md` có dòng `ACCEPTED 2026-11-18 b370141` (backend và contract AIK đã xong).
  - `git status --short` rỗng; không có thay đổi chưa commit dưới `database/migrations/**`.
  - Người dùng nói rõ "bắt đầu AIK-DB-APPLY-01". Lệnh này chỉ cấp quyền **đọc**; không có quyền ghi nào trong task.

## Audit Before Change

Trước mọi thao tác, ghi vào Active teamwork summary (bằng chứng vận hành lưu ở thư mục tạm của hệ điều hành, ngoài repo):

1. Dirty baseline (`git status --short` phải rỗng) và SHA-256 của `database/README.md`, `README.md`.
2. SHA-256 của chín file `database/migrations/0000…0008*.sql`, tính cho **cả** bản LF và bản CRLF của từng file (hash Drizzle là
   SHA-256 nội dung file). Ghi `when` của từng entry trong `meta/_journal.json`.
3. Đọc `scripts/db/inspect.ts` và `server/src/shared/database/config.ts`: xác nhận `db:inspect` chỉ đọc và chỉ in mô tả DB đã
   làm sạch (`describeDatabase`), không in thông tin đăng nhập.
4. **Danh tính đích, có thẩm quyền:**
   - Chạy truy vấn chỉ đọc (Scope A) lấy `current_setting(name, true)` cho `neon.project_id`, `neon.branch_id`,
     `neon.endpoint_id`, `neon.tenant_id`, `neon.timeline_id` (TODO VERIFY: setting nào thật sự có trên compute Neon; ghi kết quả,
     `NULL` thì ghi `NULL`). Ghi thêm endpoint id lấy từ host (phần `ep-…` trước `-pooler`), tên database, phiên bản PostgreSQL.
   - Nếu truy vấn trả được `branch_id` dạng `br-…`: đó là bằng chứng có thẩm quyền.
   - Nếu không: **dừng và hỏi chủ repo** xác nhận trên Neon Console (project → Branches → mở từng branch → tab Computes) xem
     endpoint `ep-noisy-snow-b36io6e9` thuộc branch nào (tên và id `br-…`). Không đoán, không cài `neonctl`, không gọi API Neon.
   - Kết luận là một trong: `shared-dev` (`br-sweet-boat-b3p9u3p9`), branch con (ghi id), hoặc `UNKNOWN` (HARD_STOP).
5. `npm run db:check` (kiểm journal, không đụng DB).

## Scope

### A. Cách kết nối chỉ đọc

- **Cấm** `db:migrate`, `db:reset:local`, `db:test`, `dev:server`, `test:e2e`, `drizzle-kit push` và mọi SQL ghi.
- Không đọc, in, sao chép hay sửa `.env`. Kết nối dùng chính `DATABASE_URL` trong `.env` bằng cờ
  `node --env-file-if-exists=.env` (giống `db:inspect`), để giá trị chỉ nằm trong môi trường tiến trình.
- Script truy vấn đặt trong thư mục tạm của hệ điều hành (ngoài repo), chạy từ thư mục gốc repo:
  `node --env-file-if-exists=.env --import tsx <đường dẫn tạm>/aik-neon-readonly.mts`. Script phải:
  1. **Chặn host:** đọc `new URL(process.env.DATABASE_URL).hostname`, thoát ngay (exit ≠ 0, không kết nối) nếu host không kết thúc
     bằng `.neon.tech` hoặc không bắt đầu bằng `ep-noisy-snow-b36io6e9`.
  2. Mở **một** kết nối với `options: '-c default_transaction_read_only=on'`, chạy mọi truy vấn trong `BEGIN READ ONLY … ROLLBACK`.
  3. Chỉ in các trường trong danh sách cho phép (id Neon, tên đối tượng, số đếm, hash, kết quả so sánh). Không in URL, user, mật
     khẩu, email hay dữ liệu dòng.
- `db:inspect` chạy như hiện có (`npm run db:inspect`); trường `database` trong đầu ra phải khớp endpoint ở Audit bước 4.

### B. Xác minh (chỉ đọc)

1. **Sổ cái:** `drizzle.__drizzle_migrations` có đúng 9 dòng theo thứ tự `created_at`; mỗi `hash` bằng SHA-256 bản LF **hoặc**
   CRLF của đúng file migration cùng vị trí; `created_at` khớp `when` trong `_journal.json`. Ghi `xmin` của dòng 8 và 9.
2. **Cấu trúc đầy đủ so với `meta/0008_snapshot.json`** (snapshot này mô tả toàn bộ schema sau `0008`): đúng 27 bảng nghiệp vụ
   trong schema `public`, không thừa không thiếu; với từng bảng: tên cột, kiểu, `NOT NULL`, default có hay không, khóa chính, khóa
   ngoại (bảng đích, cột, `ON DELETE`), tên các CHECK, unique, index. Báo mọi điểm lệch theo tên đối tượng.
3. **Trigger và function:** `ai_provider_credential_events` có function `ai_provider_credential_events_reject_mutation` và hai
   trigger đang bật (`BEFORE UPDATE OR DELETE` mức dòng, `BEFORE TRUNCATE` mức câu lệnh); hai trigger của `admin_audit_log` vẫn còn
   và đang bật. Chỉ đọc định nghĩa (`pg_trigger`, `pg_get_triggerdef`); **không** thử ghi.
4. **Số dòng:** đếm từng bảng nghiệp vụ (chỉ số). Ba bảng AIK dự kiến 0 dòng; khác 0 thì báo, không sửa.
5. **Phiên khác:** số phiên đang hoạt động khác phiên của task và số khóa advisory đang giữ (chỉ số, không in câu lệnh hay user).
6. `npm run db:inspect` exit 0 với 27 bảng, `database` khớp endpoint đã xác minh.

### C. Ghi nhận (chỉ sau khi B đạt)

Nội dung tùy kết luận ở Audit bước 4.

**Nếu là `shared-dev`:**
- `database/README.md`, đoạn "Neon shared development database": ghi `0007` và `0008` đã có trên shared-dev từ 2026-11-16 do sự
  cố (áp ngoài quy trình, không rollback vì thay đổi chỉ cộng thêm), xác minh chỉ đọc ngày thực hiện: 27 bảng, 9 migration, ba
  bảng AIK rỗng, trigger đang bật. Đoạn "After pulling code that contains migration 0008" ý 2 (đang nói "do not migrate until
  AIK-DB-APPLY-01 … expected to report a mismatch") phải sửa thành: shared-dev đã có `0008`, không cần migrate, `db:inspect` kỳ vọng
  27 bảng; vẫn không chạy `db:migrate` khi trỏ Neon.
- Soạn sẵn thông báo gửi nhóm (agent **không** tự gửi), gồm: thời điểm và nội dung đã áp (`0007` thêm `product_media` và cột giá,
  `0008` thêm ba bảng key AI), dữ liệu hiện có không đổi, và bảng ảnh hưởng:

  | Code của thành viên | `db:migrate` lên shared-dev | `db:inspect` | Chạy app |
  |---|---|---|---|
  | Chưa có `0007`/`0008` | Bị từ chối trước khi chạy SQL (`Migration history is ahead…`) — an toàn, hãy pull | Báo lệch bảng — hãy pull | Bình thường (bảng mới chỉ cộng thêm) |
  | Có `0008` | Không làm gì | Đạt, 27 bảng | Bình thường; kho key AI tắt khi chưa đặt `RECUT_CREDENTIAL_KEY` |

  Agent phải kiểm lại từng ô bằng đọc mã (`scripts/db/migrate.ts`, `scripts/db/inspect.ts`) và ghi ô nào đã kiểm, ô nào chỉ suy luận.

**Nếu là branch con:**
- `database/README.md`: giữ nguyên câu về shared-dev (vẫn ở 7 migration, chưa có `0007`/`0008`); thêm một câu ngắn rằng branch con
  của chủ repo đã có `0008` (ngày, xác minh). Ý 2 của đoạn "After pulling…" đổi tham chiếu: áp lên shared-dev cần một task riêng có
  xác nhận ghi (gợi ý tên `AIK-DB-APPLY-02`), không phải AIK-DB-APPLY-01.
- Không soạn thông báo nhóm.

**Cả hai trường hợp**, `README.md` gốc chỉ sửa dòng mô tả `database/` (đang ghi "24-table … seven reviewed migrations") thành 27
bảng và chín migration. Không sửa phần nào khác của hai file.

## Test Contract

Task xác minh hạ tầng, không đổi hành vi sản phẩm: không có test sản phẩm mới. Bằng chứng là kết quả truy vấn chỉ đọc ghi trong báo cáo.

| Case-ID | Kiểm tra | Bằng chứng |
|---|---|---|
| AIK-N01 | Danh tính đích có thẩm quyền: project, branch (tên và `br-…`), endpoint, database; không suy từ tên | Setting Neon hoặc xác nhận của chủ repo trên Console, ghi rõ nguồn |
| AIK-N02 | Nguồn migration: 9 file và journal khớp HEAD, không thay đổi chưa commit; hash LF và CRLF của từng file đã ghi | `git status`, SHA-256 |
| AIK-N03 | Sổ cái: 9 dòng, đúng thứ tự, hash khớp bản LF hoặc CRLF của đúng file, `created_at` khớp journal | Truy vấn chỉ đọc |
| AIK-N04 | Cấu trúc khớp `0008_snapshot.json` cho cả 27 bảng; không bảng thừa | So danh mục với snapshot, liệt kê điểm lệch (kỳ vọng 0) |
| AIK-N05 | Function và hai trigger của bảng events, hai trigger của `admin_audit_log` tồn tại và đang bật; không thử ghi | `pg_trigger`, `pg_get_triggerdef` |
| AIK-N06 | Số dòng từng bảng ghi lại; ba bảng AIK rỗng; không có thao tác ghi nào trong suốt task | Truy vấn đếm; phiên `read_only` |
| AIK-N07 | `db:inspect` exit 0, 27 bảng, `database` khớp N01 | Exit code, đầu ra đã làm sạch |
| AIK-N08 | Tài liệu: `database/README.md` và `README.md` khớp kết luận N01 và số liệu N03–N06; không còn câu nói shared-dev "chưa có `0008`" nếu N01 là shared-dev; không bí mật | Đọc lại, `docs:check` |
| AIK-N09 | Không lộ bí mật: không URL, user, mật khẩu, email trong báo cáo, log hay file; `.env` không đổi | Kiểm tra thủ công, `git status` |

## Out of Scope

- Mọi thao tác ghi lên Neon, kể cả áp `0007`/`0008` lên shared-dev nếu N01 cho thấy đích là branch con (cần task riêng
  `AIK-DB-APPLY-02` với xác nhận ghi, theo mẫu ADMIN-DB-APPLY-01).
- Rollback, xóa bảng, sửa sổ cái, `drizzle-kit push`, sửa migration hay snapshot.
- SQL trên branch production; cài `neonctl`; gọi API Neon.
- Chạy backend, E2E hay test có ghi trên Neon; seed dữ liệu.
- Sửa `docs/report/current-state.md` và `CLAUDE.md` (để `AIK-GOV-CLOSE-01`).

## Allowed Paths

Theo frontmatter: file task, `database/README.md`, `README.md` (chỉ những chỗ ở Scope C). Script truy vấn và nhật ký đặt trong
thư mục tạm của hệ điều hành ngoài repo; không tạo `.recut-data/`, bản sao nguồn hay repo lồng.

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Mọi mã, migration, snapshot, script, test, `docs/**`, cấu hình và `.env*` giữ nguyên byte.

## Implementation Requirements

1. Làm Audit Before Change. Nếu danh tính không lấy được từ setting Neon, dừng và hỏi chủ repo (Audit bước 4); chờ câu trả lời.
2. Chạy xác minh Scope B; ghi kết quả từng case vào Active teamwork summary.
3. Mọi case B đạt → làm Scope C theo đúng nhánh kết luận. Có điểm lệch → dừng, báo, không sửa tài liệu.
4. Chạy Validation Commands. Giữ `status: ACTIVE`, dừng chờ người dùng chấp nhận kèm commit.

## Stop Conditions

HARD_STOP nếu:
- danh tính đích không xác định được, hoặc host không phải `ep-noisy-snow-b36io6e9…neon.tech` (có thể `.env` đã đổi đích);
- sổ cái khác 9 dòng, lệch thứ tự, hoặc hash không khớp bản LF lẫn CRLF;
- cấu trúc lệch snapshot `0008`, có bảng thừa, hoặc trigger thiếu hay bị tắt;
- ba bảng AIK có dữ liệu, hoặc có khóa advisory đang giữ;
- cần bất kỳ thao tác ghi nào, cần sửa mã, migration hay script, cần chạm production, cần cài công cụ;
- chưa có lệnh "bắt đầu AIK-DB-APPLY-01".

Không bao giờ: đọc hay in `.env`; `git stash`; tạo `.recut-data/` hay worktree lồng; stage, commit, push, đổi nhánh; đổi `status`
sang `DONE` hay tự ghi `ACCEPTED`; tự gửi thông báo cho nhóm.

## Validation Commands

```bash
npm run db:check
npm run db:inspect
npm run docs:check
npm run test:governance
npm run task:check -- --task AIK-DB-APPLY-01 --validate
npm run task:check -- --task AIK-DB-APPLY-01
git diff --check
```

Trên PowerShell dùng `npm.cmd` cho `task:check -- --task …`. Báo exit code thật. Lỗi nền: `docs:check` 23 lỗi ở FE-LANDING-LANGUAGE-01,
GROQ-DEMO-01, TOOL-UI-INSPECT-01, `src/features/landing-language/README.md`; `test:governance` 34 fail ở `docs-layout.test.mjs`. Phải
chứng minh không tăng.

## Acceptance Criteria

- Danh tính đích được xác định có thẩm quyền, nêu rõ nguồn; trả lời dứt khoát câu hỏi "đích là shared-dev hay branch con".
- Sổ cái, cấu trúc 27 bảng, trigger và số dòng khớp kỳ vọng; không có thao tác ghi nào lên Neon.
- `db:inspect` đạt với 27 bảng đúng đích.
- `database/README.md` và `README.md` ghi đúng sự thật đã xác minh, không bí mật; nếu là shared-dev thì có bản thông báo nhóm soạn sẵn.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm bảng: nguồn danh tính, project, branch, endpoint, database, sổ cái (9 dòng,
hash, `xmin` dòng 8–9), kết quả so snapshot, trigger, số dòng, phiên khác, bí mật, phạm vi. Kết thúc bằng các cờ:
`AIK_DB_APPLY_01_STATUS` (`VERIFIED` / `BLOCKED`), `NEON_ENDPOINT_BRANCH` (`SHARED_DEV` / `CHILD:<br-id>` / `UNKNOWN`),
`NEON_TARGET_HAS_0008`, `NEON_WRITES_PERFORMED` (phải `NO`), `SHARED_DEV_NEEDS_APPLY` (`YES` / `NO` / `UNKNOWN`),
`TEAM_NOTICE_REQUIRED` (`YES` / `NO`).

`CURRENT-STATE UPDATED`: `NO`, chuyển cho `AIK-GOV-CLOSE-01`, kèm sự kiện cần ghi (đích nào có `0008`, ngày xác minh, số liệu).

## Active teamwork summary

- 2026-11-18: viết task theo dòng 6 của AI-KEYS-PLAN-01 sau khi AIK-CONTRACT-03 `ACCEPTED` (b370141); `READY`, chưa chạy, chưa chạm
  Neon. Khi viết phát hiện mâu thuẫn: ADMIN-DB-APPLY-01 ghi endpoint `ep-noisy-snow-b36io6e9` thuộc `shared-dev`
  (`br-sweet-boat-b3p9u3p9`), còn `current-state.md` gọi đích của `.env` là branch con. Vì vậy xác định danh tính có thẩm quyền là
  bước đầu tiên, và phần tài liệu, thông báo nhóm tách theo hai kết luận.
