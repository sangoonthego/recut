# ReCut

Creative Performance OS for short-form Beauty/Skincare advertising. ReCut's primary
Generation flow is Product Information → Product Profile → Creative Setup → Creative Angle
→ Control Script/Storyboard → Controlled Video Variants → Review/Export/Test. The Optimizer
demo remains available.

ReCut enforces one hypothesis, one intervention and one changed variable with explicit
locked variables. Correlation and performance priors are evidence, not causal truth or
guaranteed uplift.

## Architecture and selected stack

- `src/`: React 18 + Vite 5 + TypeScript frontend; Zustand holds local/demo state. The
  generated OpenAPI/fetch client is present but the demo is not yet backend-connected.
- `server/`: Node/TypeScript modular monolith. It currently runs on native Node HTTP with a
  durable single-process JSON adapter. Node 24 LTS + Fastify 5 is the accepted production
  target.
- `contracts/`: canonical OpenAPI 3.1 and JSON Schema 2020-12, Ajv runtime validation and
  generated TypeScript types.
- `database/`: protected 23-table logical PostgreSQL V1. PostgreSQL 18 + Drizzle +
  `node-postgres`, pgvector and pg-boss are accepted but not implemented.
- `ai/`: current deterministic TypeScript capabilities. Node owns orchestration; future local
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

The UI is a deterministic local demo and needs no backend or AI account. To run the optional
local API/worker, follow [server setup](server/README.md). No PostgreSQL, queue, object store
or Python product environment is provisioned yet.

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

This repository is still an architecture foundation: production persistence, identity,
framework migration, FE/BE integration, real AI providers and video generation remain staged
implementation work.
