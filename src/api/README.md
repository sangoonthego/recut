# Frontend API boundary

Purpose: provide the thin generated-type fetch client, server-state query keys/hooks, and explicit DTO→view mapping.

Source of truth is `contracts/openapi/public.json`; `contracts/generated/public.ts` is generated and never hand-edited. TanStack Query owns Product/Profile/job snapshots and refresh recovery. This folder may depend on generated public DTOs, browser fetch, and view models; it must not depend on Drizzle, backend modules, internal AI contracts, or provider SDKs.

Tests cover request paths, pending/success/error states, cache invalidation, and recovery by project identity.
