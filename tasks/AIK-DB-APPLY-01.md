---
task_id: AIK-DB-APPLY-01
task_type: INTEGRATION
owner: SHARED
feature: Read-only verification of the Neon database that already received migrations 0007 and 0008 by mistake (authoritative branch identity, ledger, full catalog against the 0008 snapshot) and documentation of the verified state
status: ACTIVE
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

- ACCEPTED 2026-11-18 b0e1d7d (người dùng duyệt trong chat: "Chấp nhận, commit"). Kiểm lại độc lập bằng kết nối chỉ đọc riêng
  (chặn host, `transaction_read_only = on`): `neon.branch_id = br-sweet-boat-b3p9u3p9` (shared-dev), 9 dòng sổ cái khớp hash,
  27 bảng, ba bảng AIK rỗng, hai trigger events bật; `db:inspect` 27 bảng. Bản thông báo nhóm do phiên chính soạn trong chat (agent
  không đưa nội dung); chủ repo tự gửi. NEON_ENDPOINT_BRANCH=SHARED_DEV, NEON_WRITES_PERFORMED=NO, SHARED_DEV_NEEDS_APPLY=NO,
  TEAM_NOTICE_REQUIRED=YES.
- 2026-11-18: viết task theo dòng 6 của AI-KEYS-PLAN-01 sau khi AIK-CONTRACT-03 `ACCEPTED` (b370141); `READY`, chưa chạy, chưa chạm
  Neon. Khi viết phát hiện mâu thuẫn: ADMIN-DB-APPLY-01 ghi endpoint `ep-noisy-snow-b36io6e9` thuộc `shared-dev`
  (`br-sweet-boat-b3p9u3p9`), còn `current-state.md` gọi đích của `.env` là branch con. Vì vậy xác định danh tính có thẩm quyền là
  bước đầu tiên, và phần tài liệu, thông báo nhóm tách theo hai kết luận.
- 2026-11-18 (Audit Before Change bước 1–3 và 5, HEAD `36af1d2fa0f2fbecb7bd15f5d8e6f6b075e3c2ea`, nhánh `feat/change_apikey_AI`):
  - Start gate đạt: `tasks/AIK-CONTRACT-03.md` có dòng `ACCEPTED 2026-11-18 b370141`; `git status --short` rỗng (`database/migrations/**` không đổi); người dùng ra lệnh `bắt đầu AIK-DB-APPLY-01` (CHỈ cấp quyền ĐỌC Neon). Chuyển frontmatter `status: READY` → `ACTIVE`.
  - SHA-256 trên đĩa trước khi sửa:
    - `tasks/AIK-DB-APPLY-01.md`: `42c8a750aeab439643d1fba3b0f6ea63863811739a69d7e7b6727fc1f62f5c36`
    - `database/README.md`: `a3755c3002ebb2cea32ce83f3f737264dfe91fd085b4207b219ee8d20405ad12`
    - `README.md`: `9edf3dae48ad7a296219e59d2aeb81c444b9ecb3cc380f617ea504b1ae97ff17`
  - Chín file migration (`database/migrations/0000…0008*.sql`, `meta/_journal.json` khớp thứ tự và `db:check` exit `0`):
    - `0` `0000_001_foundation.sql` (`when: 1790568255000`): LF `2223c7b1693de09389dfa5e72e064c7abb04643e99e453260668164817a76d1f` | CRLF `4ea94d648c501842f4f3c1846b9344ad880870af2b378f23ceb6e5b288b49e8f`
    - `1` `0001_002_product.sql` (`when: 1790568255001`): LF `6bdbc6bab33a1aca992c8ea9721b0f0a9f989b3f233c95c6797c4ec41b8bcba9` | CRLF `66245c34a460dddde8d61bf748b720767e11b627834a124c2208d5c7b808804e`
    - `2` `0002_003_creative.sql` (`when: 1790568255002`): LF `8f457ced182539e510083c2740bb07982bc19f758d3e0921a461e44ef0d218d8` | CRLF `be7ba22b5bd0cb09befbd9fb2bf7f1517d2941ba5535627af288d9f6a14f3cc2`
    - `3` `0003_004_pattern_reasoning.sql` (`when: 1790568255003`): LF `cf4b7bb981512b3b26ee4799ddcc73d03a5b1b3f447b15dec73be02ef1c10e21` | CRLF `474872724d3cd75c1ba973ec6b2953518e96dbf87f5b2b4e1fedb5fb78f1ff8f`
    - `4` `0004_005_controlled_variant.sql` (`when: 1790568255004`): LF `da733da7d75dc62b61b5431b467fa5527cbcc688ea83c2726278f8a6205dab9e` | CRLF `c9cc53715e00c010e707f7421c9fe091bb45d2ec7fd1834a8423d19bfcf151b6`
    - `5` `0005_006_export.sql` (`when: 1790568255005`): LF `3666623b19a3cd158671a3b7a3990cdb5de442b5433683aec4812601124dd6f5` | CRLF `3f300d4ad6d8c4aa63d231417dbdf4348819377c8d248ca4e452b1dde1189bbe`
    - `6` `0006_007_admin_audit_log.sql` (`when: 1793171569046`): LF `339c36d677ff7f0f4ed92bec3e034b24b0a13c7a7034413ca65c14be17732815` | CRLF `b96902f0205c7ba9e89aaefdfcd6367b5cc576b0f1ff5e1df7d6015f847a0514`
    - `7` `0007_product_media.sql` (`when: 1794236780018`): LF `a8d3f2d2126a0f2005384a5d98c63e3a4d552cf17c70aa68f90f093b2130ea99` | CRLF `fa87e09d077d8c3255ba9cfa34fde2f51125986be8d6e24cac5f6a3d125bcfd7`
    - `8` `0008_ai_provider_keys.sql` (`when: 1794828476704`): LF `6fe829f4785dfee1fabc893d770d6995c650cd664c8bee297876d7a34b4a8e5e` | CRLF `759d5167cfc29e81f533c879d7d6655e8c0209d8fa255210c51f8217ec5c5ca1`
  - Đọc `scripts/db/inspect.ts` và `server/src/shared/database/config.ts` → `server/src/infrastructure/database/config.ts`: xác nhận `db:inspect` chỉ chạy các câu `SELECT` (`version()`, `pg_extension`, `information_schema.tables`) và in `describeDatabase(config.connectionString)` (`protocol//hostname:port/pathname`), không in user, mật khẩu hay URL đầy đủ.
  - `npm.cmd run db:check`: exit `0` (`Everything's fine`).
