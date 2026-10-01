import { useNavigate } from 'react-router-dom';
import { Sparkles, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useReCutStore } from '@/store/useReCutStore';
import { ParticleWaveBackground } from './ParticleWaveBackground';

/**
 * FinalCtaSection
 *
 * ReCut's conversion climax section combining a clean, disciplined information hierarchy
 * with an organic flowing particle-wave ribbon inspired by SpaceFS, fully adapted to
 * ReCut's Beauty & Skincare visual identity and dual Dark/Light mode design system.
 */
export function FinalCtaSection() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);

  const handleStartCreating = () => {
    loadDemo();
    navigate('/app/projects/demo/upload');
  };

  const handleSeeHowItWorks = () => {
    const el = document.getElementById('how-it-works');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/#how-it-works');
    }
  };

  return (
    <section
      aria-label="Call to action"
      className="relative w-full overflow-hidden border-t border-border/60 bg-canvas text-foreground py-24 sm:py-28 lg:py-32 transition-colors duration-200"
    >
      {/* 1. Hardware-accelerated Canvas 2D Particle Wave Ribbon (SpaceFS motion language) */}
      <ParticleWaveBackground className="z-0" />

      {/* 2. Atmospheric ReCut Pink Radial Glow behind wave crest */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] sm:w-[680px] h-[260px] sm:h-[340px] bg-primary/[0.05] dark:bg-primary/[0.10] rounded-full blur-[130px] z-0"
      />

      {/* 3. Foreground CTA Content Hierarchy (Dominated over background motion) */}
      <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 text-center">
        
        {/* Eyebrow Pill */}
        <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/25 px-3.5 py-1 text-xs font-bold text-primary mb-5 backdrop-blur-xs">
          <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>Ready for the next creative?</span>
        </div>

        {/* Cinematic Headline */}
        <h2 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-foreground leading-[1.12] max-w-3xl mx-auto">
          One focused change.
          <br />
          <span className="text-primary">A better creative to test.</span>
        </h2>

        {/* Supporting Copy */}
        <p className="mt-5 text-sm sm:text-base lg:text-lg text-muted-foreground font-medium leading-relaxed max-w-2xl mx-auto">
          Turn product context and creative evidence into a controlled Beauty &amp; Skincare variant ready for review, export, and testing.
        </p>

        {/* Action Buttons */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-md mx-auto">
          <Button
            size="lg"
            onClick={handleStartCreating}
            className="w-full sm:w-auto h-12 rounded-xl bg-primary px-8 text-sm font-bold text-white shadow-lg shadow-primary/25 hover:bg-primary-hover active:scale-[0.98] transition-all gap-2 cursor-pointer"
          >
            <span>Start creating</span>
            <ArrowRight className="h-4 w-4" />
          </Button>

          <Button
            variant="outline"
            size="lg"
            onClick={handleSeeHowItWorks}
            className="w-full sm:w-auto h-12 rounded-xl border-border/80 bg-surface/85 backdrop-blur-xs px-6 text-sm font-semibold text-foreground hover:bg-surface-raised hover:border-border-strong active:scale-[0.98] transition-all gap-2 cursor-pointer shadow-xs"
          >
            <span>See how ReCut works</span>
          </Button>
        </div>

        {/* Product Guardrail & Scientific Rigor Highlights */}
        <div className="mt-12 pt-6 border-t border-border/60 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-xs font-medium text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
            <span>Chuyên biệt Beauty &amp; Skincare</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
            <span>Short-form 10–20s chuẩn 9:16</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
            <span>Kiểm soát 1 biến số</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
            <span>Pattern Memory tích lũy</span>
          </div>
        </div>

      </div>
    </section>
  );
}

export default FinalCtaSection;
