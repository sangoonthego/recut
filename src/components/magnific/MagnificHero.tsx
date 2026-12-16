import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import { Play } from 'lucide-react';
import { FadeContent, RECUT_FADE_PRESETS } from '@/shared/ui';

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
  const { translate } = useLandingLanguage();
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
      className="relative flex min-h-[calc(100svh-4rem)] w-full flex-col justify-between overflow-hidden bg-[#0D0D0D] pt-6 pb-6 sm:pt-8 sm:pb-8 lg:pt-10 lg:pb-8"
    >
      {/* Background Full-bleed Layer */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        {/* TODO:
            Replace this asset with the final ReCut Beauty/Skincare hero artwork
            when the production asset is available.
        */}
        <FadeContent
          {...RECUT_FADE_PRESETS.heroBackdrop}
          data-fade-zone="hero-backdrop"
          className="absolute inset-0"
        >
          <img
            src="/magnific/hero-dancer.jpg"
            alt={translate("ReCut AI creative workflow for Beauty and Skincare advertising")}
            decoding="async"
            {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
            className="absolute inset-0 h-full w-full object-cover object-[70%_35%] sm:object-[66%_36%] lg:object-[64%_38%] 2xl:object-[60%_40%] brightness-[0.78] contrast-[1.08]"
          />
        </FadeContent>

        {/* Restrained ReCut ambient brand treatment */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 65% at 58% 45%, rgba(254, 44, 85, 0.10) 0%, rgba(13, 13, 13, 0.64) 56%, rgba(13, 13, 13, 0.96) 92%)',
          }}
        />

        {/* Left-side readability gradient — bounded so it protects text without blacking out wide displays */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-full max-w-[840px] 2xl:max-w-[960px] bg-gradient-to-r from-[#0D0D0D]/95 via-[#0D0D0D]/80 to-transparent" />

        {/* Bottom fade */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0D0D0D] to-transparent" />
      </div>

      {/* Main Hero Grid */}
      <div className="relative z-10 my-auto w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12 py-6 sm:py-8 lg:py-10">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10 xl:gap-14 2xl:gap-16">
          {/* Left Content */}
          <div className="flex flex-col items-start text-left lg:col-span-7 max-w-2xl lg:max-w-none">
            {/* Eyebrow */}
            <FadeContent {...RECUT_FADE_PRESETS.heroEyebrow} data-fade-zone="hero-eyebrow">
              <a
                href="#how-it-works"
                className="group mb-4 sm:mb-5 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.07] px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/10 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="font-semibold text-white">{translate("AI creative intelligence for Beauty & Skincare")}</span>

                <span className="hidden font-normal text-zinc-400 sm:inline">
                  Generation + Optimizer
                </span>
              </a>
            </FadeContent>

            {/* Main Headline — single focal mist reveal matched to dark #0D0D0D + pink glow */}
            <FadeContent {...RECUT_FADE_PRESETS.heroHeadline} data-fade-zone="hero-headline">
              <h1 className="mb-4 sm:mb-5 max-w-[680px] text-[32px] sm:text-4xl md:text-5xl lg:text-[46px] xl:text-[54px] 2xl:text-[58px] font-bold leading-[1.12] sm:leading-[1.08] tracking-tight text-white">{translate("From product insight to")}{' '}<br className="hidden sm:inline" />{translate("test-ready beauty creative")}</h1>
            </FadeContent>

            {/* Supporting Copy */}
            <FadeContent {...RECUT_FADE_PRESETS.heroCopy} data-fade-zone="hero-copy">
              <p className="mb-6 sm:mb-8 max-w-[560px] xl:max-w-[610px] text-sm sm:text-base lg:text-[17px] xl:text-[18px] font-normal leading-[1.6] text-white/75">{translate("Generate new short-form ads or diagnose an existing creative. Use product context, creative structure, and performance or reference evidence to choose one focused change, remake only what matters, and prepare controlled variants for testing.")}</p>
            </FadeContent>

            {/* CTA Group */}
            <FadeContent
              {...RECUT_FADE_PRESETS.heroActions}
              data-fade-zone="hero-actions"
              className="flex w-full flex-col sm:w-auto sm:flex-row items-stretch sm:items-center gap-3 sm:gap-3.5"
            >
              <button
                type="button"
                onClick={() => {
                  window.location.href = '#generation';
                }}
                className="flex h-11 items-center justify-center rounded-lg bg-[#FE2C55] px-7 text-center text-sm font-semibold text-white shadow-lg transition-all hover:bg-[#ff4065] active:scale-[0.98] sm:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >{translate("Start creating")}</button>

              <button
                type="button"
                onClick={() => {
                  window.location.href = '#how-it-works';
                }}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/40 bg-transparent px-6 text-sm font-medium text-white transition-all hover:bg-white/[0.08] active:scale-[0.98] sm:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Play className="h-4 w-4 fill-white text-white shrink-0" />
                <span>{translate("See how ReCut works")}</span>
              </button>
            </FadeContent>
          </div>

          {/* Right Capability List */}
          <FadeContent
            {...RECUT_FADE_PRESETS.heroCapabilities}
            data-fade-zone="hero-capabilities"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            className="hidden select-none flex-col items-end justify-center gap-2.5 xl:gap-3.5 lg:flex lg:col-span-5 w-full max-w-[460px] xl:max-w-[500px] ml-auto"
          >
            {RECUT_CAPABILITIES.map((capability) => {
              const isActive = capability === activeCapability;

              return (
                <div key={capability} className="flex w-full justify-end">
                  <button
                    type="button"
                    onMouseEnter={() => setActiveCapability(capability)}
                    onClick={() => setActiveCapability(capability)}
                    className={`group flex items-center justify-end gap-2.5 xl:gap-3 text-right transition-all duration-200 origin-right transform-gpu focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg px-2 py-0.5 ${
                      isActive
                        ? 'scale-105 text-xl lg:text-2xl xl:text-[28px] 2xl:text-[32px] font-bold tracking-tight text-white'
                        : 'text-base lg:text-lg xl:text-xl font-semibold tracking-normal text-white/35 hover:text-white/65'
                    }`}
                  >
                    {isActive && (
                      <span className="animate-in fade-in text-base lg:text-lg xl:text-xl text-[#FE2C55] duration-150 shrink-0">
                        ▶
                      </span>
                    )}

                    <span className="whitespace-nowrap">{translate(capability)}</span>
                  </button>
                </div>
              );
            })}
          </FadeContent>
        </div>
      </div>

      {/* Bottom Product Scope / Proof Strip */}
      <FadeContent
        {...RECUT_FADE_PRESETS.heroProof}
        data-fade-zone="hero-proof"
        className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12 text-center pt-2 pb-4 sm:pb-6"
      >
        <p className="mb-2.5 sm:mb-3 text-[11px] sm:text-xs font-normal tracking-wide text-white/55">{translate("Built for focused short-form Beauty & Skincare creative workflows")}</p>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
          {RECUT_PROOF_POINTS.map((item) => (
            <span
              key={item}
              className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] sm:text-xs font-medium text-white/65 backdrop-blur-sm whitespace-nowrap"
            >
              {translate(item)}
            </span>
          ))}
        </div>
      </FadeContent>
    </section>
  );
}

export const MagnificHero = ReCutHero;
export default ReCutHero;
