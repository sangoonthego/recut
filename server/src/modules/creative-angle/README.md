# Creative Angle domain boundary

Purpose: repository contract and generated-type domain snapshots for one project-scoped
Creative Angle decision. Source of truth: [pipeline](../../../../docs/product/pipeline-contract.md),
[contracts](../../../../contracts/README.md), [Database V1](../../../../database/README.md).

- Interfaces: CreativeAngleRepository; AngleJob; CreativeAngleStateError.
- Responsibilities: owner-scoped context, durable generations, immutable candidate content,
  active-batch ONE confirmation, history, job/run transitions.
- Dependencies: generated public/internal types and provider descriptor type only.
  HTTP → workflow → this contract; PostgreSQL infrastructure implements it.
- Invariants: latest Profile and latest Setup must be approved; generation snapshots both IDs.
  Three positions are display order, not rankings. Exactly one selected row in active batch.
  Reconfirm same choice is idempotent; different choice needs new generation. Older selections
  remain immutable references, never interpreted as multiple active choices.
- Non-responsibilities: provider calls, UI, Control Script, observed campaign outcomes.
- Testing: contract/provider/HTTP tests and real PostgreSQL concurrency, stale context,
  retry/recovery, ownership and append-only history.
- Forbidden: raw Drizzle rows as DTOs, browser business state, direct database writes by AI,
  fabricated claims/performance scores, overwriting selected historical batches.
