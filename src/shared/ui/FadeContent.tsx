import {
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

let scrollTriggerRegistered = false;
let lagSmoothingConfigured = false;

const ensureScrollTriggerRegistered = (): boolean => {
  if (scrollTriggerRegistered) return true;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  gsap.registerPlugin(ScrollTrigger);
  scrollTriggerRegistered = true;
  return true;
};

const ensureLagSmoothing = () => {
  if (lagSmoothingConfigured || typeof window === 'undefined') return;
  gsap.ticker.lagSmoothing(500, 33);
  lagSmoothingConfigured = true;
};

const SVG_NS = 'http://www.w3.org/2000/svg';

export type FadeContentEffect = 'fade' | 'focus' | 'develop' | 'dissolve' | 'mist' | 'pixel';
export type FadeContentNoiseEffect = 'dissolve' | 'mist' | 'pixel';
export type FadeContentStaggerFrom = 'start' | 'end' | 'center' | 'edges' | 'random';
export type FadeContentTrigger = 'scroll' | 'mount';

export interface FadeContentProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'style'> {
  children?: ReactNode;
  container?: string | HTMLElement | Window | null;
  effect?: FadeContentEffect;
  blur?: boolean | number;
  y?: number;
  scaleFrom?: number;
  duration?: number;
  ease?: string;
  delay?: number;
  threshold?: number;
  initialOpacity?: number;
  stagger?: number;
  staggerFrom?: FadeContentStaggerFrom;
  trigger?: FadeContentTrigger;
  once?: boolean;
  exit?: boolean;
  scrub?: boolean | number;
  disappearAfter?: number;
  disappearDuration?: number;
  disappearEase?: string;
  onStart?: () => void;
  onComplete?: () => void;
  onDisappearanceComplete?: () => void;
  className?: string;
  style?: CSSProperties;
}

const NOISE_EFFECTS: ReadonlySet<FadeContentEffect> = new Set<FadeContentNoiseEffect>([
  'dissolve',
  'mist',
  'pixel',
]);

const LEVELS = Array.from({ length: 33 }, (_, i) => 1 / (1 + Math.exp(-10.8 * (i / 32 - 0.5))));

let maskCount = 0;

const toSeconds = (value: number): number => (typeof value === 'number' && value > 10 ? value / 1000 : value);

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);

const smoothstep = (from: number, to: number, value: number): number => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

interface NoiseConfig {
  frequency: number;
  octaves: number;
  edge: number;
  blur: number;
  block: number;
}

const noiseFor = (kind: FadeContentNoiseEffect, size: number): NoiseConfig => {
  if (kind === 'mist') {
    // 2 octaves preserves the organic soft-cloud mist look while cutting per-frame SVG filter cost substantially.
    return { frequency: Math.min(Math.max(4 / size, 0.004), 0.02), octaves: 2, edge: 0.35, blur: 8, block: 0 };
  }
  if (kind === 'pixel') {
    const block = 2 * Math.round(Math.min(Math.max(size / 32, 6), 24) / 2);
    return { frequency: 0.5 / block, octaves: 1, edge: 0.06, blur: 0, block };
  }
  return { frequency: 0.6, octaves: 1, edge: 0.15, blur: 0, block: 0 };
};

interface NoiseMaskHandle {
  state: { progress: number };
  render: () => void;
  remove: () => void;
}

