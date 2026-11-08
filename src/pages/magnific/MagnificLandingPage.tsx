import React from 'react';
import { LandingLanguageProvider } from '@/features/landing-language';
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

        {/* 03. "One place to create anything" Interactive Showcase with 6 Workspaces */}
        <MagnificOnePlace />

        {/* 10. "With all the latest models" Multi-Model Grid */}
        <MagnificModels />

        {/* 11. "Start simple. Scale when you're ready" Bento Card Workflow Graph */}
        <MagnificWorkflow />

        {/* 12. "Pick a tool, start creating" Interactive Tool Catalog */}
        <MagnificToolSelector />

        {/* 13. "From product shot to viral phenomenon" Production Impact Cases */}
        <MagnificUseCases />

        {/* 14. "Made with Magnific" Originals & Festival Film Showcase */}
        <MagnificOriginals />

        {/* 15. "Team plans built for creative work at scale" Dark Enterprise Studio */}
        {/* <MagnificEnterprise /> */}

        {/* 16. "Plans that cover your needs" Transparent Pricing & FAQ Accordion */}
        <MagnificPricing />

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
