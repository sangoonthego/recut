---
task_id: ADMIN-DB-APPLY-01
task_type: INTEGRATION
owner: SHARED
feature: Apply admin_audit_log migration 0006 to the Neon shared-dev database (external mutation, after Admin P0)
status: READY
allowed_paths:
  - tasks/ADMIN-DB-APPLY-01.md
  - database/README.md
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
  - tasks/ADMIN-PLAN-01.md
  - tasks/ADMIN-DB-01.md
  - database/README.md
  - server/src/shared/database/config.ts
  - server/src/shared/database/migrate.ts
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - database/schema/recut-db-v1.sql
  - database/schema/recut-db-v1.dbml
---

# ADMIN-DB-APPLY-01 — Áp migration 0006 lên Neon shared-dev

## Objective

Đưa đúng migration `0006` (bảng `admin_audit_log` và hai trigger chỉ-thêm-dòng, do [ADMIN-DB-01](ADMIN-DB-01.md) tạo và kiểm chứng trên Testcontainers) lên
DB dùng chung Neon `shared-dev`, rồi xác minh độc lập bằng truy vấn chỉ đọc. Dừng sau khi áp: không seed dữ liệu, không cấp admin đầu tiên, không chạy backend.

## Context

- Nguồn ngữ nghĩa duy nhất: [ADMIN-PLAN-01](ADMIN-PLAN-01.md) (DB-01, DB-02 và Case-ID bổ sung ADM-N01–N09). Task này không thêm ý định sản phẩm, không đổi schema.
- Vì sao có task riêng: [database guide](../database/README.md#neon-shared-development-database) cấm chạy `db:migrate` bừa lên target shared. Công cụ migrate đọc bất kỳ `DATABASE_URL` nào đang nạp,
  không tự kiểm tra danh tính branch Neon và không khóa các runner chạy đồng thời. Việc migrate cần task riêng được duyệt, xác minh đích trực tiếp, preflight và rà soát phục hồi.
- Đích đã ghi nhận ở lần bootstrap trước (NEON-DB-01): project `tiny-pond-22967474`, branch `shared-dev` (`br-sweet-boat-b3p9u3p9`), database `neondb`, PostgreSQL 18.6, pgvector 0.8.6,
  sáu migration `0000`–`0005`, 23 bảng, 275 cột, 23 PK, 52 FK RESTRICT, 9 unique, 46 check, 18 index tường minh (50 tính cả index khóa). Đây là số liệu cơ sở để so sánh, phải được xác minh lại ở preflight, không mặc định còn đúng.
  Branch production `br-plain-sea-b3v2uva4` chỉ được xem metadata chỉ đọc, không SQL, không ghi.
- Cổng phụ thuộc: chỉ bắt đầu khi (1) [ADMIN-DB-01](ADMIN-DB-01.md) và [ADMIN-INT-01](ADMIN-INT-01.md) đã đạt [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate) (báo cáo đạt toàn bộ tiêu chí và có dòng `ACCEPTED`), tức toàn bộ phần admin đã xong,
  (2) migration `0006` đã nằm trong một commit (không còn thay đổi chưa commit dưới `database/migrations/**`), (3) người dùng nói rõ "bắt đầu ADMIN-DB-APPLY-01". Lệnh bắt đầu chỉ cấp quyền **preflight chỉ đọc**; quyền ghi cần xác nhận riêng (Implementation Requirements, bước 3).
- Ảnh hưởng tới người khác: thay đổi chỉ cộng thêm (bảng, function, trigger, một dòng sổ cái), nên mã cũ vẫn chạy. Nhưng sau khi áp, `npm run db:inspect` của nhánh chưa có DB-01 (đòi đúng 23 bảng) sẽ báo lệch trên shared-dev,
  và mọi người dùng chung Neon thấy bảng mới cùng lúc. Chủ repo cần báo đồng đội trước khi áp và xác nhận không có phiên migrate nào khác đang chạy.
- Mọi bảng, trigger, số liệu dưới đây là **PROPOSED** cho tới khi đối chiếu với snapshot `0006` thực tế của DB-01.

## Audit Before Change

Trước khi có bất kỳ thao tác ghi nào, ghi lại trong báo cáo preflight (lưu ngoài repo, xem Allowed Paths):

1. Dirty baseline và hash nội dung mọi path đang thay đổi (hiện có `CLAUDE.md`); giữ nguyên.
2. Đọc `database/migrations/0006_*.sql`, `meta/_journal.json` và snapshot `0006`; ghi sha256 của file SQL và so với giá trị trong báo cáo cuối của DB-01. Lệch thì HARD_STOP.
3. Đọc `server/src/shared/database/config.ts`, `migrate.ts` và `scripts/db/migrate.ts`: cách chọn `DATABASE_URL`, pool, và migrator của drizzle có bọc các migration chờ trong một transaction hay không. TODO VERIFY: không giả định tính nguyên tử, đọc mã rồi ghi kết luận.
4. Xác minh danh tính đích **có thẩm quyền**, không suy từ tên file, tên host hay tên database: project, branch, endpoint, database, role. Dùng công cụ Neon đã đăng nhập sẵn nếu có; TODO VERIFY: CLI `neonctl` không thấy trên PATH ở thời điểm soạn task (có thể ở vị trí khác), không cài mới.
   Nếu không lấy được URL trực tiếp (không qua pooler) mà không để lộ bí mật → HARD_STOP và báo; chủ repo tự đặt URL vào môi trường của tiến trình migrate, không dán vào chat.
5. Preflight chỉ đọc (transaction chỉ đọc): schema người dùng và bảng hiện có, đúng sáu dòng sổ cái drizzle khớp hash và thứ tự với repo, chưa có `admin_audit_log`, chưa có function hay trigger của `0006`, chưa có dòng sổ cái thứ bảy, số dòng từng bảng nghiệp vụ
   (để so sánh trước/sau), không có phiên migrate khác (`pg_stat_activity`, khóa advisory), phiên bản PostgreSQL và pgvector.
6. Kế hoạch phục hồi: ghi mốc thời gian UTC ngay trước khi áp; xác minh cửa sổ khôi phục của project Neon phủ mốc đó (đọc từ Neon, không đoán). Có tạo thêm nhánh sao lưu Neon hay không là quyết định của chủ repo trong câu xác nhận ghi (mặc định: không tạo tài nguyên Neon mới).
7. Chạy `npm run db:check` (kiểm tra journal, không đụng DB) trước khi áp.

## Scope

**A. Preflight (chỉ đọc)** theo Audit Before Change. Kết thúc bằng một bản tóm tắt dừng chờ người dùng: đích đã xác minh, sha256 của `0006`, số migration chờ (đúng một), kế hoạch phục hồi, hành động chính xác sắp thực hiện.

**B. Áp dụng (ghi bên ngoài, sau xác nhận riêng).** Đúng một lần, qua cơ chế `migrateDatabase` của repo (`npm run db:migrate` hoặc tương đương không đổi mã), với URL trực tiếp đã xác minh đặt **chỉ trong môi trường của tiến trình migrate** (không sửa `.env`, không ghi file bí mật,
không in giá trị). Xác minh lại đích ngay trước khi áp. Lỗi → kiểm tra trạng thái an toàn và báo; không thử lại mù, không sửa sổ cái bằng tay, không `push`/reset.

**C. Xác minh độc lập sau khi áp (chỉ đọc).** So sánh danh mục DB với snapshot `0006` thực tế và số liệu cơ sở (xem Test Contract). Hành vi chặn `UPDATE`/`DELETE`/`TRUNCATE` của trigger đã được chứng minh ở DB-01 trên Testcontainers (ADM-T63);
**không** thực thi ghi hoặc xóa trên shared-dev để thử lại (AGENTS cấm kiểm thử có ghi ở shared-dev), nên ở đây chỉ xác minh *định nghĩa* trigger bằng danh mục.

**D. Ghi nhận.** Cập nhật đoạn "Neon shared development database" trong `database/README.md` với kết quả đã xác minh (24 bảng, bảy migration, ngày, không bí mật). Không sửa phần khác của file.

## Test Contract

Task triển khai/xác minh hạ tầng, không đổi hành vi sản phẩm: không có test sản phẩm mới (N/A: bằng chứng là xác minh danh mục chỉ đọc, ghi trong báo cáo). Số liệu "sau khi áp" dưới đây dự kiến từ DDL trong ADMIN-PLAN-01 (+10 cột, +1 PK, +2 FK RESTRICT, +4 CHECK, +2 index tường minh)
và phải đối chiếu lại với snapshot `0006` thực tế; lệch thì dừng và báo, không tự giải thích.

| Case-ID | Kiểm tra | Bằng chứng |
|---|---|---|
| ADM-N01 | Đích đúng: project `tiny-pond-22967474`, branch `br-sweet-boat-b3p9u3p9`, database `neondb`, endpoint thuộc đúng branch đó; không suy từ tên | Metadata có thẩm quyền, chỉ ghi định danh, không bí mật |
| ADM-N02 | Preflight: sáu dòng sổ cái khớp hash/thứ tự; 23 bảng khớp số liệu cơ sở; chưa có `admin_audit_log`, function, trigger của `0006`; không phiên migrate khác | Truy vấn danh mục chỉ đọc |
| ADM-N03 | Nguồn migration: sha256 `0006` khớp báo cáo DB-01; migration cũ và snapshot cũ không đổi; không thay đổi chưa commit dưới `database/migrations/**` | Hash và `git status` |
| ADM-N04 | Áp dụng: đúng một migration chờ (`0006`), một lần, qua cơ chế repo với URL trực tiếp trong môi trường tiến trình; lỗi không bị thử lại mù | Nhật ký đã làm sạch |
| ADM-N05 | Bảng sau áp: 24 bảng; `admin_audit_log` khớp DDL đã duyệt về cột, kiểu, nullable, PK, hai FK RESTRICT, các CHECK và hai index | So danh mục với snapshot `0006` |
| ADM-N06 | Function ném lỗi và hai trigger tồn tại, đang bật: mức dòng `BEFORE UPDATE OR DELETE` và mức câu lệnh `BEFORE TRUNCATE`, cùng gọi một function; **không** thực thi ghi hay xóa trên shared-dev | `pg_trigger`, `pg_get_triggerdef` |
| ADM-N07 | Sổ cái: bảy dòng, sáu dòng đầu y nguyên hash/thứ tự/timestamp, dòng thứ bảy là `0006` với hash của repo | Truy vấn sổ cái chỉ đọc |
| ADM-N08 | Không tác dụng phụ: `admin_audit_log` 0 dòng; số dòng các bảng nghiệp vụ không đổi so với preflight; không GRANT cho PUBLIC; branch production, `.env` và sao lưu cục bộ không đổi; bí mật không bị in hay lưu | So sánh trước/sau; kiểm tra file và log |
| ADM-N09 | `npm run db:inspect` (chỉ đọc, nạp `.env` hiện có) exit 0 với kiểm kê 24 bảng | Exit code và đầu ra đã làm sạch |

## Out of Scope

Mọi SQL trên branch production; xóa, reset, `drizzle-kit push`, sao chép schema; sửa migration `0000`–`0006`, snapshot, journal hay `database/schema/**`; thu hồi quyền `UPDATE/DELETE/TRUNCATE` của role runtime ở từng môi trường (bước triển khai riêng, ngoài P0);
seed dữ liệu; cấp admin đầu tiên (`grant-first-admin` của [ADMIN-BE-06](ADMIN-BE-06.md) trên Neon là hành động ghi riêng, cần duyệt riêng); chạy backend (`main.ts` tạo owner dev và chạy job recovery, không phải smoke chỉ đọc); E2E hoặc test có ghi trên shared-dev;
đổi `.env`, xoay hay in bí mật; dịch vụ trả phí; triển khai ứng dụng; commit, push; cập nhật `docs/report/current-state.md` (chuyển cho ADMIN-GOV-CLOSE-01).

## Allowed Paths

Theo frontmatter: chính file task và đoạn Neon trong `database/README.md`. Công cụ và báo cáo vận hành (preflight, nhật ký, danh mục, script đọc danh mục) đặt trong thư mục tạm do hệ điều hành quản lý **ngoài repo**,
không tạo `.recut-data/`, bản sao nguồn hay repo lồng nhau. Kiểm tra phạm vi bằng đường dẫn không chứng minh được tác dụng ngoài repo, nên danh tính đích, hash và việc không lộ bí mật phải được kiểm tra thủ công và ghi trong báo cáo.
Hỗ trợ cần thiết ngoài danh sách phải ghi vào `supporting_changes` theo [tasks/README.md](README.md#supporting-change-records).

## Protected Paths

Theo frontmatter; `protected_paths` luôn thắng. Mã nguồn, contract, schema logical, mọi migration và snapshot, test, script, tài liệu `docs/**`, cấu hình, phụ thuộc và `.env*` giữ nguyên byte.

## Implementation Requirements

1. Bắt đầu bằng Audit Before Change; hoàn tất preflight trước mọi thao tác ghi. Báo cáo preflight phải tồn tại trước khi có bất kỳ ghi nào.
2. Dừng sau preflight và trình người dùng bản tóm tắt ở Scope A. Lệnh "bắt đầu" **không** thay cho bước 3.
3. Chỉ áp sau khi người dùng xác nhận đúng hành động ghi, ví dụ: "Xác nhận cho phép áp migration 0006 lên Neon shared-dev (project tiny-pond-22967474, branch br-sweet-boat-b3p9u3p9, database neondb)",
   kèm lựa chọn có tạo nhánh sao lưu Neon hay không. Quyền ghi chỉ áp cho đúng đích, đúng một migration; không mở rộng sang hành động khác.
4. Xác minh lại đích ngay trước khi áp; dùng URL trực tiếp trong môi trường tiến trình migrate, xóa mọi bí mật tạm sau khi xong; không in URL, mật khẩu hay token.
5. Sau khi áp, chạy xác minh chỉ đọc (Scope C), rồi `npm run db:inspect`.
6. Cập nhật `database/README.md` (Scope D) chỉ sau khi xác minh PASS. Ghi `ACCEPTED <ngày> <commit>` vào Active teamwork summary khi người dùng chấp nhận; file task giữ `ACTIVE`, theo [cổng phụ thuộc](ADMIN-PLAN-01.md#dependency-gate).

## Stop Conditions

HARD_STOP nếu: đích sai, không xác định hoặc không xác minh được (project, branch, endpoint, database, role); schema hoặc bảng ngoài dự kiến, sổ cái thiếu, dư hay lệch hash/thứ tự, đã có `admin_audit_log` hoặc trigger của `0006`; sha256 `0006` lệch báo cáo DB-01;
có phiên migrate khác đang chạy; cần SQL phá hủy hoặc chưa được duyệt; cần sửa mã, migration, contract hoặc script; cần chạm production; cần cài công cụ mới; không lấy được URL trực tiếp mà không lộ bí mật; chưa có xác nhận ghi riêng; hoặc chưa có lệnh "bắt đầu".
Khi lỗi sau lúc áp: kiểm tra trạng thái an toàn và báo bằng chứng chính xác; không thử lại mù, không ép PASS, không sửa sổ cái bằng tay.

## Validation Commands

Xác minh danh tính và danh mục chỉ đọc (không in bí mật), cùng các lệnh repo:

```bash
npm run db:check
npm run db:inspect
npm run docs:check
npm run task:check -- --task ADMIN-DB-APPLY-01 --validate
npm run task:check -- --task ADMIN-DB-APPLY-01
git diff --check
```

Không chạy `db:reset:local`, `db:test` lên đích này, E2E hay `dev:server` trên shared-dev. Báo exit code thực tế; không đánh dấu PASS cho lệnh chưa chạy hoặc đã lỗi.

## Acceptance Criteria

- Đích được xác minh có thẩm quyền và là duy nhất; preflight PASS trước khi ghi; có xác nhận ghi riêng của người dùng.
- Đúng một migration (`0006`) được áp; sổ cái có bảy dòng, sáu dòng đầu không đổi; 24 bảng; `admin_audit_log`, function và hai trigger khớp thiết kế (ADM-N05–N07).
- Không dữ liệu mới, không GRANT PUBLIC, production không đổi, `.env` và bí mật không đổi hay lộ (ADM-N08).
- `db:inspect` chỉ đọc đạt với 24 bảng; `docs:check`, `task:check --validate` và `git diff --check` PASS; lỗi nền có từ trước được liệt kê riêng.
- `database/README.md` ghi đúng kết quả đã xác minh, không bí mật. Không tuyên bố sẵn sàng staging hay production.

## Final Report Format

Theo [mẫu báo cáo chuẩn](README.md#final-report), kèm bảng: project, branch, preflight, sha256 `0006`, sổ cái trước/sau, số liệu danh mục trước/sau, trigger, số dòng trước/sau, production, bí mật, phạm vi. Kết thúc bằng các cờ:
`ADMIN_DB_APPLY_01_STATUS`, `NEON_SHARED_DEV_HAS_0006`, `PRODUCTION_BRANCH_CHANGED`, `MIGRATION_SOURCE_CHANGED`, `BUSINESS_BEHAVIOR_CHANGED`.

Trường `CURRENT-STATE UPDATED` ghi `NO` kèm lý do "chuyển cho ADMIN-GOV-CLOSE-01" và liệt kê sự kiện cần ghi (đích Neon đã có `0006`, 24 bảng, bảy migration, ngày áp), theo [cổng phụ thuộc và đóng hạn](ADMIN-PLAN-01.md#dependency-gate).
Nên chạy task này trước ADMIN-GOV-CLOSE-01 để mốc Neon được ghi cùng.

## Active teamwork summary

- 2026-10-28: task được chuẩn bị theo yêu cầu của chủ repo (áp `0006` lên Neon sau khi xong phần admin); `READY`, chưa chạy. Chưa chạm DB, mã, migration hay cấu hình. Preflight chỉ đọc cần lệnh "bắt đầu"; quyền ghi cần xác nhận riêng.
