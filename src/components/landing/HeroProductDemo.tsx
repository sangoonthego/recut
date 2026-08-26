import { useState } from 'react';
import {
  Sparkles,
  Target,
  ArrowRight,
  Check,
  Lock,
  Play,
  AlertTriangle,
  Clock,
  Layers,
  FileText,
  Shield,
  Volume2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface HeroProductDemoProps {
  activeMode: 'generation' | 'optimizer';
  onSelectMode: (mode: 'generation' | 'optimizer') => void;
}

export function HeroProductDemo({ activeMode, onSelectMode }: HeroProductDemoProps) {
  const [isPlaying, setIsPlaying] = useState(false);

  return (
    <div className="relative mx-auto w-full max-w-5xl rounded-3xl border border-border/80 bg-surface p-4 sm:p-6 shadow-xl shadow-ink/5 transition-all duration-300">
      
      {/* Top Interactive Mode Tabs inside the demo frame */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/70">
        <div className="flex items-center gap-1.5 p-1 bg-surface-alt rounded-2xl border border-border/80 w-fit">
          <button
            type="button"
            onClick={() => onSelectMode('generation')}
            className={cn(
              'flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all',
              activeMode === 'generation'
                ? 'bg-white text-scarlet-600 shadow-sm border border-scarlet-100 ring-1 ring-scarlet-500/20'
                : 'text-muted-foreground hover:text-ink'
            )}
          >
            <Sparkles className="h-3.5 w-3.5 text-scarlet-500" />
            <span>01 · Luồng Generation</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('optimizer')}
            className={cn(
              'flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all',
              activeMode === 'optimizer'
                ? 'bg-white text-scarlet-600 shadow-sm border border-scarlet-100 ring-1 ring-scarlet-500/20'
                : 'text-muted-foreground hover:text-ink'
            )}
          >
            <Target className="h-3.5 w-3.5 text-scarlet-500" />
            <span>02 · Luồng Optimizer</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
          <span className="h-2 w-2 rounded-full bg-teal-500 animate-pulse" />
          <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200/70 px-2 py-0.5 rounded-full">
            {activeMode === 'generation' ? 'Interactive Flow · Product URL → Variants' : 'Interactive Flow · Creative → 1 Intervention'}
          </span>
        </div>
      </div>

      {/* Main Demo Workspace Canvas */}
      <div className="pt-5">
        {activeMode === 'generation' ? (
          /* ======================================================== */
          /* GENERATION WORKSPACE PREVIEW                             */
          /* ======================================================== */
          <div className="space-y-4 animate-in fade-in duration-300">
            {/* Step Bar Visual */}
            <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 text-[11px] font-bold text-muted-foreground">
              <span className="text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">1. Link Sản phẩm</span>
              <span className="text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">2. DNA Bằng chứng</span>
              <span className="text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">3. Góc nội dung</span>
              <span className="text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">4. Kịch bản</span>
              <span className="text-scarlet-700 bg-scarlet-50 px-2 py-0.5 rounded-md border border-scarlet-200 font-extrabold">5. 3 Biến thể kiểm soát</span>
              <span className="text-muted-foreground opacity-60">6. A/B Test</span>
            </div>

            {/* URL Input Bar Mockup */}
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-alt/60 p-2.5">
              <span className="rounded-lg bg-white border border-border px-2 py-1 text-[10px] font-bold text-ink shrink-0">
                URL
              </span>
              <span className="text-xs text-ink/80 font-mono truncate">
                https://nuviacosmetics.vn/products/ceramide-barrier-cream-50ml
              </span>
              <span className="ml-auto flex items-center gap-1 text-[10px] font-bold text-teal-700 bg-teal-100/70 px-2 py-0.5 rounded-full shrink-0">
                <Check className="h-3 w-3" /> Đã phân tích
              </span>
            </div>

            {/* 3-Column Visual Card Layout */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              
              {/* Col 1: Product DNA Extract (md:col-span-4) */}
              <div className="md:col-span-4 rounded-2xl border border-border bg-surface-alt/30 p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/mock-media/generation/nuvia-cream.jpg"
                    alt="Nuvia Cream"
                    className="h-12 w-12 rounded-xl object-cover border border-border shadow-xs"
                  />
                  <div>
                    <h4 className="text-xs font-bold text-ink">Nuvia Barrier Cream</h4>
                    <span className="text-[10px] text-muted-foreground">Phục hồi màng ẩm 60H</span>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] pt-1">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Thành phần chính:</span>
                    <span className="font-semibold text-ink">Ceramide NP 3%</span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Góc nội dung chọn:</span>
                    <span className="font-bold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded">Proof-first Demo</span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Thời lượng / Format:</span>
                    <span className="font-semibold text-ink">15s · 9:16</span>
                  </div>
                </div>

                <div className="rounded-xl bg-purple-50/70 border border-purple-100 p-2.5 text-[10px] text-purple-900 leading-relaxed font-medium">
                  💡 ReCut nhận diện 128 review nhấn mạnh hiệu quả phục hồi sau 7 ngày làm proof chủ đạo.
                </div>
              </div>

              {/* Col 2 & 3: 3 Controlled Variants Cards (md:col-span-8) */}
              <div className="md:col-span-8 rounded-2xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-scarlet-600 tracking-wider">
                      Trục thay đổi duy nhất
                    </span>
                    <h4 className="text-xs font-bold text-ink">
                      Hook Execution (0–3s) · Thân 3–15s Giữ Nguyên 🔒
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-full">
                    3 biến thể sẵn sàng
                  </span>
                </div>

                {/* 3 mini variant cards */}
                <div className="grid grid-cols-3 gap-2.5 pt-3">
                  {/* Variant A */}
                  <div className="rounded-xl border-2 border-scarlet-500 bg-rose-50/20 p-2.5 space-y-1.5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex h-4 w-4 items-center justify-center rounded bg-scarlet-500 text-[10px] font-bold text-white">
                        A
                      </span>
                      <span className="text-[9px] font-bold text-scarlet-600 uppercase">Outcome</span>
                    </div>
                    <p className="text-[10px] font-bold text-ink leading-tight">
                      “Sau 7 ngày, da mình đỡ khô căng rõ rệt.”
                    </p>
                    <div className="text-[9px] text-muted-foreground">
                      <span>Visual: </span>
                      <span className="text-ink font-medium">Result preview</span>
                    </div>
                  </div>

                  {/* Variant B */}
                  <div className="rounded-xl border border-border bg-surface-alt/40 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="flex h-4 w-4 items-center justify-center rounded bg-purple-600 text-[10px] font-bold text-white">
                        B
                      </span>
                      <span className="text-[9px] font-bold text-purple-600 uppercase">Question</span>
                    </div>
                    <p className="text-[10px] font-bold text-ink leading-tight">
                      “Da vẫn khô rát dù đã dùng kem dưỡng?”
                    </p>
                    <div className="text-[9px] text-muted-foreground">
                      <span>Visual: </span>
                      <span className="text-ink font-medium">Pain point</span>
                    </div>
                  </div>

                  {/* Variant C */}
                  <div className="rounded-xl border border-border bg-surface-alt/40 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="flex h-4 w-4 items-center justify-center rounded bg-teal-600 text-[10px] font-bold text-white">
                        C
                      </span>
                      <span className="text-[9px] font-bold text-teal-600 uppercase">Proof</span>
                    </div>
                    <p className="text-[10px] font-bold text-ink leading-tight">
                      “Ceramide có thực sự khóa ẩm 60 giờ?”
                    </p>
                    <div className="text-[9px] text-muted-foreground">
                      <span>Visual: </span>
                      <span className="text-ink font-medium">Ingredient lab</span>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        ) : (
          /* ======================================================== */
          /* OPTIMIZER WORKSPACE PREVIEW                              */
          /* ======================================================== */
          <div className="space-y-4 animate-in fade-in duration-300">
            {/* Top Analysis info */}
            <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 text-[11px] font-bold text-muted-foreground">
              <span className="text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">1. Creative 33s</span>
              <span className="text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">2. Phân rã timeline</span>
              <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 font-extrabold">3. Chẩn đoán vùng yếu</span>
              <span className="text-scarlet-700 bg-scarlet-50 px-2 py-0.5 rounded-md border border-scarlet-200 font-extrabold">4. 1 Can thiệp duy nhất</span>
              <span className="text-muted-foreground opacity-60">5. Smart Remake</span>
              <span className="text-muted-foreground opacity-60">6. A/B Test</span>
            </div>

            {/* Optimizer Diagnostic Grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              
              {/* Left: 9:16 Video player mockup (md:col-span-4) */}
              <div className="md:col-span-4 relative rounded-2xl overflow-hidden bg-ink border border-border aspect-[9/14] max-h-[220px] mx-auto md:w-full group">
                <img
                  src="/mock/skincare_serum.jpg"
                  alt="Lumina Serum Creative"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />
                
                {/* Amber Warning Tag Floating over media */}
                <div className="absolute top-3 left-3 right-3 rounded-lg bg-amber-500/90 backdrop-blur-xs text-white p-2 shadow-lg">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>VÙNG YẾU: Demo (13–21s)</span>
                  </div>
                  <p className="text-[10px] mt-0.5 font-medium text-amber-100">
                    Tỷ lệ giữ chân rơi −47,3%
                  </p>
                </div>

                <div className="absolute bottom-2 left-3 right-3 text-white text-[10px] font-mono flex justify-between">
                  <span>Lumina Vitamin C</span>
                  <span>0:14 / 0:33</span>
                </div>
              </div>

              {/* Right: Functional Timeline + 1 Intervention (md:col-span-8) */}
              <div className="md:col-span-8 space-y-3">
                
                {/* Timeline Bar */}
                <div className="rounded-xl border border-border bg-surface-alt/40 p-3">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                    Dòng thời gian chức năng (Functional Timeline)
                  </span>

                  <div className="mt-2 flex h-6 w-full rounded-lg overflow-hidden gap-0.5 text-[9px] font-bold text-white text-center">
                    <div className="bg-[#FF7A7A] flex items-center justify-center" style={{ width: '10%' }}>0–3s</div>
                    <div className="bg-[#D199FF] flex items-center justify-center" style={{ width: '12%' }}>3–7s</div>
                    <div className="bg-[#54B8FF] flex items-center justify-center" style={{ width: '18%' }}>7–13s</div>
                    <div className="bg-amber-500 flex items-center justify-center ring-2 ring-amber-400 font-black animate-pulse" style={{ width: '25%' }}>
                      Demo 13–21s ⚠️
                    </div>
                    <div className="bg-[#5CD6C5] flex items-center justify-center text-ink" style={{ width: '20%' }}>21–29s</div>
                    <div className="bg-[#A0D911] flex items-center justify-center text-ink" style={{ width: '15%' }}>29–33s</div>
                  </div>
                </div>

                {/* Evidence & Intervention Stack */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-border bg-surface p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                      <span className="h-2 w-2 rounded-full bg-amber-500" />
                      <span>Bằng chứng quan sát</span>
                    </div>
                    <ul className="text-[11px] text-muted-foreground space-y-0.5 font-medium">
                      <li>• Không có sản phẩm ở 13–21s</li>
                      <li>• Chuyển động khung hình thấp</li>
                      <li>• CTR đoạn rơi xuống 0,58%</li>
                    </ul>
                  </div>

                  <div className="rounded-xl border-2 border-scarlet-500 bg-rose-50/20 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-scarlet-700">
                      <span className="h-2 w-2 rounded-full bg-scarlet-500" />
                      <span>1 Can thiệp duy nhất</span>
                    </div>
                    <p className="text-[11px] font-bold text-ink leading-tight">
                      Đưa Proof Preview lên đầu 0–3s
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Khóa 100% các đoạn 3–33s còn lại để test độc lập.
                    </p>
                  </div>
                </div>

              </div>

            </div>
          </div>
        )}
      </div>

    </div>
  );
}
