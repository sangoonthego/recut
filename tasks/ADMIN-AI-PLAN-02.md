---
task_id: ADMIN-AI-PLAN-02
task_type: INTEGRATION
owner: SHARED
feature: Admin workspace and versioned per-project per-step AI configuration plan
status: DRAFT
allowed_paths:
  - tasks/ADMIN-AI-PLAN-02.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/ADMIN-PLAN-01.md
  - tasks/AI-KEYS-PLAN-01.md
  - tasks/AIK-BE-03.md
  - tasks/AIK-CONTRACT-03.md
  - tasks/ADMIN-FE-01.md
  - tasks/ADMIN-FE-02.md
  - tasks/ADMIN-FE-03.md
  - tasks/ADMIN-FE-04.md
  - tasks/ADMIN-FE-05.md
  - docs/report/current-state.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/product/pipeline-contract.md
  - contracts/README.md
  - database/README.md
  - ai/README.md
referenced_contracts:
  - contracts/schemas/ai-provider-keys-v1.json
  - contracts/frozen/admin-contract-v1.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/openapi/public.json
---

# Kế hoạch Admin và cấu hình AI theo dự án/bước

## Objective

Yêu cầu ngày 2026-11-20: lập kế hoạch giao diện quản trị đồng bộ phong cách ReCut, dễ sử dụng, đủ chức năng quản trị hiện có; bổ sung khả năng admin chọn nhà cung cấp API, model và khóa API cho từng bước AI của từng dự án. Chỉ tạo kế hoạch; chưa cấp quyền sửa runtime, hợp đồng đóng băng, migration hoặc dữ liệu thật. Các quyết định mới dưới đây là **PROPOSED**, chưa FROZEN.

## Context

### Human revision 2026-11-23 — kết nối API tùy chỉnh và chọn model trước khi gán bước

Nguồn yêu cầu trực tiếp của người dùng: “Tôi muốn tự thêm API key và tự thêm base riêng vào để kiểm tra có thể dùng model nào trong API key và chọn model đó mà dùng, sau đó rồi qua chọn model áp dụng cho bước nào tôi muốn.” Đây là xác nhận **product intent** cho kết nối tùy chỉnh; không phải chứng nhận tương thích Fosta, budget gọi provider thật, phê duyệt migration shared-dev hoặc freeze một successor contract chưa được soạn/review.

**Thay đổi có chủ đích:** trong thiết kế kế tiếp, admin được nhập Base URL và chọn model trên UI. Điều này thay đề xuất cấm nhập endpoint trong Context quyết định4, Implementation Requirements C và Out of Scope của bản2026-11-20 bên dưới. AI-KEYS-PLAN-01 D5/D8 và bốn operation hiện có vẫn mô tả **legacy Mốc A**; không sửa enum bốn provider hoặc diễn giải lại các operation cũ. Những mục cũ được giữ làm nguồn quyết định lịch sử. Chi tiết kỹ thuật dưới đây là **PROPOSED — cần CONTRACT review/freeze trước runtime**, không tuyên bố toàn bộ Mốc B đã được duyệt.

#### Luồng giao diện cần giao

1. **Thêm kết nối:** nhập tên gợi nhớ, Base URL (ví dụ do người dùng cung cấp: `https://codex.fosta.app/v1`), API key và giao thức. Bản đầu đề xuất hỗ trợ OpenAI-compatible Chat Completions và Responses bằng lựa chọn rõ ràng; không suy đoán giao thức từ tên model và không tự gọi nhiều endpoint để dò.
2. **Lấy danh sách model:** admin bấm nút để backend gọi `/models` tại đúng kết nối, không gọi từ browser. Hiển thị ID model chính xác, thời điểm truy vấn, trạng thái và lỗi. Catalog có phạm vi connection version + credential version; không trộn giữa các key cùng gateway. Thiếu endpoint, thiếu phân trang đã hỗ trợ hoặc response không hợp lệ phải báo rõ; không dùng danh sách model giả/thay bằng catalog OpenAI chính thức.
3. **Chọn model để dùng:** lưu một hay nhiều lựa chọn model với nhãn, connection version, credential version và giao thức. Có nút “Chạy thử model” riêng, đúng một request mỗi lần bấm, timeout/output limit và cảnh báo có thể tính phí; không tự thử toàn bộ catalog. Phân biệt “Có trong danh sách”, “Đã chạy thử thành công”, “Tương thích bước đã kiểm tra” và “Lỗi/Chưa kiểm tra”. Một lần thành công không bảo đảm quota hay chất lượng các lần sau.
4. **Gán cho bước:** vào cấu hình dự án, chọn model đã lưu cho Product Profile, Creative Angle hoặc Control Script. Một model được gán nhiều bước nếu vượt kiểm tra tương thích của từng bước; các bước cũng có thể dùng kết nối/model khác nhau. Creative Setup hiện nhập thủ công; Variants/video chưa có runtime thì không có selector có thể áp dụng.
5. **Áp dụng:** lưu revision rồi đọc lại từ backend; Job mới dùng đúng lựa chọn đã chốt. Job đã tạo, retry và khôi phục giữ connection/model/key version đã pin. Thêm key hoặc chạy thử không tự thay cấu hình dự án và không tạo artifact nghiệp vụ.

#### Successor tối thiểu để review

- Giữ nguyên public API/key resolver Mốc A và hành vi các dự án chưa cấu hình. Managed binding được áp dụng tường minh theo dự án/capability, không âm thầm chuyển sang env/fake hay model khác khi lỗi. Không cần kéo global defaults/history restore/retirement UI của toàn bộ kế hoạch cũ vào lần giao đầu.
- API mới đề xuất dưới `/api/v1/admin/ai-connections`: list/create connection; tạo version mới khi đổi endpoint/key/protocol; probe catalog cho version được chọn. Model selections có read/create và model-test operation. Project config có read/update theo project ID với expectedRevision. Catalog/test dùng POST vì phát sinh outbound request; đọc metadata dùng GET. Lỗi dùng envelope hiện có; exact schemas, operation IDs/statuses và giới hạn được chốt trong CONTRACT successor, không tự thêm vào frozen `admin.json`.
- Dữ liệu cần có: immutable connection/credential versions (key mã hóa bằng cơ chế server hiện có, không trả plaintext), saved model selections, kết quả kiểm tra có timestamp/phạm vi capability, project capability config revisions, execution snapshot theo Job và audit metadata. Thiết kế DB quyết định bảng/constraints/FK cụ thể; không nhét secret vào Project/Job JSON hoặc sửa migration0008.
- Snapshot phải pin cả **Base URL + protocol/adapter version + model ID + credential version + capability/config revision**, không chỉ pin tên model. Cùng model ID ở hai gateway không được coi là cùng cấu hình. Đổi Base URL tạo version mới, không tự gửi key cũ sang host mới; admin nhập lại key cho version đó. Job hiện hữu giữ endpoint/version cũ.
- Giữ quyền admin active; phạm vi project search chỉ ID/tên/owner metadata cần thiết để gán, không cấp quyền đọc prompt/Script/media hoặc retry Job của người khác. User thường không được đọc key hay cấu hình bí mật.
- Endpoint tùy chỉnh bản đầu là **HTTPS public** với path prefix được chuẩn hóa; không cố định allowlist tên bốn vendor. Cấm URL chứa credentials/query/fragment; chặn localhost, private/link-local/metadata/reserved IPv4/IPv6, IP dạng khác và kết quả DNS không public. Kiểm tại mỗi outbound request, pin kết quả DNS an toàn cho connection transport, xác thực TLS hostname và không theo redirect mang key sang nơi khác. Nếu chưa có transport chứng minh các bảo vệ đó thì fail closed, không chỉ kiểm chuỗi URL ở form. Local HTTP/Ollama là phạm vi khác chưa được yêu cầu.
- Dùng đúng Base URL prefix, không nối trùng `/v1`; chỉ các suffix cố định `/models`, `/chat/completions`, `/responses`. Không cho custom arbitrary headers, URL lấy từ model response hoặc secret trong query. Response size/time/model-count limits và lỗi đã che bí mật áp dụng cả catalog và inference.
- Compatibility phải dựa trên adapter + frozen IO validator của từng capability. Catalog hoặc generic smoke test không tự cấp nhãn tương thích cả ba bước. Test capability dùng fixture tổng hợp, không nội dung dự án; chạy thử chỉ khi admin bấm và biết mức request/output limit. Không bỏ validation/grounding để cho model qua.

