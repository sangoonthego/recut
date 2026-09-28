# ReCut Documentation

> **SOT:** Documentation registry and precedence.
> **Does not own:** Detailed topic rules.
> **Depends on:** None.

ReCut documentation is modular. Each topic has exactly one Source of Truth
(SOT); entry files and dependent documents link to it instead of redefining it.

| Topic | Source of Truth |
|---|---|
| Product scope | [`product/product-scope.md`](product/product-scope.md) |
| Pipeline semantics | [`product/pipeline-contract.md`](product/pipeline-contract.md) |
| Application architecture | [`architecture/app-architecture.md`](architecture/app-architecture.md) |
| Canonical demo data | [`demo/canonical-demo.md`](demo/canonical-demo.md) |
| Demo presentation | [`demo/demo-walkthrough.md`](demo/demo-walkthrough.md) |
| UI/UX system | [`engineering/design-system.md`](engineering/design-system.md) |
| Physical boundaries and vocabulary | [`engineering/project-structure.md`](engineering/project-structure.md) |
| Technology selection and version policy | [`engineering/tech-stack.md`](engineering/tech-stack.md) |
| API conventions and workflow | [`engineering/api-contract.md`](engineering/api-contract.md) |
| Wire schemas | [`../contracts/README.md`](../contracts/README.md) |
| Database V1 implementation direction | [`../database/README.md`](../database/README.md) |
| Development workflow | [`engineering/development-conventions.md`](engineering/development-conventions.md) |
| Current project state | [`report/current-state.md`](report/current-state.md) |
| Implementation roadmap | [`implementation/implementation-roadmap.md`](implementation/implementation-roadmap.md) |
| QA | [`quality/qa-strategy.md`](quality/qa-strategy.md) |

## Precedence

1. Explicit user task
2. [`AGENTS.md`](../AGENTS.md)
3. Topic-specific SOT
4. Existing implementation
5. [`docs/report/current-state.md`](report/current-state.md) (current living snapshot)
6. Non-SOT reference material and implementation reports
