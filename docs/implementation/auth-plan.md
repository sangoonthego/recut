# A0 — Kế hoạch đăng ký, đăng nhập và phân quyền người dùng thật

> Lập ngày 2026-10-09 từ checkout `81a55b4`; task lập kế hoạch: [AUTH-PLAN-02](../../tasks/AUTH-PLAN-02.md).
> Đây là kế hoạch để review, chưa phải auth contract frozen hay quyền triển khai các task bên dưới.
> Đây là bức tranh A0 liên owner. Người làm BE dùng [kế hoạch A0 Backend](auth-be-plan.md);
> mục form/session FE phía dưới chỉ là bàn giao của owner FE.
> Phụ thuộc [backend plan](backend-plan.md), [tech-stack](../engineering/tech-stack.md#13-authentication-and-authorization),
> [contract lifecycle](../../contracts/README.md) và [backend testcase workflow](../quality/backend-test-contract.md).

## 1. Mục tiêu và phạm vi

A0 hoàn thành khi hai người dùng thật đăng ký/đăng nhập được, phiên được phục hồi đúng,
BE xác minh danh tính và mỗi người chỉ truy cập tài nguyên của mình. Đăng xuất/đổi tài khoản
không để dữ liệu người trước xuất hiện trong phiên mới. Các luồng Product/Profile, Setup, Angle
và Job hiện có tiếp tục hoạt động dưới identity đã xác minh.

P0 đã hoàn thành. A0 là gate trước public multi-user integration. Có thể ưu tiên A0 ngay;
CS-BE-01 vẫn có thể phát triển độc lập trên dev/test identity. Kế hoạch này không đổi thứ tự
nghiệp vụ Generation hoặc tự kích hoạt A0 implementation.

Phạm vi v1 đề xuất để review: email + mật khẩu, xác thực email, quên/đặt lại mật khẩu,
đăng nhập, refresh, phục hồi phiên và đăng xuất phiên hiện tại. Lựa chọn sign-in đang chờ
người dùng; chưa coi đây là quyết định đã duyệt. Google có thể thêm nếu được chọn, với
callback/account-linking tests riêng. Apple, SSO, MFA, quản trị tài khoản, team/workspace tenancy,
di chuyển business DB và giao diện quản lý role không thuộc baseline đề xuất.

## 2. Hiện trạng đã kiểm tra từ code

| Điểm hiện tại | Bằng chứng | Công việc phát sinh |
|---|---|---|
| Auth chỉ báo thành công và chuyển trang; form hiện có email, chưa có xử lý password/session | [AuthPage](../../src/pages/AuthPage.tsx) | Thêm form/state thực theo phương thức đã duyệt; không coi các nút provider là capability sẵn có |
| Sidebar đăng xuất bằng điều hướng về login | [Sidebar](../../src/layout/Sidebar.tsx) | Gọi sign-out thật và xử lý session/cache |
| RouteGuard kiểm soát bước demo, chưa phải auth guard | [App](../../src/App.tsx) | Guard riêng cho session, chờ hydrate trước khi render dữ liệu |
| API client lấy recut.devToken từ sessionStorage; proxy tự gắn dev token khi thiếu Authorization | [client](../../src/api/client.ts), [Vite config](../../vite.config.ts) | Token từ session thật; real-auth mode không được tự hạ xuống dev identity |
| Fastify so Bearer với map; main tạo một owner cố định | [Fastify](../../server/src/fastify-app.ts), [main](../../server/src/main.ts) | Identity verifier có thể inject; JWT/JWKS adapter và provision user theo policy |
| users.id là UUID, email NOT NULL + UNIQUE; có status active/disabled và role | [schema](../../server/src/shared/database/schema.ts), [repository](../../server/src/shared/persistence/postgresFoundationRepository.ts) | Chốt email collision, disabled account, provisioning đồng thời; giữ ownership theo sub |
| QueryClient dùng chung; query key theo project; Zustand persist nhiều state demo/workflow | [main FE](../../src/main.tsx), [Angle queries](../../src/api/creative-angle-hooks.ts), [store](../../src/store/useReCutStore.ts) | Chặn cache/response cũ qua ranh giới user, phân loại state cần xóa hoặc giữ |
| Boundary checker cấm mọi Supabase import trong FE | [checker](../../scripts/check-boundaries.mjs), [tests](../../tests/governance/architecture-boundaries.test.mjs) | Task guard riêng mở đúng adapter Auth và tiếp tục chặn database/storage/privileged APIs |
| Bearer hiện được mô tả là dev token; auth metadata được pin bởi Script freeze | [public OpenAPI](../../contracts/openapi/public.json), [freeze](../../contracts/frozen/control-script-v1.json), [validator](../../scripts/contracts.mjs) | AUTH-CONTRACT-01 phải có compatibility/version plan trước khi đổi security metadata |

Các điểm này được đọc từ source. Chưa chạy luồng auth thật, chưa kiểm tra một Supabase project
cụ thể và chưa có bằng chứng email delivery hay key configuration thực.

## 3. Luồng dữ liệu dự kiến

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant F as React Auth adapter
    participant S as Supabase Auth
    participant B as Fastify
    participant D as PostgreSQL nghiệp vụ
    U->>F: Đăng ký / xác thực email / đăng nhập
    F->>S: Auth SDK theo phương thức đã duyệt
    S-->>F: Session và access token
    F->>B: Public API + Bearer access token
    B->>S: Lấy JWKS từ issuer cấu hình tin cậy khi cần
    B->>B: Xác minh chữ ký, claims và auth policy
    B->>D: Tìm/tạo user theo sub đã xác minh
    B->>D: Kiểm tra owner và thực hiện use case
    B-->>F: Public DTO hoặc lỗi an toàn
```

Supabase quản lý identity, password và session. PostgreSQL nghiệp vụ vẫn là DB của ReCut
(Neon hoặc DB test cô lập). Dữ liệu projects/jobs/artifacts không chuyển sang Supabase;
FE chỉ gọi public API ReCut để đọc/ghi chúng.

Vì Auth và business DB có thể ở hai hệ thống khác nhau, không thiết kế trigger hay foreign key
xuyên DB từ Supabase auth.users sang Neon users. BE làm cầu nối bằng `users.id = verified sub`.
Đề xuất provision lúc request hợp lệ đầu tiên; phải xử lý đồng thời và lỗi DB rõ ràng.
Không tự gán project của dev owner cho tài khoản mới.

## 4. Những quyết định phải chốt ở AUTH-CONTRACT-01

Logout direction ở D4 đã được người dùng chọn; các chi tiết khác còn đề xuất hoặc câu hỏi mở.
Nguồn công nghệ/hướng logout là [tech-stack §13](../engineering/tech-stack.md#13-authentication-and-authorization);
[BE decision register](auth-be-plan.md#decision-register) phân loại status và trade-off. Bảng này
điều phối quyết định liên owner, không cấp quyền thay đổi runtime hoặc frozen contract.

| ID | Quyết định | Đề xuất và điều cần review |
|---|---|---|
| D1 | Phương thức v1 | Email/password + verify + reset là baseline đề xuất; nếu thêm Google cần chốt linking và callback. Chưa có lựa chọn của người dùng |
| D2 | Khi nào được truy cập app | Đề xuất email đã xác thực; signup chưa có session phải hiển thị chờ xác thực. Chốt nguồn xác minh đáng tin, không tin user_metadata tự khai |
| D3 | Lưu và khôi phục phiên FE | Một Auth adapter quản lý SDK/session. Chọn rõ localStorage hoặc sessionStorage theo UX; không sao chép refresh token vào Zustand hay nhiều kho riêng. Cookie/BFF cần review kiến trúc riêng |
| D4 | Logout và thời hạn JWT | Theo tech-stack §13 và A0-D03/D05/D06 trong BE register: refresh revocation + old JWT tới expiry đã chọn; 15 phút mới là đề xuất, exact TTL/tolerance/local-global scope còn phải chốt. Immediate revocation ngoài A0 đã chọn |
| D5 | Provision user | Đề xuất insert theo verified sub; [claim/collision design](auth-be-plan.md#claim-trust-and-collision-handling) phân biệt signed email snapshot với user-editable display hints. 409 IDENTITY_COLLISION mới là đề xuất; same-sub race phải idempotent, không đổi owner theo email |
| D6 | Role và account lifecycle | Business role do BE quyết định; Supabase role authenticated không phải role admin của ReCut. Không lấy quyền từ client metadata; không tự kích hoạt lại user disabled. Deletion/retention phải được xác định nếu đưa vào v1 |
| D7 | Hai chế độ auth | Dev và Supabase phải chọn explicit; Supabase mode thiếu cấu hình hoặc token lỗi thì không nhận dev token. Chốt nơi demo vẫn dùng được và hành vi chuyển tài khoản |
| D8 | Public contract/error | Giữ 401 invalid identity và 404 cross-owner; [mapping proposal](auth-be-plan.md#claim-trust-and-collision-handling) chờ CONTRACT chốt collision/disabled/outage. Không gom verifier unavailable vào invalid-token; không phát raw constraint hoặc email của user khác |
| D9 | Issuer/key/config | Dùng [config candidates](auth-be-plan.md#proposed-backend-configuration) và [status freshness](auth-be-plan.md#user-status-freshness-and-database-cost). Mode explicit, JWT/JWKS cache khác user-status cache; 5-second tolerance hoặc 30–60-second status cache chưa được duyệt |
| D10 | Tương thích contract frozen | [Successor proposal](auth-be-plan.md#freeze-compatibility-proposal): description cũng thuộc digest; giữ type/scheme không tránh drift. Preserve predecessor, review active successor/validator và negative tests; không sửa hash cũ hoặc bỏ guard |

Logout trade-off và token-copy acceptance được mô tả tại [BE plan §4](auth-be-plan.md#4-logout-jwt-cũ-có-còn-dùng-được-không).
Integration phải kiểm chứng provider thực sự thu hồi refresh; test verifier offline chưa chứng minh điều đó.
[Supabase session guidance](https://supabase.com/docs/guides/auth/sessions) mô tả giới hạn này.

## 5. Thứ tự giao việc và cổng nghiệm thu

| Thứ tự | Task / owner | Đầu ra | Điều kiện chuyển bước |
|---|---|---|---|
| 1 | AUTH-CONTRACT-01 / SHARED | Auth semantics, D1–D10, compatibility plan, DTO/error/config boundaries và acceptance matrix | Review rồi FROZEN; các câu hỏi ảnh hưởng implementation đã có quyết định |
| 2a | AUTH-GUARD-01 / GOVERNANCE_POLICY | Ngoại lệ hẹp cho FE Auth adapter; positive/negative boundary tests | Cho phép đúng Auth; vẫn chặn DB/storage, admin/service-role, import ngoài adapter và bypass qua alias/re-export |
| 2b | AUTH-BE-01 / BE | JWT verifier, verified identity, user provisioning, owner checks, safe errors và regression | Unit/HTTP + PostgreSQL isolated PASS; giữ lifecycle/ownership của business APIs |
| 2c | AUTH-FE-01 / FE | Forms, callback/recovery, session provider, token bridge, route guard, logout/cache isolation | Đúng contract; auth UI/query tests và browser QA PASS; adapter import cần guard 2a trước |
| 3 | AUTH-INTEGRATION-01 / INTEGRATION | Cấu hình môi trường đã xác nhận, mode/proxy wiring, hai user thật và browser/HTTP/DB evidence | A0 end-to-end PASS trên môi trường test do task sở hữu |

Sau bước 1, BE và FE có thể được phát triển độc lập theo cùng contract. Guard là dependency của
Supabase import trên FE. Inventory cấu hình cho integration có thể chuẩn bị sớm bằng read-only;
thay đổi dashboard, tạo project/account test, gửi email hoặc ghi shared DB cần scope cụ thể.
Những task trên mới là work packages dự kiến, chưa tạo/activate spec triển khai trong lượt này.

### AUTH-CONTRACT-01

- Viết auth semantic SOT dự kiến tại `docs/product/auth-contract.md`; đây là path đề xuất.
- Review public OpenAPI bearer semantics và Error policy, users persistence mapping, trusted identity
  và callback/session flow. Không tự tạo backend password endpoints khi Supabase đã xử lý Auth.
- Pin exact contract revision/manifest được chấp thuận; validate/generate/check đúng phạm vi CONTRACT.
- Chốt tác động tới freeze Script trước khi cho phép BE/FE tiêu thụ. Test case với policy chưa chốt
  mang nhãn UNRESOLVED, không có expected value bịa ra.

### AUTH-BE-01

- Thay token-map runtime bằng identity-verification port có adapter dev/test và Supabase riêng;
  composition chọn một mode. Injectable verifier giúp test cũ tiếp tục có fixture rõ ràng.
- Kiểm tra signature, issuer, audience, expiry/not-before khi có, allowed algorithm, sub UUID,
  loại user/session được phép; không coi decode JWT là xác minh. Request lỗi không vào business use case.
- Lấy và cache JWKS có giới hạn; unknown kid/rotation/outage không được dẫn tới accept token chưa xác minh.
- Provision theo policy D5 trong transaction/upsert thích hợp; xử lý unique email, trạng thái disabled,
  request cạnh tranh và DB failure; quyền không lấy từ user-supplied metadata.
- Giữ owner checks ở workflows/repositories cho project/product/profile/setup/angle/job; xác minh token
  không thay thế kiểm tra tài nguyên thuộc user nào. Giữ Job P0 và artifact history.
- Chốt redaction của Authorization/session/URL callback trong logs và error details. Không ghi password
  hay refresh token vào business DB. Không tự chuyển ownership dữ liệu dev.

### AUTH-FE-01

- Xây session state rõ: đang khôi phục, chưa đăng nhập, đã đăng nhập, chờ xác thực email,
  recovery và lỗi. App không flash dữ liệu đã cache trong lúc chưa biết identity.
- Nối các form/callback theo D1; nút Google/Apple/SSO chưa cấu hình phải có trạng thái trung thực.
  Giữ theme và layout hiện tại; thêm password/confirmation/reset UI khi phương thức đó được duyệt.
- Cấp token mới nhất cho public client từ một session source; SDK quản lý refresh.
  Request đồng thời không tự gây refresh storm; không replay mutation một cách mù quáng sau 401.
  Khi replay được contract cho phép, giữ nguyên Idempotency-Key và không nhân đôi Job/artifact.
- Khi logout/đổi sub: dừng polling, hủy request, xóa cache thuộc identity cũ; dùng identity-scoped
  cache hoặc cơ chế tương đương để response đến muộn không nạp lại dữ liệu A vào phiên B.
  Audit Zustand persist theo từng field, không xóa toàn bộ demo vô điều kiện hoặc lưu token ở đó.
- Sidebar logout dùng cùng action; safe returnTo/callback chỉ cho phép đích đã cấu hình,
  không redirect tới URL tùy ý. Chốt đồng bộ sign-out giữa tab theo loại storage chọn ở D3.

### AUTH-GUARD-01 và AUTH-INTEGRATION-01

Guard thuộc GOV; FE/BE không tự gỡ cả rule cấm Supabase. Ngoại lệ phải gắn path/responsibility
cụ thể, facade chỉ cung cấp Auth cần thiết, có test negative cho database/storage/admin và secret
imports. Static checks vẫn cần review semantic để phát hiện alias hoặc kiểu gọi động.

Integration chọn mode nhất quán giữa BE, FE, Vite dev/preview và cấu hình test. Trong real-auth
mode, thiếu Authorization phải thật sự thất bại; proxy không được gắn RECUT_DEV_TOKEN thay thế.
Kiểm tra cả client, proxy và server độc lập để tránh kết quả UI xanh do fallback.

Preflight cần: Supabase test issuer/project, publishable key, signing algorithm/JWKS, redirect URLs,
email delivery, hai tài khoản test và DB business cô lập. Auth project readiness tách khỏi Neon schema
readiness. Không mặc định một Supabase project đã sẵn sàng chỉ vì package tồn tại trong package.json.
Local Auth hoặc hosted test project là lựa chọn môi trường cần xác nhận; không cài CLI/khởi tạo dịch vụ
trong task planning. Mock JWT tests không thay thế bằng chứng sign-in/refresh/callback thật.

### Candidate paths để audit khi lập từng task spec

| Owner | Paths dự kiến; chưa là allowed_paths của implementation |
|---|---|
| CONTRACT | `contracts/openapi/public.json`, schema/generated khi cần, contract tooling/freeze successor được duyệt, auth semantic SOT |
| BE | `server/src/modules/auth/` theo domain/application/ports/adapters khi cần, composition `server/src/main.ts`, `server/src/fastify-app.ts`, user-persistence seam, `tests/auth.test.ts`, `tests/database/auth.test.ts` |
| FE | `src/features/auth/`, `src/pages/AuthPage.tsx`, `src/App.tsx`, `src/main.tsx`, `src/api/client.ts`, affected query hooks, `src/layout/Sidebar.tsx`, reviewed store persistence, `tests/frontend/auth*.test.*` |
| GOV | `scripts/check-boundaries.mjs`, `tests/governance/architecture-boundaries.test.mjs` |
| INTEGRATION | `vite.config.ts`, `.env.example`, test-only config/fixtures, `tests/e2e/auth.spec.ts`, affected README/current-state after acceptance |

Chỉ tạo module/file thực sự cần. Không mass-move source legacy. `users` hiện có thể đủ cho
provisioning đơn giản, nhưng chưa cam kết không migration trước khi D5/D6 được chốt; schema cần
đổi phải có design/CONTRACT và forward-migration authority riêng.

## 6. Test Contract dự kiến

Trạng thái mọi case dưới đây: SPECIFIED FOR PLANNING; automated mapping/baseline/final NOT_RUN.
Nguồn là ownership/error contract hiện hành, tech-stack và D1–D10 sau khi duyệt. AUTH-BE-01 phải
tách các nhóm thành Given/When/Then, exact status/code/DB effects và pin matrix trước code.

| Case | Given / When | Kết quả cần chứng minh | Cấp kiểm tra |
|---|---|---|---|
| AUTH-TC-001 | User token hợp lệ gọi owned API | Owner từ verified sub; response đúng DTO; không dùng owner body/query | HTTP + DB |
| AUTH-TC-002 | Token thiếu/giả/hết hạn/sai iss-aud-alg/kid/sub, anonymous hoặc malformed | Từ chối theo policy; không chạy business operation hoặc provision | Unit + HTTP |
| AUTH-TC-003 | A gọi resource ID của B trên mọi operation cần owner | 404, không đọc/ghi hoặc lộ sự tồn tại; bao gồm Job retry/cancel | HTTP + DB |
| AUTH-TC-004 | Hai request đầu của cùng sub đồng thời | Một user đúng identity, không duplicate; nghiệp vụ không half-commit | DB/race |
| AUTH-TC-005 | Trùng email khác sub / email đổi / user disabled | Policy D5/D6 đúng; không chiếm account, chuyển owner hoặc tự bật lại user | DB |
| AUTH-TC-006 | Metadata tự khai role=admin / owner override | Không nâng quyền; role/status business giữ authoritative | Unit + HTTP/DB |
| AUTH-TC-007 | Real mode nhận dev token hoặc thiếu Authorization qua proxy | Không fallback dev owner; config thiếu fail theo policy | HTTP + proxy |
| AUTH-TC-008 | Key rotation, unknown kid, JWKS timeout/outage/cache expiry | Verify đúng trusted keys, timeout hữu hạn, không fail-open; mã lỗi theo D8/D9 | Unit + integration |
| AUTH-TC-009 | Signup trước/sau xác thực email | UI/session/access đúng D1/D2, không báo login thành công giả | FE + browser |
| AUTH-TC-010 | Reset/callback hết hạn, sai hoặc dùng lại; returnTo bên ngoài | Xử lý lỗi an toàn, không open redirect; password update chỉ đúng phiên được phép | FE + browser |
| AUTH-TC-011 | Nhiều request khi access token gần/hết hạn | Refresh hợp lệ, không loop; mutation/idempotency không duplicate | FE + HTTP/DB |
| AUTH-TC-012 | Logout và thử reuse token cũ | Local session/cache bị xóa; BE tuân thủ chính xác revocation/expiry policy đã duyệt | FE + HTTP |
| AUTH-TC-013 | A logout, B login, response/polling của A đến muộn | Không render/cache data A trong B; query và persisted state xử lý đúng | FE + browser |
| AUTH-TC-014 | Reload, deep link và sign-out ở tab khác | Guard chờ restore; không flash private data; hành vi theo storage policy | Browser |
| AUTH-TC-015 | Auth adapter import hợp lệ và các bypass DB/storage/admin | Positive guard PASS, negative guards vẫn chặn | Governance |
| AUTH-TC-016 | Provider/provisioning thất bại và logs/errors | Không lộ token/password/private diagnostics; không có orphan business mutation | HTTP + DB |
| AUTH-TC-017 | User A/B dùng luồng Product/Profile/Setup/Angle và Job P0 | Existing contract, ownership, retries và history không regression | HTTP + DB |

DB tests dùng Testcontainers/local fixture được sở hữu rõ; không lấy DATABASE_URL shared Neon làm
mutation fixture. JWKS unit tests dùng key fixtures/clock/network giả lập có kiểm soát, không đọc
secrets thật. Browser acceptance dùng hai account test và tài nguyên do task tạo, cleanup đúng scope.
Nếu chưa có live Auth/email environment, ghi integration PARTIAL; không suy PASS từ mock.

## 7. Định nghĩa DONE và thứ tự chạy kiểm tra

1. CONTRACT review/freeze hoàn tất, mọi expected behavior quan trọng có nguồn đã duyệt.
2. BE testcase matrix + baseline trước implementation; unit/HTTP và PostgreSQL assertions PASS.
3. FE form/session/cache/guard tests PASS; browser xác thực đủ flow theo D1, hai user độc lập.
4. Real mode không dev fallback; logout/refresh đúng policy; metadata không nâng quyền.
5. `contracts:validate`, `contracts:check`, `boundaries:check`, scope, docs, lint/typecheck,
   affected Node/frontend/governance tests, `db:test` và build PASS theo phạm vi từng task.
6. Auth browser E2E chạy trên cấu hình test riêng; P0 regression được giữ.
7. Chỉ sau verified acceptance mới cập nhật current-state. Ghi riêng BE DONE, FE DONE,
   integration DONE và external verification chưa có; A0 DONE đòi integration.

Auth readiness không tự chứng minh toàn bộ Generation UI đã nối backend. Angle/Script demo routing
và Control Script implementation vẫn có task riêng. Public release còn phụ thuộc deployment và
các điều kiện vận hành của roadmap; A0 không tự bao gồm toàn bộ production readiness.

## 8. Bước tiếp theo cụ thể

- Review lựa chọn D1 và các đề xuất session/provisioning D2–D9.
- Lập scope AUTH-CONTRACT-01 với quyền xử lý tương thích auth freeze D10, rồi chốt semantic SOT
  và testcase expectations. Đây là task triển khai kế hoạch đầu tiên, chưa phải AUTH-BE-01.
- Sau freeze, BE theo [B0–B6 và testcase mapping](auth-be-plan.md#be-work-packages).
  AUTH-GUARD-01/FE do owner tương ứng thực hiện; không đưa form UI vào task BE.
- Xác nhận test environment trước integration. Ước lượng lịch chỉ sau khi biết D1 và môi trường;
  email/OAuth/JWKS configuration có thể là dependency độc lập với việc viết code.

## 9. Tài liệu Supabase đã đối chiếu

Nguồn chính thức đọc ngày 2026-10-09; chúng giúp thiết kế integration, không thay thế quyết định ReCut:

- [Password auth](https://supabase.com/docs/guides/auth/passwords): signup/sign-in, verify/reset và
  redirect/email delivery. Email dùng thử có giới hạn; cấu hình SMTP là preflight cần xem xét khi public.
- [JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys): asymmetric public-key discovery,
  caching và rotation/revocation. Kiểm tra signing-key configuration thật trước khi chọn verifier.
- [User sessions](https://supabase.com/docs/guides/auth/sessions): access/refresh lifecycle và giới hạn
  offline validation khi session kết thúc.
- [signOut](https://supabase.com/docs/reference/javascript/auth-signout): scope local/global phải
  chọn explicit; logout UI không tự vô hiệu mọi access token đã cấp ngay lập tức.
