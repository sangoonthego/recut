import { LandingNav } from '@/components/landing/LandingNav';
import { HeroSection } from '@/components/landing/HeroSection';
import { TwoModesSection } from '@/components/landing/TwoModesSection';
import { BeforeAfterSection } from '@/components/landing/BeforeAfterSection';
import { GenerationStorySection } from '@/components/landing/GenerationStorySection';
import { OptimizerStorySection } from '@/components/landing/OptimizerStorySection';
import { BeautyShowcaseSection } from '@/components/landing/BeautyShowcaseSection';
import { EvidenceSection } from '@/components/landing/EvidenceSection';
import { ControlledChangeSection } from '@/components/landing/ControlledChangeSection';
import { TestLearnSection } from '@/components/landing/TestLearnSection';
import { FaqSection } from '@/components/landing/FaqSection';
import { PricingSection } from '@/components/landing/PricingSection';
import { ProductLauncherSection } from '@/components/landing/ProductLauncherSection';
import { FinalCtaSection } from '@/components/landing/FinalCtaSection';
import { FooterSection } from '@/components/landing/FooterSection';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink antialiased selection:bg-rose-100 selection:text-scarlet-600">
      {/* 1. Sticky Navbar (Sản phẩm · Cách hoạt động · Thư viện Beauty · Vì sao ReCut đề xuất) */}
      <LandingNav />

      {/* Main Storytelling Narrative */}
      <main>
        {/* 01. HERO (No navbar anchor required) */}
        <HeroSection />

        {/* 02. SẢN PHẨM (id="product") */}
        <TwoModesSection />

        {/* 03. CÁCH HOẠT ĐỘNG (id="how-it-works") */}
        <div id="how-it-works" className="scroll-mt-20">
          {/* Trước ReCut / Với ReCut comparison */}
          <BeforeAfterSection />

          {/* Generation workflow story */}
          <GenerationStorySection />

          {/* Optimizer workflow story */}
          <OptimizerStorySection />
        </div>

        {/* 04. THƯ VIỆN BEAUTY (id="beauty-library") */}
        <BeautyShowcaseSection />

        {/* 05. VÌ SAO RECUT ĐỀ XUẤT (id="why-recut") */}
        <div id="why-recut" className="scroll-mt-20">
          {/* Evidence before action */}
          <EvidenceSection />

          {/* ONE controlled change with locked variables */}
          <ControlledChangeSection />
        </div>

        {/* 06. TEST & PATTERN MEMORY (Part of lower product narrative) */}
        <TestLearnSection />

        {/* 07. FAQ (Common questions & answers) */}
        <FaqSection />

        {/* 08. PRICING (Subscription tiers & creative credits) */}
        <PricingSection />

        {/* 09. INTERACTIVE PRODUCT LAUNCHER */}
        <ProductLauncherSection />

        {/* 10. FINAL CTA */}
        <FinalCtaSection />
      </main>

      {/* 11. CLEAN FOOTER */}
      <FooterSection />
    </div>
  );
}