#### Phạm vi nguồn và cổng triển khai đề nghị

CONTRACT successor public dự kiến sở hữu `contracts/schemas/ai-connections-v1.json` (mới), `contracts/openapi/public.json`, `contracts/delivery-registry.json`, `contracts/runtime.ts`, `contracts/generated/public.ts` (chỉ regenerate), `scripts/contracts.mjs`, các test contract/governance bị ảnh hưởng và mục đăng ký trong `contracts/README.md`. DB successor phải có review riêng cho `database/schema/recut-db-v1.sql` và `.dbml`, giữ freeze provenance cũ; physical forward migration chỉ tạo sau logical-design approval. Đây là **danh sách review**, không mở rộng allowed_paths của task planning này.

Sau contract/DB review: BE quản lý connection/catalog/model selections/config/pinned execution; AI+BE adapters theo capability; FE hai màn hình kết nối/model và cấu hình bước; integration bằng fake HTTP server + owned PostgreSQL + browser. Acceptance bắt buộc gồm saved config reload, hai dự án dùng hai endpoint/key không trộn, SSRF/redirect/DNS negatives, không rò key, đổi cấu hình không đổi queued/retried Job, provider errors không fallback ngầm và UI không quảng bá bước chưa hỗ trợ. Live provider và migration shared-dev là cổng riêng, không chạy trong review này.

**Read-only source audit 2026-11-23:** frontend Mốc A hiện có tại `src/features/admin/` (local untracked), adapter đã nối4operation; `AdminAiProjectsPage.tsx` còn là unavailable view. `HttpKeyProbe` dùng endpoint cố định và chỉ trả outcome, không lấy model catalog cho UI. `AiProviderId` và `AiProviderList` còn cố định4provider. Những phát hiện này thay ghi chú “Frontend admin chưa có” của snapshot2026-11-20 khi đánh giá hiện trạng hôm nay; chưa chạy lại tests/browser/live và chưa cập nhật implementation current-state.

### Hiện trạng có bằng chứng — cập nhật sau pull 2026-11-20

- Đã pull fast-forward 32 commit từ fafd4c9 tới **6236a7a**, merge PR #29 feat/change_apikey_AI. Không có merge conflict. Stash an toàn 4f6d943 và bản sao/hash OS-temp giữ 35 đường dẫn local; 34 file khôi phục byte-identical, current-state auto-merge giữ cả hai phía.
- Backend admin cơ bản vẫn có 10 operation (gồm /me); thêm **4 operation quản lý key AI đã DELIVERED**. Nguồn có thẩm quyền mới: tasks/AI-KEYS-PLAN-01.md, AIK-CONTRACT-01..03, AIK-BE-01..03; không thay quyết định đã được duyệt của những task đó bằng đề xuất trong plan này.
- Local hiện có đủ 9 migration tới **0008_ai_provider_keys**. SHA-256 dạng LF: 6fe829f4785dfee1fabc893d770d6995c650cd664c8bee297876d7a34b4a8e5e, khớp ledger shared-dev đã đọc trước. Blocker thiếu source0008 được giải quyết; không chạy lại migration.
- Shared-dev lần kiểm tra trước có 4 user, 1 admin active; tài khoản dev local là admin. Không coi đó là live Google/production auth proof hoặc trạng thái vừa truy vấn lại hôm nay.
- Kho key **global, một key/provider**, bốn provider xkiro/groq/openai/gemini. AES-256-GCM, master key RECUT_CREDENTIAL_KEY (32-byte base64), AAD provider/key_version; event key.set/key.removed trong bảng append-only riêng. key_version là version khóa mã hóa, revision là số lần ghi trên hàng hiện tại; **không phải immutable credentialVersionId**, không lưu lịch sử secret cũ để restore.
- Khi master key hợp lệ: resolver ưu tiên DB → env → none; TTL mặc định 30 giây, invalidate ngay trong process ghi. Worker acquire selection tại đầu mỗi execution/attempt; running attempt giữ instance đã acquire, queued/retried Job có thể nhận key mới. **Chưa pin key/model revision khi enqueue**.
- Provider/model/output mode vẫn chọn bởi env; chưa có public API đổi model, capability model catalog, cấu hình dự án hoặc nhiều key/provider. usedBy chỉ phản ánh routing env, không phải binding per-project.
- Presence-only local check cho thấy RECUT_CREDENTIAL_KEY có mặt; chưa xác nhận nó giải mã được key đã lưu trên shared-dev. Không sinh/ghi đè master key hoặc đọc plaintext chỉ để kiểm readiness.
- Fresh offline tests sau pull: ai-credentials/ai-provider-admin/ai-provider-resolution **16/16 PASS, exit0**, vendor giả lập, không DB/live calls. Các số acceptance trong AIK-GOV-CLOSE-01 là bằng chứng lịch sử của upstream, không phải test vừa chạy.
- Frontend admin chưa có. ADMIN-FE-01..05 dùng lại; AIK-FE-01 đang là phần frontend hoãn trong AI-KEYS-PLAN-01, cần task FE được duyệt trước implementation. Task ADMIN-PLAN-01 có audit lịch sử cũ; vẫn giữ D1–D14 đã duyệt.

### Hai mốc giao hàng và phạm vi áp dụng quy tắc

**Mốc A — làm được ngay với API hiện có:** admin cơ bản + trang bốn provider, xem nguồn key/last4/health/usedBy, thay key global, test, gỡ key DB. Không có selector model, multi-key/alias lưu server, per-project override, key history API hoặc revoke thực sự. Mốc này giữ nguyên semantics AI-KEYS-PLAN-01 D3/D4/D5/D7/D8/D10.

