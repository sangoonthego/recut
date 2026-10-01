# Frontend API boundary

Purpose: provide the thin generated-type fetch client, server-state query keys/hooks, and explicit DTO→view mapping.

Source of truth is `contracts/openapi/public.json`; `contracts/generated/public.ts` is generated and never hand-edited. TanStack Query owns Product/Profile/job snapshots and refresh recovery. This folder may depend on generated public DTOs, browser fetch, and view models; it must not depend on Drizzle, backend modules, internal AI contracts, or provider SDKs.

Tests cover request paths, pending/success/error states, cache invalidation, and recovery by project identity.

`creative-angle-hooks.ts` owns integrated angle snapshots, queued/running polling,
generation/confirmation and existing job retry/cancel commands. Tentative selection stays
page-local; confirmed selection/history are backend snapshots. Generate keys survive ambiguous
retries in memory. Refresh never generates automatically. The explicit demo route stays separate.

## Error ownership

- `client.ts` reads status, content type and body text before parsing. Empty, non-JSON, malformed, aborted, timed-out and network responses become `PublicApiError`; native browser parser errors never leave this boundary.
- `errors.ts` owns stable transport codes and Vietnamese user-facing localization. Backend `message` values are neutral diagnostics, not the frontend localization source of truth.
- Pages choose inline/toast/retry presentation through `toUserFacingError(error, context)`. Raw `Error.message` must never be rendered as end-user copy.
- `retryable` controls automatic query retry and recovery actions. Mutations are not retried automatically because they may have persisted partial state.
- Server `requestId` values may be shown only as secondary support information. Causes and response bodies remain diagnostic-only.
- Sonner is the active application notification mechanism. Legacy Radix toast primitives may remain for compatibility but must not own new application notifications.
