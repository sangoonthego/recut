---
task_id: FE-VERIFIED-PRODUCT-DEMO-01
task_type: FE
owner: FE
feature: Source-backed product example for real-project AI testing
status: PARTIAL
allowed_paths:
  - tasks/FE-VERIFIED-PRODUCT-DEMO-01.md
  - src/features/product/pages/UploadPage.tsx
  - tests/frontend/product-grounding.test.tsx
  - tests/frontend/product-submission.test.tsx
  - tests/e2e/frontend-baseline.spec.ts
  - tests/e2e/remediation.spec.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - server/**
  - ai/**
  - public/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/foundation.json
  - contracts/openapi/public.json
---

## Objective

Let the user put a product with an official source into the existing real-project Product form and use it for an AI test/demo. Human authority: the 2026-10-23 request using the pictured sample for a real AI test, clarified to require an actual product with a verifiable source.

## Context

The Nuvia example is a local deterministic demo and must stay intact. CeraVe Vietnam's official Moisturizing Cream page documents the real product's name, dry-to-very-dry skin audience, three ceramides, hyaluronic acid, moisturizing/barrier benefits and fragrance-free claim: https://www.cerave.com.vn/cham-soc-da/duong-am/kem-duong-am . The Product public input accepts these supplied facts and sourceUrl. Source URLs are metadata; the app does not crawl or independently verify webpages. Existing backend Qwen Profile/Angle options are partial and opt-in.

## Audit Before Change

UploadPage and product-grounding test were clean at SHA-256 FC090C0AC94D9A2B7872B3C38609CB10372C46D2F7611063553990A15721692B and 16923515B772760A102345304697BE2ADB9D8A8217933218CE912F09193CAFBD respectively. Other dirty work exists in AI, Backend, landing/Magnific, package and current-state paths; preserve it. Existing tests prove demo does not call Product API and real projects do not silently inherit sample facts.

Original dirty path inventory (recorded before implementation; whole-tree content hashes were not captured):

```text
M ai/capabilities/creative-angle-generation.ts
M ai/providers/control-script.ts
M ai/providers/creative-angle.ts
M docs/report/current-state.md
M package-lock.json
M package.json
M server/src/app/composition/backend.ts
M server/src/integrations/ai/creative-angle.ts
M server/src/integrations/ai/provider-factory.ts
M src/components/magnific/MagnificFooter.tsx
M src/components/magnific/MagnificHero.tsx
M src/components/magnific/MagnificModels.tsx
M src/components/magnific/MagnificNav.tsx
M src/components/magnific/MagnificOriginals.tsx
M src/components/magnific/MagnificPricing.tsx
M src/components/magnific/MagnificToolSelector.tsx
M src/components/magnific/MagnificUseCases.tsx
M src/components/magnific/MagnificWorkflow.tsx
M src/components/magnific/showcase/AgentsScene.tsx
M src/components/magnific/showcase/CreativeSuiteScene.tsx
M src/components/magnific/showcase/DesktopScene.tsx
M src/components/magnific/showcase/McpApiScene.tsx
M src/components/magnific/showcase/OnePlaceShowcase.tsx
M src/components/magnific/showcase/PluginsScene.tsx
M src/components/magnific/showcase/StockScene.tsx
M src/features/product/pages/AnalyzePage.tsx
M src/layout/Sidebar.tsx
M src/pages/magnific/MagnificLandingPage.tsx
M tests/creative-angle.test.ts
M vite.config.ts
?? ai/evaluation/qwen-adapters.test.ts
?? ai/providers/control-script-qwen.ts
?? ai/providers/creative-angle-qwen.ts
?? ai/providers/qwen-chat.ts
?? server/src/integrations/ai/qwen-product-intelligence.ts
?? src/features/landing-language/
?? tasks/FE-ANALYZE-METRICS-01.md
?? tasks/FE-LANDING-LANGUAGE-01.md
?? tasks/FE-SIDEBAR-NAV-SIZE-01.md
?? tasks/QWEN-AI-01.md
?? tasks/QWEN-ANGLE-INTEGRATION-01.md
?? tasks/QWEN-BE-PROFILE-01.md
?? tasks/TOOL-UI-INSPECT-01.md
?? tests/frontend/landing-language.test.tsx
?? tests/qwen-product-profile.test.ts
```

## Scope

Add an explicit source-backed CeraVe prefill action only on the real Product manual-entry route, with source link visible and editable fields. Preserve existing public Product submission and the Nuvia demo. Test mapping/source and the opt-in action. Perform a bounded live provider-only call if safe local configuration permits, without project/DB write.

## Out of Scope

No fabricated price, image, age/gender, timed efficacy, review or medical claim; no automatic crawling or source verification; no backend/AI implementation or provider default change; no database/contract/migration edit, shared remote DB mutation, deployment, or Script/video generation. Provider-only success is not persisted Job/browser proof.

## Allowed Paths

Only the exact paths in frontmatter; current-state changes only after applicable PASS.

## Protected Paths

All frontmatter protected paths are HARD_PROTECTED. Preserve unrelated dirty files byte-for-byte.

## Implementation Requirements

Prefill must be user initiated, map only official-page claims into existing ProductInput fields, include sourceUrl, allow review/edit before submission, and make no unsupported factual promises. Keep local demo mechanics and project separation.

## Stop Conditions

Stop any remote/shared DB mutation, secret disclosure, unsupported source claim, contract change, or crossing protected owner files. Report unavailable infrastructure honestly.

## Validation Commands

Focused FE test, typecheck, lint, build, contracts check, boundaries, task metadata/scope check, diff check; source review and bounded provider-only response check if configuration allows. Responsive UI review if available.

## Acceptance Criteria

The user can deliberately fill the real-project form with cited CeraVe facts and submit through the existing real Product API. The Nuvia demo remains local; no automatic sample bleed. Test proves ProductInput source/fact mapping and no write on prefill alone. Report which API/DB/browser/live provider gates actually ran.

## Final Report Format

Use all standard fields in tasks/README.md, including original dirty paths, exact exits/warnings, current-state update YES/NO, and smallest follow-up.

## Active teamwork summary

2026-11-05 human revision: temporarily hide link import and open the existing manual form directly on both Product entry routes. The existing CeraVe source-backed prefill remains available. The three added test paths adapt the affected UI entry and preserve the optional link handler's regression coverage. Manual entry is the default; a future build can opt into the link UI with VITE_PRODUCT_LINK_IMPORT=true. Focused Product tests passed 52/52, frontend typecheck, focused lint, boundaries and contract drift passed.

Owner: FE-VERIFIED-PRODUCT-DEMO-01 orchestrator. Status: PARTIAL. The real-project manual form has an explicit CeraVe Vietnam prefill and displays the official source; Nuvia demo logic is unchanged. Reset removes both the copied facts and source URL. The source-backed facts map to the existing public ProductInput and a focused actual-App test observed the Product PUT request. Focused FE tests 33/33, app/foundation typecheck, contract drift, boundaries, focused lint, Vite build, task metadata, task-local diff check, and local Chrome interaction at 390/1280px passed. One bounded live CeraVe Product provider-only Qwen call passed canonical validation with `simulated=false`, two supplied USP values and no database write. Screenshots were kept outside the repo in this task's visualization folder. Browser-to-persisted-Job verification remains unavailable: local Docker daemon is off despite a start attempt, configured database is remote, and changing its data is outside this task. The original pre-edit hashes for both edited source/test files are recorded above; original whole-tree dirty inventory was observed, but OS-temp scope snapshot commands did not finish before implementation, so no full scope comparison is claimed. Whole-tree `git diff --check` fails on pre-existing Magnific/Sidebar whitespace; task-local diff check passes. Existing package, AI, Backend, landing/Magnific and environment files were preserved. Next owner work: isolated PostgreSQL, deliberately opt-in Qwen configuration, then persisted Profile/Angle Job and browser recovery verification.
