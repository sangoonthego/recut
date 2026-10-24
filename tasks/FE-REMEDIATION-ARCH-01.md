---
task_id: FE-REMEDIATION-ARCH-01
task_type: FE
owner: FE
feature: generation-frontend-remediation-and-layer-separation
status: PARTIAL
allowed_paths:
  - src/App.tsx
  - src/main.tsx
  - src/pages/UploadPage.tsx
  - src/pages/AnalyzePage.tsx
  - src/pages/ProductStagePage.tsx
  - src/pages/CreativeSettingsPage.tsx
  - src/pages/CreativeAnglePage.tsx
  - src/pages/GenerationUnavailablePage.tsx
  - src/api/product-profile.ts
  - src/api/product-profile-hooks.ts
  - src/api/creative-setup.ts
  - src/api/creative-setup-hooks.ts
  - src/api/creative-angle-hooks.ts
  - src/api/client.ts
  - src/api/errors.ts
  - src/layout/AppShell.tsx
  - src/layout/GenerationWorkflowShell.tsx
  - src/features/product/**
  - src/features/creative-setup/**
  - src/features/creative-angle/**
  - src/features/generation-workflow/**
  - src/app/**
  - src/infrastructure/http/**
  - tests/frontend/**
  - tests/e2e/baseline.config.ts
  - tests/e2e/frontend-baseline.spec.ts
  - tests/e2e/remediation.spec.ts
  - tasks/FE-REMEDIATION-ARCH-01.md
  - docs/report/current-state.md
  - docs/architecture/app-architecture.md
protected_paths:
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - scripts/**
  - tests/governance/**
  - tests/fixtures/**
  - src/data/**
  - src/store/**
  - src/components/ui/**
  - src/index.css
  - src/lib/theme.ts
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - package.json
  - package-lock.json
  - tasks/FE-BASELINE-01.md
  - tasks/GOV-FE-BASELINE-CLOSE-01.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/engineering/design-system.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/generated/public.ts
  - contracts/schemas/foundation.json
---

# FE-REMEDIATION-ARCH-01

## Objective

Explicit human attachment6f2a442d-2a99-4f12-b931-d0cbcc0d49b1 authorizes six sequential FE work packages, functional corrections then controlled Feature-first/FSL-lite migration. Subsequent explicit human integration approval authorizes separate verified baseline/FE local commits and final local merge after six-phase acceptance; remote push remains forbidden. GOV storage changes use the separately approved RECUT-DATA-BAN-01, never this FE scope.

## Context

Dedicated branch fe/remediation-arch-01 in .recut-data/fe-remediation-arch-01, based on approved shared HEAD9bf16bcd981d979361b3998a55f1283eb7bce508. Shared develop checkout's24 dirty FE/GOV baseline files are inherited without changing their content/authority; no secrets or local environment copied. Existing installed dependencies reused via node_modules junction, no installation. Original shared inventory is retained by orchestrator; immutable task scope captures inherited work before implementation.

Reading map: architecture FE placement/ownership/catalog and async sequences; pipeline Generation/five-step semantics; design preservation/theme/accessibility; QA static/visual; complete affected public DTO/operations and source. Backend implementation is not authorized.

## Audit Before Change

Verify source/callers, public lifecycle/confirmation/context contracts, original baseline tests, helpers/runner and isolated transport. Treat historical118 PASS/20 TODO and governance136 PASS as hypotheses until fresh runs. No normal workers or shared Neon mutations.

## Scope

| Phase | Work package | Acceptance |
|---|---|---|
|1|FE-PRODUCT-LIFECYCLE-01|Single authoritative submission controller; no exhaustion/failed confirm/stale job success; terminal states, unmount/project switch/duplicate/timeout recovery;010/016 and related011 acceptance|
|2|FE-PRODUCT-GROUNDING-01|Only user/trusted facts for real Product; URL metadata is not scraping; HTTPS/current public input limits; explicit demo preserved;007/008 acceptance|
|3|FE-SETUP-FIDELITY-01|Preserve contract-valid duration/tone/voiceConfig, draft/revision guards and identity;001/002/003 acceptance|
|4|FE-PRODUCT-RECOVERY-01|Restore persisted Product substates, legacy review, project isolation and dirty drafts;004/018 acceptance|
|5|FE-ANGLE-INTEGRATION-01|Real App route uses API-backed three-candidate/ONE-confirm state; demo stays local; unavailable Script disclosed, no fake success;005 acceptance|
|6|FE-ARCH-CORE-01|Migrate touched Product/Setup/Angle, app routing/layout and technical HTTP responsibilities; intentional public surfaces, no cycles/empty folders; regression preserved|

## Out of Scope

Backend Control Script implementation, schema/contracts/generated DTO/provider/auth changes, scraping, video rendering, unrelated demo reset/timer/mobile CTA defects, UI redesign, dependencies, governance checker bypass or historical task rewriting. No blind BE merge/cherry-pick.

## Allowed Paths

Expected FE sources/features/app/infrastructure, own tests/spec, current-state and necessary actual-placement prose are declared above. Source migration follows architecture catalog/ownership; preserve legacy facades only for actual callers. Architecture ownership table and policy are behavior-protected; only factual placement/catalog references may change.

## Protected Paths

Frontmatter is HARD_PROTECTED. Canonical fixtures/store/primitives/theme, shared contracts and accepted migrations remain unchanged. Existing baseline/GOV DONE records are hash-bound and cannot be edited. Original developer checkout source remains unchanged.

## Implementation Requirements

Execute each phase baseline → affected tests → minimal implementation → focused/full regression → architecture/scope review before next. One orchestration summary; no report family. Query owns server snapshots, local React drafts/selection, Zustand explicit demo only. Preserve approved UI and five visible/seven internal stages. Generate mocks from public contract, never invented readiness. Activate only corrected TODOs; retain all20 defect dispositions. Independent read-only review for high-risk phases. Permanent human storage ban supersedes historical .recut-data creation permission. Existing registered FE worktree may finish only this task before verified Git integration/official removal. Evidence uses external OS temp; original manifest is byte-preserved under archive/frontend/FE-REMEDIATION-ARCH-01/scope-baseline.json, never rewritten.

## Stop Conditions

Stop affected work package for protected dependency or unexplained regression; continue genuinely independent safe work only. No policy mutation to allow new DONE: existing checker requires separate reviewed closure authority, report that limitation if present after safe implementation. Stop after six in-scope packages or genuine HARD_STOP, not after an audit/plan.

## Validation Commands

Focused Vitest cases then npm run test:frontend, test:governance, lint, typecheck, boundaries:check, contracts:validate, contracts:check, docs:check; npm.cmd run task:check -- --task FE-REMEDIATION-ARCH-01 --base 75300f03d7cbff3e895afa7c1db0deaea83d4c22; git diff --check. This independently reviewed canonical baseline+GOV Git base preserves all FE deltas; original dirty manifest/HEAD/authority/ownership remain archived unchanged, not rebased to conceal work. Matching original24/GOV10 Git blobs were separately committed on FE branch without overwriting drafts. Isolated Playwright baseline/remediation at375/768/1440/1920/2560 light/dark, outputs external OS temp, no runtime env/proxy. Normal test:e2e/DB/live AI NOT_RUN unless independently isolated and verified; no shared writes.

## Acceptance Criteria

All six package gates and accepted regressions, exact contract fidelity/project context, no false success/fixture leak, recovery/draft safety, real Angle API authority, touched architecture separation, responsive rendered evidence with font/golden limits disclosed. Known unrelated defects retained individually; no unrelated production readiness. Final task closure must also satisfy existing lifecycle checker; no gate bypass.

## Final Report Format

One consolidated user sections A–H, all20 defect dispositions, actual source tree/layers/state, exact created/moved/modified/deleted versus inherited paths, commands/exits/counts, scope/protected hashes, visual/E2E limits, independent review, current-state YES/NO and smallest follow-up. Session checkpoint after every phase; no automatic approval pause between verified phases.

## Active teamwork summary

Reviewed pre-FE-commit comparison base75300f03d7cbff3e895afa7c1db0deaea83d4c22 contains only previously secured canonical baseline/GOV blobs plus approved test-only7bb6391 and exact canonical3 preservation blobs0064cb99. These separate commits exclude no FE implementation; all72 FE source/test/catalog/task deltas remain visible. Original52a comparison/original immutable manifest and new test-only snapshot remain archived unchanged. Six phases/source/focused/full/frontend/browser/static/GOV review acceptance passed; canonical validation and official cleanup remain next.

Final Phase6 acceptance VERIFIED after explicit narrow INTEGRATION approval: FE-REGRESSION-PATHS-01 checks actual Product page/controller pairs without changing original mapper/raw-message assertions or neighboring Backend cases. Immutable539-entry baseline delta exactly2 independently reviewed; focused12/12, full Node70/70 and fresh GOV138/138 PASS. Test-only local commit7bb6391e9acc4769a13663f1c07e374aaa920a14 contains no FE draft. All six FE packages now verified in existing worktree; no canonical merge/cleanup claim yet. Original FE manifest/reviewed52a baseline remain unchanged; later reviewed Git bases exclude only separately approved integration/GOV commits, never recapture implementation as baseline. Task status PARTIAL reflects pending canonical delivery/lifecycle recognition, not an unrun phase gate.

Pre-integration Phase6 checkpoint: implementation/source review PASS; acceptance was PARTIAL pending the subsequently approved cross-owner test-path repair. Architecture RED8; final frontend250 PASS/8 TODO across17 files; original Node mapper callers17/17; browser80/80 at375/768/1440/1920/2560 light/dark, representative captures inspected. Lint10 existing warnings, typecheck/test typecheck/boundaries/contracts validate/check/docs/scope/diff/build exit0; GOV138/138. Independent review confirms transferred orchestration/parser/class/copy unchanged;198 source files/410 static edges/zero cycles.164 protected raw hashes and first-match ownership section unchanged. Full npm test69/70 FAIL solely at tests/error-handling.test.ts:139, which reads removed src/pages/UploadPage.tsx and AnalyzePage.tsx. The BE-owned test is outside FE authority; narrowly scoped test-only INTEGRATION approval requested, no edit/waiver/comment facade trick. FE commit/merge/worktree removal/data deletion remain gated. Fonts/golden and real-backend/DB/provider E2E NOT VERIFIED.

Defect disposition:001/002/003 Setup fidelity;004/018 recovery;005 real Angle;006 honest real Script/Variants boundary;007/008 grounding;010/011/016 lifecycle fixed in worktree only.009 demo reset,012 Variants interval,013 Remake timeout,014 Auth timeout,015 Showcase second timeout,017 Upload object URL,019 demo Script375 CTA,020 demo Variants375 CTA remain outside scope, with8 TODOs retained.

Architecture/state: actual app router/providers/bootstrap/layouts; pure Product/Setup/Angle UI models, generated public DTO API mapping, Query orchestration/draft controllers and existing pages. Query owns persisted snapshots; React owns drafts/selection/lifetimes; Zustand explicit demo only. HTTP/parser/error-class owner is infrastructure/http; localized API facade and two named mapper facades retained for actual root Node callers. Generic primitives/theme/store/demo/Optimizer/auth unchanged; real Script/Variants unavailable, not implemented runtime. No source duplicates, empty future modules, new framework or handwritten public DTO.

Exact72 task-local filesystem paths against reviewed canonical52a6cc74:18 modified,43 added destinations/new files,11 removed old physical locations. Eleven removals move/extract into corresponding feature pages/queries or app layouts; no discarded unmerged source. Original24 BASELINE_APPROVED files remain separately committed; no unknown/developer/temp/secrets staged.
Modified: `docs/architecture/app-architecture.md`, `src/App.tsx`, `src/api/client.ts`, `src/api/creative-setup.ts`, `src/api/errors.ts`, `src/api/product-profile.ts`, `src/main.tsx`, `tests/e2e/baseline.config.ts`, `tests/e2e/frontend-baseline.spec.ts`, `tests/frontend/app-routing.test.tsx`, `tests/frontend/baseline-fixtures.ts`, `tests/frontend/creative-angle.test.tsx`, `tests/frontend/creative-setup-hooks.test.tsx`, `tests/frontend/creative-setup-mapping.test.ts`, `tests/frontend/generation-workflow.test.tsx`, `tests/frontend/product-profile-hooks.test.tsx`, `tests/frontend/product-submission.test.tsx`, `tests/frontend/query-lifecycle.test.tsx`.
Added destinations/new files: `src/app/bootstrap/start-frontend.tsx`, `src/app/layouts/AppShell.tsx`, `src/app/layouts/GenerationWorkflowShell.tsx`, `src/app/providers/AppProviders.tsx`, `src/app/router/AppRouter.tsx`, `src/features/creative-angle/api/angle-readiness.ts`, `src/features/creative-angle/index.ts`, `src/features/creative-angle/model/snapshot-equality.ts`, `src/features/creative-angle/pages/CreativeAnglePage.tsx`, `src/features/creative-angle/queries/creative-angle-hooks.ts`, `src/features/creative-angle/queries/use-angle-workspace.ts`, `src/features/creative-setup/api/creative-setup.ts`, `src/features/creative-setup/api/setup-readiness.ts`, `src/features/creative-setup/index.ts`, `src/features/creative-setup/model/setup-draft.ts`, `src/features/creative-setup/pages/CreativeSettingsPage.tsx`, `src/features/creative-setup/queries/creative-setup-hooks.ts`, `src/features/creative-setup/queries/use-setup-editor.ts`, `src/features/generation-workflow/index.ts`, `src/features/generation-workflow/pages/GenerationUnavailablePage.tsx`, `src/features/product/api/product-input.ts`, `src/features/product/api/product-profile.ts`, `src/features/product/api/profile-readiness.ts`, `src/features/product/index.ts`, `src/features/product/model/product-draft.ts`, `src/features/product/model/product-review.ts`, `src/features/product/pages/AnalyzePage.tsx`, `src/features/product/pages/ProductStagePage.tsx`, `src/features/product/pages/UploadPage.tsx`, `src/features/product/queries/product-profile-hooks.ts`, `src/features/product/queries/use-product-review.ts`, `src/features/product/queries/use-product-route.ts`, `src/features/product/queries/use-product-submission.ts`, `src/infrastructure/http/errors.ts`, `src/infrastructure/http/transport.ts`, `tasks/FE-REMEDIATION-ARCH-01.md`, `tests/e2e/remediation.spec.ts`, `tests/frontend/angle-integration.test.tsx`, `tests/frontend/architecture-core.test.ts`, `tests/frontend/product-grounding.test.tsx`, `tests/frontend/product-lifecycle.test.tsx`, `tests/frontend/product-recovery.test.tsx`, `tests/frontend/setup-fidelity.test.tsx`.
Removed old locations: `src/api/creative-angle-hooks.ts`, `src/api/creative-setup-hooks.ts`, `src/api/product-profile-hooks.ts`, `src/layout/AppShell.tsx`, `src/layout/GenerationWorkflowShell.tsx`, `src/pages/AnalyzePage.tsx`, `src/pages/CreativeAnglePage.tsx`, `src/pages/CreativeSettingsPage.tsx`, `src/pages/GenerationUnavailablePage.tsx`, `src/pages/ProductStagePage.tsx`, `src/pages/UploadPage.tsx`.

Historical151 UI artifacts preserved SHA-identically in external content-addressed archive after Windows long-path retry; original33 governance artifacts and immutable manifest/bindings retained. Former blocker (resolved by explicit approval and verified7bb6391): authorize test-only INTEGRATION source-path update preserving anti-leak assertions, rerun npm test and final gates, then approved FE local commit/merge/canonical validation before cleanup. No force deletion or remote push.

Phase5 FE-ANGLE-INTEGRATION-01 VERIFIED: acceptance RED3 on actual App routing; final focused87 PASS/2 TODO, serial full242 PASS/8 TODO across16 files. Prior concurrently loaded full run had two Product recovery timing failures; isolated22/22 and serial full passed unchanged, no assertions/timeouts weakened. Frozen browser10/10 at375/768/1440/1920/2560 light/dark, selected-card/actions bounds and inspected captures PASS; lint10 existing warnings, typecheck/test typecheck/boundaries/contracts validate/check/docs/reviewed Git-base scope/diff/build exit0. Independent final source/negative-proof review PASS. Fixed005 and real-route fixture leak006; real Script/Variants explicitly unavailable, no runtime implementation claim. One selected receipt plus fresh owned/current context is required before navigation; Job references only deny stale snapshots, no URL authority. Phase6 begins only after these gates.

Orchestrator owns source/tests/evidence. Independent read-only reviewer only; no implementation delegation. Original worktree/authority baseline retained. Phase1 FE-PRODUCT-LIFECYCLE-01 VERIFIED: fresh baseline118 PASS/20 TODO; acceptance RED11 failures; final141 PASS/17 TODO across12 files, governance136/136, lint/typecheck/test typecheck/boundaries/contracts validate/check/docs/original scope/diff exit0. Browser20/20 mocked cases, five widths/light-dark, source frozen; initial interrupted-HMR run19/20 not acceptance. Fonts blocked, no golden/full-stack claim. Independent review found and verified fixes for stale snapshot Job/result and SUCCEEDED polling;225 protected hashes intact. Fixed010/011/016. Confirm endpoint is not an atomic latest-Job compare; frontend prevents false navigation, not already accepted server effects. No Backend/DB/provider calls or policy changes.

Phase2 FE-PRODUCT-GROUNDING-01 VERIFIED: affected RED15 then focused48 PASS including frozen ProductInput URI oracle (component edge cases3 RED before repair). Final frozen FE172 PASS/15 TODO (187 total,13 files), GOV136/136; all standard static/contracts/docs/original-scope/diff gates exit0. Browser10/10 at all five widths/light-dark;5 final captures inspected. Earlier8/10 exposed7px desktop form overflow despite top-level width checks; mobile/tablet clipping fixed with min-width controls, stacked/wrapping footer and actual inner-form bounds, no weakened test. Reviewer HIGH direct demo→real retained draft and MEDIUM help/URI findings corrected and independently accepted. Explicit demo stays offline; real HTTPS metadata requests supplied facts, optional arrays/limits respected; price/images unsupported disclosed. Fixed007/008. Source model/API/UI paths and own tests only; canonical fixtures unchanged.

Phase3 FE-SETUP-FIDELITY-01 VERIFIED: acceptance RED7 (a separate Windows filter invocation failed before behavior execution, not counted as RED). Focused26/26 then final frozen FE188 PASS/12 TODO (200 total,14 files), GOV136/136; lint/typecheck/test typecheck/boundaries/contracts validate/check/docs/original-scope/diff exit0. Browser10/10 all five widths/light-dark,5 representative captures inspected; custom duration/tone render and CTA-only nested voice persistence/reload verified. Fixed001/002/003. Independent source review PASS, confirmation-negative assertions strengthened to wait for completed operation; shell rejects wrong-project approved Setup even with readiness flag. Setup has no public Profile-lineage field; no contract field invented. Fonts/golden/full-stack limits unchanged. Phases4–6 next.

Phase4 FE-PRODUCT-RECOVERY-01 VERIFIED: original recovery acceptance RED4; final focused22/22 and frozen FE211 PASS/10 TODO (221 total,15 files), GOV138/138 after separate approved storage migration. Lint (10 existing warnings), typecheck/test typecheck/boundaries/contracts validate/check/docs/reviewed Git-base scope/diff/build exit0. Browser10/10 all five widths/light-dark;5 final representative captures inspected, modal/review inner bounds and laptop text overlap repaired. Existing owned no-Product route/legacy URL, persisted Job/status/version, original-input PATCH, dirty draft/conflict/discard, partial create/save/Job failure and refresh references verified. Accepted new Job mismatch suppresses old retry/new-analysis actions until fresh matching snapshot; imperative mutations revalidate exact owned latest Job and lifetime. Independent final source review PASS. Fixed004/018. Timestamp stale-source diagnostic is not an atomic server input-version check; scalar URL denial/reference is not artifact authority; accepted BE effects cannot be undone by FE lifetime guards. Original immutable33 evidence archives match; baseline/GOV local commits are separate, no unfinished FE merge or cleanup. Phases5–6 next.
