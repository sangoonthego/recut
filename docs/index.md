# ReCut Documentation

> **SOT:** Documentation registry and precedence.
> **Does not own:** Detailed topic rules.
> **Depends on:** None.

ReCut documentation is modular. Each topic has exactly one Source of Truth
(SOT); entry files and dependent documents link to it instead of redefining it.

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

## Precedence

The canonical authority and reading order are defined only in [AGENTS.md](../AGENTS.md).
Governance/architecture, frozen contracts and feature semantics constrain an active task;
implementation and current-state are evidence, not scope authority. Explicit human authorization
to revise a rule/contract requires resolving the conflict and the corresponding task, not silently
crossing another layer. This registry locates SOTs; it does not maintain a competing precedence list.
