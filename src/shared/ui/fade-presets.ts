import type { FadeContentProps } from './FadeContent';

type FadePreset = Readonly<
  Pick<
    FadeContentProps,
    | 'effect'
    | 'blur'
    | 'y'
    | 'scaleFrom'
    | 'duration'
    | 'ease'
    | 'delay'
    | 'threshold'
    | 'initialOpacity'
    | 'stagger'
    | 'staggerFrom'
    | 'trigger'
    | 'once'
  >
>;

/**
 * ReCut 60 FPS GPU-first entrance choreography presets.
 *
 * Performance & motion principles verified by Chrome rAF/LongTask profiling:
 * - Reserve React Bits SVG `mist` for ONE focal display headline per viewport (`heroHeadline` on load,
 *   lazy `footerHeadline` on scroll) at ~1.9–2.0s so the mist sweep is both silky smooth and unmistakably
 *   perceptible (matching React Bits' own `duration={2}` sweet spot).
 * - Never run CSS `filter: blur()` on full-viewport photos (1440x900), multi-button stacks (10 items),
 *   or giant white sections (1440x1400). Use pure GPU-composited `opacity` + `translate3d`/`scale3d`
 *   so frames stay locked at 60 FPS while motion feels calm, deliberate, and luxury-editorial.
 * - All presets keep `initialOpacity: 0.001` (0/255 sRGB alpha on frame 0) so interactive descendants
 *   remain reachable in the accessibility tree and never block keyboard/screen-reader/Playwright actions.
 */
export const RECUT_FADE_PRESETS = {
  navBar: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: -12,
    duration: 0.9,
    delay: 0.04,
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
  heroBackdrop: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    scaleFrom: 1.06,
    duration: 1.85,
    delay: 0,
    ease: 'power2.out',
    initialOpacity: 0.001,
  },
  heroEyebrow: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: 16,
    duration: 0.95,
    delay: 0.08,
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
  heroHeadline: {
    trigger: 'mount',
    effect: 'mist',
    blur: false,
    y: 14,
    duration: 2.0,
    delay: 0.16,
    ease: 'power2.out',
    initialOpacity: 0.001,
  },
  heroCopy: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: 22,
    duration: 1.15,
    delay: 0.42,
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
  heroActions: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: 20,
    duration: 1.1,
    delay: 0.62,
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
  heroCapabilities: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: 18,
    duration: 1.0,
    delay: 0.32,
    stagger: 0.075,
    staggerFrom: 'start',
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
  heroProof: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: 16,
    duration: 1.0,
    delay: 0.72,
    stagger: 0.08,
    staggerFrom: 'start',
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
  lightSection: {
    trigger: 'scroll',
    effect: 'fade',
    blur: false,
    y: 28,
    duration: 1.05,
    threshold: 0.1,
    ease: 'power3.out',
    once: true,
    initialOpacity: 0.001,
  },
  footerHeadline: {
    trigger: 'scroll',
    effect: 'mist',
    blur: false,
    y: 14,
    duration: 1.9,
    threshold: 0.12,
    ease: 'power2.out',
    once: true,
    initialOpacity: 0.001,
  },
  footerMeta: {
    trigger: 'scroll',
    effect: 'fade',
    blur: false,
    y: 20,
    duration: 1.0,
    delay: 0.15,
    stagger: 0.12,
    staggerFrom: 'start',
    threshold: 0.12,
    ease: 'power3.out',
    once: true,
    initialOpacity: 0.001,
  },
  authShowcase: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    scaleFrom: 1.04,
    duration: 1.4,
    ease: 'power2.out',
    initialOpacity: 0.001,
  },
  authForm: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: 20,
    duration: 1.05,
    delay: 0.14,
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
  appShell: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    duration: 0.75,
    ease: 'power2.out',
    initialOpacity: 0.001,
  },
  homeWorkspace: {
    trigger: 'mount',
    effect: 'fade',
    blur: false,
    y: 20,
    duration: 0.95,
    delay: 0.1,
    stagger: 0.1,
    staggerFrom: 'start',
    ease: 'power3.out',
    initialOpacity: 0.001,
  },
} as const satisfies Record<string, FadePreset>;
