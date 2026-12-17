import React from 'react';
import { LandingLanguageProvider } from '@/features/landing-language';
import { FadeContent, RECUT_FADE_PRESETS } from '@/shared/ui';
import { MagnificNav } from '@/components/magnific/MagnificNav';
import { MagnificHero } from '@/components/magnific/MagnificHero';
import { MagnificOnePlace } from '@/components/magnific/MagnificOnePlace';
import { MagnificModels } from '@/components/magnific/MagnificModels';
import { MagnificWorkflow } from '@/components/magnific/MagnificWorkflow';
import { MagnificToolSelector } from '@/components/magnific/MagnificToolSelector';
import { MagnificUseCases } from '@/components/magnific/MagnificUseCases';
import { MagnificOriginals } from '@/components/magnific/MagnificOriginals';
import { MagnificPricing } from '@/components/magnific/MagnificPricing';
import { MagnificFooter } from '@/components/magnific/MagnificFooter';

export function MagnificLandingPage() {
  React.useEffect(() => {
    document.documentElement.classList.add('landing-magnific');
    return () => {
      document.documentElement.classList.remove('landing-magnific');
    };
  }, []);

  return (
    <LandingLanguageProvider>
    <div className="min-h-screen bg-black text-white antialiased selection:bg-[#FE2C55] selection:text-white font-sans overflow-x-hidden">
      {/* 00 & 01. Sticky Announcement Banner & Navigation Header */}
      <MagnificNav />

      <main id="top" className="w-full">
        {/* 02. Hero Section & Interactive Capability Carousel + Client Logos */}
        <MagnificHero />

        {/* Crisp white surface backdrop prevents the dark page wrapper from showing through during editorial section reveals */}
        <div data-fade-surface="landing-editorial-light" className="w-full bg-white">
          {/* 03. "One place to create anything" Interactive Showcase with 6 Workspaces */}
          <FadeContent {...RECUT_FADE_PRESETS.lightSection} data-fade-zone="landing-one-place">
            <MagnificOnePlace />
          </FadeContent>

          {/* 10. "With all the latest models" Multi-Model Grid */}
          <FadeContent {...RECUT_FADE_PRESETS.lightSection} data-fade-zone="landing-models">
            <MagnificModels />
          </FadeContent>

          {/* 11. "Start simple. Scale when you're ready" Bento Card Workflow Graph */}
          <FadeContent {...RECUT_FADE_PRESETS.lightSection} data-fade-zone="landing-workflow">
            <MagnificWorkflow />
          </FadeContent>

          {/* 12. "Pick a tool, start creating" Interactive Tool Catalog */}
          <FadeContent {...RECUT_FADE_PRESETS.lightSection} data-fade-zone="landing-tools">
            <MagnificToolSelector />
          </FadeContent>

          {/* 13. "From product shot to viral phenomenon" Production Impact Cases */}
          <FadeContent {...RECUT_FADE_PRESETS.lightSection} data-fade-zone="landing-use-cases">
            <MagnificUseCases />
          </FadeContent>

          {/* 14. "Made with Magnific" Originals & Festival Film Showcase */}
          <FadeContent {...RECUT_FADE_PRESETS.lightSection} data-fade-zone="landing-originals">
            <MagnificOriginals />
          </FadeContent>

          {/* 15. "Team plans built for creative work at scale" Dark Enterprise Studio */}
          {/* <MagnificEnterprise /> */}

          {/* 16. "Plans that cover your needs" Transparent Pricing & FAQ Accordion */}
          <FadeContent {...RECUT_FADE_PRESETS.lightSection} data-fade-zone="landing-pricing">
            <MagnificPricing />
          </FadeContent>
        </div>

        {/* Section anchors for smooth jump links */}
        <div id="creative-suite" className="scroll-mt-20" />
        <div id="stock" className="scroll-mt-20" />
        <div id="resources" className="scroll-mt-20" />
        <div id="enterprise-anchor" className="scroll-mt-20" />
        <div id="pricing-anchor" className="scroll-mt-20" />
      </main>

      {/* 17. Pre-Footer "Be Magnific" CTA & Global Multi-Column Directory Footer */}
      <MagnificFooter />
    </div>
    </LandingLanguageProvider>
  );
}

export default MagnificLandingPage;
