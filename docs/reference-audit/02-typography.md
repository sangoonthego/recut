# Magnific Typography Hierarchy (Live Re-Audit SOT)

**Reference URL**: [https://www.magnific.com/](https://www.magnific.com/)  
**Primary Font**: Clean Geometric Grotesque / Sans-Serif (`Inter, system-ui, sans-serif`)  
**Audit Timestamp**: September 19, 2026 09:30 UTC+7  
**Fidelity Status**: AUTHORITATIVE LIVE SOT  

---

## 1. Verified Computed Typography Values

| Role / Tag | Font Size | Weight | Line Height | Letter Spacing | Color | Live Text / Content |
|---|---|---|---|---|---|---|
| **Top Announcement** | `14px` (`0.875rem`) | `500` | `20px` | `normal` | `#ff007a` (Magenta) | `Freepik is now Magnific →` |
| **Nav Links** | `16px` (`1rem`) | `400` | `24px` | `normal` | `#FFFFFF` | `Creative Suite`, `Stock`, `Resources`, etc. |
| **Search Input Text** | `14px` (`0.875rem`) | `400` | `20px` | `normal` | `rgba(255,255,255,0.7)`| `Search or create` |
| **Hero Eyebrow Badge**| `12px` (`0.75rem`) | `500` | `16px` | `normal` | `#FFFFFF` | `Ranked #1 AI creative platform  Read a16z report →` |
| **Hero H1 Headline (Desktop)** | `56px` (`3.5rem`) | `700` (Bold) | `1.1` (`61.6px`) | `-0.025em` | `#FFFFFF` | `The creative platform to direct your best work` |
| **Hero H1 Headline (Mobile)** | `34px` (`2.125rem`)| `700` (Bold) | `1.1` (`37.4px`) | `-0.02em` | `#FFFFFF` | Scales cleanly without clipping on mobile viewports |
| **Hero Subtitle** | `18px` (`1.125rem`)| `400` (Regular) | `1.6` (`28.8px`) | `normal` | `rgba(255,255,255,0.8)`| `Every AI model for video, image, and audio...` |
| **Hero CTA Button** | `16px` (`1rem`) | `500` | `24px` | `normal` | `#000000` on white | `Start creating` |
| **Hero Secondary CTA**| `16px` (`1rem`) | `500` | `24px` | `normal` | `#FFFFFF` | `▶ Why Magnific?` |
| **Active Capability** | `32px` (`2rem`) | `700` (Bold) | `1.2` | `-0.01em` | `#FFFFFF` | `► Upscale to 4K` (preceded by magenta play caret) |
| **Inactive Capability**| `20px` (`1.25rem`)| `600` (Semibold)| `1.3` | `normal` | `rgba(255,255,255,0.4)`| `Build workflows`, `Video upscaling`, `Direct photoshoots`, etc. |
| **Proof Ticker Text** | `11px` - `12px` | `400` | `16px` | `normal` | `rgba(255,255,255,0.7)`| `Trusted by 1M+ subscribers—creatives, enterprises...` |
| **Section H2 (Light)** | `44px` (`2.75rem`)| `700` (Bold) | `1.15` | `-0.02em` | `#1C1917` (Dark espresso) | `One place to create anything` |

### Discrepancy Resolution (56px vs 54px H1)
- **Live Reference Computed Style (1440x900)**: `font-size: 56px` (`3.5rem`), `line-height: 61.6px` (`1.1`), `font-weight: 700`, `letter-spacing: -0.025em`.
- **Local Implementation**: `lg:text-[56px] leading-[1.1] font-bold tracking-tight`.
- **Status**: Verified and aligned. 54px was an earlier visual approximation; 56px is the verified computed DevTools standard.