const createNoiseMask = (
  target: HTMLElement,
  rootEl: HTMLElement,
  kind: FadeContentNoiseEffect,
  floor: number,
  extraBlur: number,
): NoiseMaskHandle => {
  const box = target.getBoundingClientRect();
  const { frequency, octaves, edge, blur, block } = noiseFor(kind, Math.sqrt(Math.max(box.width * box.height, 1)));
  const node = (name: string, attrs: Record<string, string | number>, parent: Node): SVGElement => {
    const child = document.createElementNS(SVG_NS, name);
    Object.entries(attrs).forEach(([key, value]) => child.setAttribute(key, String(value)));
    parent.appendChild(child);
    return child;
  };
  const svg = node('svg', { width: 0, height: 0, 'aria-hidden': 'true' }, document.body);
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  const id = `fade-content-mask-${(maskCount += 1)}`;
  const filter = node(
    'filter',
    { id, x: '-10%', y: '-10%', width: '120%', height: '120%', 'color-interpolation-filters': 'sRGB' },
    svg,
  );
  node(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: frequency,
      numOctaves: octaves,
      seed: Math.floor(Math.random() * 1000),
      result: 'noise',
    },
    filter,
  );
  let source = 'noise';
  if (block > 0) {
    const dot = block / 2 - 1;
    node(
      'feColorMatrix',
      { in: 'noise', type: 'matrix', values: '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1', result: 'gray' },
      filter,
    );
    node('feFlood', { x: dot, y: dot, width: 2, height: 2, 'flood-color': '#000', result: 'dot' }, filter);
    node('feComposite', { in: 'dot', in2: 'dot', width: block, height: block, result: 'cell' }, filter);
    node('feTile', { in: 'cell', result: 'grid' }, filter);
    node('feComposite', { in: 'gray', in2: 'grid', operator: 'in', result: 'samples' }, filter);
    node('feMorphology', { in: 'samples', operator: 'dilate', radius: dot, result: 'blocks' }, filter);
    source = 'blocks';
  }
  node(
    'feColorMatrix',
    { in: source, type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.43 0 0 0 -0.21' },
    filter,
  );
  const curve = node('feFuncA', { type: 'table' }, node('feComponentTransfer', { result: 'mask' }, filter));
  node('feComposite', { in: 'SourceGraphic', in2: 'mask', operator: 'in' }, filter);

  const url = `url(#${id})`;
  const blurFrom = blur + extraBlur;
  const state = { progress: 0 };
  let drawn = -1;

  const render = () => {
    const progress = state.progress;
    if (progress === drawn) return;
    drawn = progress;
    if (progress >= 1) {
      target.style.filter = '';
      target.style.visibility = target === rootEl ? 'visible' : 'inherit';
      return;
    }
    const front = progress * (1 + 2 * edge) - edge;
    curve.setAttribute(
      'tableValues',
      LEVELS.map((level) => (floor + (1 - floor) * (1 - smoothstep(front - edge, front + edge, level))).toFixed(3)).join(
        ' ',
      ),
    );
    target.style.filter = blurFrom > 0 ? `${url} blur(${(blurFrom * (1 - progress)).toFixed(1)}px)` : url;
    target.style.visibility = progress <= 0 && floor <= 0 ? 'hidden' : target === rootEl ? 'visible' : 'inherit';
  };

  render();

  return {
    state,
    render,
    remove: () => {
      svg.remove();
      target.style.filter = '';
      target.style.visibility = target === rootEl ? 'visible' : '';
    },
  };
};

interface LookStep {
  from: gsap.TweenVars;
  to: gsap.TweenVars;
  share: number;
}

const getLooks = (
  effect: FadeContentEffect,
  blur: number,
  initialOpacity: number,
  yOffset: number,
  scaleFrom: number,
): LookStep[] => {
  const soften = (amount: number) => `blur(${amount}px)`;
  const hasY = yOffset !== 0;
  const hasScale = scaleFrom !== 1;
  const gpuFrom: gsap.TweenVars = {
    ...(hasY ? { y: yOffset } : {}),
    ...(hasScale ? { scale: scaleFrom } : {}),
    ...(hasY || hasScale ? { force3D: true } : {}),
  };
  const gpuTo: gsap.TweenVars = {
    ...(hasY ? { y: 0 } : {}),
    ...(hasScale ? { scale: 1 } : {}),
    ...(hasY || hasScale ? { force3D: true } : {}),
  };

  if (effect === 'focus') {
    return [
      { from: { autoAlpha: initialOpacity }, to: { autoAlpha: 1 }, share: 0.6 },
      {
        from: { filter: soften(12 + blur), scale: hasScale ? scaleFrom : 0.97, ...(hasY ? { y: yOffset } : {}), force3D: true },
        to: { filter: soften(0), scale: 1, ...(hasY ? { y: 0 } : {}), force3D: true },
        share: 1,
      },
    ];
  }
  if (effect === 'develop') {
    return [
      { from: { autoAlpha: initialOpacity, ...gpuFrom }, to: { autoAlpha: 1, ...gpuTo }, share: 0.5 },
      {
        from: { filter: `grayscale(1) contrast(0.55) brightness(1.3) ${soften(blur)}` },
        to: { filter: `grayscale(0) contrast(1) brightness(1) ${soften(0)}` },
        share: 1,
      },
    ];
  }
  if (blur > 0) {
    return [
      {
        from: { autoAlpha: initialOpacity, filter: soften(blur), ...gpuFrom },
        to: { autoAlpha: 1, filter: soften(0), ...gpuTo },
        share: 1,
      },
    ];
  }
  return [{ from: { autoAlpha: initialOpacity, ...gpuFrom }, to: { autoAlpha: 1, ...gpuTo }, share: 1 }];
};

