# Magnific Layout Architecture (Live Re-Audit SOT)

**Reference URL**: [https://www.magnific.com/](https://www.magnific.com/)  
**Audit Timestamp**: September 19, 2026 08:35 UTC+7  
**Fidelity Status**: AUTHORITATIVE LIVE SOT  

> [!CAUTION]
> **INVALIDATED PREVIOUS ASSUMPTIONS**:
> The previous layout audit assumed a centered single-column hero with an embedded split slider widget.
> The live hero layout is a **cinematic two-column full-bleed composition** with a dynamic media backdrop, left-column content hierarchy, and right-column vertical capability stack.

---

## 1. Top Announcement & Navigation Layout
- **Announcement Bar**: `height: 36px`, `display: flex items-center justify-center`, background `#000000`.
- **Navigation Bar**:
  - `position: sticky top-0 z-50`
  - `height: 64px` (`h-16`)
  - `background: rgba(0, 0, 0, 0.4)` with `backdrop-filter: blur(12px)`
  - Inner container: `max-w-7xl mx-auto px-6 flex items-center justify-between`
  - Left group: Logo + 5 navigation links with `gap-8`
  - Right group: Search pill (`h-10 px-4 rounded-lg border border-white/15 bg-white/5`) + `Log in` text button + `Sign up` white button (`px-4 py-2 rounded-lg`)
- **Mobile Navigation**:
  - Left: Hamburger icon (`☰`) + 'M' logo
  - Right: Search icon (`🔍`) + `Log in` button

---

## 2. Hero Layout Architecture
- **Display Model**: Full-bleed `relative min-h-[900px] h-screen flex flex-col justify-between overflow-hidden`
- **Background Media Layer**:
  - Base background color: `#0d0509`
  - Background video/image poster: Centered high-fashion dancer in black suit, covering the right-center portion of the canvas.
  - Overlay gradient: `radial-gradient(ellipse at 50% 40%, rgba(120, 15, 45, 0.45) 0%, rgba(13, 5, 9, 1) 75%)` plus subtle edge vignettes.
- **Main Hero Grid / Two-Column Split**:
  - `max-w-7xl mx-auto px-6 w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-8 pt-20 pb-12 my-auto`
  - **Left Column (`lg:col-span-7`)**:
    - Eyebrow Badge: `inline-flex items-center gap-2 px-3 py-1 rounded-lg border border-white/15 bg-white/10 text-xs font-medium mb-6`
    - Headline H1: `text-[56px] font-bold text-white leading-[1.1] mb-6 max-w-[640px]`
    - Subtitle: `text-lg text-white/80 leading-relaxed max-w-[560px] mb-8`
    - CTA Group: `flex items-center gap-4`
      - Primary: `bg-white text-black font-medium px-6 py-3 rounded-lg hover:bg-white/90`
      - Secondary: `border border-white/60 bg-transparent text-white font-medium px-6 py-3 rounded-lg hover:bg-white/10 flex items-center gap-2`
  - **Right Column (`lg:col-span-5 hidden lg:flex flex-col gap-4 text-right justify-center`)**:
    - Interactive vertical list of capabilities:
      - `Direct photoshoots` (`text-white/40 text-2xl font-semibold`)
      - `Cast characters` (`text-white/40 text-2xl font-semibold`)
      - `Stay on brand` (`text-white/40 text-2xl font-semibold`)
      - `► Upscale to 4K` (`text-white text-3xl font-bold flex items-center justify-end gap-2`) with `#ff007a` play caret
      - `Draft storyboards` (`text-white/40 text-2xl font-semibold`)
      - `Scale campaigns` (`text-white/40 text-2xl font-semibold`)
      - `Generate images` (`text-white/40 text-2xl font-semibold`)
- **Bottom Hero Proof Strip**:
  - `w-full text-center pb-8 z-10`
  - Proof text: `text-sm text-white/70 mb-4 font-normal`
  - Client logos row: `flex items-center justify-center gap-8 opacity-70` (`Coca-Cola`, `Ogilvy`, `R/GA`, `Wonder.`, `GUESS`, `Delivery Hero`)
