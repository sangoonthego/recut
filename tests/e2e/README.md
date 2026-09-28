# Browser E2E

Purpose: prove the user-visible Product Information → Product Profile slice across the real local HTTP/database boundary.

`product-profile.spec.ts` creates a Product, observes generated Profile state, reloads by project URL, confirms the Profile, reloads again, and captures the approved workspace at four target viewports. The suite uses the deterministic fake provider and a local non-production token injected by the Vite preview proxy.

Run with `npm run test:e2e` while the project PostgreSQL service is healthy. Browser artifacts live under ignored Playwright output folders.
