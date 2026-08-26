import { useState } from 'react';
import { Target, AlertTriangle, Clock, Film, Shield, ArrowRight, CheckCircle2, Play } from 'lucide-react';
import { cn } from '@/lib/utils';

export function OptimizerStorySection() {
  const [selectedSegment, setSelectedSegment] = useState<number>(3); // Demo 13-21s selected by default

  const timelineSegments = [
    { range: '0–3s', role: 'Móc câu', text: '“Da sáng khỏe sau 7 ngày”', color: 'bg-[#FF7A7A]', isWeak: false, retention: '88%' },
    { range: '3–7s', role: 'Vấn đề', text: 'Da xỉn màu, nám, tàn nhang', color: 'bg-[#D199FF]', isWeak: false, retention: '76%' },
    { range: '7–13s', role: 'Giới thiệu', text: 'Lumina Vitamin C Serum 15%', color: 'bg-[#54B8FF]', isWeak: false, retention: '55%' },
    { range: '13–21s', role: 'Demo', text: 'Nhỏ 2 giọt serum mỗi sáng', color: 'bg-amber-500', isWeak: true, retention: '29% (−47,3%)' },
    { range: '21–29s', role: 'Bằng chứng', text: 'Hiệu quả sau 7 ngày sử dụng', color: 'bg-[#5CD6C5]', isWeak: false, retention: '22%' },
    { range: '29–33s', role: 'CTA', text: 'Mua ngay giảm 30% code LUMINA30', color: 'bg-[#A0D911]', isWeak: false, retention: '18%' },
  ];

  return (
    <section id="optimizer-story" className="py-16 md:py-24 border-t border-border/70 bg-surface-alt/20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="max-w-3xl space-y-3 mb-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200/80 px-3.5 py-1 text-xs font-bold text-amber-800">
            <Target className="h-3.5 w-3.5 text-amber-600" />
            <span>Quy trình Optimizer</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Biết quảng cáo yếu là chưa đủ. <span className="text-scarlet-500">Phải biết yếu ở đâu.</span>
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            Đừng vội đập đi làm lại toàn bộ video khi chỉ có 8 giây đang kéo tụt tỷ lệ giữ chân của cả chiến dịch.
          </p>
        </div>

        {/* Media-First Diagnostic Workspace Composition */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          
          {/* Left: 9:16 Video Player with Diagnostic Overlay (lg:col-span-5) */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="relative aspect-[9/16] w-full max-w-[280px] sm:max-w-[320px] rounded-3xl overflow-hidden bg-ink border-2 border-border shadow-xl group">
              <img
                src="/mock-media/projects/lumina-serum-creator.jpg"
                alt="Lumina Serum Creative"
                className="h-full w-full object-cover"
              />

              {/* Dark Gradient Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/60" />

              {/* Floating Amber Weak-Region Banner */}
              <div className="absolute top-4 left-3 right-3 rounded-2xl bg-amber-500/95 backdrop-blur-md p-3 text-white shadow-lg border border-amber-300/40">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-white animate-bounce" />
                  <span className="text-xs font-black uppercase tracking-wide">
                    Khoanh vùng: Demo (13–21s)
                  </span>
                </div>
                <p className="text-[11px] text-amber-50 mt-1 font-semibold leading-tight">
                  Tỷ lệ giữ chân rơi mạnh từ 55% → 29% (−47,3%)
                </p>
              </div>

              {/* Center Play Simulation */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 backdrop-blur-xs text-white shadow-md group-hover:scale-110 transition-transform">
                  <Play className="h-5 w-5 fill-current ml-0.5" />
                </div>
              </div>

              {/* Bottom Video Meta */}
              <div className="absolute bottom-4 left-4 right-4 text-white text-xs font-mono flex justify-between items-center">
                <span className="font-bold">Lumina Vitamin C</span>
                <span className="bg-black/60 px-2 py-0.5 rounded text-[11px]">0:18 / 0:33</span>
              </div>
            </div>
          </div>

          {/* Right: Functional Timeline Breakdown & Hypothesis (lg:col-span-7) */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Functional Timeline Bar */}
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-ink/70">
                  Dòng thời gian chức năng (Functional Timeline)
                </h4>
                <span className="text-[11px] font-semibold text-muted-foreground">
                  33 Giây · 6 Phân đoạn
                </span>
              </div>

              {/* Segmented Timeline Control */}
              <div className="grid grid-cols-6 gap-1 text-[10px] font-bold text-center">
                {timelineSegments.map((seg, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedSegment(idx)}
                    className={cn(
                      'p-2 rounded-xl border transition-all text-left flex flex-col justify-between h-20',
                      selectedSegment === idx
                        ? 'border-2 border-scarlet-500 bg-white ring-2 ring-scarlet-500/10 shadow-sm'
                        : seg.isWeak
                        ? 'border-amber-300 bg-amber-50/60 text-amber-900'
                        : 'border-border bg-surface-alt/40 text-muted-foreground'
                    )}
                  >
                    <div>
                      <span className={cn('text-[9px] font-extrabold block', seg.isWeak ? 'text-amber-700' : 'text-ink')}>
                        {seg.range}
                      </span>
                      <span className="text-[10px] font-bold line-clamp-1">{seg.role}</span>
                    </div>
                    <span className={cn('text-[9px] font-mono font-semibold', seg.isWeak ? 'text-amber-600' : 'text-muted-foreground')}>
                      {seg.retention}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Evidence & Diagnosis Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              
              {/* Evidence Card */}
              <div className="rounded-2xl border border-border bg-surface p-4 space-y-2 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <h4 className="text-xs font-bold text-ink">Bằng chứng quan sát được</h4>
                </div>
                <ul className="text-xs text-muted-foreground space-y-1.5 font-medium">
                  <li className="flex items-start gap-1.5">
                    <span className="text-amber-600 font-bold">•</span>
                    <span>Không có sản phẩm xuất hiện trong 8 giây này.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-amber-600 font-bold">•</span>
                    <span>Chuyển động khung hình thấp (chỉ có bàn tay creator).</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-amber-600 font-bold">•</span>
                    <span>CTR đoạn rơi xuống 0,58% (Benchmark 2,50%).</span>
                  </li>
                </ul>
              </div>

              {/* Hypothesis & Action Card */}
              <div className="rounded-2xl border-2 border-scarlet-500 bg-rose-50/20 p-4 space-y-2 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-plum-500" />
                  <h4 className="text-xs font-bold text-plum-900">Giả thuyết đề xuất (AI)</h4>
                </div>
                <p className="text-xs text-ink font-medium leading-relaxed">
                  “Proof và kết quả xuất hiện quá muộn (ở giây 21), khiến người xem rời đi ở đoạn Demo trước khi nhận diện giá trị.”
                </p>
                <div className="pt-2 border-t border-rose-200/60">
                  <span className="text-[11px] font-bold text-scarlet-600 block">
                    🎯 1 Can thiệp duy nhất:
                  </span>
                  <span className="text-xs text-ink font-semibold">
                    Đưa Proof Preview lên 0–3s hook, giữ nguyên 3–33s.
                  </span>
                </div>
              </div>

            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
