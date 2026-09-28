# Magnific Design Tokens & Visual Foundations (Live Re-Audit SOT)

**Reference URL**: [https://www.magnific.com/](https://www.magnific.com/)  
**Audit Timestamp**: September 19, 2026 08:35 UTC+7  
**Fidelity Status**: AUTHORITATIVE LIVE SOT  

> [!CAUTION]
> **INVALIDATED PREVIOUS ASSUMPTIONS**:
> The previous token audit assumed an all-black monochromatic background with purple/blue SaaS glows.
> The actual site uses a sophisticated **multi-theme architecture**:
> - Hero: Dark crimson/wine-tinted black (`#0d0509`) with deep radial red/magenta ambient glow.
> - Feature Sections: Warm light cream/canvas (`#F5F5F3`) with dark espresso text (`#1C1917`).
> - Enterprise Section: Deep charcoal/black (`#0E0E10`).
> - Brand Accent: Vivid Magnific Magenta (`#ff007a`).

---

## 1. Color Palette

### 1.1 Hero & Dark Surfaces
| Token Name | Computed Value | Description / Role |
|---|---|---|
| `bg-hero-base` | `#0d0509` | Deep wine-tinted black base of the full-bleed hero |
| `bg-hero-radial`| `radial-gradient(ellipse at 50% 40%, rgba(120, 15, 45, 0.45) 0%, rgba(13, 5, 9, 1) 75%)` | Cinematic ambient background atmosphere |
| `bg-dark-enterprise`| `#0E0E10` | Enterprise solutions background |
| `bg-dark-card` | `#161619` / `rgba(22, 22, 25, 0.8)` | Dark interactive card surface |
| `text-white` | `#FFFFFF` | Headlines, active nav links, primary CTA fill |
| `text-white-muted`| `rgba(255, 255, 255, 0.8)` | Hero subtitle text |
| `text-white-dim` | `rgba(255, 255, 255, 0.4)` | Inactive capability carousel items |

### 1.2 Feature Sections (Light Theme)
| Token Name | Computed Value | Description / Role |
|---|---|---|
| `bg-light-canvas` | `#F5F5F3` / `#F3F3F0` | Warm cream background for sections 2 through 7 & 9 |
| `text-dark-headline`| `#1C1917` / `#2B131A` | Dark headlines ("One place to create anything", "With all the latest models") |
| `text-dark-body` | `#57534E` / `#78716C` | Muted descriptive text |
| `bg-card-light` | `#FFFFFF` | Model cards and tool selector white cards |
| `border-light-subtle`| `rgba(0, 0, 0, 0.08)` | Divider lines and card outlines on light canvas |

### 1.3 Brand Accent & Interactive Highlights
| Token Name | Computed Value | Description / Role |
|---|---|---|
| `accent-magenta` | `#ff007a` / `#FF2E93` | "Freepik is now Magnific →", active capability caret `►`, nav hover |
| `btn-primary-bg` | `#FFFFFF` | "Start creating", "Sign up" button fill |
| `btn-primary-text`| `#000000` | Text color on primary white buttons |

---

## 2. Border Radii & Geometry
- `rounded-lg`: `8px` (Primary buttons, secondary buttons, eyebrow badge, search pill)
- `rounded-xl`: `12px` (Tool cards, feature cards)
- `rounded-2xl`: `16px` (Large bento containers)
- `rounded-full`: `9999px` (Pill tabs: "Creative Suite", "Individual / Teams")
