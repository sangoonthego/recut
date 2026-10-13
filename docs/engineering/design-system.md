# ReCut Design System — Canonical Source of Truth

> Canonical Reference: Audited, implemented, and verified in code.
> Token Owners: `src/index.css`, `src/lib/theme.ts`, `tailwind.config.js`.
> Core Philosophy: Black creates depth. Charcoal creates hierarchy. Pink creates attention. Selection is not action.

---

## 1. Design Philosophy

### Approved UI preservation

Existing approved ReCut UI/UX is the visual source of truth. Backend integration
is not authorization to redesign layout, interaction, component hierarchy,
navigation continuity, responsive behavior or visual identity. Change those only
when justified by an explicit product decision, improved flow, server persistence
or loading/error behavior. Generation uses the five-step presentation defined in
[pipeline-contract.md](../product/pipeline-contract.md); it does not renumber internal
domain stages. Creative Angle cards use neutral selection surfaces, one temporary
choice and a single explicit confirmation action.

ReCut is a specialized AI platform for optimizing and generating short-form Beauty & Skincare advertising creatives.
Its operational loop relies on disciplined visual clarity:
**Observation → Evidence → Decision → ONE Intervention → Controlled Action**.

To support this decision-making process without visual fatigue:
- **Dark Mode**: Black creates depth (`#0D0D0D`). Charcoal creates hierarchy (`#1A1A1A`–`#353535`). Pink creates attention (`#FE2C55`).
- **Light Mode**: Pure white creates clarity (`#FFFFFF`). Clean neutral creates hierarchy. Pink creates attention (`#FE2C55`).
- **Selection is NOT Action**: Normal selected UI elements must remain neutral grayscale. ReCut Pink is strictly reserved for primary actions, current workflow step, ONE Intervention commitment, final controlled test selection, and subtle brand accents.

---

## 2. Dark Mode Palette

| Token | Hex Value | RGB Channels | Role / Usage |
|---|---|---|---|
| `--background` | `#0D0D0D` | `13 13 13` | Platform foundation canvas |
| `--surface-shell` / `--sidebar` | `#0D0D0D` | `13 13 13` | App shell, navigation rail (matches canvas background) |
| `--surface-primary` | `#1A1A1A` | `26 26 26` | Primary cards, content panels, containers |
| `--surface-raised` | `#202020` | `32 32 32` | Nested panels, popovers, elevated surfaces |
| `--surface-interactive` | `#262626` | `38 38 38` | Interactive controls, secondary buttons, unselected inputs |
| `--surface-hover` | `#2D2D2D` | `45 45 45` | Hover state for interactive surfaces |
| `--surface-selected` | `#353535` | `53 53 53` | Neutral selected state for cards and multi-select filters |
| `--border-default` | `#303030` | `48 48 48` | Default subtle divider and card border |
| `--border-strong` | `#404040` | `64 64 64` | Emphasized structural border |
| `--border-selected` | `#565656` | `86 86 86` | Border for selected items |
| `--text-primary` | `#F5F5F5` | `245 245 245` | Primary high-contrast body & headings |
| `--text-secondary` | `#B5B5B5` | `181 181 181` | Secondary metadata and labels |
| `--text-muted` | `#7D7D7D` | `125 125 125` | Timestamps, placeholders, inactive hints |
| `--text-disabled` | `#555555` | `85 85 85` | Inactive/disabled text |
| `--foreground-inverse` | `#111111` | `17 17 17` | Inverse dark text |
| `--brand-primary` | `#FE2C55` | `254 44 85` | ReCut Pink brand accent & primary CTA |
| `--brand-primary-hover` | `#FF4065` | `255 64 101` | Brightened Pink hover state for dark mode |
| `--brand-primary-active` | `#E8254C` | `232 37 76` | Active/pressed Pink state |

---

## 3. Light Mode Palette