**Mốc B — mở rộng cần contract/BE/DB được duyệt:** provider/model/key theo dự án và capability, immutable credential versions, config revisions, pin lúc enqueue, retire/revoke/restore. Các mục thiết kế về versioning/defaults/pinning/cost mới bên dưới thuộc **Mốc B**, không mô tả backend hiện đã giao. Phải review successor của các quyết định AIK cũ, không âm thầm đổi resolver legacy.

### API key global có thể nối UI ngay

| Operation hiện hữu | Payload / kết quả | Hành vi UI bắt buộc |
|---|---|---|
| GET /api/v1/admin/ai-providers | storeEnabled, providers: provider/label/configured/source/last4/updatedAt/updatedBy/health/usedBy | Bốn provider cố định; nguồn db/env/none; health null = chưa có quan sát; không có trường model hoặc revision công khai |
| PUT /api/v1/admin/ai-providers/{provider}/key | apiKey (writeOnly, 8–512 printable ASCII), verify mặc định true, reason tùy chọn 1–500 ký tự; trả AiProviderStatus | Nút “Kiểm tra và lưu” mặc định; option bỏ kiểm tra phải rõ. Không gửi expectedRevision/idempotency field chưa có trong DTO |
| POST /api/v1/admin/ai-providers/{provider}/test | {} test key hiệu lực, hoặc {apiKey} test input chưa lưu; trả result/testedAt | Chỉ gọi khi user bấm. Kết quả ok/auth_rejected/quota_limited/upstream_unavailable, không chứng minh generation quality. 5 test/60 giây/admin; invalid attempts cũng bị tính |
| DELETE /api/v1/admin/ai-providers/{provider}/key | Không query/body; trả AiProviderStatus (HTTP200) | “Gỡ key trong DB”: cảnh báo quay về env nếu có. **Không gọi là vô hiệu hóa provider/revoke key tại vendor**; không yêu cầu reason không thể truyền |

- Probe hiện gọi GET /models ở fixed HTTPS endpoint cho từng provider, timeout10s, không tạo nội dung. xkiro live access vẫn cần kiểm riêng; không khẳng định miễn phí/tương thích chỉ từ code. PUT verify có thể lưu key gặp quota_limited và ghi trạng thái tương ứng; không tự retry probe để rồi gọi hai lần khi save.
- storeEnabled=false hoặc503 CREDENTIAL_STORE_DISABLED: hướng dẫn operator cấu hình master key, khóa nút ghi; không cho admin dán master key vào frontend. Thiếu master key giữ legacy env behavior.
- Last4 là hậu tố hiển thị, không full key. Không cho reveal/copy secret sau lưu. Existing API không có concurrency revision precondition; UI re-fetch giảm stale nhưng không thể hứa phát hiện lost update. Khả năng409revision là Mốc B.
- Event key đã lưu trong DB nhưng chưa có GET history endpoint; không gộp vào admin_audit_log user hoặc fake màn hình lịch sử key. Mốc A chỉ hiển thị metadata công khai.
- Trước khi lưu/gỡ, ghi rõ đây là key **dùng chung toàn hệ thống**: ảnh hưởng mọi dự án/capability dùng provider này. API không trả project-impact list nên không dựng số dự án ảnh hưởng. Test key vừa nhập không lưu và không cập nhật health của key hiệu lực; test thiếu key hiệu lực trả409. Gỡ khi DB không có key là idempotent, không tạo event giả. Giới hạn5/60s chỉ chứng minh cho test endpoint, không tuyên bố PUT verify có cùng throttle.
- Public HTTP client hiện chỉ có get/post/put/patch: Mốc A cần thêm DELETE typed qua cùng auth/transport, dùng JSON200 response hiện có và test401/403/cancellation; không dựng fetch riêng hay đổi auth policy.

### Quyết định thiết kế đề nghị

1. Admin được quản lý cấu hình AI của mọi dự án qua API riêng chỉ trả metadata tối thiểu. Đây là mở rộng D3 có giới hạn: không cấp quyền đọc brief, prompt, Script, snapshot, media hay kết quả riêng tư của user; không cấp quyền retry/cancel Job người khác (giữ D5).
2. Key thuộc kho bí mật cấp hệ thống; published config và Job bắt buộc tham chiếu **immutable credentialVersionId**. Alias/current-version chỉ dùng để lựa chọn trong form trước khi áp dụng. Có nhãn/provider/phạm vi sử dụng rõ ràng. Không sao chép plaintext key vào Project hoặc Job.
3. Admin chỉnh mọi lúc; cấu hình mới có hiệu lực với **Job mới**, không thay model giữa Job/attempt đang chạy. Nếu muốn kết quả dùng model mới, chủ dự án thực hiện thao tác tạo lại đã có với các prerequisite hiện hành.
4. Chỉ lựa chọn provider/model có adapter và capability đã xác nhận. Không có ô nhập URL endpoint tùy ý; thêm nhà cung cấp mới là task adapter/contract riêng.
5. Giao diện năm bước vẫn giữ nguyên. Cấu hình theo capability thật, không tạo AI giả cho bước nhập liệu.
6. Mặc định không tự fallback cho cấu hình do admin mới tạo. Với dự án legacy đang dùng auto routing, import đúng thứ tự fallback hiện có và hiển thị minh bạch; tuyệt đối không âm thầm đổi hành vi.

## Audit Before Change

Planning chỉ đọc source/tasks/design và tạo duy nhất file này. Repo đang có thay đổi media, landing, Settings, bento và stepper đồng thời; không sửa/gộp chúng. Trước từng phase triển khai phải capture hash baseline mới ngoài repo, audit callers/tests và binding contract, giữ các baseline media trước đó. Không tạo worktree/nested repository/.recut-data.

Trước phase liên quan AI secrets: nguồn0008 đã có tại6236a7a, khớp hash đã kiểm trên shared-dev. Đối chiếu API/service/schema hiện có, preserve accepted migration và compatibility DB→env. Review successor cho multi-key/per-project/pinning trước sửa. Không chạy lại0007/0008.

## Scope

### 1. Cấu trúc màn hình

| Màn hình | Nội dung và thao tác | Sẵn sàng |
|---|---|---|
| Tổng quan | Người dùng, dự án, Jobs, lỗi AI, p50/p95, bộ lọc24h/7d/30d; null = chưa có dữ liệu; tách real/simulated/unknown | API hiện có |
| Người dùng | Tìm/lọc/phân trang, chi tiết metadata, khóa/mở, cấp/hạ quyền, lý do10–500ký tự; cấm tự sửa và bảo vệ admin cuối | API hiện có |
| Vận hành | Jobs và AI Runs, lọc/trạng thái/model/provider/mã lỗi theo khả năng API; chỉ metadata; không hiển thị prompt/key | API hiện có |
| Nhật ký | Hành động user hiện có; mở rộng tab cấu hình AI/key sau contract, trước/sau đã che bí mật và lý do | Một phần mới |
| Nhà cung cấp & khóa API | Danh sách provider, alias key, fingerprint/mask do BE tạo, trạng thái kiểm tra, phạm vi gán, rotate/retire/revoke, thời điểm kiểm tra | Mốc A nối API global; rotation/retire/versioning thuộc Mốc B |
| Cấu hình AI | Mặc định hệ thống theo capability, danh sách metadata dự án, cấu hình theo bước, diff/lý do/xung đột revision, lịch sử và khôi phục | Mới |

