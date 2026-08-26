import { useNavigate } from 'react-router-dom';
import { Sparkles, Target, ArrowRight, ShieldCheck, CheckCircle2, Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useReCutStore } from '@/store/useReCutStore';

export function FinalCtaSection() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);

  const handleStartGeneration = () => {
    loadDemo();
    navigate('/app/projects/demo/upload');
  };

  const handleStartOptimizer = () => {
    loadDemo();
    navigate('/app/projects/demo/upload');
  };

  return (
    <section className="py-20 md:py-28 bg-canvas">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 text-center">
        
        {/* Main CTA Card */}
        <div className="rounded-3xl border border-border bg-surface p-8 sm:p-14 shadow-md space-y-6">
          
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200/80 px-3.5 py-1 text-xs font-bold text-scarlet-600">
            <Sparkles className="h-3.5 w-3.5 text-scarlet-500" />
            <span>Ready for Beauty Performance</span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-ink leading-tight">
            Bắt đầu từ creative bạn đang có.
            <br />
            <span className="text-scarlet-500">Hoặc từ sản phẩm tiếp theo.</span>
          </h2>

          <p className="mx-auto max-w-2xl text-sm sm:text-base text-muted-foreground font-medium leading-relaxed">
            ReCut giúp bạn chấm dứt việc đoán mò creative và xây dựng hệ sinh thái sản xuất video quảng cáo có kiểm soát khoa học.
          </p>

          {/* Action Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-md mx-auto">
            <Button
              size="lg"
              onClick={handleStartGeneration}
              className="w-full h-12 rounded-2xl bg-scarlet-500 px-6 text-xs sm:text-sm font-bold text-white shadow-md shadow-scarlet-500/20 hover:bg-scarlet-600 transition-all active:scale-95 gap-2"
            >
              <Sparkles className="h-4 w-4" />
              <span>Tạo creative từ sản phẩm</span>
            </Button>

            <Button
              variant="outline"
              size="lg"
              onClick={handleStartOptimizer}
              className="w-full h-12 rounded-2xl border-border bg-surface px-6 text-xs sm:text-sm font-bold text-ink hover:bg-surface-alt shadow-xs transition-all gap-2"
            >
              <Target className="h-4 w-4 text-scarlet-500" />
              <span>Phân tích creative hiện có</span>
            </Button>
          </div>

          {/* Product Guardrail Chips */}
          <div className="pt-6 border-t border-border/70 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-xs font-semibold text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
              <span>Chuyên biệt Beauty & Skincare</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
              <span>Short-form 10–20s chuẩn 9:16</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
              <span>Kiểm soát 1 biến số</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
              <span>Pattern Memory tích lũy</span>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
}
