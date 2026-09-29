import { useNavigate } from 'react-router-dom';
import { Sparkles, Target, ArrowRight, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useReCutStore } from '@/store/useReCutStore';

export function TwoModesSection() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);

  const handleGoGeneration = () => {
    loadDemo();
    navigate('/app/projects/demo/upload');
  };

  const handleGoOptimizer = () => {
    loadDemo();
    navigate('/app/projects/demo/decompose');
  };

  return (
    <section id="product" className="py-16 md:py-24 scroll-mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/20 px-3.5 py-1 text-xs font-bold text-primary">
            <Layers className="h-3.5 w-3.5 text-primary" />
            <span>Hai luồng làm việc tích hợp</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Hai cách tiếp cận cho <span className="text-primary">đội ngũ Creative</span>
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            Dù bạn bắt đầu từ một sản phẩm mới toanh hay đang muốn cứu một quảng cáo đang hụt KPI.
          </p>
        </div>

        {/* Two Major Editorial Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          
          {/* ======================================================== */}
          {/* CARD A: GENERATION                                       */}
          {/* ======================================================== */}
          <div className="flex flex-col rounded-3xl border border-border/90 bg-surface p-6 sm:p-8 shadow-sm hover:shadow-md transition-shadow">
            
            {/* Card Header */}
            <div className="flex items-center justify-between pb-4 border-b border-border/60">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-primary">
                    Mode 01
                  </span>
                  <h3 className="text-lg font-bold text-ink">Generation</h3>
                </div>
              </div>

              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-full">
                7 Bước có kiểm soát
              </span>
            </div>

            {/* Headline & Description */}
            <div className="mt-5 space-y-2">
              <h4 className="text-xl sm:text-2xl font-bold text-ink leading-snug">
                Từ product link đến <span className="text-primary">creative sẵn sàng test</span>.
              </h4>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Tự động bóc tách thành phần, bằng chứng, tệp khách hàng từ đường dẫn sản phẩm, gợi ý góc nội dung và tạo 3 biến thể chỉ thay đổi đúng điểm mở đầu hook.
              </p>
            </div>

            {/* Pipeline Step Flow visualization */}
            <div className="my-6 rounded-2xl bg-surface-alt/60 border border-border/80 p-4 space-y-3">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Quy trình chuẩn
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Sản phẩm</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Phân tích</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Thiết lập</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Góc nội dung</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Kịch bản</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-primary text-white px-2 py-1 rounded-lg shadow-xs">Biến thể</span>
              </div>
            </div>

            {/* Mini UI Fragment Preview */}
            <div className="rounded-2xl border border-border bg-surface p-4 space-y-3 shadow-xs">
              <div className="flex items-center gap-3">
                <img
                  src="/mock-media/generation/nuvia-cream.jpg"
                  alt="Product"
                  className="h-12 w-12 rounded-xl object-cover border border-border"
                />
                <div>
                  <h5 className="text-xs font-bold text-ink">Nuvia Ceramide Barrier Cream</h5>
                  <p className="text-[11px] text-primary font-semibold">Góc: Proof-first Demo · 15s</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-lg bg-primary/10 border border-primary/20 p-2 font-medium">
                  <span className="font-bold text-primary block">Var A</span>
                  Outcome Hook
                </div>
                <div className="rounded-lg bg-primary/10 border border-primary/20 p-2 font-medium">
                  <span className="font-bold text-primary block">Var B</span>
                  Question Hook
                </div>
                <div className="rounded-lg bg-accent/15 border border-accent/25 p-2 font-medium">
                  <span className="font-bold text-accent-foreground block">Var C</span>
                  Proof Preview
                </div>
              </div>
            </div>

            {/* Action CTA */}
            <div className="mt-auto pt-6">
              <Button
                onClick={handleGoGeneration}
                className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-xs gap-2 shadow-sm shadow-primary/20"
              >
                <span>Khám phá luồng Generation</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>

          </div>

          {/* ======================================================== */}
          {/* CARD B: OPTIMIZER                                        */}
          {/* ======================================================== */}
          <div className="flex flex-col rounded-3xl border border-border/90 bg-surface p-6 sm:p-8 shadow-sm hover:shadow-md transition-shadow">
            
            {/* Card Header */}
            <div className="flex items-center justify-between pb-4 border-b border-border/60">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/20 text-accent-foreground font-bold">
                  <Target className="h-5 w-5 text-accent-foreground" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-accent-foreground">
                    Mode 02
                  </span>
                  <h3 className="text-lg font-bold text-ink">Optimizer</h3>
                </div>
              </div>

              <span className="text-xs font-bold text-primary bg-primary/10 border border-primary/20 px-2.5 py-1 rounded-full">
                1 Can thiệp duy nhất
              </span>
            </div>

            {/* Headline & Description */}
            <div className="mt-5 space-y-2">
              <h4 className="text-xl sm:text-2xl font-bold text-ink leading-snug">
                Từ creative hiện có đến <span className="text-primary">một thay đổi có căn cứ</span>.
              </h4>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Phân rã video thành timeline chức năng, đối chiếu retention để khoanh vùng chính xác 1 đoạn yếu duy nhất, đưa ra giả thuyết và Smart Remake cục bộ.
              </p>
            </div>

            {/* Pipeline Step Flow visualization */}
            <div className="my-6 rounded-2xl bg-surface-alt/60 border border-border/80 p-4 space-y-3">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Quy trình chuẩn
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Creative</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Phân rã</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Timeline</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-accent/20 border border-accent/30 text-ink px-2 py-1 rounded-lg">Chẩn đoán</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-primary text-white px-2 py-1 rounded-lg shadow-xs">1 Can thiệp</span>
                <span className="text-muted-foreground">→</span>
                <span className="bg-surface border border-border px-2 py-1 rounded-lg text-ink">Smart Remake</span>
              </div>
            </div>

            {/* Mini UI Fragment Preview */}
            <div className="rounded-2xl border border-border bg-surface p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-indian-red animate-pulse" />
                  <span className="text-xs font-bold text-ink">Khoanh vùng: Demo 13–21s</span>
                </div>
                <span className="text-[10px] font-bold text-indian-red bg-indian-red/10 border border-indian-red/25 px-2 py-0.5 rounded">
                  −47,3% Retention
                </span>
              </div>

            <div className="rounded-lg bg-surface-alt p-2.5 text-[11px] space-y-1 text-muted-foreground">
                <p className="font-semibold text-ink">
                  💡 Giả thuyết: <span className="font-normal text-muted-foreground">Proof xuất hiện quá muộn khiến người xem rời đi.</span>
                </p>
                <p className="font-semibold text-primary">
                  🎯 Can thiệp: <span className="font-normal text-ink">Đưa proof preview lên 0–3s hook, giữ nguyên thân.</span>
                </p>
              </div>
            </div>

            {/* Action CTA */}
            <div className="mt-auto pt-6">
              <Button
                onClick={handleGoOptimizer}
                className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-xs gap-2 shadow-sm shadow-primary/20"
              >
                <span>Khám phá luồng Optimizer</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
