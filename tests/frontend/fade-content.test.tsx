import React, { StrictMode, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { FadeContent } from '@/shared/ui/FadeContent';
import { RECUT_FADE_PRESETS } from '@/shared/ui/fade-presets';
import { MagnificLandingPage } from '@/pages/magnific/MagnificLandingPage';
import { AuthPage } from '@/pages/AuthPage';
import { AppProviders } from '@/app/providers/AppProviders';
import { mountApp, mockPublicTransport, resetBaseline } from './baseline-harness';

function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reduced : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function stubSyncRaf() {
  let id = 0;
  const callbacks = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    id += 1;
    callbacks.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => {
    callbacks.delete(handle);
  });
  return {
    flushFrames(count = 3) {
      for (let i = 0; i < count; i += 1) {
        const batch = Array.from(callbacks.entries());
        callbacks.clear();
        batch.forEach(([, cb]) => cb(performance.now()));
      }
    },
  };
}

function getInjectedNoiseMasks() {
  return Array.from(document.body.querySelectorAll('svg')).filter((svg) =>
    Boolean(svg.querySelector('filter[id^="fade-content-mask-"]')),
  );
}

function finishActiveTimelines() {
  gsap.globalTimeline.getChildren(true, true, true).forEach((tween) => tween.progress(1));
}

