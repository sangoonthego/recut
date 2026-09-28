# Magnific Live Page Map & Structural Inventory (Re-Audited SOT)

**Reference URL**: [https://www.magnific.com/](https://www.magnific.com/)  
**Audit Method**: Live browser reverse-engineering & Chrome DevTools runtime inspection  
**Audit Timestamp**: September 19, 2026 08:35 UTC+7  
**Fidelity Status**: AUTHORITATIVE LIVE SOT  

> [!CAUTION]
> **INVALIDATED PREVIOUS ASSUMPTIONS**:
> The previous audit incorrectly assumed Magnific was an upscaler-only tool with a generic dark SaaS layout, violet ambient glow, and an above-the-fold Before/After split slider.
> That assumption is **INVALIDATED**. The live site is the **AI Creative Platform ("The creative platform to direct your best work")** featuring cinematic full-bleed media, dual-theme alternating sections (dark crimson hero, light cream feature sections, dark enterprise section), an interactive capability carousel on the right of the hero, and comprehensive multi-model suite storytelling.

---

## 1. Locked Live Section Sequence

| # | Section ID | Live Section Heading | Background Theme | Primary Elements & Widgets |
|---|---|---|---|---|
| **00** | `top-banner` | `Freepik is now Magnific →` | Dark Black (`#000000`) | Pink/magenta accent link (`#ff007a`), centered announcement bar |
| **01** | `header` | Global Navigation Header | Dark Translucent (`backdrop-blur-md`) | Logo ('M' mark + 'Magnific'), Nav items (`Creative Suite`, `Stock`, `Resources`, `Enterprise`, `Pricing`), Search pill (`Search or create`), `Log in`, `Sign up` white button |
| **02** | `hero` | `The creative platform to direct your best work` | Full-bleed Dark Crimson / Wine (`#0d0509` / `radial-gradient(ellipse at 50% 40%, rgba(120, 15, 45, 0.45)...)`) | Background dancer video/poster; Eyebrow badge `Ranked #1 AI creative platform  Read a16z report →`; H1 56px bold white; Subtitle; Dual CTAs (`Start creating`, `▶ Why Magnific?`); Right-side interactive capability list (10 items, auto-cycling with hover-pause); Bottom proof ticker (`Trusted by 1M+ subscribers...`) + Client logos (`Coca-Cola`, `Ogilvy`, `R/GA`, `Wonder.`, `GUESS`, `Delivery Hero`) |
| **03** | `one-place-header` | `One place to create anything` | Light Cream (`#F5F5F3`) | Subtitle `Pick your starting point. Every tool, every model, every format.`; Category selector pill bar: `Creative Suite` (active), `Desktop New`, `MCP & API New`, `Agents New`, `Plugins New`, `Stock`. Horizontal overflow scrolling on mobile. |
| **04** | `pro-production` | `Pro-level production, end to end` | Dark Charcoal Card (`#1C1917` / `#161414`) on `#F5F5F3` canvas | Heading, supporting paragraph, `Take a tour →` CTA; Capability navigation tabs: `Image`, `Video`, `Audio`, `3D`, `Spaces`; Interactive visual canvas preview with comparison split slider `< >` and floating tool inspector (`Image Upscaler`, `Magnific Precision`, presets, sliders, `Upscale ✨` button). |
| **05** | `desktop-app` | `Magnific, at home on your desktop` | Light Cream (`#F5F5F3`) | Desktop app presentation & native performance features |
| **06** | `mcp-api` | `The models, assets, and workflows that run Magnific, now yours` | Light Cream (`#F5F5F3`) | API, MCP integration, developer endpoints |
| **07** | `agents` | `Design the agent. Direct the work.` | Light Cream (`#F5F5F3`) | Agent workflow builder and automation controls |
| **08** | `plugins` | `Magnific, where you already create.` | Light Cream (`#F5F5F3`) | Photoshop, Premiere, Figma ecosystem plugins |
| **09** | `stock` | `The world's creative library. Ready to use.` | Light Cream (`#F5F5F3`) | Integrated asset catalog & stock library |
| **10** | `models` | `With all the latest models` | Light Cream (`#F5F5F3`) | Subtitle `Get access to the world's leading AI companies...`; Grid cards of partner AI models (`Nano Banana 2`, `Grok Imagine`, `Happyhorse 1`, `Krea 2`, `Veo 3`, `Seedream 5`) |
| **11** | `workflow` | `Start simple. Scale when you're ready` | Light Cream (`#F5F5F3`) | Subtitle `From a single tool to a complete workflow...`; `Start creating →` CTA; Bento card grid: `Every tool, ready to go`, `Your entire creative process on one node-based canvas`, `One place, whole team`, `Workflow in one click` (`RUN APP`) |
| **12** | `tool-selector` | `Pick a tool, start creating` | Light Cream (`#F5F5F3`) | Subtitle `Generate, upscale, edit...`; Filter tabs (`Featured`, `Image`, `Video`, `Audio`, `3D`); Carousel of tool cards (`AI Image Generator`, `Video Generator`, `Image Upscaler`, `Image Editor`, `Background Remover`, `Text to Speech`) |
| **13** | `use-cases` | `From product shot to viral phenomenon` | Light Cream (`#F5F5F3`) | Subtitle `Global on-brand campaigns...`; `Start creating →` CTA; Visual showcase cards (`Advertising`, `Product shots`, `Brand campaigns`, `Filmmaking`) |
| **14** | `originals` | `Made with Magnific` | Light Cream (`#F5F5F3`) | Subtitle `Original productions made by talented creatives...`; `Explore Originals →` CTA; High-impact production carousel (`Chronicles of Bone`, `Candela`) |
| **15** | `enterprise` | `Team plans built for creative work at scale` | Dark Black / Charcoal (`#0E0E10`) | Multi-column enterprise solutions: `Business` vs `Enterprise`; Interactive admin dashboard mockups (`All the AI tools in a single place`, `Unlimited users, flexible credits`); Enterprise features grid (6 items); Client reviews (`R/GA`, `Delivery Hero`, `job&talent`) |
| **16** | `pricing` | `Plans that cover your needs` | Light Cream (`#F5F5F3`) | Toggles: `Individual` vs `Teams`, `Monthly` vs `Annual (Save 25%)`; 3 Tier cards: `Premium`, `Premium+` (Best value), `Pro` (Expert choice) |
| **17** | `footer` | Global Footer & Legal | Dark Black (`#000000`) | Categorized navigation directories, social links, legal notices |

---

## 2. Persistent & Sticky Elements
- **Top Announcement Bar**: Fixed/sticky top at `y=0`.
- **Global Header**: Sticky at `top-0 z-50` with `backdrop-blur-md` transparency.
- **Search or Create Control**: Integrated directly in the desktop header right cluster.
