import React, { useState } from 'react';
import { Play } from 'lucide-react';

export const RECUT_CAPABILITIES = [
  'Generate from product links',
  'Extract Product DNA',
  'Build creative angles',
  'Draft scripts & storyboards',
  'Diagnose weak regions',
  'Compare reference patterns',
  'Choose one intervention',
  'Remake only what matters',
  'Create controlled variants',
  'Export for testing',
];

export const RECUT_PROOF_POINTS = [
  'Beauty & Skincare',
  'Short-form Video',
  'Generation',
  'Optimizer',
  'Product DNA',
  'Smart Remake',
];

export function ReCutHero() {
  // ReCut's core differentiator:
  // turn evidence into one focused creative intervention.
  const [activeCapability, setActiveCapability] = useState(
    'Choose one intervention'
  );
  const [isHovered, setIsHovered] = useState(false);

  // Auto-cycle through capabilities unless the user is interacting with the list.
  React.useEffect(() => {
    if (isHovered) return;

    const interval = setInterval(() => {
      setActiveCapability((prev) => {
        const currentIndex = RECUT_CAPABILITIES.indexOf(prev);
        const nextIndex =
          (currentIndex + 1) % RECUT_CAPABILITIES.length;

        return RECUT_CAPABILITIES[nextIndex];
      });
    }, 2500);

    return () => clearInterval(interval);
  }, [isHovered]);

  return (
    <section
      id="hero"
      className="relative flex h-[calc(100vh-88px)] min-h-[760px] max-h-[820px] w-full flex-col justify-between overflow-hidden bg-[#0D0D0D]"
    >
      {/* Background Full-bleed Layer */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        {/* TODO:
            Replace this asset with the final ReCut Beauty/Skincare hero artwork
            when the production asset is available.
        */}
        <img
          src="/magnific/hero-dancer.jpg"
          alt="ReCut AI creative workflow for Beauty and Skincare advertising"
          className="absolute inset-0 h-full w-full object-cover object-[72%_35%] brightness-[0.78] contrast-[1.08] lg:object-[64%_38%]"
        />

        {/* Restrained ReCut ambient brand treatment */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 65% at 58% 45%, rgba(254, 44, 85, 0.10) 0%, rgba(13, 13, 13, 0.64) 56%, rgba(13, 13, 13, 0.96) 92%)',
          }}
        />

        {/* Left-side readability gradient */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-full bg-gradient-to-r from-[#0D0D0D]/95 via-[#0D0D0D]/75 to-transparent lg:w-3/5" />

        {/* Bottom fade */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0D0D0D] to-transparent" />
      </div>

      {/* Main Hero Grid */}
      <div className="relative z-10 my-auto grid w-full max-w-[1400px] grid-cols-1 items-center gap-6 px-5 pb-4 pt-6 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:pt-10 xl:px-12">
        {/* Left Content */}
        <div className="flex flex-col items-start text-left lg:col-span-7">
          {/* Eyebrow */}
          <a
            href="#how-it-works"
            className="group mb-4 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.07] px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/10 sm:mb-5 sm:text-sm"
          >
            <span className="font-semibold text-white">
              AI creative intelligence for Beauty & Skincare
            </span>

            <span className="hidden font-normal text-zinc-400 sm:inline">
              Generation + Optimizer
            </span>

            <span className="text-[#FE2C55] transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </a>

          {/* Main Headline */}
          <h1 className="mb-4 max-w-[680px] text-[34px] font-bold leading-[1.08] tracking-tight text-white sm:mb-5 sm:text-5xl lg:text-[56px]">
            From product insight to
            <br />
            test-ready beauty creative
          </h1>

          {/* Supporting Copy */}
          <p className="mb-6 max-w-[610px] text-sm font-normal leading-[1.6] text-white/75 sm:mb-8 sm:text-base lg:text-[18px]">
            Generate new short-form ads or diagnose an existing creative.
            Use product context, creative structure, and performance or
            reference evidence to choose one focused change, remake only
            what matters, and prepare controlled variants for testing.
          </p>

          {/* CTA Group */}
          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => {
                window.location.href = '#generation';
              }}
              className="flex h-11 items-center justify-center rounded-lg bg-[#FE2C55] px-7 text-center text-sm font-semibold text-white shadow-lg transition-all hover:bg-[#ff4065] active:scale-[0.98] sm:text-base"
            >
              Start creating
            </button>

            <button
              type="button"
              onClick={() => {
                window.location.href = '#how-it-works';
              }}
              className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/40 bg-transparent px-6 text-sm font-medium text-white transition-all hover:bg-white/[0.08] active:scale-[0.98] sm:text-base"
            >
              <Play className="h-4 w-4 fill-white text-white" />
              <span>See how ReCut works</span>
            </button>
          </div>
        </div>

        {/* Right Capability List */}
        <div
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className="hidden select-none flex-col items-end justify-center gap-3.5 pr-2 lg:col-span-5 lg:flex xl:pr-4"
        >
          {RECUT_CAPABILITIES.map((capability) => {
            const isActive = capability === activeCapability;

            return (
              <button
                key={capability}
                type="button"
                onMouseEnter={() => setActiveCapability(capability)}
                onClick={() => setActiveCapability(capability)}
                className={`group flex items-center justify-end gap-3 text-right transition-all duration-200 ${isActive
                    ? 'scale-105 text-2xl font-bold tracking-tight text-white xl:text-[32px]'
                    : 'text-lg font-semibold tracking-normal text-white/35 hover:text-white/65 xl:text-xl'
                  }`}
              >
                {isActive && (
                  <span className="animate-in fade-in text-lg text-[#FE2C55] duration-150 xl:text-xl">
                    ▶
                  </span>
                )}

                <span>{capability}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Product Scope / Proof Strip */}
      <div className="relative z-10 mx-auto w-full max-w-[1400px] px-5 pb-4 text-center sm:px-8 sm:pb-6">
        <p className="mb-3 text-[11px] font-normal tracking-wide text-white/55 sm:text-xs">
          Built for focused short-form Beauty & Skincare creative workflows
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {RECUT_PROOF_POINTS.map((item) => (
            <span
              key={item}
              className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-white/65 sm:text-xs"
            >
              {item}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export const MagnificHero = ReCutHero;
export default ReCutHero;