Đường dẫn UI dự kiến: `/app/admin`, `/app/admin/users`, `/app/admin/operations`, `/app/admin/audit`, `/app/admin/ai/providers`, `/app/admin/ai/projects`, `/app/admin/ai/projects/:projectId`. Đây là thiết kế UI, không tự tạo API tương ứng. Menu Quản trị chỉ xuất hiện cho admin active dựa vào query `/me`, backend vẫn kiểm tra quyền mỗi request.

### 2. Phong cách và trải nghiệm

- Giữ Geist, accent hồng ReCut, Lucide, light/dark, tokens `bg-card`, `border-border`, `text-muted-foreground`, góc bo và sidebar hiện tại. Dùng primitives shadcn sẵn có; không cài bộ UI mới.
- Không sao chép kết quả design-system search tự động (Glassmorphism/Fira/green accent) vì trái theme hiện tại. Chỉ dùng guidance phù hợp: feedback save/error, focus, responsive tables.
- Desktop: header gọn, breadcrumb, tìm kiếm, bộ lọc; bảng thông tin làm chính; drawer chi tiết/sửa; sticky footer Lưu/Hủy chỉ khi có thay đổi. Không nhồi nhiều KPI vào trang cấu hình.
- Mobile375/768: filter drawer, bảng cuộn trong khung hoặc từng hàng gọn; drawer sửa thành full-screen; nút chạm tối thiểu44px; không tràn ngang document. QA thêm1024/1440/1920 cả sáng/tối.
- Khóa API không hiển thị lại plaintext sau lưu; lúc nhập có nút hiện/ẩn chỉ cho giá trị người dùng đang nhập. Không có nút copy key đã lưu. Alias như “Groq dự án A” để chọn dễ dàng.
- Field chính luôn hiện: Provider → Model tương thích → Khóa API → Nguồn cấu hình → Trạng thái. Tham số nâng cao như timeout/max output nằm trong phần mở rộng, chỉ hiện khi adapter hỗ trợ và có giới hạn.
- Trạng thái riêng: đang tải, rỗng, thiếu quyền401/403, lỗi5xx, validation, chưa kiểm tra, đang kiểm tra, hợp lệ, lỗi xác thực, giới hạn tần suất, provider không truy cập được, chưa hỗ trợ. Không gộp lỗi mạng thành “key sai”.
- Dirty navigation hỏi bỏ thay đổi; save không tự gọi generate; optimistic UI không tuyên bố áp dụng trước khi BE xác nhận; conflict409 giữ bản nháp để so sánh và tải lại.

### 3. Ma trận năm bước của một dự án

| Bước UI | Capability cấu hình | Hành vi |
|---|---|---|
| Sản phẩm | Product Profile | Chọn provider/model/key dùng cho phân tích hồ sơ; upload ảnh không thuộc AI provider |
| Thiết lập creative | Không có AI call hiện tại | Hiện “Nhập thủ công — không cần model”, không có selector giả |
| Creative Angle | Creative Angle generation | Một provider/model tương thích output Angle, giữ grounding/confirm ONE Angle |
| Script & Storyboard | Control Script | Model tạo nội dung Script hiện tại; không quảng bá có model dựng video/storyboard hình ảnh riêng |
| Biến thể | Video/variant generation tương lai | Hiện “Chưa hỗ trợ”; chỉ kích hoạt khi capability runtime/contract/test đã giao |

Mockup nội dung (không phải UI đã code):

```text
Quản trị / Cấu hình AI / Dự án A         [Lịch sử]
Chủ dự án: …   Revision: 12   Cập nhật: …

Bước               Nguồn       Provider   Model             Khóa        Trạng thái
Sản phẩm           Riêng       [chọn]     [tương thích]      [alias]     Hợp lệ
Thiết lập creative  Thủ công    —          —                 —           Không dùng AI
Creative Angle     Mặc định    Provider B Model B            Key B       Kế thừa
Script             Riêng       [chọn]     [tương thích]      [alias]     Chưa kiểm tra
Biến thể           Chưa hỗ trợ —          —                 —           Chưa khả dụng

Hiệu lực: Job mới. 2 Job đang chờ/chạy giữ cấu hình đã chốt.
[Xem thay đổi]                       [Hủy] [Áp dụng cho lượt chạy mới]
```

### 4. Luồng thao tác chính

**Thêm key (Mốc B):** chọn provider đã hỗ trợ → nhập alias/secret → lưu secret qua HTTPS → BE mã hóa → trả metadata an toàn → kiểm tra kết nối tường minh → chọn dùng trong cấu hình. Không tự bật cho mọi dự án khi thêm key.

**Cấu hình dự án:** tìm bằng ID/tên/owner metadata tối thiểu → mở ma trận bước → chọn “Kế thừa” hoặc “Riêng cho dự án” → chọn provider/model/key → xem diff/phạm vi ảnh hưởng → nhập lý do → lưu revision mới. Provider đổi thì xóa lựa chọn model/key không còn tương thích, không mang key của provider A sang B.

**Đổi mặc định:** hiển thị các dự án/bước kế thừa bị ảnh hưởng và Job đang giữ bản cũ. Các override riêng giữ nguyên. Thay đổi mặc định chỉ ảnh hưởng những Job được tạo sau commit.

**Đổi key:** tạo phiên bản secret mới → kiểm tra → chuyển các binding được chọn. Phiên bản cũ tồn tại để Job đã pin hoàn tất nếu chưa revoke. UI hiển thị Job/binding tham chiếu trước khi retire/revoke.

**Khôi phục:** tạo một revision mới sao chép cấu hình lịch sử sau kiểm tra key/model hiện còn được phép; không rewrite revision cũ, không khôi phục key đã revoke hay ghi đè artifact.

**Lưu và áp dụng:** bản đầu có một thao tác rõ ràng **“Áp dụng cho lượt chạy mới”**. Form đang sửa là draft tạm trên trang, chưa có hiệu lực; không cung cấp chức năng lưu draft server trong bản đầu. Bấm áp dụng mở diff + lý do và commit atomically thành published revision. Khi thành công, UI hiển thị revision vừa áp dụng và số bước bị ảnh hưởng. Không dùng đồng thời nút “Lưu” và “Publish” với ý nghĩa không rõ. Nếu thêm server drafts sau này, cần lifecycle/contract riêng.

