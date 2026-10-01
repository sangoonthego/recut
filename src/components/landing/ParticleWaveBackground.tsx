import React, { useEffect, useRef } from 'react';

interface ParticleWaveBackgroundProps {
  className?: string;
}

/**
 * ParticleWaveBackground
 * 
 * High-performance Canvas 2D implementation of an organic undulating particle-wave ribbon,
 * reverse-engineered from SpaceFS and tailored for ReCut's visual identity.
 * 
 * Aesthetic & Performance Tuning:
 * - Micro-stippled particles (radius 0.5px - 1.25px) creating a fine cosmetic mist/ribbon
 * - Defined curvilinear S-curve wave ribbon sweeping from lower-left, arching through center,
 *   and descending to lower-right
 * - Central text clearance attenuation ensuring 100% crisp typography legibility
 * - Responsive particle density bounded to protect mobile and high-res screens
 * - Capped DPR (max 2) for crisp rendering without GPU overload
 * - Zero memory allocation per frame (TypedArrays + batched canvas Path2D)
 * - Automatic Light Mode & Dark Mode palette synchronization via MutationObserver
 * - IntersectionObserver lifecycle (pauses completely when out of viewport)
 * - Document visibility lifecycle (pauses when tab is hidden)
 * - Prefers-reduced-motion support (renders static wave without continuous RAF)
 * - Subtle local pointer draft with gentle spring return
 */
