import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, ArrowRight, Play, CheckCircle2, ShieldCheck, Cpu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useReCutStore } from '@/store/useReCutStore';
import { HeroProductDemo } from '@/components/landing/HeroProductDemo';

export function HeroSection() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);
  const [activeMode, setActiveMode] = useState<'generation' | 'optimizer'>('generation');

  const handleStart = () => {
    loadDemo();
    navigate('/app');
  };

  const scrollToStory = () => {
    const el = document.querySelector('#product');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section className="relative pt-28 pb-16 md:pt-36 md:pb-24 overflow-hidden">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Top Editorial Header */}
        <div className="mx-auto max-w-4xl text-center space-y-4">
          
          {/* Eyebrow badge */}
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200/80 px-3.5 py-1 text-xs font-bold text-scarlet-600 shadow-xs">
            <Sparkles className="h-3.5 w-3.5 text-scarlet-500" />
            <span>AI Creative Lab for Beauty Ads</span>
          </div>

          {/* Main Headline */}
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-ink leading-[1.12]">
            Tạo mới. Tối ưu đúng chỗ.
            <br />
            <span className="text-scarlet-500 font-black">Test có kiểm soát.</span>
          </h1>

          {/* Supporting text */}
          <p className="mx-auto max-w-2xl text-base sm:text-lg text-ink/70 leading-relaxed font-medium">
            ReCut giúp marketer Beauty tạo short-form creative từ product insight hoặc phân tích creative hiện có để tìm đúng một thay đổi đáng test.
          </p>

          {/* Actions Button Row */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Button
              size="lg"
              onClick={handleStart}
              className="w-full sm:w-auto h-12 rounded-2xl bg-scarlet-500 px-8 text-sm font-bold text-white shadow-md shadow-scarlet-500/25 hover:bg-scarlet-600 transition-all active:scale-95 gap-2"
            >
              <span>Bắt đầu với ReCut</span>
              <ArrowRight className="h-4 w-4" />
            </Button>

            <Button
              variant="outline"
              size="lg"
              onClick={scrollToStory}
              className="w-full sm:w-auto h-12 rounded-2xl border-border bg-surface px-6 text-sm font-bold text-ink hover:bg-surface-alt shadow-xs transition-all gap-2"
            >
              <Play className="h-4 w-4 text-scarlet-500 fill-scarlet-500/20" />
              <span>Xem cách hoạt động</span>
            </Button>
          </div>

          {/* Trust Value Badges Row */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-semibold text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
              <span>Chuyên biệt Beauty & Skincare</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
              <span>Một biến kiểm soát duy nhất</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-teal-600" />
              <span>Tích lũy Pattern Memory</span>
            </div>
          </div>
        </div>

        {/* Centerpiece Interactive Product Demo Visual */}
        <div className="mt-10 sm:mt-14">
          <HeroProductDemo
            activeMode={activeMode}
            onSelectMode={setActiveMode}
          />
        </div>

      </div>
    </section>
  );
}