| Token | Hex Value | RGB Channels | Role / Usage |
|---|---|---|---|
| `--background` | `#FFFFFF` | `255 255 255` | Pure white platform foundation canvas |
| `--surface-shell` / `--sidebar` | `#FFFFFF` | `255 255 255` | App shell, navigation rail (matches canvas background) |
| `--surface-primary` | `#FFFFFF` | `255 255 255` | Pure white cards, content panels, containers |
| `--surface-raised` | `#FAFAF8` | `250 250 248` | Subtle raised surfaces, nested cards |
| `--surface-interactive` | `#F2F2EF` | `242 242 239` | Controls, secondary buttons, neutral input surfaces |
| `--surface-hover` | `#EAEAE6` | `234 234 230` | Hover state for interactive surfaces |
| `--surface-selected` | `#DFDFDA` | `223 223 218` | Neutral selected state for cards, tabs, and filters |
| `--border-default` | `#E2E2DD` | `226 226 221` | Warm neutral default border |
| `--border-strong` | `#CECEC7` | `206 206 199` | Stronger structural border |
| `--border-selected` | `#B7B7AF` | `183 183 175` | Border for selected items |
| `--text-primary` | `#1C1917` | `28 25 23` | High-contrast warm charcoal headings and body |
| `--text-secondary` | `#57534E` | `87 83 78` | Secondary labels and descriptions |
| `--text-muted` | `#78716C` | `120 113 108` | Muted captions, timestamps, inactive hints |
| `--text-disabled` | `#A8A29E` | `168 162 158` | Inactive/disabled text |
| `--foreground-inverse` | `#FFFFFF` | `255 255 255` | Pure white text on dark/colored containers |
| `--brand-primary` | `#FE2C55` | `254 44 85` | ReCut Pink brand accent & primary CTA |
| `--brand-primary-hover` | `#E8254C` | `232 37 76` | Darkened Pink hover state for light mode |
| `--brand-primary-active` | `#CF1F42` | `207 31 66` | Deepened Pink active state for light mode |

---

## 4. Semantic Status Colors

Status colors represent system feedback and diagnostic conditions only. They are NEVER decorative.

| Semantic Role | Dark Mode Hex | Light Mode Hex | Usage |
|---|---|---|---|
| **Success** | `#10B981` (`16 185 129`) | `#059669` (`5 150 105`) | Passed test, completed step, verified benchmark |
| **Warning** | `#F59E0B` (`245 158 11`) | `#D97706` (`217 119 6`) | Weak region in timeline, metric threshold warning |
| **Error / Destructive** | `#EF4444` (`239 68 68`) | `#DC2626` (`220 38 38`) | Delete action, critical pipeline failure, invalid input |
| **Info** | `#3B82F6` (`59 130 246`) | `#2563EB` (`37 99 235`) | System informational hints (not AI decoration) |

---

## 5. Surface Hierarchy

Surfaces establish depth through luminance and borders rather than heavy shadows:
1. **Canvas (`bg-background` / `bg-canvas`)**: Base viewport layer (`#0D0D0D` Dark / `#FFFFFF` Light).
2. **Shell (`bg-shell` / `bg-sidebar`)**: Left rail navigation and top framing (`#0D0D0D` Dark / `#FFFFFF` Light).
3. **Card & Primary Surface (`bg-surface-primary` / `bg-card`)**: Work area cards and panels (`#1A1A1A` Dark / `#FFFFFF` Light).
4. **Raised Surface (`bg-surface-raised` / `bg-popover`)**: Sub-cards, dropdowns, popovers, nested segments (`#202020` Dark / `#FAFAF8` Light).
5. **Interactive Surface (`bg-surface-interactive`)**: Buttons, input backgrounds, chips (`#262626` Dark / `#F2F2EF` Light).
6. **Hover Surface (`bg-surface-hover`)**: Transient pointer interaction (`#2D2D2D` Dark / `#EAEAE6` Light).
7. **Selected Surface (`bg-surface-selected`)**: Persistent neutral selection (`#353535` Dark / `#DFDFDA` Light).

---

## 6. Text Hierarchy

The entire ReCut platform uses **Geist** (`'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`) as the canonical typeface for all headings, body text, badges, and UI controls.

- **Heading 1 / Page Title**: `font-heading font-extrabold text-foreground tracking-tight`.
- **Heading 2 / Section Title**: `font-heading font-semibold text-foreground`.
- **Card Title / Metric**: `font-heading font-semibold text-foreground`.
- **Body Primary**: `font-body text-sm text-foreground leading-relaxed`.
- **Body Secondary**: `font-body text-sm text-foreground-secondary` or `text-text-secondary`.
- **Muted / Caption**: `font-body text-xs text-muted-foreground` or `text-text-muted`.
- **Disabled**: `font-body text-xs text-text-disabled cursor-not-allowed`.

---

## 7. Border Hierarchy

- **Default Border (`border-border` / `border-border-default`)**: `#303030` Dark / `#E2E2DD` Light. Used for standard container borders and dividers.
- **Strong Border (`border-border-strong`)**: `#404040` Dark / `#CECEC7` Light. Used for active input hover, emphasized cards, and header divisions.
- **Selected Border (`border-border-selected`)**: `#565656` Dark / `#B7B7AF` Light. Used for neutral selected items.

---

## 8. Button Hierarchy