describe('FadeContent (React Bits GSAP primitive + 60 FPS GPU optimization)', () => {
  beforeEach(() => {
    stubReducedMotion(false);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
    gsap.globalTimeline.clear();
    getInjectedNoiseMasks().forEach((svg) => svg.remove());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders children and forwards className, style, and HTML attributes', () => {
    render(
      <FadeContent
        trigger="mount"
        initialOpacity={0.001}
        className="custom-wrapper"
        style={{ zIndex: 5 }}
        data-testid="fade-box"
        aria-label="Entrance container"
      >
        <h2>Slow light over the bay</h2>
        <p>Every child fades in turn.</p>
      </FadeContent>,
    );

    const box = screen.getByTestId('fade-box');
    expect(box).toHaveClass('custom-wrapper');
    expect(box).toHaveAttribute('aria-label', 'Entrance container');
    expect(box.style.zIndex).toBe('5');
    expect(screen.getByRole('heading', { name: 'Slow light over the bay' })).toBeInTheDocument();
  });

  it('respects prefers-reduced-motion: reduce by revealing immediately without SVG masks', () => {
    stubReducedMotion(true);
    const onComplete = vi.fn();
    const onStart = vi.fn();

    render(
      <FadeContent
        trigger="mount"
        effect="mist"
        stagger={0.1}
        onStart={onStart}
        onComplete={onComplete}
        data-testid="reduced-box"
      >
        <h2>Instant heading</h2>
        <p>Instant body</p>
      </FadeContent>,
    );

    const box = screen.getByTestId('reduced-box');
    expect(box.style.visibility).toBe('visible');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
    expect(getInjectedNoiseMasks()).toHaveLength(0);
  });

  it('starts trigger="mount" cleanly on post-paint animation frames and clears GPU props on settle', () => {
    const raf = stubSyncRaf();
    const onStart = vi.fn();
    const onComplete = vi.fn();

    render(
      <FadeContent
        trigger="mount"
        effect="fade"
        y={24}
        scaleFrom={1.04}
        duration={1.1}
        initialOpacity={0.001}
        onStart={onStart}
        onComplete={onComplete}
        data-testid="gpu-mount-box"
      >
        <span>GPU entrance</span>
      </FadeContent>,
    );

    const box = screen.getByTestId('gpu-mount-box');
    expect(box.style.visibility).not.toBe('hidden');
    // Has not started before the post-paint frame so initial layout work never eats the animation.
    expect(onStart).not.toHaveBeenCalled();

    act(() => {
      raf.flushFrames(2);
      finishActiveTimelines();
    });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(box.style.filter).toBe('');
    expect(box.style.transform).toBe('');
    expect(box.style.willChange).toBe('');
  });

  it('plays mount animation for fade+blur, fires callbacks, and clears filter/transform on settle', () => {
    const raf = stubSyncRaf();
    const onStart = vi.fn();
    const onComplete = vi.fn();

    render(
      <FadeContent
        trigger="mount"
        effect="fade"
        blur
        duration={0.4}
        initialOpacity={0.001}
        onStart={onStart}
        onComplete={onComplete}
        data-testid="fade-blur-box"
      >
        <span>Blurred reveal</span>
      </FadeContent>,
    );

    const box = screen.getByTestId('fade-blur-box');
    expect(box.style.visibility).not.toBe('hidden');

    act(() => {
      raf.flushFrames(2);
      finishActiveTimelines();
    });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(box.style.filter).toBe('');
    expect(box.style.transform).toBe('');
  });

  it.each(['mist', 'dissolve', 'pixel'] as const)(
    'creates and cleans up SVG noise masks for effect="%s" across StrictMode and unmount',
    (effect) => {
      const raf = stubSyncRaf();
      const onComplete = vi.fn();

      const view = render(
        <StrictMode>
          <FadeContent
            trigger="mount"
            effect={effect}
            stagger={0.1}
            duration={0.5}
            initialOpacity={0.001}
            onComplete={onComplete}
            data-testid={`noise-${effect}`}
          >
            <h2>First child</h2>
            <p>Second child</p>
          </FadeContent>
        </StrictMode>,
      );

      // Exactly 2 masks (1 per direct child), proving StrictMode cleanup did not leak duplicates.
      const activeMasks = getInjectedNoiseMasks();
      expect(activeMasks).toHaveLength(2);
      activeMasks.forEach((svg) => {
        expect(svg).toHaveAttribute('aria-hidden', 'true');
        expect(svg.querySelector('feTurbulence')).not.toBeNull();
        expect(svg.querySelector('feFuncA')).not.toBeNull();
      });

      // Completing once=true removes all injected SVG filters cleanly.
      act(() => {
        raf.flushFrames(2);
        finishActiveTimelines();
      });

      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(getInjectedNoiseMasks()).toHaveLength(0);

      view.unmount();
      expect(getInjectedNoiseMasks()).toHaveLength(0);
    },
  );

  it('defers SVG noise mask creation for offscreen trigger="scroll" until ScrollTrigger enters', () => {
    const getRectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 3500,
      top: 3500,
      bottom: 3900,
      left: 0,
      right: 1000,
      width: 1000,
      height: 400,
      toJSON: () => ({}),
    });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 5000 });

    render(
      <FadeContent trigger="scroll" effect="mist" duration={1.8} initialOpacity={0.001} data-testid="offscreen-mist">
        <h2>Far below fold</h2>
      </FadeContent>,
    );

    // Offscreen scroll-triggered mist must NOT pollute document.body with idle SVG turbulence filters at load time.
    expect(getInjectedNoiseMasks()).toHaveLength(0);
    getRectSpy.mockRestore();
  });

  it('cleans up SVG masks and inline styles if unmounted before animation finishes', () => {
    const view = render(
      <FadeContent trigger="mount" effect="mist" duration={2} initialOpacity={0} data-testid="early-unmount">
        <span>In flight</span>
      </FadeContent>,
    );

    expect(getInjectedNoiseMasks()).toHaveLength(1);
    view.unmount();
    expect(getInjectedNoiseMasks()).toHaveLength(0);
  });

  it('normalizes duration and delay values > 10 from milliseconds to seconds', () => {
    const raf = stubSyncRaf();
    const onComplete = vi.fn();

    render(
      <FadeContent
        trigger="mount"
        effect="focus"
        duration={800}
        delay={200}
        initialOpacity={0.001}
        onComplete={onComplete}
        data-testid="ms-box"
      >
        <span>Milliseconds normalized</span>
      </FadeContent>,
    );

    act(() => {
      raf.flushFrames(2);
    });

    const timelines = gsap.globalTimeline.getChildren(false, false, true);
    expect(timelines.length).toBeGreaterThan(0);
    // 200ms delay + 800ms duration = 1.0s total (not 1000s).
    const maxDuration = Math.max(...timelines.map((tl) => tl.totalDuration()));
    expect(maxDuration).toBeLessThanOrEqual(1.2);
    expect(maxDuration).toBeGreaterThanOrEqual(0.8);
  });

  it('accepts container={window} safely without throwing in scroll or scrub mode', () => {
    expect(() => {
      render(
        <FadeContent trigger="scroll" container={window} scrub={0.2} initialOpacity={0.001} data-testid="win-scroll">
          <div>Window container content</div>
        </FadeContent>,
      );
    }).not.toThrow();

    expect(screen.getByTestId('win-scroll')).toBeInTheDocument();
  });

  it('supports disappearAfter and calls onDisappearanceComplete', () => {
    const raf = stubSyncRaf();
    const onComplete = vi.fn();
    const onDisappearanceComplete = vi.fn();

    render(
      <FadeContent
        trigger="mount"
        effect="fade"
        duration={0.3}
        disappearAfter={0.2}
        disappearDuration={0.2}
        initialOpacity={0.001}
        onComplete={onComplete}
        onDisappearanceComplete={onDisappearanceComplete}
        data-testid="disappear-box"
      >
        <span>Temporary toast</span>
      </FadeContent>,
    );

    act(() => {
      raf.flushFrames(2);
      finishActiveTimelines();
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    act(() => {
      finishActiveTimelines();
    });
    expect(onDisappearanceComplete).toHaveBeenCalledTimes(1);
  });

  it('keeps content visible and does not replay animation on unrelated parent re-renders', () => {
    const raf = stubSyncRaf();
    const onStart = vi.fn();

    function ParentWithTimer() {
      const [tick, setTick] = useState(0);
      return (
        <div>
          <button type="button" onClick={() => setTick((n) => n + 1)}>
            Tick
          </button>
          <FadeContent trigger="mount" effect="mist" duration={0.4} initialOpacity={0.001} onStart={onStart} data-testid="stable-box">
            <span>Tick value: {tick}</span>
          </FadeContent>
        </div>
      );
    }

    render(<ParentWithTimer />);

    act(() => {
      raf.flushFrames(2);
      finishActiveTimelines();
    });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(getInjectedNoiseMasks()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Tick' }));

    expect(screen.getByText('Tick value: 1')).toBeInTheDocument();
    expect(screen.getByTestId('stable-box').style.visibility).toBe('visible');
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(getInjectedNoiseMasks()).toHaveLength(0);
  });

  it('provides lag-free GPU-first presets with perceptible cinematic pacing', () => {
    // Focal hero headline keeps signature mist with perceptible ~2s pacing.
    expect(RECUT_FADE_PRESETS.heroHeadline.effect).toBe('mist');
    expect(RECUT_FADE_PRESETS.heroHeadline.trigger).toBe('mount');
    expect(RECUT_FADE_PRESETS.heroHeadline.duration).toBeGreaterThanOrEqual(1.8);

    // Full-screen hero backdrop uses GPU scale+fade with ZERO heavy Gaussian blur.
    expect(RECUT_FADE_PRESETS.heroBackdrop.effect).toBe('fade');
    expect(RECUT_FADE_PRESETS.heroBackdrop.blur).toBeFalsy();
    expect(RECUT_FADE_PRESETS.heroBackdrop.scaleFrom).toBeGreaterThan(1);
    expect(RECUT_FADE_PRESETS.heroBackdrop.duration).toBeGreaterThanOrEqual(1.5);

    // Multi-item capabilities, giant white sections, auth showcase, and workspace home avoid heavy blur.
    expect(RECUT_FADE_PRESETS.heroCapabilities.blur).toBeFalsy();
    expect(RECUT_FADE_PRESETS.lightSection.blur).toBeFalsy();
    expect(RECUT_FADE_PRESETS.lightSection.y).toBeGreaterThan(0);
    expect(RECUT_FADE_PRESETS.authShowcase.blur).toBeFalsy();
    expect(RECUT_FADE_PRESETS.homeWorkspace.blur).toBeFalsy();
    expect(RECUT_FADE_PRESETS.footerHeadline.effect).toBe('mist');
    expect(RECUT_FADE_PRESETS.footerHeadline.duration).toBeGreaterThanOrEqual(1.7);

    // Every preset keeps initialOpacity > 0 (0.001) so interactive descendants stay accessible.
    Object.values(RECUT_FADE_PRESETS).forEach((preset) => {
      expect(preset.initialOpacity).toBeGreaterThan(0);
      expect(preset.initialOpacity).toBeLessThanOrEqual(0.01);
    });
  });
});

describe('ReCut first-load & reload FadeContent integration', { timeout: 20_000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    stubReducedMotion(false);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    resetBaseline();
    ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
    gsap.globalTimeline.clear();
    getInjectedNoiseMasks().forEach((svg) => svg.remove());
  });

  it('choreographs MagnificLandingPage with 1 focal mist mask on hero, zero eager offscreen masks/preloads, and accessible controls', () => {
    const createdImages: string[] = [];
    const OriginalImage = window.Image;
    class TrackingImage {
      private _src = '';
      set src(value: string) {
        this._src = value;
        createdImages.push(value);
      }
      get src() {
        return this._src;
      }
    }
    vi.stubGlobal('Image', TrackingImage);
    class PassiveIntersectionObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', PassiveIntersectionObserver);

    const view = render(
      <MemoryRouter>
        <MagnificLandingPage />
      </MemoryRouter>,
    );

    const heroHeadline = document.querySelector('[data-fade-zone="hero-headline"]') as HTMLElement | null;
    const heroBackdrop = document.querySelector('[data-fade-zone="hero-backdrop"]') as HTMLElement | null;
    const heroCapabilities = document.querySelector('[data-fade-zone="hero-capabilities"]') as HTMLElement | null;
    const heroProof = document.querySelector('[data-fade-zone="hero-proof"]') as HTMLElement | null;
    const lightSurface = document.querySelector('[data-fade-surface="landing-editorial-light"]') as HTMLElement | null;
    const footerHeadline = document.querySelector('[data-fade-zone="footer-headline"]') as HTMLElement | null;

    expect(heroHeadline).not.toBeNull();
    expect(heroHeadline).toHaveAttribute('data-fade-effect', 'mist');
    expect(heroBackdrop).not.toBeNull();
    expect(heroCapabilities).not.toBeNull();
    expect(heroProof).not.toBeNull();
    expect(lightSurface).not.toBeNull();
    expect(lightSurface).toHaveClass('bg-white');
    expect(footerHeadline).not.toBeNull();
    expect(footerHeadline).toHaveAttribute('data-fade-effect', 'mist');

    // Only the focal mist elements create SVG masks (1 hero + at most 1 footer in zero-height jsdom where scrollY=0 intersects all rects; offscreen-mist test proves 0 when below fold).
    expect(getInjectedNoiseMasks().length).toBeLessThanOrEqual(2);
    // Hero editorial uses exactly 1 mist element (the H1 headline), not 4 concurrent mist filters.
    expect(document.querySelectorAll('#hero [data-fade-effect="mist"]')).toHaveLength(1);
    // OnePlaceShowcase must NOT synchronously kick off 12 background image preloads during initial Hero mount.
    expect(createdImages).toHaveLength(0);

    // Interactive hero, navigation, and showcase controls remain immediately accessible.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('From product insight to');
    expect(screen.getAllByRole('link', { name: 'Log in', exact: true }).length).toBeGreaterThan(0);

    // Language switch works without breaking visibility or state.
    const [langTrigger] = screen.getAllByRole('button', { name: /^(Interface language|Ngôn ngữ giao diện):/ });
    fireEvent.click(langTrigger);
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Tiếng Việt', exact: true }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Từ insight sản phẩm đến');

    view.unmount();
    expect(getInjectedNoiseMasks()).toHaveLength(0);
    vi.stubGlobal('Image', OriginalImage);
  });

  it('applies mount FadeContent entrance on AuthPage while keeping OAuth actions accessible', () => {
    render(
      <MemoryRouter initialEntries={['/auth']}>
        <AppProviders>
          <AuthPage />
        </AppProviders>
      </MemoryRouter>,
    );

    expect(document.querySelector('[data-fade-zone="auth-showcase"]')).not.toBeNull();
    expect(document.querySelector('[data-fade-zone="auth-form"]')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Welcome to ReCut' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument();
  });

  it('applies initial-mount FadeContent entrance to AppShell and HomePage on workspace entry/reload', async () => {
    mockPublicTransport();
    mountApp('/app');

    expect(await screen.findByRole('heading', { name: 'Bạn muốn bắt đầu từ đâu?' })).toBeInTheDocument();
    expect(document.querySelector('[data-fade-zone="app-shell"]')).not.toBeNull();
    expect(document.querySelector('[data-fade-zone="home-workspace"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Bắt đầu Generation/i })).toBeInTheDocument();
  });
});