- 2026-11-18 (Audit bước 4 & Scope B, script chỉ đọc ngoài repo `%LOCALAPPDATA%\..\Local\Temp\recut-aik-db-apply-01\aik-neon-readonly.mts`, `options: '-c default_transaction_read_only=on'`, `BEGIN READ ONLY … ROLLBACK`):
  - `--identity` (exit `0`): `hostname=ep-noisy-snow-b36io6e9-pooler.c-4.ap-southeast-1.aws.neon.tech`, `endpointFromHost=ep-noisy-snow-b36io6e9`, `dbFromPath=neondb`, `neon.project_id=tiny-pond-22967474`, `neon.branch_id=br-sweet-boat-b3p9u3p9`, `neon.endpoint_id=ep-noisy-snow-b36io6e9`, `neon.tenant_id=d42738a75ea04654f34d5ab8cc0c71a8`, `neon.timeline_id=c3ceed9228c8f354283439116b8759d4`, `database_name=neondb`, `pg_version=PostgreSQL 18.7 (a21afb5) on aarch64-unknown-linux-gnu, compiled by gcc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0, 64-bit`, `pgvector=0.8.6`, `transaction_read_only=on`. **Kết luận danh tính**: endpoint `ep-noisy-snow-b36io6e9` thuộc branch **`shared-dev`** (`br-sweet-boat-b3p9u3p9`) của project `tiny-pond-22967474` (chọn Scope C nhánh `shared-dev`).
  - `--verify` (exit `0`):
    - Sổ cái `drizzle.__drizzle_migrations` 9 dòng (`id` 1..9): `0000`–`0005` khớp hash CRLF, `created_at` (`1790559879547`..`1790560317485`) giữ nguyên từ lần `NEON-DB-01` (`xmin=6147`); `0006_007_admin_audit_log` khớp hash LF (`created_at=1793171569046`, khớp journal, `xmin=27651`); `0007_product_media` khớp hash CRLF (`created_at=1794236780018`, khớp journal, `xmin=35841`); `0008_ai_provider_keys` khớp hash LF (`created_at=1794828476704`, khớp journal, `xmin=35841` — cùng transaction với `0007`).
    - Đối chiếu 27 bảng với `database/migrations/meta/0008_snapshot.json`: `schemaDiffs: []` — khớp 27 bảng, 313 cột, 27 PK, 56 FK (`RESTRICT`), 10 UNIQUE, 72 CHECK, 22 index btree tường minh (gồm partial unique index `product_media_one_hero_per_product_idx` `WHERE ((role)::text = 'hero'::text)`). Hai FK dài >63 bytes bị PostgreSQL cắt tên tại `NAMEDATALEN=64` vẫn khớp bảng đích `intervention_candidates`, cột `["intervention_candidate_id"] -> ["id"]`, `ON DELETE restrict`: `evidence_items_intervention_candidate_id_intervention_candidate` và `experiments_intervention_candidate_id_intervention_candidates_i`; 4 cột `numeric(5,4)`/`numeric(8,6)` khớp sau chuẩn hóa khoảng trắng `format_type`.
    - Function & Trigger: `ai_provider_credential_events_reject_mutation` và `admin_audit_log_reject_mutation` đều có `RAISE EXCEPTION`; 4 trigger `*_no_truncate` / `*_no_update_delete` đều bật (`tgenabled='O'`); `ai_provider_credentials` và `ai_provider_health` có `0` trigger.
    - Đếm dòng: `admin_audit_log=0`, `ai_provider_credentials=0`, `ai_provider_credential_events=0`, `ai_provider_health=0`, `users=1`, `projects=2`, `products=2`, `product_sources=2`, `product_profile_versions=2`, `creative_setup_versions=2`, `jobs=2`, `ai_runs=2`, 15 bảng còn lại `0`.
    - Phiên & khóa: `other_total=0`, `other_active=0`, `advisory_locks=0`.
  - `npm.cmd run db:inspect`: exit `0`, `businessTableCount: 27`, `vector: "0.8.6"`, `database: "postgresql://ep-noisy-snow-b36io6e9-pooler.c-4.ap-southeast-1.aws.neon.tech:5432/neondb"`.