**Trạng thái key:** pending (đã lưu mã hóa, chưa kiểm tra), active (đủ kiểm tra bắt buộc để gán Job mới), retired (không gán mới nhưng Job pin trước được dùng trong cửa sổ nghỉ hưu đã chốt), revoked (chặn dispatch mới, không khôi phục). Failed probe là kết quả kiểm tra có timestamp, không tự revoke key chỉ vì timeout/429. Rotate tạo version mới; public fingerprint không dùng làm credential identifier. Phải có tác vụ quản trị kiểm tra references và chính sách hết cửa sổ retired trước khi xóa ciphertext; không xóa tự động trong bản đầu.

Published config đang tham chiếu key retired không được tạo Job mới; báo cần cập nhật binding, không tự chọn key active khác. API-key rotation tạo secret version mới; master-key rotation chỉ rewrap/re-encrypt vật liệu đã có bằng quy trình riêng, giữ credential version identity và semantics. Cả hai cần audit phù hợp nhưng không dùng chung thao tác UI gây nhầm lẫn.

## Implementation Requirements

### A. Hợp đồng public và data model (đề xuất, chưa đóng băng)

| Nhóm operation đề xuất | Input chính | Output/public boundary |
|---|---|---|
| Catalog provider/model theo capability | capability, provider, cursor nếu cần | ID/model, khả năng tương thích, hạn mức known/null, thời điểm catalog; không secret |
| Key metadata list/create/rotate/retire/revoke | alias, provider, secret chỉ write, expectedRevision, reason | ID/version, mask/fingerprint, status, usage references; không plaintext/ciphertext |
| Kiểm tra credential | keyVersionId + probe mode + idempotency key | auth/connectivity/model-access kết quả tách biệt, timestamp và lỗi an toàn |
| Project metadata search cho admin | q/ID, owner filter, pagination | ID, tên, owner identifier cần thiết, trạng thái; không nội dung |
| Default/project AI config read/update | capability bindings, expectedRevision, reason | revision, effective config, inheritance/source, ảnh hưởng dự kiến |
| Config/key history và restore | revision reference, expectedRevision, reason | metadata audit + revision mới; không secret hay payload |

CONTRACT owner quyết định path/schema/status/error mới trong successor riêng; không hand-edit generated files, không thay semantics của10operation admin cũ. Lỗi dự kiến cần chốt: stale revision, incompatible capability, inactive/revoked key, referenced credential, unavailable capability, unauthorized/forbidden. Closed schemas, body limits và idempotency cho create/rotate/probe; cập nhật concurrency bằng expectedRevision/ETag. Khi có kế thừa, preview/publish gửi effective revision vector gồm project revision, default revision của capability và credential version; thay đổi bất kỳ thành phần liên quan nào phải trả conflict và tính lại impact. Không chỉ so project revision.

Conceptual persistence: CredentialVersion; ProviderCapabilityCatalog; DefaultConfigRevision; ProjectStepConfigRevision; immutable JobExecutionConfig; AIConfigAudit. **Không khẳng định cần sáu bảng mới**: ưu tiên tái sử dụng crypto/store0008/Job/ai_runs sau review successor; hàng credential hiện tại không cung cấp secret-version history; chỉ thêm migration forward đã duyệt. Không mở rộng admin_audit_log CHECK một cách tùy tiện; chốt event namespace/storage với CONTRACT+DB.

### B. Quy tắc runtime và tái lập kết quả

- Precedence: override dự án/capability → default DB/capability → cấu hình legacy được phép rõ ràng. Sau cutover managed mode, thiếu/revoked key phải báo lỗi, không fallback ngầm về env. Có feature switch theo môi trường và trạng thái cutover rõ.
- Khi tạo Job, trong transaction: kiểm prerequisite/ownership → resolve effective config/revision → pin provider/model/credentialVersionId/fallback chain và tham số kỹ thuật → persist Job/snapshot. Không có secret trong snapshot. Credential alias chỉ phục vụ chọn trên UI; worker/retry/restore không dereference mutable alias hoặc latest version để thay key đã pin. Nếu version cũ bị mất/revoke/hết retirement window, chặn theo policy, không đổi key ngầm.
- Mỗi thao tác publish hoặc enqueue có điểm tuyến tính hóa nhất quán: snapshot resolve không được trộn default revision mới với override/key binding cũ. BE chốt isolation/locking cho default/project revision và credential state, retry conflict có giới hạn; kiểm cả publish-versus-enqueue và revoke-versus-dispatch race. Không giữ DB lock trong lúc gọi vendor. Revocation chặn request chưa qua cổng dispatch; request đã qua cổng phải ghi rõ thuộc nhóm có thể đang gửi và không hứa chặn tuyệt đối sau thời điểm click.
- Idempotency replay trả Job cùng snapshot; retry giữ snapshot; crash/restart khôi phục đúng snapshot. Legacy queued Jobs không snapshot cần kế hoạch drain hoặc backfill metadata từ runtime cũ đã xác minh trước rollout; không gán mặc định mới ngầm.
- Thay cấu hình không thay queued/running Job. Worker resolve secret theo version ID lúc dispatch và kiểm revoked policy ngay trước request. Env/global SDK config không được chia sẻ mutable giữa user/dự án; client/cache scope theo provider + model + key version + capability.
- Retire = không cho binding/Job mới nhưng Job pinned còn dùng được; revoke = chặn mọi dispatch/retry/fallback mới dùng version đó. Request đã gửi đi có thể vẫn hoàn tất, không hứa thu hồi được request từ vendor. Phải chốt mapping terminal/retryable qua contract, không retry vô hạn khi key đã revoke.
- AiRun ghi actual provider/model/config revision/prompt/configurationVersion/input digest/attempt/latency/simulation và credential version reference riêng nội bộ. Credential ID không vào public DTO user nếu không cần; secret không vào prompt/result/config logs.
- Fallback chỉ trong chain đã pin/được bật, số lần tối đa và phân loại lỗi rõ. Không fallback sau schema/grounding invalid hoặc để chuyển real thành fake. Rate limit theo credential version và provider; health dùng cùng phạm vi, không vô hiệu toàn hệ thống vì một key lỗi.
- Đổi model không sửa approved Profile/Angle/Script. Một thử nghiệm controlled variants phải giữ engine/model/settings như biến khóa, trừ khi model là ONE intervention được phê duyệt; nếu không thì thay model cần experiment mới theo chính sách domain. Retry cùng experiment không được tạo nhiễu so sánh.

### C. Bảo mật và chi phí

