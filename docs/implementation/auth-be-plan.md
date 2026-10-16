# A0 — Backend Auth: hiện trạng và bàn giao

> Runtime BE đã được kiểm chứng theo [AUTH-BE-02](../../tasks/AUTH-BE-02.md) và
> [Auth v2 FROZEN](../../contracts/frozen/auth-contract-v2.json). Tài liệu này gộp hướng dẫn BE
> sau các lượt lập kế hoạch/review; không cấp quyền sửa CONTRACT, FE hoặc AI.
> Báo cáo gốc [BE-01](../../tasks/AUTH-BE-01.md), [lập kế hoạch](../../tasks/AUTH-BE-PLAN-01.md)
> và [review](../../tasks/AUTH-REVIEW-01.md) được giữ nguyên để truy vết.

## 1. Mục tiêu BE và đầu vào được phép tin

Bearer JWT → xác minh bằng issuer/audience/JWKS tin cậy → lấy verified sub làm ownerUserId
→ tìm/provision users.id = sub → kiểm tra account status → xử lý use case với ownership hiện có.
BE quản lý identity mapping và business data; Supabase quản lý phiên/refresh credentials.

### Decision register

| Nội dung | Quyết định đang áp dụng / giới hạn |
|---|---|
| Identity | Supabase JWT/JWKS; users.id = verified sub. Business PostgreSQL hiện tại giữ nguyên |
| Sign-in đã chọn | Google only; enablement, browser session và chứng minh provider thuộc FE/INTEGRATION |
| Lifetime | exp và iat bắt buộc; exp > iat; exp - iat <=900 giây (15 phút) |
| Clock tolerance | Số nguyên 0–5 giây, mặc định 5. Tại đúng exp + tolerance phải từ chối |
| JWKS | HTTPS, cùng origin issuer, cooldown 30 giây, timeout 5 giây |
| Logout | Chặn refresh; access JWT đã cấp có thể còn hiệu lực tới mốc hết hạn được chấp nhận |
| Provisioning | Theo sub, idempotent/atomic; unique-email collision trả 409 và không chuyển ownership |
| Status | Đọc authoritative mỗi request, không cache trạng thái user; committed disabled → 401 |
| Error | 401 UNAUTHORIZED, 404 NOT_FOUND, 409 IDENTITY_COLLISION, 503 SERVICE_UNAVAILABLE theo contract |
| Technology | jose adapter sau IdentityVerifier port; policy từ frozen contract, không lấy library default làm sản phẩm |

## 2. Hiện trạng đã kiểm chứng

Verifier yêu cầu timestamps hợp lệ; bỏ qua user_metadata cho authorization và không dùng jku/x5u
từ token để đổi nguồn khóa. Các ownership checks của Project/Product/Profile/Setup/Angle/Job tiếp tục áp dụng.
Auth mode phải explicit; Supabase mode không fallback dev token và không seed local dev user.

### Freeze compatibility proposal

Đề xuất cũ đã được thay bằng successor [Auth v2](../../contracts/frozen/auth-contract-v2.json),
với [approval record](../../tasks/AUTH-CONTRACT-REPAIR-04.md). Auth v1 và Script v1 là lịch sử
immutable; shared contracts không thuộc quyền sửa của BE. Handoff này không sửa JSON, hash hoặc generated DTO.

## 3. Luồng xử lý ở BE

1. Parse auth config trước DB connection/listen; cấu hình thiếu/sai phải fail.
2. Xác minh JWT bằng trusted issuer/audience/key source; validate claim và bounded lifetime.
3. Dùng verified sub để provision/lookup; xử lý collision và account status trước business writes.
4. Áp dụng ownership ở use case/repository; foreign/missing resource → 404 theo contract.
5. Trả error envelope chuẩn, requestId khớp X-Request-Id, không lộ token/email user khác/SQL/stack.

### Claim trust and collision handling

sub đã xác minh là identity key. Signed email chỉ là snapshot của issuer, không phải immutable owner ID;
display metadata không cấp quyền. Hai subject trùng email bị 409, không merge account hay chuyển dữ liệu.
Nhiều request cho cùng subject không tạo user trùng. DB failure không được giả thành authentication thành công.

### Verifier port and library candidate

Port trả verified / invalid / unavailable. Adapter jose xác minh claims/key rồi mapping sang identity;
Fastify mapping transport tách khỏi verifier. Healthy unknown kid → 401; cold JWKS outage → 503 retryable.
Warm resolver giữ cache/cooldown; rotation và request sau cooldown đã có HTTP assertions.

### Proposed backend configuration

Tên heading giữ để các liên kết cũ tiếp tục hoạt động; các giá trị dưới đây đã được frozen/implemented.

| Config | Quy tắc BE |
|---|---|
| AUTH_MODE | Bắt buộc đúng dev hoặc supabase; không default ngầm |
| SUPABASE_JWT_ISSUER | Bắt buộc trong supabase mode; HTTPS |
| SUPABASE_JWT_AUDIENCE | Bắt buộc explicit trong supabase mode |
| SUPABASE_JWKS_URL | Có thể dùng endpoint mặc định dưới issuer; URL phải HTTPS, cùng origin issuer |
| AUTH_CLOCK_TOLERANCE_SECONDS | Số nguyên hữu hạn 0–5, mặc định 5 |
| RECUT_DEV_TOKEN | Chỉ dành cho dev; hiện diện trong env không tạo fallback ở supabase mode |