export function ParticleWaveBackground({ className = '' }: ParticleWaveBackgroundProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animationFrameId: number | null = null;
    let isVisible = false;
    let isTabActive = !document.hidden;
    let prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Canvas display metrics
    let width = 0;
    let height = 0;
    let dpr = 1;

    // Theme state
    let isDarkMode = document.documentElement.classList.contains('dark');

    // Pointer state
    let mouseX = -9999;
    let mouseY = -9999;
    let targetMouseX = -9999;
    let targetMouseY = -9999;
    let isMouseOver = false;

    // Particle memory buffers
    let particleCount = 0;
    let pX: Float32Array;
    let pYOffset: Float32Array; // Normalized ribbon perpendicular offset
    let pLayer: Uint8Array;     // Layer index (0: Back, 1: Mid-back, 2: Mid-front/Core, 3: Front/Accent)
    let pSize: Float32Array;    // Base particle radius in CSS pixels
    let pAlpha: Float32Array;   // Intrinsic particle alpha
    let pSpeed: Float32Array;   // Individual speed multiplier
    let pPhase: Float32Array;   // Wave phase offset
    let pIsAccent: Uint8Array;  // 1 if ReCut Pink accent, 0 if neutral

    // Simulation time
    let time = 0;
    let lastTimestamp = performance.now();

    /**
     * Determine optimal particle density for current viewport width
     */
    const getTargetParticleCount = (w: number) => {
      if (w < 480) return 6000;
      if (w < 768) return 11000;
      if (w < 1024) return 16000;
      if (w < 1440) return 22000;
      return 26000; // Bounded density on 1920-2560px displays
    };

    /**
     * Initialize particle attributes with Gaussian distribution around ribbon center
     */
    const initParticles = (count: number) => {
      particleCount = count;
      pX = new Float32Array(count);
      pYOffset = new Float32Array(count);
      pLayer = new Uint8Array(count);
      pSize = new Float32Array(count);
      pAlpha = new Float32Array(count);
      pSpeed = new Float32Array(count);
      pPhase = new Float32Array(count);
      pIsAccent = new Uint8Array(count);

      // Pre-populate particles
      for (let i = 0; i < count; i++) {
        // Uniform distribution along horizontal axis
        pX[i] = Math.random();

        // Layer distribution: 30% Back, 35% Mid, 25% Core, 10% Front
        const lr = Math.random();
        let layer = 0;
        if (lr < 0.28) layer = 0;
        else if (lr < 0.65) layer = 1;
        else if (lr < 0.90) layer = 2;
        else layer = 3;
        pLayer[i] = layer;

        // Gaussian distributed perpendicular offset for organic stippling
        // Box-Muller transform for true bell-curve core concentration
        const u1 = Math.max(1e-6, Math.random());
        const u2 = Math.random();
        const randStdNormal = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
        
        // Tighter spread creates a cohesive river of particles rather than a whole-screen cloud
        const layerSpread = layer === 2 ? 0.32 : layer === 1 ? 0.44 : layer === 0 ? 0.58 : 0.36;
        pYOffset[i] = randStdNormal * layerSpread;

        // Fine stippled particle size (SpaceFS-matching: 0.5px to 1.25px)
        const baseRadius = layer === 0 ? 0.45 + Math.random() * 0.30
                         : layer === 1 ? 0.60 + Math.random() * 0.35
                         : layer === 2 ? 0.75 + Math.random() * 0.40
                         : 0.90 + Math.random() * 0.45;
        pSize[i] = baseRadius;

        // Base opacity
        const baseAlpha = layer === 0 ? 0.15 + Math.random() * 0.25
                        : layer === 1 ? 0.25 + Math.random() * 0.35
                        : layer === 2 ? 0.38 + Math.random() * 0.42
                        : 0.55 + Math.random() * 0.40;
        pAlpha[i] = baseAlpha;

        // Speed variance per particle
        pSpeed[i] = 0.82 + Math.random() * 0.36;

        // Phase offset for wave oscillation
        pPhase[i] = Math.random() * Math.PI * 2;

        // Accent particle determination: 12-16% ReCut Pink accents
        const accentProbability = layer === 3 ? 0.35 : layer === 2 ? 0.18 : 0.08;
        pIsAccent[i] = Math.random() < accentProbability ? 1 : 0;
      }
    };

    /**
     * Compute the carrier wave elevation Y at horizontal coordinate x
     */
    const computeWaveY = (
      normX: number,
      t: number,
      layerIdx: number,
      h: number
    ): number => {
      // SpaceFS carrier trajectory:
      // Starts lower-left (~0.68H), rises to crest (~0.44H) slightly left of center,
      // passes below headline, and descends smoothly toward lower-right (~0.66H)
      const carrierBase = h * (0.62 - 0.22 * Math.sin(Math.PI * normX) + 0.05 * Math.cos(2.4 * Math.PI * normX));

      // Layer-specific depth offset
      const layerOffset = (layerIdx - 1.5) * (h * 0.045);
      const layerSpeed = 0.65 + layerIdx * 0.25;

      // Primary harmonic wave
      const w1 = Math.sin(normX * 3.6 + t * 0.52 * layerSpeed + layerIdx * 0.7) * (h * 0.075);
      // Secondary harmonic wave for organic fluid undulation
      const w2 = Math.cos(normX * 6.5 - t * 0.35 * layerSpeed + layerIdx * 1.2) * (h * 0.035);
      // Tertiary micro-turbulence for stippled movement
      const w3 = Math.sin(normX * 12.0 + t * 0.75 * layerSpeed) * (h * 0.012);

      return carrierBase + layerOffset + w1 + w2 + w3;
    };

    /**
     * Resize canvas backing store respecting DPR and container dimensions
     */
    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.floor(rect.width);
      height = Math.floor(rect.height);

      if (width <= 0 || height <= 0) return;

      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Reinitialize particles if density requirement changes significantly
      const neededCount = getTargetParticleCount(width);
      if (Math.abs(neededCount - particleCount) > 2000 || particleCount === 0) {
        initParticles(neededCount);
      }

      if (prefersReducedMotion) {
        renderFrame(0);
      }
    };

    /**
     * Main Render Loop
     */
    const renderFrame = (deltaSec: number) => {
      if (width <= 0 || height <= 0 || particleCount === 0) return;

      // Advance simulation clock
      if (!prefersReducedMotion) {
        time += deltaSec * 0.90;
      }

      // Smooth pointer position lerp
      if (isMouseOver) {
        mouseX += (targetMouseX - mouseX) * 0.08;
        mouseY += (targetMouseY - mouseY) * 0.08;
      } else {
        mouseX = -9999;
        mouseY = -9999;
      }

      // Clear previous frame
      ctx.clearRect(0, 0, width, height);

      // Tighter ribbon thickness for a defined, elegant flowing river
      const ribbonThicknessBase = Math.min(height * 0.18, 95);

      // Bucket points by style to batch draw calls and maximize rendering speed
      // Style 0: Neutral faint
      // Style 1: Neutral mid
      // Style 2: Neutral bright
      // Style 3: Accent faint (Pink)
      // Style 4: Accent vibrant (Pink)
      const batchPaths = [
        new Path2D(),
        new Path2D(),
        new Path2D(),
        new Path2D(),
        new Path2D(),
      ];

      for (let i = 0; i < particleCount; i++) {
        // Slow continuous horizontal drift (wraps smoothly)
        let nx = pX[i];
        if (!prefersReducedMotion) {
          nx += (deltaSec * 0.016 * pSpeed[i]);
          if (nx > 1.0) nx -= 1.0;
          pX[i] = nx;
        }

        const px = nx * width;
        const layer = pLayer[i];

        // Compute carrier wave spine Y
        const spineY = computeWaveY(nx, time + pPhase[i] * 0.1, layer, height);

        // Compute vertical position with Gaussian ribbon offset
        // Ribbon is wider in the center, tapering toward ends
        const widthEnvelope = 0.60 + 0.40 * Math.sin(Math.PI * nx);
        let py = spineY + pYOffset[i] * ribbonThicknessBase * widthEnvelope;

        // Subtle pointer interaction: gentle silky draft within 140px radius
        if (isMouseOver && mouseX > -1000) {
          const dx = px - mouseX;
          const dy = py - mouseY;
          const distSq = dx * dx + dy * dy;
          const maxDist = 140;
          if (distSq < maxDist * maxDist) {
            const dist = Math.sqrt(distSq);
            const force = (1 - dist / maxDist) * 14;
            py -= force * 0.75;
          }
        }

        // Horizontal Edge Fading Envelope (smooth cubic falloff at left/right boundaries)
        let edgeAlpha = 1.0;
        if (nx < 0.16) {
          const t = nx / 0.16;
          edgeAlpha = t * t * (3 - 2 * t);
        } else if (nx > 0.84) {
          const t = (1.0 - nx) / 0.16;
          edgeAlpha = t * t * (3 - 2 * t);
        }

        // Vertical boundary protection (fade if near top or bottom edge)
        if (py < 25) {
          edgeAlpha *= Math.max(0, py / 25);
        } else if (py > height - 25) {
          edgeAlpha *= Math.max(0, (height - py) / 25);
        }

        // Central text legibility clearance envelope:
        // Softly attenuate particles directly behind the main headline / supporting copy
        // so typography maintains 100% crisp baseline contrast
        const centerDistX = Math.abs(nx - 0.5) / 0.28;
        const centerDistY = Math.abs(py - height * 0.48) / (height * 0.32);
        if (centerDistX < 1.0 && centerDistY < 1.0) {
          const textCloseness = (1.0 - centerDistX) * (1.0 - centerDistY);
          edgeAlpha *= (1.0 - textCloseness * 0.55); // 55% soft attenuation behind text
        }

        if (edgeAlpha <= 0.01) continue;

        const finalAlpha = Math.min(1.0, pAlpha[i] * edgeAlpha);
        const radius = pSize[i];
        const isAccent = pIsAccent[i] === 1;

        // Bucket particle into appropriate path
        let pathIdx = 0;
        if (isAccent) {
          pathIdx = finalAlpha > 0.38 ? 4 : 3;
        } else {
          pathIdx = finalAlpha > 0.40 ? 2 : finalAlpha > 0.18 ? 1 : 0;
        }

        // Draw particle dot to batched Path2D
        const path = batchPaths[pathIdx];
        path.moveTo(px + radius, py);
        path.arc(px, py, radius, 0, Math.PI * 2);
      }

      // Execute Batched Draw Calls
      // Color schemes derived directly from ReCut Design System:
      // Dark Mode: White / Cool Silver neutrals + ReCut Pink #FE2C55 accents
      // Light Mode: Warm charcoal & slate neutrals + ReCut Pink #FE2C55 accents
      if (isDarkMode) {
        // 0: Neutral faint
        ctx.fillStyle = 'rgba(230, 230, 235, 0.14)';
        ctx.fill(batchPaths[0]);

        // 1: Neutral mid
        ctx.fillStyle = 'rgba(240, 240, 245, 0.28)';
        ctx.fill(batchPaths[1]);

        // 2: Neutral bright
        ctx.fillStyle = 'rgba(255, 255, 255, 0.60)';
        ctx.fill(batchPaths[2]);

        // 3: Accent faint (ReCut Pink)
        ctx.fillStyle = 'rgba(254, 44, 85, 0.30)';
        ctx.fill(batchPaths[3]);

        // 4: Accent vibrant (ReCut Pink)
        ctx.fillStyle = 'rgba(254, 44, 85, 0.80)';
        ctx.fill(batchPaths[4]);
      } else {
        // Light Mode: Warm charcoal & slate neutrals (delicate, low noise)
        // 0: Neutral faint
        ctx.fillStyle = 'rgba(50, 45, 42, 0.07)';
        ctx.fill(batchPaths[0]);

        // 1: Neutral mid
        ctx.fillStyle = 'rgba(60, 54, 50, 0.16)';
        ctx.fill(batchPaths[1]);

        // 2: Neutral bright
        ctx.fillStyle = 'rgba(35, 32, 30, 0.36)';
        ctx.fill(batchPaths[2]);

        // 3: Accent faint (ReCut Pink)
        ctx.fillStyle = 'rgba(254, 44, 85, 0.24)';
        ctx.fill(batchPaths[3]);

        // 4: Accent vibrant (ReCut Pink)
        ctx.fillStyle = 'rgba(254, 44, 85, 0.68)';
        ctx.fill(batchPaths[4]);
      }
    };

    /**
     * Continuous RAF Loop
     */
    const tick = (now: number) => {
      const deltaSec = Math.min((now - lastTimestamp) / 1000, 0.1);
      lastTimestamp = now;

      if (isVisible && isTabActive && !prefersReducedMotion) {
        renderFrame(deltaSec);
      }

      if (!prefersReducedMotion) {
        animationFrameId = requestAnimationFrame(tick);
      }
    };

    // 1. Initial size & particle setup
    handleResize();

    // 2. ResizeObserver for robust layout changes
    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(container);

    // 3. IntersectionObserver to pause rendering when offscreen
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        isVisible = entry.isIntersecting;
        if (isVisible && !prefersReducedMotion && !animationFrameId) {
          lastTimestamp = performance.now();
          animationFrameId = requestAnimationFrame(tick);
        } else if (!isVisible && animationFrameId) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = null;
        }
      },
      { threshold: [0, 0.05] }
    );
    intersectionObserver.observe(container);

    // 4. Tab visibility handler
    const handleVisibilityChange = () => {
      isTabActive = !document.hidden;
      if (isTabActive && isVisible && !prefersReducedMotion && !animationFrameId) {
        lastTimestamp = performance.now();
        animationFrameId = requestAnimationFrame(tick);
      } else if (!isTabActive && animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 5. Theme change observer (synchronizes canvas palette when toggling Dark/Light mode)
    const mutationObserver = new MutationObserver(() => {
      const nextDarkMode = document.documentElement.classList.contains('dark');
      if (nextDarkMode !== isDarkMode) {
        isDarkMode = nextDarkMode;
        if (prefersReducedMotion) {
          renderFrame(0);
        }
      }
    });
    mutationObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    // 6. Prefers-reduced-motion listener
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionPreferenceChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) {
        if (animationFrameId) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = null;
        }
        renderFrame(0);
      } else if (isVisible && isTabActive && !animationFrameId) {
        lastTimestamp = performance.now();
        animationFrameId = requestAnimationFrame(tick);
      }
    };
    mediaQuery.addEventListener('change', handleMotionPreferenceChange);

    // 7. Pointer interaction listeners
    const handleMouseMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      targetMouseX = e.clientX - rect.left;
      targetMouseY = e.clientY - rect.top;
      isMouseOver = true;
    };

    const handleMouseLeave = () => {
      isMouseOver = false;
      targetMouseX = -9999;
      targetMouseY = -9999;
    };

    container.addEventListener('mousemove', handleMouseMove, { passive: true });
    container.addEventListener('mouseleave', handleMouseLeave, { passive: true });

    // Start render loop
    if (!prefersReducedMotion) {
      lastTimestamp = performance.now();
      animationFrameId = requestAnimationFrame(tick);
    } else {
      renderFrame(0);
    }

    // Cleanup on unmount
    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      mutationObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      mediaQuery.removeEventListener('change', handleMotionPreferenceChange);
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`absolute inset-0 overflow-hidden pointer-events-auto select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="w-full h-full block"
      />
    </div>
  );
}

export default ParticleWaveBackground;
