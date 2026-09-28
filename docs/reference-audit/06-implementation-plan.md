# Magnific Landing Page Reconstruction — Corrected Engineering Plan (Live SOT)

**Reference URL**: [https://www.magnific.com/](https://www.magnific.com/)  
**Audit Timestamp**: September 19, 2026 08:35 UTC+7  
**Fidelity Status**: ACTIVE CORRECTION IMPLEMENTATION PLAN  

---

## 1. Architectural Strategy & Visual Independence

The Magnific page owns its visual layout independently from ReCut:
- No visual inheritance from ReCut AppShell, sidebars, or default palette.
- Self-contained styles mapping directly to live Magnific computed tokens:
  - Base Crimson Black `#0d0509`
  - Light Canvas `#F5F5F3`
  - Magenta Accent `#ff007a`
  - Exact font sizing: 56px H1, 14px banner, 16px nav links, 32px capability items.
  - Authentic full-bleed cinematic hero composition.

---

## 2. Milestone Sequence

### Milestone 1: Top Announcement + Header + Hero (CORRECTED VERTICAL SLICE)
- Top Banner: `Freepik is now Magnific →` (`#ff007a` text, centered, dark bar).
- Header:
  - Magnific logo mark + text
  - Links: `Creative Suite`, `Stock`, `Resources`, `Enterprise`, `Pricing`
  - Search pill: `Search or create`
  - Actions: `Log in` text link + `Sign up` white button
  - Mobile hamburger + search icon + auth button
- Hero:
  - Full-bleed media layer (`public/magnific/hero-bg.png` with cinematic dancer and crimson radial lighting)
  - Eyebrow badge: `Ranked #1 AI creative platform  Read a16z report →`
  - Headline H1: `The creative platform to direct your best work` (56px, bold white)
  - Subtitle: `Every AI model for video, image, and audio. Intelligent workflows for professional control and collaboration. On-brand production at any scale.`
  - CTAs: `Start creating` (white rounded-lg) + `▶ Why Magnific?` (bordered transparent)
  - Right-column Capability Stack: `Direct photoshoots`, `Cast characters`, `Stay on brand`, `► Upscale to 4K` (active/pink caret), `Draft storyboards`, `Scale campaigns`, `Generate images`
  - Bottom Proof Ticker & Logos: `Trusted by 1M+ subscribers...` with `Coca-Cola`, `Ogilvy`, `R/GA`, `Wonder.`, `GUESS`, `Delivery Hero`.

### Milestone 2: Section 1 & Section 2 ("One place to create anything" & "Pro-level production, end to end")
- **Section 1: "One place to create anything"**
  - Section wrapper & background (`#F5F5F3` light cream canvas).
  - Centered H2 heading `One place to create anything` (44px, bold, dark espresso `#1C1917`).
  - Subtitle: `Pick your starting point. Every tool, every model, every format.`.
  - Category selector pill bar:
    - `Creative Suite` (active black pill, white text)
    - `Desktop` + `New` badge (pink badge `#ff007a`)
    - `MCP & API` + `New` badge
    - `Agents` + `New` badge
    - `Plugins` + `New` badge
    - `Stock`
  - Horizontal scroll overflow support on mobile (390x844).
- **Section 2: "Pro-level production, end to end"**
  - High-fidelity dark container card (`#1C1917` / `#161414`, rounded-3xl, inner shadow / subtle border).
  - Heading: `Pro-level production, end to end` (30px, bold white).
  - Supporting paragraph: `Start with an idea. Direct the shots. Add sound. Explore variations. Explore workflows. Connect in Spaces. Your team, creating together.`.
  - Link CTA: `Take a tour →`.
  - Capability navigation tabs:
    - `Image` (active tab, with icon, description, pink underline indicator)
    - `Video` (with video camera icon)
    - `Audio` (with headphones icon)
    - `3D` (with 3D box icon)
    - `Spaces` (with node network icon)
  - Visual production canvas preview:
    - Dual before/after comparison slider with pink `< >` split line handle.
    - Floating tool inspector: header `... TOOLS \n Image Upscaler`, `MODEL: Magnific Precision`, presets `Portraits`, `SCALE FACTOR: 2x`, sliders for `SHARPNESS` and `GRAIN`, `Upscale ✨` indigo action button.
    - Peeking canvas node card at right edge.
  - Responsive stacking: vertical stack on mobile (390x844), side-by-side on desktop (1440x900).

### Subsequent Milestones (Locked Order)
- `Magnific, at home on your desktop`
- `The models, assets, and workflows that run Magnific, now yours`
- `Design the agent. Direct the work.`
- `Magnific, where you already create.`
- `The world's creative library. Ready to use.`
- `With all the latest models`
- `Start simple. Scale when you're ready`
- `Pick a tool, start creating`
- `From product shot to viral phenomenon`
- `Made with Magnific` Originals
- `Team plans built for creative work at scale`
- `Plans that cover your needs` (Pricing)
- Global Footer & Legal