- Giữ Auth v2/Supabase JWT và DB role guard; không thay sang cookie/session khác chỉ vì skill chung gợi ý. Actor admin phải được kiểm lại trong transaction khi lưu/rotate; thu hồi quyền giữa request không được vượt guard.
- Secret write-only, mã hóa authenticated encryption/envelope encryption server-side; master encryption key ngoài DB/Git, có key identifier, rotation và backup/recovery. Chốt cách quản lý key mã hóa sau khi đọc0008. Mất master key phải fail closed, không lưu plaintext dự phòng.
- FE không giữ secret trong localStorage/sessionStorage/Zustand/Query cache/mutation history/persisted form, URL, analytics, toast hoặc screenshot. Secret chỉ tồn tại tạm khi nhập; request raw secret qua imperative client, metadata query riêng; xóa ô/buffer state khi thành công/đóng/mất quyền. Không tuyên bố có thể zeroize tuyệt đối heap JavaScript.
- Redact body/header/exception ở API, provider adapter và audit. API đọc chỉ trả metadata; mật khẩu/key không được prefill lại. Không tự import giá trị env vào DB.
- Provider endpoints allowlist server-side, HTTPS, giới hạn redirects/DNS/IP nội bộ để tránh SSRF; không hỗ trợ arbitrary compatible URL trong bản đầu. Gateway hiện có phải được review như provider riêng.
- Kiểm tra kết nối mặc định ưu tiên endpoint không inference nếu vendor hỗ trợ. Tách “kết nối hợp lệ”, “model được cấp quyền” và “chất lượng output”. Bài thử có tính phí phải hiển thị và được bấm chạy, giới hạn1request/timeout/concurrency; không auto-test khi gõ/chuyển tab/mount.
- Chỉ hiển thị token/cost nếu đo được với đơn vị/nguồn/giá theo ngày. Giữ D6: không thêm dashboard chi phí giả. Hạn mức cứng ban đầu dựa trên request/token/output/concurrency đo được; cost cap chỉ cam kết khi accounting đủ chính xác.
- Model list không đồng nghĩa adapter compatibility; catalog server lọc theo structured output/vision/duration/schema được kiểm. Không hardcode lời hứa “mọi model đều chạy”.
- Nếu model bị retire khỏi catalog: chặn binding/Job mới, cho Job đã pin chạy nếu adapter/vendor còn phục vụ và policy cho phép. Nếu bị rút vì bảo mật hoặc vendor đã bỏ model: chặn dispatch với lỗi an toàn, không chuyển model ngầm. Giữ catalog revision trong snapshot để giải thích quyết định. Mất master encryption key/không decrypt được thì fail closed trước vendor call và báo sự cố vận hành, không gắn nhãn key người dùng sai.
- Rollback managed mode: chặn publish/enqueue managed mới; drain các Job đã pin hoặc giữ executor tương thích cho chúng. Chỉ chuyển các Job tương lai trong scope được duyệt về legacy khi không làm mất executor của Job tồn đọng. Không bật env fallback cho queued managed Job. Nếu không giữ được executor, pause dispatch an toàn và báo operator; mapping trạng thái phải theo contract đã duyệt.

## Allowed Paths
Planning chỉ file này. Từng phase triển khai có task owner và exact expected/support paths riêng trước khi sửa. Đường dẫn dự kiến dưới đây là đề xuất; không mở rộng frontmatter toàn repo hoặc tự cấp quyền cross-owner.

## Protected Paths
Toàn bộ source/runtime/contracts/DB/env/manifest protected trong planning. Không thay các quyết định frozen hoặc đánh dấu các task admin cũ DONE.

## Out of Scope
Video generation production mới, Optimizer mới, training/LoRA, đổi pipeline, quyền đọc nội dung user cho admin, retry/cancel Job người khác, bulk đổi role/key hàng loạt, endpoint tùy ý, tự nâng gói trả phí, tự migrate shared-dev, tự gọi AI thật hoặc deploy. “Đầy đủ” trong bản này là đủ quản trị đã có + quản lý cấu hình của3capability đang hoạt động; capability tương lai phải ghi unavailable.

## Kế hoạch triển khai theo phase

Các mã phase là bước kế hoạch, không phải task đã được cấp phép. Mỗi phase dùng một task owner được duyệt, baseline trước code và review độc lập; làm trên canonical repo, không thêm worktree. Không có thời gian cố định khi0008chưa đối chiếu.

| Phase | Phụ thuộc / owner | Context và công việc cụ thể | Điều kiện ra / rollback |
|---|---|---|---|
| P0 — Chốt tương thích và quyền | Không; GOV/CONTRACT audit | Source0008 đã lấy và hash khớp; review delta AIK D3/D4/D5/D7/D8/D10 cho Mốc B, D3admin project metadata; giữ baseline Mốc A | Không còn blocker thiếu source; Mốc A không chờ approve Mốc B. Rollback: không mutation |
| P1 — Nền admin | ADMIN-CONTRACT-01 đã frozen; FE | Thực hiện ADMIN-FE-01: `src/features/admin/{api,model,queries,pages,index.ts}`, router/sidebar hiện tại, useMe/guard/shared states; route lazy load | Marketer403/redirect, admin vào được,401≠403, cache theo identity,375px; rollback menu/routes feature switch |
| P2 — Admin cơ bản | P1 + BE tương ứng ACCEPTED; FE | Dùng ADMIN-FE-02..05 tuần tự: overview/users/actions/operations/audit; không đổi public DTO cũ | Mọi action nối API, null/provenance đúng, bảo vệ self/last admin; rollback UI theo module |
| P3 — Hợp đồng cấu hình AI | P0; CONTRACT | Successor public API/key/config/catalog/probe/audit + admin project metadata scope + internal execution reference khi cần; DB design reviewed | Schema/negative tests/drift và freeze rõ; chưa BE mutation. Rollback: chưa activate endpoints |
| P4 — Mở rộng kho key & catalog | P3; BE/DB riêng | Tái dùng module ai-credentials/AES-GCM/probe/redaction; bổ sung immutable versions/multi-key/bindings, retirement và capability catalog theo successor; không viết lại0008 | Tests RED→GREEN unit/owned Postgres, key không rò; rollback disable endpoints, giữ ciphertext/history; không down migration |
| P5 — Config revision & Job pin | P4; BE | Default/project overrides, optimistic concurrency, actor recheck; snapshot khi enqueue, worker resolve immutable refs, restart/retry/revoke; composition dùng ports | Hai dự án/capability khác key không trộn; old Job không đổi; rollback managed feature switch có drain, không rewrite Job |
| P6 — Adapter compatibility | P3+P5 interfaces; AI + BE task riêng | Dùng adapter thật hiện có, explicit per-call model/config; test từng capability/provider support, schema/grounding/provenance, fallback budget | Offline fixtures pass; live 1provider/model/case chỉ khi có budget; rollback vô hiệu catalog entry cho Job mới |
| P7 — UI key/provider hai lượt | P7A sauP1; P7B sauP3/P4; FE | P7A ưu tiên ngay: nối4operation đã delivered, thêm DELETE typed, storeEnabled/health/usedBy/last4, verify-on-save, gỡDB→env. P7B bổ sung alias/multi-key/retire/revoke/history theo contract mới | P7A ship độc lập Mốc A; P7B chỉ ship khi BE successor PASS. Không secret trong cache/log/DOM; rollback menu gate |
| P8 — UI cấu hình dự án | P1+P3, real wiring sauP5+P6; FE | Project metadata search, five-step matrix, inheritance, compatible selectors, diff/reason/revision history/restore | Save/readback/reload đúng revision, conflict409, queued/running messaging; unsupported steps disabled; rollback route gate |
| P9 — Integration & delivery | P2+P4..P8; INTEGRATION | Owned Postgres + browser, simulated providers; crash/restart/multi-instance race; security review; current-state cập nhật sau PASS | Các case bên dưới PASS; rollout từng môi trường, migration shared-dev phải duyệt riêng; rollback routing gate + retain old approved configuration |