export function FadeContent({
  children,
  container,
  effect = 'fade',
  blur = false,
  y = 0,
  scaleFrom = 1,
  duration = 1,
  ease = 'power2.out',
  delay = 0,
  threshold = 0.1,
  initialOpacity = 0,
  stagger = 0,
  staggerFrom = 'start',
  trigger = 'scroll',
  once = true,
  exit = false,
  scrub = false,
  disappearAfter = 0,
  disappearDuration = 0.5,
  disappearEase = 'power2.in',
  onStart,
  onComplete,
  onDisappearanceComplete,
  className = '',
  style,
  ...props
}: FadeContentProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({ onStart, onComplete, onDisappearanceComplete });
  callbacksRef.current = { onStart, onComplete, onDisappearanceComplete };

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    ensureLagSmoothing();

    const source = container ?? document.getElementById('snap-main-container') ?? null;
    const resolvedSource = typeof source === 'string' ? document.querySelector(source) : source;
    const scroller = resolvedSource instanceof HTMLElement ? resolvedSource : null;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let masks: NoiseMaskHandle[] = [];
    let follow: gsap.core.Tween | null = null;
    let outTl: gsap.core.Timeline | null = null;
    let raf1: number | null = null;
    let raf2: number | null = null;
    let cancelled = false;

    const ctx = gsap.context(() => {
      const childTargets = Array.from(el.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement,
      );
      const targets: HTMLElement[] = stagger > 0 && childTargets.length > 0 ? childTargets : [el];
      gsap.set(el, { visibility: 'visible' });

      if (reduce) {
        callbacksRef.current.onComplete?.();
        return;
      }

      const seconds = Math.max(toSeconds(duration) || 0, 0.01);
      const blurAmount = blur === true ? 10 : Math.max(Number(blur) || 0, 0);
      const startOpacity = clamp01(Number(initialOpacity) || 0);
      const yOffset = Number(y) || 0;
      const startScale = Number(scaleFrom) || 1;
      const staggerVars: gsap.TweenVars =
        stagger > 0 ? { stagger: { each: toSeconds(stagger), from: staggerFrom } } : {};
      const noisy = NOISE_EFFECTS.has(effect);
      const looks = noisy ? [] : getLooks(effect, blurAmount, startOpacity, yOffset, startScale);

      const willChangeHint =
        noisy || blurAmount > 0
          ? yOffset !== 0
            ? 'filter, transform, opacity'
            : 'filter, opacity'
          : yOffset !== 0 || startScale !== 1
            ? 'transform, opacity'
            : 'opacity';

      const scrubbing = Boolean(scrub) && trigger !== 'mount';
      const replaying = !once || exit;
      const disappearing = disappearAfter > 0 && !replaying && !scrubbing;
      const lazyNoise = noisy && trigger === 'scroll' && !scrubbing;

      let noiseInitialized = false;
      const draw = () => masks.forEach((mask) => mask.render());

      const initNoiseMasks = () => {
        if (!noisy || noiseInitialized) return;
        noiseInitialized = true;
        masks = targets.map((target) =>
          createNoiseMask(target, el, effect as FadeContentNoiseEffect, startOpacity, blurAmount),
        );
      };

      const reveal = (timeline: gsap.core.Timeline, position: number) => {
        if (noisy) {
          initNoiseMasks();
          const proxies = masks.map((mask) => mask.state);
          timeline.fromTo(
            proxies,
            { progress: 0 },
            { progress: 1, duration: seconds, ease, ...staggerVars, onUpdate: draw },
            position,
          );
          if (yOffset !== 0) {
            timeline.fromTo(
              targets,
              { y: yOffset, force3D: true },
              { y: 0, duration: seconds, ease, ...staggerVars, force3D: true },
              position,
            );
          }
          return;
        }
        looks.forEach((look) =>
          timeline.fromTo(
            targets,
            look.from,
            { ...look.to, duration: seconds * look.share, ease, ...staggerVars },
            position,
          ),
        );
      };

      const conceal = (timeline: gsap.core.Timeline, vars: gsap.TweenVars) => {
        if (noisy) {
          const proxies = masks.map((mask) => mask.state);
          timeline.to(proxies, { progress: 0, ...vars, onUpdate: draw }, 0);
          return;
        }
        looks.forEach((look) => timeline.to(targets, { ...look.from, ...vars }, 0));
      };

      const settle = () => {
        if (noisy) {
          masks.forEach((mask) => mask.remove());
          masks = [];
          noiseInitialized = false;
          gsap.set(targets, { clearProps: 'transform,willChange' });
          return;
        }
        gsap.set(targets, { clearProps: 'filter,transform,willChange' });
      };

      const tl = gsap.timeline({
        paused: true,
        onStart: () => {
          gsap.set(targets, { willChange: willChangeHint });
          callbacksRef.current.onStart?.();
        },
        onComplete: () => {
          callbacksRef.current.onComplete?.();
          if (scrubbing) return;
          if (disappearing) {
            outTl = gsap.timeline({
              delay: toSeconds(disappearAfter),
              onComplete: () => callbacksRef.current.onDisappearanceComplete?.(),
            });
            conceal(outTl, {
              duration: Math.max(toSeconds(disappearDuration) || 0, 0.01),
              ease: disappearEase,
              ...staggerVars,
            });
            return;
          }
          if (!replaying || !noisy) settle();
        },
      });

      const startPos = scrubbing ? 0 : Math.max(toSeconds(delay) || 0, 0);

      if (lazyNoise) {
        // Keep offscreen scroll targets lightweight (zero SVG turbulence filters or reflows until entered).
        gsap.set(targets, {
          autoAlpha: startOpacity,
          ...(yOffset !== 0 ? { y: yOffset, force3D: true } : {}),
        });
      } else {
        reveal(tl, startPos);
      }

      const playReveal = () => {
        if (lazyNoise && !noiseInitialized) {
          gsap.set(targets, { opacity: 1 });
          reveal(tl, startPos);
        }
        tl.play();
      };

      if (trigger === 'mount' || !ensureScrollTriggerRegistered()) {
        // Wait two animation frames so initial layout/paint settles before starting the entrance clock.
        if (typeof window.requestAnimationFrame === 'function') {
          raf1 = window.requestAnimationFrame(() => {
            if (cancelled) return;
            raf2 = window.requestAnimationFrame(() => {
              if (!cancelled) playReveal();
            });
          });
        } else {
          playReveal();
        }
        return;
      }

      const measure = () => {
        const view = scroller ? scroller.getBoundingClientRect() : { top: 0, height: window.innerHeight };
        const scrolled = scroller ? scroller.scrollTop : window.scrollY;
        const box = el.getBoundingClientRect();
        return {
          height: view.height,
          scrolled,
          limit: scroller
            ? scroller.scrollHeight - scroller.clientHeight
            : document.documentElement.scrollHeight - window.innerHeight,
          top: box.top - view.top + scrolled,
          bottom: box.bottom - view.top + scrolled,
        };
      };

      if (scrubbing) {
        const smoothing = scrub === true ? 0 : Math.max(Number(scrub) || 0, 0);
        const update = () => {
          const { height, scrolled, limit, top, bottom } = measure();
          const zone = height * Math.min(Math.max((1 - 2 * threshold) * 0.4, 0.05), 0.4);
          const revealed = Math.min(top - height * (1 - threshold) + zone, limit);
          let visible = clamp01((scrolled - revealed) / zone + 1);
          if (exit) {
            const outStart = Math.max(bottom - height * threshold - zone, 0);
            const outEnd = Math.max(bottom - height * threshold, outStart + zone / 2);
            visible = Math.min(visible, 1 - clamp01((scrolled - outStart) / (outEnd - outStart)));
          }
          visible = Math.round(visible * 1000) / 1000;
          if (smoothing > 0) {
            follow = gsap.to(tl, { progress: visible, duration: smoothing, ease: 'power3.out', overwrite: true });
          } else {
            tl.progress(visible);
          }
        };
        ScrollTrigger.create({
          trigger: el,
          scroller: scroller ?? undefined,
          start: 'top bottom',
          end: 'bottom top',
          onUpdate: update,
          onRefresh: update,
        });
        update();
        return;
      }

      ScrollTrigger.create({
        trigger: el,
        scroller: scroller ?? undefined,
        start: () => {
          const { height, limit, top } = measure();
          const start = top - height * (1 - threshold);
          return start > limit ? limit - 1 : start;
        },
        end: exit ? `bottom ${threshold * 100}%` : undefined,
        once: !replaying,
        onEnter: playReveal,
        onLeave: exit ? () => tl.reverse() : undefined,
        onEnterBack: exit ? () => tl.play() : undefined,
        onLeaveBack: once ? undefined : () => tl.reverse(),
      });
    }, el);

    return () => {
      cancelled = true;
      if (raf1 !== null) window.cancelAnimationFrame(raf1);
      if (raf2 !== null) window.cancelAnimationFrame(raf2);
      outTl?.kill();
      follow?.kill();
      ctx.revert();
      masks.forEach((mask) => mask.remove());
    };
  }, [
    container,
    effect,
    blur,
    y,
    scaleFrom,
    duration,
    ease,
    delay,
    threshold,
    initialOpacity,
    stagger,
    staggerFrom,
    trigger,
    once,
    exit,
    scrub,
    disappearAfter,
    disappearDuration,
    disappearEase,
  ]);

  return (
    <div
      ref={ref}
      className={className}
      data-fade-effect={effect}
      style={{ visibility: 'hidden', ...style }}
      {...props}
    >
      {children}
    </div>
  );
}

export default FadeContent;