- 2026-11-18 (Scope C — `shared-dev`):
  - Sửa `database/README.md` (`## Neon shared development database` và mục 2 của `### After pulling code that contains migration 0008`) và `README.md` (dòng `database/`: `27-table`, `nine reviewed migrations`).
  - Kiểm chứng bảng ảnh hưởng cho thông báo nhóm (chưa gửi):
    - Branch chưa có `0007`/`0008` → `db:migrate`: **đã kiểm mã** (`server/src/shared/database/migrate.ts:25-26` ném `Migration history is ahead of or inconsistent with this checkout.`).
    - Branch chưa có `0007`/`0008` → `db:inspect`: **đã kiểm mã** (`scripts/db/inspect.ts:21-24` ném `Public table inventory mismatch...`).
    - Branch chưa có `0007`/`0008` → Chạy app: **suy luận** (từ DDL cộng thêm của `0007_product_media.sql` thêm cột nullable/index/constraint và `0008_ai_provider_keys.sql` tạo 3 bảng mới chỉ FK tới `users`; chưa boot thử trên checkout cũ).
    - Branch đã có `0008` → `db:migrate`: **đã kiểm mã** (`server/src/shared/database/migrate.ts:33-65` thoát sớm `{ appliedTags: [] }` nếu SQL không đổi; quy ước vẫn cấm chạy `db:migrate` lên Neon).
    - Branch đã có `0008` → `db:inspect`: **đã kiểm mã + chạy thật** (exit `0`, 27 bảng).
    - Branch đã có `0008` → Chạy app: **đã kiểm mã** (`server/src/app/bootstrap/start-backend.ts:53-96` + `server/src/app/composition/backend.ts:114-171` + `master-key.ts:6-18` + `fastify-app.ts:72`: khi `RECUT_CREDENTIAL_KEY` chưa đặt/rỗng, `loadCredentialMasterKey` trả `undefined` và `composeBackend` đi nhánh tĩnh không chạm bảng AIK; chỉ ném `CredentialConfigError` nếu đặt key sai base64 hoặc khác 32 bytes).