NODE_ENV=test không tự cho phép HTTP. Local JWKS fixtures chỉ dùng explicit test-only option.
Không lưu credentials hoặc JWT thật trong tài liệu. Không đổi .env/shared Neon khi chỉ kiểm tra BE.

### User status freshness and database cost

Đọc status trong PostgreSQL theo từng request để phản ánh committed disable. Đây là DB round trip
có chủ đích; cache status sẽ tạo freshness policy mới và cần authority riêng. JWKS cache khác status cache.

## 4. Logout: JWT cũ có còn dùng được không?

Có thể còn dùng được tới expiry boundary: refresh revocation không đồng nghĩa access JWT thu hồi ngay.
5 giây là dung sai lệch đồng hồ tại lúc kiểm tra request, không phải bộ đếm polling/token check mỗi 5 giây.
Fixture đã chứng minh exp + 4.999s ACCEPT và exp + 5.000s REJECT ở tolerance 5s.
Logout scope local/global và provider/browser evidence thuộc handoff; BE không tự thêm session/denylist service.

## 5. Phần BE đã hoàn thành

### BE work packages

Verifier, strict config/composition, atomic provisioning, owner/status checks và negative-path HTTP/DB
đã có trong AUTH-BE-02. Không chạy lại các prompt triển khai cũ như công việc còn thiếu.
AUTH-BE-02 có closure DONE sau khi các gate BE và tài liệu nhánh feature PASS; Google/browser acceptance là phạm vi khác.

## 6. Test Contract và bằng chứng

Oracle giữ nguyên ở [remediation Test Contract](../quality/auth-remediation-test-contract.md)
và [AUTH-BE-02](../../tasks/AUTH-BE-02.md). Counts là kết quả chạy 2026-10-16, không phải test chạy mới do sửa tài liệu.

### Test mapping

| AUTH-BE-02 case | Assertion chính | Test hiện có |
|---|---|---|
| TC-001 | Trusted-key JWT thiếu exp → 401 | tests/auth.test.ts |
| TC-002 | Expired JWT và exact expiry boundary; reject không ghi DB | Auth HTTP + tests/database/auth.test.ts |
| TC-003 | iat/TTL/timestamp constraints; reject không ghi DB | Auth HTTP + Auth DB |
| TC-004 | Thiếu/sai AUTH_MODE fail trước DB/listen | tests/auth-config.test.ts |
| TC-005 | URL/HTTPS/origin/tolerance config; không bypass bằng NODE_ENV | Auth config |
| TC-006 | jku/x5u không đổi trusted key source; zero injected fetch/write | Auth HTTP + Auth DB |
| TC-007 | Warm-cache unknown kid bị giới hạn fetch bởi cooldown | Auth HTTP |
| TC-008 | Unknown kid 401, outage 503, rotation/cooldown và zero-write rejects | Auth HTTP + Auth DB |
| TC-009 | Collision 409, user A không đổi, B không có partial business rows | Auth DB qua Fastify |
| TC-010 | Committed disabled user → 401 | Auth DB qua Fastify |
| TC-011 | Quan sát pg_blocking_pids của request thật; provision không trùng | Auth DB qua Fastify |
| TC-012 | Error envelope/requestId/redaction cho 401/409/503/500 | Auth HTTP |
| TC-013 | Production composeApp supabase + dev token: 401, không seed/write | Auth DB |
| TC-014 | Cross-owner 404, không lộ tenant | Auth HTTP |

Focused Auth/config 16/16, full Node 74/74, Auth PostgreSQL 5/5 và full DB 38/38 PASS,
0 skipped trong lần retest. Missing container runtime là UNAVAILABLE; migration/setup error phải fail.
Số test không thay thế coverage theo Case ID. Sandbox localhost failures đã được phân biệt với runtime failures.

## 7. Điểm bàn giao và DONE

BE bàn giao verified identity, provisioning/ownership/status và error behavior đã được kiểm thử.
FE/INTEGRATION nhận contract revision, public config names, Bearer handling, Google-only enablement,
real sessions/refresh revocation, proxy isolation và hai tài khoản thật. Không đưa credentials vào handoff.
BE HTTP/DB PASS không chứng minh browser login, issuer lifetime thực tế hay A0 tổng thể DONE.

## 8. Công việc tiếp theo

Phần BE Auth đã kiểm chứng được giữ nguyên. Các sửa đổi behavior mới cần task riêng.
[Backend plan](backend-plan.md) xác định Control Script là chặng BE tiếp theo; task đó cần
source-grounded testcase/DB assertions trước code. Các finding CONTRACT/GOV/FE/AI chỉ là dependency/handoff.

## 9. Tra cứu

[Current state](../report/current-state.md) · [Contract registry](../../contracts/README.md) ·
[Auth v2 record](../../tasks/AUTH-CONTRACT-REPAIR-04.md) · [Tech-stack §13](../engineering/tech-stack.md#13-authentication-and-authorization).

<!-- Compatibility anchors for existing BE references. -->
<a id="a0--kế-hoạch-backend-cho-xác-thực-người-dùng-thật"></a>
<a id="2-điểm-xuất-phát-từ-code"></a>
<a id="5-thứ-tự-công-việc-thuộc-be"></a>
<a id="6-test-contract-be-cần-chuẩn-bị-trước-code"></a>
<a id="8-activation-và-các-quyết-định-còn-lại"></a>
<a id="9-tài-liệu-theo-loại-câu-hỏi"></a>