- **Primary CTA (`variant="default"` / `bg-primary`)**:
  - Dark: `bg-[#FE2C55] text-white hover:bg-[#FF4065] active:bg-[#E8254C]`.
  - Light: `bg-[#FE2C55] text-white hover:bg-[#E8254C] active:bg-[#CF1F42]`.
  - Use cases: "Tiếp tục", "Tạo biến thể", "Áp dụng can thiệp", "Xuất bản".
- **Secondary Button (`variant="secondary"` / `bg-surface-interactive`)**:
  - `bg-surface-interactive text-foreground border border-border-strong hover:bg-surface-hover hover:text-foreground`.
- **Outline Button (`variant="outline"` / `bg-surface`)**:
  - `border border-border-strong bg-surface text-foreground hover:bg-surface-interactive hover:border-border-selected`.
- **Ghost Button (`variant="ghost"`)**:
  - `bg-transparent text-foreground-secondary hover:bg-surface-raised hover:text-foreground`.
- **Destructive Button (`variant="destructive"` / `bg-destructive`)**:
  - `bg-destructive text-destructive-foreground hover:bg-destructive/90`. Never substitute ReCut Pink for destructive red.

---

## 9. Selected-State Rules: "Selection Is Not Action"

Normal user selections (aspect ratio, language, objective, platform, scene segment, filter tab, configuration option) MUST NOT use ReCut Pink.
- **Dark Mode Selection**: `bg-[#353535] border-[#565656] text-[#FFFFFF]`.
- **Light Mode Selection**: `bg-[#DFDFDA] border-[#B7B7AF] text-[#1C1917]`.
- **Check Indicator**: A micro checkmark (`bg-primary text-primary-foreground`) is permitted at the card corner.
- **Important / Committed Selection**: When a user selects the ONE intervention for execution or final test variant, subtle Pink emphasis (`border-primary/60 ring-1 ring-primary/20`) is permitted.

---

## 10. Workflow Stepper Rules

- **Current Step**:
  - Circle: `bg-primary text-white shadow-md shadow-primary/25 ring-4 ring-primary/20`.
  - Label: `text-foreground font-bold` (White in Dark Mode, Charcoal in Light Mode).
- **Completed Step**:
  - Circle: `bg-surface-selected text-foreground font-bold border border-border-selected`.
  - Label: `text-foreground-secondary font-medium hover:text-foreground`.
- **Future / Locked Step**:
  - Circle & Label: `bg-surface-raised border border-border-strong text-muted-foreground opacity-40 cursor-not-allowed`.

---

## 11. ReCut Pink Usage Rules

ReCut Pink (`#FE2C55`) is reserved for high-attention focal points (target ~2–4% of screen area):
- Primary conversion actions (CTAs).
- Active pipeline step indicator.
- ONE Intervention commitment.
- Final test selection badge.
- Small AI sparkle/brand mark.

---

## 12. Forbidden Pink Usage

The following uses of Pink are strictly prohibited:
- Painting full card backgrounds in Pink.
- Painting entire navigation rows in Pink.
- Painting table headers or general body text in Pink.
- Using Pink for error/destructive feedback (use semantic red `#EF4444` / `#DC2626`).
- Using Pink for every selected chip, tab, or dropdown option.
- Using Pink glows or intense box-shadows on uncommitted UI chrome.

---

## 13. Form State Rules

- **Default Input**: `border-border bg-input text-foreground`.
- **Hover Input**: `border-border-strong`.
- **Focus Input**: `ring-2 ring-ring border-transparent` (neutral focus ring `#5A5A5A` in Dark, `#B7B7AF` in Light). Focus is not an action and must NOT use a Pink ring.
- **Disabled Input**: `opacity-50 cursor-not-allowed bg-surface-raised`.
- **Error Input**: `border-destructive text-destructive focus:ring-destructive/20`.

---

## 14. Navigation State Rules

- **Sidebar Background**: `bg-sidebar` (`#141414` Dark / `#F0F0ED` Light).
- **Default Nav Item**: `text-muted-foreground hover:bg-surface-raised hover:text-foreground`.
- **Active Nav Item**: `bg-surface-selected text-foreground font-bold` with optional 2.5px left Pink indicator (`bg-primary`).
- **Sidebar Width**: 72px collapsed (icon-centered), 228px expanded on hover. Zero layout shift for main content area (`lg:pl-[72px]`).

---

## 15. Functional Timeline Rules

Segments (Hook, Problem, Solution, Reveal, Demo, Proof, Testimonial, Offer, CTA) use structural differentiation:
- Default segment: `bg-surface-raised text-muted-foreground border-border`.
- Selected segment: `bg-surface-selected border-border-selected text-foreground font-semibold`.
- Weak Region: `rgb(var(--warning))` subtle diagnostic treatment with explicit "Khu vực yếu" label.
- ONE Intervention: Highlighted with ReCut Pink attention border and CTA.

