# ReCut

Creative Performance OS for short-form Beauty/Skincare ads. Current focus:
Generation — product information → profile → creative setup → angle → control
script/storyboard → controlled variants → review/export/test.
The Optimizer demo remains. Evidence is not causation; one experiment changes one variable.

## Run

Node 22+, from the repository root:

```text
npm install
npm run dev
```

UI remains a deterministic local demo; no backend or AI account is required.
Optional API/worker: [server setup](server/README.md).

## Boundaries

- `src/`: React/Vite/Zustand frontend, fixtures and opt-in public client.
- `server/`: modular monolith, ownership, validation, durable async jobs.
- `ai/`: stateless simulation capabilities; no trained video model/renderer.
- `contracts/`: canonical OpenAPI 3.1 / JSON Schema and generated types.
- `scripts/`: validation and explicit media maintenance.

Start at the [documentation registry](docs/index.md),
[architecture](docs/architecture/app-architecture.md) and
[development conventions](docs/engineering/development-conventions.md).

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

After an intentional contract change, run `npm run contracts:generate`.
`npm run media:download` is only for intentional asset refresh.

This is not production infrastructure. Local identity/JSON storage and deterministic
adapters require production replacements. FE guards/refresh persistence and real video
generation remain integration work: see the [roadmap](docs/implementation/implementation-roadmap.md).
