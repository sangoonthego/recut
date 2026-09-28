# ReCut

Creative Performance OS for short-form Beauty/Skincare advertising. ReCut's primary
Generation flow is Product Information → Product Profile → Creative Setup → Creative Angle
→ Control Script/Storyboard → Controlled Video Variants → Review/Export/Test. The Optimizer
demo remains available.

ReCut enforces one hypothesis, one intervention and one changed variable with explicit
locked variables. Correlation and performance priors are evidence, not causal truth or
guaranteed uplift.

## Architecture and selected stack

- `src/`: React 18 + Vite 5 + TypeScript frontend. TanStack Query owns API-backed
  Product/Profile/job state; Zustand retains local UI and the separate legacy demo.
- `server/`: Fastify 5 TypeScript modular monolith with PostgreSQL repositories, Pino logging,
  explicit workflows, and an in-process Product Profile dispatcher.
- `contracts/`: canonical OpenAPI 3.1 and JSON Schema 2020-12, Ajv runtime validation and
  generated TypeScript types.
- `database/`: executable 23-table PostgreSQL 18 + pgvector physical model through Drizzle,
  `node-postgres`, and six reviewed migrations. pg-boss remains deferred.
- `ai/`: deterministic TypeScript capabilities plus an optional OpenAI adapter behind the same
  provider boundary. Node owns orchestration; future local
  ML/video work uses Python 3.12, PyTorch, Diffusers and PEFT behind an internal boundary.
- Media remains local in development; the target is private S3-compatible object storage.

The authoritative choices, rejected alternatives and staged migration plan are in the
[technology stack](docs/engineering/tech-stack.md). An accepted target is not evidence that
its packages or infrastructure are already installed.

## Repository layout

```text
src/          React frontend and public API client
server/       Backend modules, workflows, integrations and local worker
ai/           Stateless AI capabilities, providers and evaluation
contracts/    OpenAPI/JSON Schema sources and generated types
database/     Logical Database V1; future physical migrations
tests/        Cross-layer Node tests
docs/         Product, architecture, engineering, demo and QA SOTs
scripts/      Contract, boundary, docs and explicit media tooling
```

## Setup and run

Node 24 LTS is the selected next-phase baseline. The current foundation has also been
verified on Node 22.14.0; exact JavaScript packages come from `package-lock.json`.

```text
npm install
npm run dev
```

The legacy UI remains a deterministic local demo. The integrated Product Information → Product
Profile route requires local PostgreSQL and the Fastify process; follow [server setup](server/README.md).
The fake provider is the default and needs no AI account.

## Validate

```text
npm run lint
npm run typecheck
npm run test
npm run build
npm run contracts:validate
npm run contracts:check
npm run boundaries:check
npm run docs:check
npm run ai:check
```

After an intentional contract-source change, run `npm run contracts:generate` and commit the
generated result. `npm run media:download` is only for an intentional asset refresh.

## Canonical documentation

Start at the [documentation registry](docs/index.md), then read the
[architecture](docs/architecture/app-architecture.md),
[technology stack](docs/engineering/tech-stack.md),
[pipeline contract](docs/product/pipeline-contract.md) and
[development conventions](docs/engineering/development-conventions.md).

The Product Profile vertical slice is production-shaped but local-development scoped. Production
identity, a durable external dispatcher, object storage, deployed real-provider validation, and
video generation remain staged work.
