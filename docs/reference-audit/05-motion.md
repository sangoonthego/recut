# Magnific Motion & Interaction Audit (Live Re-Audit SOT)

**Reference URL**: [https://www.magnific.com/](https://www.magnific.com/)  
**Audit Timestamp**: September 19, 2026 08:35 UTC+7  
**Fidelity Status**: AUTHORITATIVE LIVE SOT  

> [!CAUTION]
> **INVALIDATED PREVIOUS ASSUMPTIONS**:
> The previous motion audit focused on the slider handle dragging.
> The live hero motion features an **interactive capability list** where hovering or cycling capabilities updates the active highlighted item and shifts the pink caret `►`.

---

## 1. Live Motion Specifications

| Element | Trigger | Initial State | Final State | Duration & Easing |
|---|---|---|---|---|
| **Top Banner Link** | Hover | Text `#ff007a`, `translateX(0)` | Text `#ff3399`, arrow `translateX(3px)` | `150ms ease-out` |
| **Nav Links** | Hover | Text `#FFFFFF` | Text `#ff007a` (Magenta highlight) | `150ms ease-out` |
| **Search Pill** | Focus / Hover | `border-white/15, bg-white/5` | `border-white/30, bg-white/10` | `200ms ease-out` |
| **Primary CTA Button** | Hover | `bg-white text-black` | `bg-white/90 scale-[1.01]` | `150ms cubic-bezier(0.16, 1, 0.3, 1)` |
| **Secondary CTA Button**| Hover | `border-white/60 text-white` | `border-white bg-white/10` | `150ms ease-out` |
| **Right Capability List**| Hover / Cycle | Inactive: `opacity-40 font-semibold` | Active: `opacity-100 font-bold scale-105` with pink `►` caret | `250ms cubic-bezier(0.4, 0, 0.2, 1)`. Auto-rotates every 2.5s across 10 capabilities; pauses on mouse enter, resumes on mouse leave. Hover directly selects capability. |
| **Mobile Menu Drawer** | Toggle click | `opacity-0 -translate-y-2` | `opacity-100 translate-y-0` | `200ms ease-out` |
