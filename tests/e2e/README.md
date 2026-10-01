# Browser E2E

Purpose: prove the user-visible Product Information → Product Profile slice across the real local HTTP/database boundary.

`product-profile.spec.ts` creates a Product, observes generated Profile state, reloads by project URL, confirms the Profile, reloads again, and captures the approved workspace at four target viewports. The suite uses the deterministic fake provider and a local non-production token injected by the Vite preview proxy.

Run with `npm run test:e2e` while the project PostgreSQL service is healthy. Browser artifacts live under ignored Playwright output folders.
# Creative Angle runtime

`creative-angle.spec.ts` runs the confirmed Profile → confirmed Setup → three angles →
reload → ONE confirmation → reload workflow with real Fastify/PostgreSQL and the production
bundle. It asserts no page errors and captures light/dark at 375×812, 768×1024, 1440×900 and
1920×1080. `RECUT_E2E_FRONTEND_PORT` optionally isolates preview from an existing dev session;
default remains 5173, API remains 3001. Tests never reuse a user's server implicitly.
