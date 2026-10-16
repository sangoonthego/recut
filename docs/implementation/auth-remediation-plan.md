# A0 Backend Auth — kế hoạch sửa sau audit độc lập

> Task lập kế hoạch [AUTH-REMEDIATION-PLAN-01](../../tasks/AUTH-REMEDIATION-PLAN-01.md), 2026-10-10.
> Dùng cùng [candidate Test Contract](../quality/auth-remediation-test-contract.md) và
> [hướng A0 đã chọn](../engineering/tech-stack.md#13-authentication-and-authorization).
> Đây là kế hoạch, không phải quyền sửa CONTRACT/BE/GOV của task khác hoặc bằng chứng A0 DONE.

## 1. Hiện trạng đầu vào và mục tiêu

Independent audit trên checkout hiện tại chạy lại: Auth HTTP/unit 10/10, Node 68/68,
Testcontainers 36/36, governance 105/105, contract validate/check, boundaries và typecheck PASS.
Các số đó xác nhận những assertions hiện có, nhưng không bao phủ các đường âm dưới đây.

| Phát hiện có tái hiện | Bằng chứng | Hệ quả cho acceptance |
|---|---|---|
| JWT ký hợp lệ nhưng thiếu `exp` được verifier trả `verified` | [Adapter](../../server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier.ts), isolated signed-token probe | Không thực thi được giới hạn sau logout “chỉ đến expiry ngắn” khi claim vắng mặt |
| Successor sai taskId nhưng CLI validate exit 0; SHA giả được helper chấp nhận | [Runner](../../scripts/contracts.mjs), copied-manifest probe | `contracts:check` PASS chưa chứng minh frozen successor fail-closed |
| Năm unknown `kid` kích hoạt năm lần fetch JWKS | Adapter `cooldownDuration: 0`, local JWKS counter | Request chưa xác thực có thể tăng tải key endpoint |
| `AUTH_MODE` thiếu hoặc sai đi nhánh dev | [main](../../server/src/main.ts) `?? 'dev'` và `else` | Chưa đáp ứng mode explicit/fail-closed theo declared successor |
| Test 005/010 gọi repository, 009 gọi verifier | [Auth test](../../tests/auth.test.ts), [DB test](../../tests/database/auth.test.ts) | Task matrix hiện gắn nhãn HTTP vượt quá assertions thực tế |
| Copied teamwork docs có 24 broken links; `git diff --check` đỏ trên handoff | [Audit evidence](../../tasks/AUTH-REMEDIATION-PLAN-01.md#independent-audit-20261010) | Repo docs/scope gate hiện chưa sạch |

Probe dùng **bản sao** contract và loopback JWKS; không đổi manifest, runtime hay shared Neon.
Original task files ghi AUTH-CONTRACT-01 FROZEN và AUTH-BE-01 DONE là báo cáo lịch sử; không
viết lại chúng để xóa dấu vết. Current-state hiện phải nói **IMPLEMENTED / independent acceptance
PARTIAL** cho BE Auth, trong khi toàn bộ A0 còn chờ FE/INTEGRATION.

## 2. Thứ tự task và quyền sở hữu

| Thứ tự | Task đề xuất / owner | Nội dung và gate ra |
|---|---|---|
| C1 | `AUTH-CONTRACT-GUARD-02` / CONTRACT-SHARED | Sửa validator để successor FROZEN bắt buộc hiện diện, SHA predecessor được kiểm tra, mọi parse/validation error lan đến CLI; giữ old frozen/OpenAPI read-only. AUTH-CG-001..010 PASS |
| C2 | `AUTH-CONTRACT-ACTIVATE-03` / CONTRACT-SHARED | Review phiên bản active security metadata, lỗi HTTP 401/404/409/503, exact TTL/tolerance, JWKS override/trust và rollout; tạo successor revision/version plan nếu cần rồi đồng bộ public OpenAPI/consumer. AUTH-CA-001..004 PASS. Bắt buộc có explicit CONTRACT authority trước khi sửa frozen wire |
| B | `AUTH-BE-02` / BE | Viết tests mới + genuine pre-change RED; sau C2 sửa verifier/config/composition/provisioning tối thiểu. AUTH-BE-02-TC-001..014 và 13 case cũ PASS, focused rồi regression/DB gates PASS |
| G | `AUTH-GOV-LINK-02` / GOVERNANCE_POLICY | Sửa đúng 24 copied-skill destinations, xử lý whitespace handoff sau review, không đổi product code/oracle. AUTH-GV-001..003 PASS |
| V | `AUTH-AUDIT-CLOSURE-02` / GOVERNANCE_POLICY, BE/CONTRACT reviewers | Tự chạy lại CLI, negative probes, HTTP + owned DB tests, docs/scope; so actual diff/manifest. Chỉ sau PASS mới cập nhật current-state verified claims; chưa tuyên bố A0 full product DONE từ BE-only work |

C1 và G có thể được chuẩn bị song song trong **checkout tách riêng** hoặc tuần tự ở checkout
chung, không cùng sửa index/HEAD một lúc. C2 nhận C1 guard đã PASS. B có thể viết test fixtures
độc lập trước C2 nhưng không chốt expected values của TTL/JWKS URL/HTTP codes trước CONTRACT.
Final V chờ C1+C2+B+G. Không chạy provider live hoặc ghi shared Neon để thay Testcontainers.

## 3. Candidate task scopes và các ranh giới cứng

Đây là phạm vi đề xuất cho spec tương lai, chưa tạo READY task hay cấp mutation quyền hôm nay.

| Task | Primary expected paths | Hard protected / support notes |
|---|---|---|
| C1 guard | `scripts/contracts.mjs`, `tests/governance/control-script-contract.test.mjs`, task spec, docs giải thích thuật toán nếu cần | Cả hai frozen manifests, `contracts/openapi/**`, `contracts/schemas/**`, generated output và runtime. `contract_mutation: false` nếu chỉ sửa validator/tooling; owner SHARED review |
| C2 activation | Exact public OpenAPI security/error paths, reviewed **new successor revision** (nếu cần), `scripts/contracts.mjs`, governance contract tests, generated types **chỉ khi regenerate có drift**, task spec | `contracts/frozen/control-script-v1.json` và `contracts/frozen/auth-contract-v1.json` là historical protected. Không mở `contracts/**` toàn cục; compatibility/version plan phải nêu từng semantic delta |
| B runtime | Supabase verifier, explicit auth config/composition trong `server/src/main.ts` hoặc config module, `server/src/fastify-app.ts`, targeted user repo, `tests/auth.test.ts`, `tests/auth-config.test.ts`, `tests/database/auth.test.ts`, task spec | Contracts/AI/FE, production secrets, migrations; package change chỉ khi có dependency thật được duyệt. Không nới shared Error schema để qua test |
| G links | Bốn copied skill files dưới `.agents/teamwork/tester_auth_1/skills/` và `tester_verify_auth_1/skills/`, `handoff.md` nếu whitespace phải sửa, task spec | Giữ bytes ngoài đích link/whitespace; không diễn giải lại historical prompts/approvals |
| V close | Scope-bound review record, affected living `docs/report/current-state.md` và links trong docs registry/plan nếu stale | Original task reports, frozen sources và product code read-only trong task V |

Nếu C2 không được duyệt, vẫn có thể hoàn thành C1/B fixes theo những phần không phụ thuộc,
nhưng **không** gọi public A0 contract/activation đồng bộ. Một library hoặc metadata trong task
không được tự cấp phép đổi các source contract đã frozen.

## 4. Guard CONTRACT cần sửa chính xác thế nào

[Test Contract AUTH-CG-001..010](../quality/auth-remediation-test-contract.md#contract-guard-cases--proposed-auth-contract-guard-02)
buộc cả helper và `npm.cmd run contracts:validate/check` fail với predecessor/successor giả.
`runContracts` chỉ được bỏ qua file thật sự optional theo authority; successor đã FROZEN phải có,
JSON hợp lệ và mọi ordinary Error phải exit nonzero. Helper kiểm tra taskId/schemaVersion/path,
baselineSecurity và SHA của **nội dung predecessor**, không chỉ so hai chuỗi manifest.

Định nghĩa thuật toán SHA trước khi code: giá trị hiện tại `44c39500…` là SHA-256 UTF-8 của
source đang dùng LF, khác SHA của object JSON sắp khóa. Để checkout CRLF/LF không sinh false
drift, phương án đề xuất là normalize CRLF→LF trước SHA; C1 phải test positive cả hai EOL,
negative khi nội dung đổi. Nếu CONTRACT chọn raw-byte SHA, phải pin checkout representation
và chấp nhận trade-off; không tự đổi ý nghĩa trường `sha256` trong code.

Public OpenAPI hiện vẫn mô tả local dev bearer, trong khi Auth successor mô tả Supabase/dev.
C1 guard không được giả vờ hai nguồn đã đồng bộ. C2 cần explicit active-revision strategy:
giữ predecessor/history kiểm chứng được, chỉ cho phép auth delta đã review, ràng buộc
successor security/error/config với nguồn hoặc revision đã duyệt và giữ old Script operations/
definitions không drift. C2 không sửa hash trong manifest cũ để làm validator xanh.

## 5. Backend behavior và bằng chứng testcase-first

[AUTH-BE-02-TC-001..014](../quality/auth-remediation-test-contract.md#backend-behavior-cases--proposed-auth-be-02)
định nghĩa Given/When/Then/DB effects/mapping. B1 của task BE tương lai phải ghi content hash của
matrix sau C2, viết tests **trước** runtime edit, chạy từng case bằng fixture hợp lệ và lưu RED
theo assertion hành vi. Thiếu import/module hoặc Docker down là setup failure, không được gọi RED.

Ưu tiên behavior:

1. Token ký đúng nhưng thiếu `exp` bị 401. Sau khi chốt TTL, token có `exp` quá xa hoặc thiếu
   claim cần tính maximum age cũng bị chặn. Test ranh giới `exp` với clock tolerance bằng đồng hồ
   điều khiển, không ngủ chờ. Policy logout A còn giữ token cũ hợp lệ đến thời hạn được chốt.
2. Chỉ `AUTH_MODE=dev|supabase` explicit được chấp nhận. Missing/typo phải fail trước DB/listen,
   kể cả khi `RECUT_DEV_TOKEN` tồn tại. Supabase mode phải đủ issuer/audience, valid tolerance
   và JWKS endpoint theo policy C2; không default dev hoặc silently accept dev identity.
3. Unknown `kid` không gây một remote JWKS fetch cho mỗi request. Có giới hạn cooldown và
   bounded rotation delay; test cả outage lạnh 503 lẫn healthy unknown kid 401. Reset JWKS
   stub/counter giữa cases, không để rotation test phụ thuộc test trước.
4. HTTP + PostgreSQL trong **cùng test** cho email collision 409 và disabled user 401; snapshot
   trước/sau. Hai first-request actor phải có barrier/lock evidence khi gọi là race proof.
   Direct repository tests vẫn giữ nhưng không được đổi nhãn thành HTTP proof.
5. Capture public Error và logs cho 401/409/503/5xx. Không leak token/email/JWKS/SQL. Rerun
   Product/Profile/Setup/Angle/Job P0 và các negative ownership/idempotency cases đã có.

`server/src/main.ts` hiện vẫn provision dev user trước khi chọn app; C2/B xác định chính sách
real mode có được tạo fixed dev row hay không. User-status cache không được thêm nếu acceptance
yêu cầu disabled vừa commit sẽ chặn request mới. JWT JWKS cache khác status cache.

## 6. Bằng chứng sạch và báo cáo tiến độ

Với **mỗi task mới**, tạo exact task spec/owner/protected paths theo AGENTS; đọc initial `git status`
và hash của affected dirty files, rồi chạy `npm.cmd run task:check -- --task <ID> --snapshot
.agent-runs/<ID>/scope-baseline.json` **trước edit**. Sau edit dùng `--baseline` và inspect diff.
Các path từ task khác phải giữ content baseline; không đổi manifest để xóa vi phạm. Scope checker
chỉ chứng minh path/content local, không chứng minh authority hay thứ tự thời gian.

`AUTH-CONTRACT-01` và `AUTH-BE-01` hiện chỉ có metadata validation PASS; audit không tìm thấy
reviewed original scope manifests để chứng minh phạm vi/chronology hồi tố. Đừng viết “original
scope PASS” từ snapshot của remediation. Báo cáo cũ ghi 005/010/009 là HTTP trong khi source
chỉ gọi repository/verifier; giữ reports như lịch sử và ghi nhãn evidence hiện hành đúng ở V.

Run matrix cuối sau relevant fixes (không gọi shared `.env` như fixture):

```text
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run test:governance
node --import tsx --test tests/auth.test.ts tests/auth-config.test.ts
node --import tsx --test --test-concurrency=1 tests/database/auth.test.ts
npm.cmd run test
npm.cmd run db:test
npm.cmd run boundaries:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run docs:check
npm.cmd run db:check
npm.cmd run build
git diff --check
```

Only run candidate test paths after they exist. Record exact exit, total/pass/fail/skipped,
case coverage and isolated container/JWKS provenance. `test:frontend` is also required if C2
changes public generated types/consumer expectations. Live Supabase Auth/browser login remains
separate FE/INTEGRATION proof; BE-only PASS không tự hoàn thành A0 end-to-end.

G cần sửa chính xác 24 link trong bốn copied skill files; `docs:check` hiện FAIL. Teamwork
handoff có whitespace khiến `git diff --check` đỏ, cần review cách giữ Markdown line breaks
trước khi sửa. V chỉ đánh dấu AUTH backend VERIFIED khi C1+C2+B+G cases/gates đều PASS,
independent reviewer rerun và living state được thay đúng facts tại thời điểm đó.

## 7. Trạng thái hoàn thành

**Kế hoạch này:** SPECIFIED, automation/baseline NOT_RUN. **Runtime hiện tại:** IMPLEMENTED,
existing suites PASS, independent security/contract acceptance PARTIAL. **Task cũ:** giữ
AUTH-CONTRACT-01 FROZEN và AUTH-BE-01 DONE như historical report; current-state ghi giới hạn
đã được audit. **Tương lai:** không công bố “VICTORY” hoặc mở real-auth multi-user dựa riêng vào
số lượng test xanh. Cần source-bound negative-case proof và scope/docs gates đúng authority.