---

## 16. Chart Rules

Charts prioritize luminance grayscale contrast over rainbow colors:
- Observed performance line: `rgb(var(--chart-1))` (`#F5F5F5` Dark / `#1C1917` Light).
- Baseline / Reference prior: `rgb(var(--chart-3))` / `rgb(var(--chart-4))` (`#7D7D7D` / `#B5B5B5`).
- Highlighted / Weak interval / Intervention: `rgb(var(--chart-2))` (`#FE2C55`).
- Success benchmark: `rgb(var(--chart-5))` (`#10B981` Dark / `#059669` Light).

---

## 17. AI Visual-Language Rules

- AI features use standard ReCut chrome (`bg-surface`, `border-border`, `text-foreground`).
- Do NOT introduce Cyan, Purple, or Neon Blue palettes for AI output.
- AI indication is achieved via a subtle `Sparkles` micro-icon and clear typography.

---

## 18. Light / Dark Theme Behavior

- Implemented via `next-themes` with class-based toggling (`.dark` on `<html>`).
- Persistence key: `recut-appearance` in `localStorage`.
- System Preference: Respected automatically on first visit via `prefers-color-scheme`.
- Anti-FOUC: `index.html` inline execution sets `dataset.appearance` and `.dark` class before initial paint.

---

## 19. Sun / Moon Theme Toggle Behavior

- Component: `src/components/theme/ThemeToggle.tsx`.
- Persistent Locations:
  1. Desktop Sidebar utility area above user profile.
  2. Mobile header (`fixed right-3 top-3 z-40 lg:hidden`).
  3. Landing Page navigation header & mobile drawer.
  4. Application settings page under "Cài đặt chung".
- Dynamic Icon:
  - In Light Mode: Shows **Moon** icon (action switches to Dark).
  - In Dark Mode: Shows **Sun** icon (action switches to Light).
- Dynamic ARIA: `aria-label="Switch to dark mode"` / `"Switch to light mode"`.
- Keyboard: Tab reachable, Enter / Space toggles theme.
- Focus: Neutral `focus-visible:ring-ring`.

---

## 20. Accessibility Rules

- All text meets WCAG AA minimum contrast ratio (4.5:1 for normal text, 3:1 for large text).
- Primary Pink `#FE2C55` against white foreground provides accessible contrast on CTAs.
- Focus indicators remain visible with neutral high-contrast ring colors.
- Motion respect: `prefers-reduced-motion: reduce` collapses theme transitions to 1ms.

---

## 21. Examples of Correct Token Usage

```tsx
// Card container
<div className="rounded-xl border border-border bg-card p-5 text-card-foreground">
  <h3 className="font-heading font-semibold text-foreground">Tiêu đề thẻ</h3>
  <p className="text-sm text-text-secondary">Mô tả nội dung</p>
</div>

// Neutral selection
<button className={cn(
  "rounded-lg border px-3 py-2 text-sm transition-colors",
  isSelected
    ? "border-border-selected bg-surface-selected text-foreground font-semibold"
    : "border-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground"
)}>
  9:16 (TikTok / Reels)
</button>

// Primary CTA
<Button className="bg-primary hover:bg-primary-hover active:bg-primary-active text-primary-foreground font-bold">
  Áp dụng can thiệp
</Button>
```

---

## 22. Examples of Incorrect Usage

```tsx
// ❌ WRONG: Hardcoded raw hex values
<div className="bg-[#1A1A1A] text-[#F5F5F5] border-[#303030]">

// ❌ WRONG: Painting normal selected states in Pink
<button className={isSelected ? "bg-primary text-white" : "bg-surface"}>

// ❌ WRONG: Hardcoded text-white on light-mode surfaces
<span className={isSelected ? "text-white" : "text-muted-foreground"}>

// ❌ WRONG: Rainbow colors for AI features
<div className="bg-purple-900 border-cyan-500 text-cyan-300">

// ❌ WRONG: Using Pink for destructive action
<Button className="bg-primary hover:bg-primary-hover">Xóa dự án</Button>
```

## Reference provenance

The eight Magnific reference-audit documents are historical design research, not current ReCut policy. Recover each exact source at Git 017379772df4e9d6fe5af45580d88681b8ebc9c5 under docs/reference-audit/ using git show <revision>:<path>. Current implemented tokens are src/index.css, src/lib/theme.ts and tailwind.config.js; approved UI preservation above controls integration. External reference geometry is not authority to copy branding or reset current themes. Historical page/asset/motion/fidelity details remain traceable in Git; source media credits are maintained in public/SOURCES.md.
