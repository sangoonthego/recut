# ReCut Documentation

> **SOT:** Documentation registry and precedence.
> **Does not own:** Detailed topic rules.
> **Depends on:** None.

ReCut documentation is modular. Each topic has exactly one Source of Truth
(SOT); entry files and dependent documents link to it instead of redefining it.

## Task-based reading routes

Agent bắt đầu ở [AGENTS](../AGENTS.md) để biết authority/thứ tự đọc, dùng bảng này để tìm đúng
chủ đề, rồi theo `required_reading` và `referenced_contracts` của active task. Bảng định tuyến
không miễn đọc scoped AGENTS, contract hoặc phần bắt buộc. Read-only investigation có thể dùng
bảng để xác định scope trước khi có implementation task.

| Bạn đang làm gì? | Nơi đọc theo chủ đề | Đọc thêm khi nào? |
|---|---|---|
| Xem trạng thái / chọn việc tiếp | [current-state §1](report/current-state.md#1-current-phase), [§4](report/current-state.md#4-current-blockers), [§9](report/current-state.md#9-next-concrete-step); [backend plan](implementation/backend-plan.md#3-thứ-tự-thực-hiện) | Task closure/test evidence nếu cần xác minh PASS; roadmap khi quyết định thay đổi phase |
| A0 Backend Auth | [BE handoff + case mapping](implementation/auth-be-plan.md), [AUTH-BE-02 evidence](../tasks/AUTH-BE-02.md), [Test Contract](quality/auth-remediation-test-contract.md) | BE Auth DONE với HTTP/PostgreSQL/docs PASS; báo cáo cũ được giữ theo lịch sử. Google/browser integration thuộc owner riêng |
| BE Product/Profile, Setup hoặc Angle | [slice registry](implementation/slices/README.md), owning workflow/module README; [server AGENTS](../server/AGENTS.md), [source AGENTS](../server/src/AGENTS.md) | [API conventions](engineering/api-contract.md), [backend Test Contract](quality/backend-test-contract.md), [DB guide](../database/README.md) theo affected use case |
| Job P0 / retry-cancel regression | [BE-02 closure](../tasks/JOB-REGRESSION-BE-02.md#closure-report--2026-10-09), [JR oracle](quality/job-regression-test-contract.md), [JRR oracle](quality/job-regression-remediation-test-contract.md) | [BE-01](../tasks/JOB-REGRESSION-BE-01.md) khi cần lịch sử PARTIAL; không dùng báo cáo cũ để phủ nhận closure mới |
| Control Script | [semantics/handoff](product/control-script-contract.md), [freeze](../contracts/frozen/control-script-v1.json), [BE packages](implementation/backend-plan.md#5-p1--work-packages-cho-cs-be-01) | Internal AI IO/AI handoff khi nối provider; FE docs chỉ khi có integration scope |
| Public/internal contract | [registry/lifecycle](../contracts/README.md), [contracts AGENTS](../contracts/AGENTS.md), [API foundation](architecture/api-contract-foundation.md) và exact OpenAPI/schema definitions task nêu | Consumers/digests/codegen tooling nếu cần evolve/activate; generated files là derived output |
| DB/migration/Neon | [database AGENTS](../database/AGENTS.md), [database guide](../database/README.md), [required metadata](../database/README.md#required-migration-metadata), [Neon limits](../database/README.md#neon-shared-development-database) | [NEON-DB-01](../tasks/NEON-DB-01.md), [DB-MIGRATION-META-01](../tasks/DB-MIGRATION-META-01.md) khi cần provenance; không đọc credentials để tìm docs |
| FE/UI/API integration | [src AGENTS](../src/AGENTS.md), [design system](engineering/design-system.md), [API README](../src/api/README.md), relevant feature SOT | [code organization](architecture/code-organization.md) trước source placement; [QA](quality/qa-strategy.md) cho visual/browser acceptance |
| AI capability/provider | [ai AGENTS](../ai/AGENTS.md), [ai README](../ai/README.md), exact internal IO và relevant feature SOT | BE workflow/persistence để hiểu handoff, không suy quyền sửa owner khác |
| Governance/scope/docs | [execution policy](architecture/agent-execution-policy.md), [tasks README](../tasks/README.md), [ownership](implementation/ownership.md), relevant checker | Historical task evidence chỉ khi giải quyết scope/authority discrepancy |

### Bounded lookup

1. Xác định task/owner và section cần đọc từ bảng; không nạp toàn bộ `docs/` hoặc toàn bộ task history.
2. Dùng `rg --files docs tasks` để tìm tên và `rg -n '^#{1,3} ' <file>` để xem headings.
   Đọc đầy đủ section liên quan cùng các dependency bắt buộc; mở rộng theo link khi cần.
3. Ghi nguồn theo path + section/revision trong plan/testcase. Nếu hai tài liệu khác nhau,
   dùng authority order của AGENTS và đọc SOT gốc trước khi quyết định.
4. `ACCEPTED`/`USER_SELECTED` nói về hướng đã chọn; `PROPOSED`/`OPEN` chưa được chốt;
   `FROZEN` phải có contract authority; `VERIFIED` phải gắn evidence. Task DONE planning không
   có nghĩa runtime DONE. Current-state/table routes không cấp quyền sửa file.

### Khi cập nhật tài liệu

- Sửa quyết định tại đúng topic SOT; nơi khác dùng link và tóm tắt ngắn. Không tạo thêm authority order.
- Kế hoạch chi tiết ở feature plan; entrypoint/index chỉ chỉ đường. Giữ guide cũ có giá trị,
  ghi rõ phạm vi/history để agent không nhầm nó với nguồn hiện hành.
- Cập nhật liên kết ở registry/slice khi thêm feature guide; task spec phải khai báo đúng
  required reading. Current-state chỉ cập nhật facts và planning focus đã xác nhận.
- Chạy `docs:check` và task scope cho sửa docs. Link checker hiện kiểm tra file đích, chưa chứng minh
  anchor/ý nghĩa; review headings và tính nhất quán của hướng đi vẫn cần làm.

## Topic registry

| Topic | Source of Truth |
|---|---|
| Repository agent governance / authority | [`../AGENTS.md`](../AGENTS.md) |
| Autonomous agent execution / recovery | [`architecture/agent-execution-policy.md`](architecture/agent-execution-policy.md) |
| Path ownership | [`implementation/ownership.md`](implementation/ownership.md) |
| Task scope / templates / scope checks | [`../tasks/README.md`](../tasks/README.md) |
| Feature slice registry | [`implementation/slices/README.md`](implementation/slices/README.md) |
| Product scope | [`product/product-scope.md`](product/product-scope.md) |
| Pipeline semantics | [`product/pipeline-contract.md`](product/pipeline-contract.md) |
| Control Script / Storyboard V1 semantics and handoff | [`product/control-script-contract.md`](product/control-script-contract.md) |
| A0 auth planning / backend work packages (not frozen) | [`implementation/auth-be-plan.md`](implementation/auth-be-plan.md); accepted technology/logout direction stays in tech-stack §13 |
| Application architecture | [`architecture/app-architecture.md`](architecture/app-architecture.md) |
| Canonical demo data | [`demo/canonical-demo.md`](demo/canonical-demo.md) |
| Demo presentation | [`demo/demo-walkthrough.md`](demo/demo-walkthrough.md) |
| UI/UX system | [`engineering/design-system.md`](engineering/design-system.md) |
| Physical boundaries and vocabulary | [`engineering/project-structure.md`](engineering/project-structure.md) |
| Technology selection and version policy | [`engineering/tech-stack.md`](engineering/tech-stack.md) |
| API conventions and workflow | [`engineering/api-contract.md`](engineering/api-contract.md) |
| Audited API inventory / data boundaries / compatibility | [`architecture/api-contract-foundation.md`](architecture/api-contract-foundation.md) |
| Wire schemas | [`../contracts/README.md`](../contracts/README.md) |
| Database V1 implementation direction | [`../database/README.md`](../database/README.md) |
| Development workflow | [`engineering/development-conventions.md`](engineering/development-conventions.md) |
| Current project state | [`report/current-state.md`](report/current-state.md) |
| Implementation roadmap | [`implementation/implementation-roadmap.md`](implementation/implementation-roadmap.md) |
| QA | [`quality/qa-strategy.md`](quality/qa-strategy.md) |
| Backend testcase-first acceptance workflow | [`quality/backend-test-contract.md`](quality/backend-test-contract.md) |

Kế hoạch giao việc BE: [backend-plan.md](implementation/backend-plan.md). Đây là kế hoạch thực thi
được suy ra từ roadmap và các contract đã freeze; các task tương lai vẫn cần scope riêng trước triển khai.
BE Auth hiện đã có [runtime/DB evidence](../tasks/AUTH-BE-02.md). Hướng dẫn và quyết định đang áp dụng
được gộp trong [auth-be-plan.md](implementation/auth-be-plan.md); kế hoạch/review cũ chỉ là lịch sử,
không dùng các giá trị OPEN cũ để phủ nhận Auth v2 đã frozen. [A0 liên owner](implementation/auth-plan.md)
giữ bối cảnh bàn giao; browser/Google integration chưa được chứng minh bằng BE fixtures.
Job P0 đã nghiệm thu theo [BE-02 closure](../tasks/JOB-REGRESSION-BE-02.md#closure-report--2026-10-09).
[Hướng dẫn Job BE đã gộp](implementation/job-regression-be-plan.md) trỏ về [JR](quality/job-regression-test-contract.md)
và [JRR](quality/job-regression-remediation-test-contract.md); [BE-01 PARTIAL](../tasks/JOB-REGRESSION-BE-01.md) vẫn giữ nguyên lịch sử.

## Precedence

The canonical authority and reading order are defined only in [AGENTS.md](../AGENTS.md).
Governance/architecture, frozen contracts and feature semantics constrain an active task;
implementation and current-state are evidence, not scope authority. Explicit human authorization
to revise a rule/contract requires resolving the conflict and the corresponding task, not silently
crossing another layer. This registry locates SOTs; it does not maintain a competing precedence list.
