import { LandingNav } from '@/components/landing/LandingNav';
import { HeroSection } from '@/components/landing/HeroSection';
import { TrustSection } from '@/components/landing/TrustSection';
import { ProblemSection } from '@/components/landing/ProblemSection';
import { ValueLoopSection } from '@/components/landing/ValueLoopSection';
import { DiagnoseSection } from '@/components/landing/DiagnoseSection';
import { ExplainSection } from '@/components/landing/ExplainSection';
import { InterventionSection } from '@/components/landing/InterventionSection';
// import { RemakeSection } from '@/components/landing/RemakeSection';
// import { ExperimentSection } from '@/components/landing/ExperimentSection';
// import { MemorySection } from '@/components/landing/MemorySection';
// import { WorkflowSection } from '@/components/landing/WorkflowSection';
// import { PersonaSection } from '@/components/landing/PersonaSection';
// import { FinalCtaSection } from '@/components/landing/FinalCtaSection';
// import { FooterSection } from '@/components/landing/FooterSection';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas">
      <LandingNav />
      <main>
        <HeroSection />
        <TrustSection />
        <ProblemSection />
        <ValueLoopSection />
        <DiagnoseSection />
        <ExplainSection />
        <InterventionSection />
        {/* <RemakeSection />
        <ExperimentSection />
        <MemorySection />
        <WorkflowSection />
        <PersonaSection />
        <FinalCtaSection /> */}
      </main>
      {/* <FooterSection /> */}
    </div>
  );
}