Thứ tự giao sớm: P1 → P7A (quản lý key global) và P2 (admin cơ bản). Song song P0 → P3 → P4 → P5/P6 → P7B/P8 → P9 cho Mốc B. P7A không phụ thuộc P3–P6; P7B/P8 chỉ mock theo successor đã duyệt và không quảng bá runtime delivered. Không cho hai người cùng ghi router/sidebar/client/admin index; một người sở hữu wiring tích hợp. Review kiến trúc/crypto dùng mức reasoning cao; công việc UI thường dùng mức mặc định, không bắt buộc đổi model.

### Handoff tối thiểu cho mỗi phase
Đọc AGENTS + task phase + phần tương ứng của plan này + owner skill + pinned contract + current-state. Ghi expected paths, Test Contract/Case IDs, baseline, commands và exit thực. Không nạp toàn bộ lịch sử. BE behavioral phase phải RED có ý nghĩa trước code; lỗi Docker/dependency không được ghi RED. Kết thúc với file list, limitations, retry/recovery evidence và phần nào chưa delivered. Cần đổi dependency/owner/protection thì update plan/task có lý do, không viết lại baseline.

## Test Contract

Mốc A thêm AIC-A01..06: list4providers/health null/source; PUT verify-default và verify=false explicit; POST test current/input với429rate-limit; DELETE200→env/none; storeEnabledfalse/503 khóa ghi; DELETE transport auth/identity/cancellation. Không đòi Mốc A có revision/retire semantics chưa có. AIC-01..23 bên dưới là nghiệm thu đích Mốc B (auth/privacy vẫn áp dụng từ Mốc A).

| Case | Given / When | Then bắt buộc |
|---|---|---|
| AIC-01 | No token / marketer / disabled admin gọi read/write |401/403đúng; không side effect; frontend không là chốt quyền duy nhất |
| AIC-02 | Admin bị hạ quyền trong lúc chờ lock | Transaction recheck chặn mutation; không audit thành công giả |
| AIC-03 | Thêm/rotate key, errors từ vendor | Chỉ ciphertext lưu; zero plaintext trong response/log/audit/cache/screenshot; lỗi an toàn |
| AIC-04 | ProjectA/B dùng cùng capability nhưng key/model khác | Dispatch đúng từng binding, không singleton client leakage |
| AIC-05 | Default thay đổi khi project có override | Override giữ nguyên; inheritance đổi cho Job mới; effective source hiển thị đúng |
| AIC-06 | Job queued/running, admin sửa config, retry/restart | Job/attempt giữ pinned snapshot và idempotency; actual AiRun provenance đúng |
| AIC-07 | Key rotated/retired/revoked | Retired cho phép pinned Job theo policy; revoked chặn dispatch mới; không fallback env hoặc replay bằng version mới |
| AIC-08 | Hai admin save cùng revision | Một commit thành công; bên còn lại409, giữ draft và diff; không lost update |
| AIC-09 | Provider/model/capability không tương thích | BE từ chối trước vendor dispatch; UI loại option; Setup/Variants không giả hỗ trợ |
| AIC-10 | Probe/fallback timeout429/auth/schema failure | Limit/budget và classification đúng; không gọi lặp khi mount; không đổi real thành fake |
| AIC-11 | Cross-project metadata access | Chỉ admin được scope mới; normal owner API giữ ownership; không prompt/Script/media lộ qua search/config |
| AIC-12 | Config update/audit failure trong DB | Rollback atomic; không active revision không có audit; mọi references hợp lệ |
| AIC-13 | Lịch sử/restore và key đã revoke | Revision append-only; restore validate lại; không resurrect secret hoặc rewrite artifact |
| AIC-14 | Controlled experiment đổi model | Preserve locked engine hoặc tạo experiment mới được phép; không gọi cùng-variable-version nếu đổi nuisance config |
| AIC-15 | UI375/768/1024/1440/1920light/dark, keyboard | Không overflow; focus/trap/restore; loading/empty/error/stale; labels, contrast,44px targets |
| AIC-16 | UI thay provider, quyền bị thu hồi, request trả trễ | Reset model/key không tương thích; invalidate/cancel đúng; không dữ liệu identity cũ |
| AIC-17 | Legacy queued Jobs và cutover/rollback | Có migration execution policy xác minh; không mất Job hoặc tự chọn cấu hình mới |
| AIC-18 | Backend restart, fresh client read | Config và key refs bền vững; secret decrypt chỉ server; không cần frontend giữ key |
| AIC-19 | Sửa form nhưng chưa áp dụng; áp dụng xong rồi reload | Draft tạm không đổi resolver; publish thành công đọc lại đúng revision; không có server draft ngầm |
| AIC-20 | Global default thay đổi sau preview, đồng thời publish/enqueue | Effective revision vector phát hiện conflict; snapshot không trộn revision giữa các capability |
| AIC-21 | Published binding trỏ key retired, hoặc master key unavailable | Job mới/dispatch bị chặn đúng policy trước network; không tự đổi secret hoặc fallback env |
| AIC-22 | Model retire/withdraw sau enqueue | Phân biệt retired còn phục vụ và security/vendor withdrawal; xử lý pinned Job đúng policy, không đổi model |
| AIC-23 | Rollback managed mode còn queued Job | Executor tương thích còn tồn tại hoặc dispatch bị pause an toàn; không thực thi queued Job bằng env legacy |

Vị trí test dự kiến: `tests/frontend/admin-foundation.test.tsx`, `admin-overview.test.tsx`, `admin-users.test.tsx` theo task cũ; bổ sung `tests/frontend/admin-ai-config.test.tsx`, `admin-ai-credentials.test.tsx`; BE `tests/admin-ai-config.test.ts`, `tests/admin-ai-credentials.test.ts`; owned DB `tests/database/admin-ai-config.test.ts`, `admin-ai-credentials.test.ts`; browser `tests/e2e/admin-ai-config.spec.ts`. Chốt exact paths trong task phase, chưa tạo file tests ở planning.

## Validation Commands
Theo phase: `npm.cmd run contracts:validate`, `contracts:check`, `boundaries:check`, `typecheck`, `lint`, `build`; Vitest admin suites mới/hiện có và auth/routing regression; Node admin/routing/key/job suites; `db:test` trên owned Testcontainers; Playwright mock và owned API/DB; scope checker với original baseline. Browser artifact ngoài repo. Không chạy DB/live suite bằng .env shared-dev. Không cố định số PASS tương lai hoặc hứa100%coverage; required behavior cases phải phủ, security negative cases không được bỏ.

