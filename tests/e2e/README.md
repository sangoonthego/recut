# Browser E2E

Purpose: prove the approved five-step UX across the real local HTTP/database boundary:
Sản phẩm → Thiết lập creative → Creative Angle → Script & Storyboard → Biến thể.

`product-flow.ts` observes the UI's real job acceptance and automatic Profile confirmation.
It verifies persisted Profile identity, provenance, successful job/result, immutable approval,
the downstream Setup prerequisite and hard-reload recovery using existing public API reads.
It never creates or confirms the Profile on behalf of the UI. There is no standalone Profile
step or legacy review-route bypass. `product-profile.spec.ts` captures the resulting Setup
workspace at four target viewports in both themes. `creative-setup.spec.ts` retains draft saving,
current unsaved-value confirmation, approved-version/readiness and reload coverage.
The suite uses the deterministic fake provider and a local non-production token injected by
the Vite preview proxy.

Run with `npm run test:e2e` while the project PostgreSQL service is healthy. Browser artifacts live under ignored Playwright output folders.
## Creative Angle runtime

`creative-angle.spec.ts` separates two guarantees:

- The UI flow selects a presented direction, explicitly continues, and must persist ONE
  confirmed backend Angle and recover readiness after reload. Four-card presentation does
  not authorize replacing persisted approval with local selection. This test must fail if
  the routed UI does not use the existing backend API; it is not skipped or marked expected-fail.
- A separately labelled public-API regression preserves three-candidate generation,
  regeneration, immutable context IDs, ONE confirmation and hard-reload persistence. Its
  success is not evidence of UI integration.

Tests use real Fastify/PostgreSQL and the production bundle. UI captures light/dark at
375×812, 768×1024, 1440×900 and 1920×1080. `RECUT_E2E_FRONTEND_PORT` isolates an existing dev session;
default remains 5173, API remains 3001. Tests never reuse a user's server implicitly.