Known baseline limits: docs/lifecycle issues; global foundation typing errors trong hai test runner sau đồng bộ dependencies; Python openpyxl thiếu cho một số suites; source0008đã khôi phục tại6236a7a. Ghi riêng exit và owner, không sửa tiện thể để báo toàn repo xanh.

## Stop Conditions
Không viết lại0008 đã áp dụng. Mốc B dừng nếu successor contract/security chưa duyệt; Mốc A/basic admin UI vẫn triển khai theo API đã delivered. Đụng frozen contracts/accepted migration/security scope chưa duyệt thì dừng phần phụ thuộc. Chưa có encryption key management thì không nhận/lưu secret thật. Không gọi vendor inference/live check khi chưa có budget. Không migrate shared-dev chỉ vì plan được duyệt. Giữ mọi công việc concurrent và evidence.

## Acceptance Criteria
Mốc A có tiêu chí giao riêng: nền admin và trang key global dùng đủ4API thật, đúng DB→env/none, verify mặc định, quota warning và store-disabled state; không yêu cầu hoàn thành Mốc B mới giao UI key đang có. Nghiệm thu runtime A giữ acquire-per-attempt và cache hiện hành, không áp kỳ vọng enqueue pinning của B. Mốc B cần successor được duyệt và toàn bộ case target dưới đây.
Người dùng admin mở được các trang quản trị và cấu hình provider/model/key riêng cho3capability trong mỗi dự án; save/reload/restore có revision/audit; Job mới dùng đúng config, Job cũ giữ nguyên; key an toàn; UI đồng bộ theme và dễ dùng trên mobile. Các capability chưa có runtime hiển thị rõ giới hạn. Tách bốn nhãn bằng chứng: code implemented, mock verified, owned integration verified, live provider verified. Chỉ kết luận fully delivered khi P9và các gate liên quan PASS.

## Các quyết định cần duyệt trước triển khai phần mới
1. Phạm vi admin toàn bộ dự án chỉ metadata cấu hình như mụcContext, vẫn giữ quyền riêng tư D3 cho nội dung.
2. Default global + override per-project/per-capability; pin Job mới, không hot-swap Job đang chạy; rotate/retire/revoke theo quy tắc trên.
3. Provider đầu tiên chỉ những adapter thực đã có và đã qua compatibility; danh sách model cụ thể chốt khi P0/P6đối chiếu, không mặc định model/vendor phổ biến đều hỗ trợ.
4. Cách giữ master encryption key/rotation và giới hạn probe/budget theo môi trường trước khi secret/live được bật.

## Final Report Format
TASK/TYPE/STATUS; summary, exact changed/pre-existing paths; violations/protected/contract/out-of-scope; actual validation exits/warnings; blockers/follow-up; current-state update. Planning không đổi current-state triển khai.

## Active teamwork summary
Kết thúc lượt pull/update: GitHub develop xác nhận6236a7a4f5a2dab377b847004a30542abc155b70; ahead/behind0/0, unmerged0, diff-check0, contract drift0, focused AIK16/16PASS. Sau kiểm tra byte-preservation ngay khi apply stash, hai file tests/frontend/analyze-bento-layout.test.tsx và tests/frontend/creative-setup-bento.test.tsx tiếp tục thay đổi đồng thời; không khôi phục đè lên chúng.31file gốc khác ngoài plan/report vẫn byte-identical ở kiểm cuối. Task-local authored edits chỉ plan này và việc thay câu blocker cũ trong docs/report/current-state.md; report auto-merge giữ local/upstream. CURRENT-STATE UPDATED: YES cho source reconciliation, không tuyên bố UI admin đã triển khai. Metadata DRAFT/reference/YAML hợp lệ; không chạy full build/DB/browser hoặc triển khai feature. Stash và baseline giữ nguyên, không commit/push. Các dòng kết luận planning ban đầu phía dưới là checkpoint lịch sử.

Revision sau pull 2026-11-20: user yêu cầu pull mới nhất và bổ sung kế hoạch. Canonical develop6236a7a nhận32commit, stash4f6d943 giữ nguyên. Snapshot byte/hash35file ở OS-temp recut-pull-20261120-1qKl5Z;34file ngoài report byte-preserved trước khi sửa chính plan này, report tự merge không conflict. Nguồn0008 đã khớp hash ledger quan sát trước. Fresh unit16/16PASS (credentials/admin/resolution); không chạy migration, provider live, DB write hoặc bootstrap worker. Phản biện độc lập đã đối chiếu v1 global semantics với Mốc B: four APIs, master-key gate, DB→env DELETE, acquire-per-attempt, verify-on-save/quota, thiếu public concurrency/history/model config, cần DELETE typed. Đã cập nhật plan theo các phát hiện; những đoạn review ban đầu bên dưới là lịch sử, không khôi phục blocker thiếu source đã giải quyết. Kế hoạch vẫn DRAFT; runtime pulled không phải implementation mới của planning.

2026-11-20: chỉ tạo kế hoạch DRAFT theo yêu cầu người dùng. Skills áp dụng: blueprint, source-command-plan, product-capability, frontend, ui-ux-pro-max, backend, api-contract, ai-pipeline, recut-domain, testing, security-review, cost-aware-llm-pipeline. Không áp dụng hướng dẫn skill chung trái frozen Auth/theme/ownership. Planner subagent đọc và phản biện độc lập vềD3/D5, capability readiness, Job/credential pinning. Chưa viết code runtime, chưa đổi task cũ, DB, env, contracts hoặc dependencies. Final adversarial review và kiểm metadata được ghi trong chat; không coi plan là implementation approval. CURRENT-STATE UPDATED: NO (planning only).

Final review disposition: sáu yêu cầu sửa của reviewer đã được phản ánh: publish-only v1, effective revision vector và điểm tuyến tính hóa, key lifecycle thống nhất, credential version binding bất biến và tách master-key rotation, rollback giữ executor cho pinned Jobs, cùng AIC-19..23. YAML/reference/required-section checks PASS; `git diff --check` PASS. Checker implementation từ chối DRAFT theo thiết kế; không đổi trạng thái chỉ để vượt gate. Không có independent post-revision approval được suy diễn. TASK ADMIN-AI-PLAN-02 / TYPE INTEGRATION (planning only) / STATUS DRAFT; deliverable kế hoạch hoàn tất, triển khai chưa bắt đầu. FILES CHANGED: chỉ tasks/ADMIN-AI-PLAN-02.md. ALLOWED PATH VIOLATIONS/PROTECTED PATH MODIFICATIONS/CONTRACT MODIFICATIONS/OUT-OF-SCOPE CHANGES: NONE. BLOCKERS: nguồn0008 đã được pull; các quyết định successor security/contract cho Mốc B cần chốt trước phase mới; không chặn việc duyệt ADMIN-FE-01 riêng. CURRENT-STATE UPDATED: NO. FOLLOW-UP: duyệt phase và quyết định, bắt đầu nền admin khi có lệnh triển khai.
