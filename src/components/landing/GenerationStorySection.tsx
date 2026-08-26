import { useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  Tag,
  Clock,
  Globe,
  Smartphone,
  Target,
  FileText,
  Volume2,
  Shield,
  Layers,
  Lock,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface StoryStage {
  step: string;
  title: string;
  description: string;
  tag: string;
}

const stages: StoryStage[] = [
  {
    step: '01',
    title: 'Hiểu sản phẩm (Product DNA)',
    description: 'Trích xuất tự động thành phần hoạt tính, chứng nhận kiểm nghiệm, texture và 128 review từ URL sản phẩm.',
    tag: 'Tự động trích xuất',
  },
  {
    step: '02',
    title: 'Thiết lập tham số sáng tạo',
    description: 'Cố định tone (Luxury/UGC), thời lượng (15s), ngôn ngữ và tỷ lệ khung hình 9:16 chuẩn TikTok/Reels.',
    tag: 'Kiểm soát tham số',
  },
  {
    step: '03',
    title: 'Chọn góc nội dung (Angle)',
    description: 'Đề xuất 3 hướng tiếp cận xếp hạng theo dữ liệu Pattern Memory: Proof-first Demo, Problem-Solution, Social Proof.',
    tag: 'Đề xuất dựa trên dữ liệu',
  },
  {
    step: '04',
    title: 'Duyệt kịch bản & Audio',
    description: 'Phân tách rành mạch lời đọc Voice-over vs Text hiển thị trên màn hình kèm dòng thời gian từng giây.',
    tag: 'Checkpoint phê duyệt',
  },
  {
    step: '05',
    title: 'So sánh biến thể có kiểm soát',
    description: 'Tạo 3 biến thể chỉ thay đổi duy nhất 0–3s Hook Execution, khóa 100% phần thân 3–15s để thử nghiệm khoa học.',
    tag: 'Biến thể kiểm soát 1 biến',
  },
];

export function GenerationStorySection() {
  const [activeStage, setActiveStage] = useState(0);

  return (
    <section id="generation-story" className="py-16 md:py-24 border-t border-border/70 bg-canvas">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="max-w-3xl space-y-3 mb-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-50 border border-purple-200/80 px-3.5 py-1 text-xs font-bold text-purple-700">
            <Sparkles className="h-3.5 w-3.5 text-purple-600" />
            <span>Quy trình Generation</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            AI xử lý chiều sâu. <span className="text-scarlet-500">Bạn duyệt tại từng checkpoint.</span>
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            ReCut không tự tiện sinh video ngẫu nhiên. Mọi kịch bản và biến thể đều đi qua 5 trạm kiểm soát logic rõ ràng.
          </p>
        </div>

        {/* Master-Detail Interactive Story Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left Column: Stage Navigation (lg:col-span-5) */}
          <div className="lg:col-span-5 space-y-3">
            {stages.map((stage, idx) => {
              const isActive = activeStage === idx;

              return (
                <div
                  key={stage.step}
                  onClick={() => setActiveStage(idx)}
                  className={cn(
                    'rounded-2xl border p-4 transition-all cursor-pointer text-left',
                    isActive
                      ? 'border-2 border-scarlet-500 bg-white shadow-md ring-2 ring-scarlet-500/10'
                      : 'border-border/80 bg-surface/80 hover:bg-surface hover:border-border'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className={cn(
                        'flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold shadow-xs',
                        isActive ? 'bg-scarlet-500 text-white' : 'bg-surface-alt text-muted-foreground border border-border'
                      )}>
                        {stage.step}
                      </span>
                      <h3 className="text-sm font-bold text-ink">
                        {stage.title}
                      </h3>
                    </div>

                    <span className="text-[10px] font-semibold text-muted-foreground bg-surface-alt px-2 py-0.5 rounded-md shrink-0">
                      {stage.tag}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-muted-foreground leading-relaxed pl-8">
                    {stage.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Right Column: Dynamic UI Fragment Display (lg:col-span-7) */}
          <div className="lg:col-span-7 rounded-3xl border border-border bg-surface p-6 shadow-sm min-h-[440px] flex flex-col justify-between">
            
            {/* Visual Panel according to activeStage */}
            <div>
              {activeStage === 0 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-3 border-b border-border/70">
                    <span className="text-xs font-bold text-purple-800">Trạm 01: Product DNA & Evidence</span>
                    <span className="text-[11px] font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">Trích xuất hoàn tất</span>
                  </div>

                  <div className="flex items-center gap-4 bg-surface-alt/40 p-3.5 rounded-2xl border border-border/60">
                    <img
                      src="/mock-media/generation/nuvia-cream.jpg"
                      alt="Nuvia Cream"
                      className="h-16 w-16 rounded-xl object-cover border border-border shadow-xs"
                    />
                    <div>
                      <h4 className="text-sm font-bold text-ink">Nuvia Ceramide Barrier Cream</h4>
                      <p className="text-xs text-muted-foreground mt-0.5">Dưỡng ẩm phục hồi màng bảo vệ da 60H</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl border border-border bg-surface">
                      <span className="text-muted-foreground text-[11px] block">Thành phần hoạt tính:</span>
                      <span className="font-bold text-ink mt-0.5 block">Ceramide NP 3% + B5 5%</span>
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-surface">
                      <span className="text-muted-foreground text-[11px] block">Bằng chứng lâm sàng:</span>
                      <span className="font-bold text-ink mt-0.5 block">Khóa ẩm 60H (Lab test)</span>
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-surface">
                      <span className="text-muted-foreground text-[11px] block">Insight từ 128 Reviews:</span>
                      <span className="font-bold text-ink mt-0.5 block">Cải thiện khô rát sau 7 ngày</span>
                    </div>
                    <div className="p-3 rounded-xl border border-border bg-surface">
                      <span className="text-muted-foreground text-[11px] block">Texture:</span>
                      <span className="font-bold text-ink mt-0.5 block">Chất kem mịn, thấm nhanh</span>
                    </div>
                  </div>
                </div>
              )}

              {activeStage === 1 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-3 border-b border-border/70">
                    <span className="text-xs font-bold text-purple-800">Trạm 02: Thiết lập tham số video</span>
                    <span className="text-[11px] font-semibold text-scarlet-600 bg-rose-50 px-2 py-0.5 rounded-full">Đã khóa tham số</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-xl border-2 border-scarlet-500 bg-rose-50/30 p-3">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-scarlet-500" /> Tone giọng:
                      </span>
                      <span className="font-bold text-ink mt-1 block">Luxury & High-end</span>
                    </div>

                    <div className="rounded-xl border-2 border-scarlet-500 bg-rose-50/30 p-3">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3 text-scarlet-500" /> Thời lượng:
                      </span>
                      <span className="font-bold text-ink mt-1 block">15 Giây (Chuẩn TikTok)</span>
                    </div>

                    <div className="rounded-xl border-2 border-scarlet-500 bg-rose-50/30 p-3">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Globe className="h-3 w-3 text-scarlet-500" /> Ngôn ngữ:
                      </span>
                      <span className="font-bold text-ink mt-1 block">Tiếng Việt (Bản địa)</span>
                    </div>

                    <div className="rounded-xl border-2 border-scarlet-500 bg-rose-50/30 p-3">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Smartphone className="h-3 w-3 text-scarlet-500" /> Khung hình:
                      </span>
                      <span className="font-bold text-ink mt-1 block">9:16 Dọc</span>
                    </div>

                    <div className="rounded-xl border-2 border-scarlet-500 bg-rose-50/30 p-3">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Target className="h-3 w-3 text-scarlet-500" /> Mục tiêu:
                      </span>
                      <span className="font-bold text-ink mt-1 block">Chuyển đổi / Mua ngay</span>
                    </div>
                  </div>
                </div>
              )}

              {activeStage === 2 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-3 border-b border-border/70">
                    <span className="text-xs font-bold text-purple-800">Trạm 03: Góc nội dung đề xuất</span>
                    <span className="text-[11px] font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">Top 1 Pattern Memory</span>
                  </div>

                  <div className="rounded-2xl border-2 border-scarlet-500 bg-rose-50/20 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-scarlet-700">01 · Proof-first Demo (Khuyên dùng)</span>
                      <span className="text-[10px] font-bold text-white bg-scarlet-500 px-2 py-0.5 rounded-full">Đã chọn</span>
                    </div>
                    <p className="text-xs text-ink font-medium leading-relaxed">
                      Mở đầu trực diện bằng kết quả 7 ngày phục hồi màng ẩm và texture thẩm thấu, tạo lòng tin tức thì.
                    </p>
                    <div className="flex items-center gap-3 pt-1 text-[11px] text-muted-foreground font-semibold">
                      <span>• Dựa trên 128 review</span>
                      <span>• Phù hợp tệp Retargeting 30 ngày</span>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-surface-alt/40 p-3.5 space-y-1 opacity-70">
                    <span className="text-xs font-bold text-ink">02 · Problem → Solution Hook</span>
                    <p className="text-[11px] text-muted-foreground">Nêu vấn đề da khô bong tróc vào mùa hanh khô rồi đưa ra giải pháp.</p>
                  </div>
                </div>
              )}

              {activeStage === 3 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-3 border-b border-border/70">
                    <span className="text-xs font-bold text-purple-800">Trạm 04: Kịch bản Voice-over & Visual Direction</span>
                    <span className="text-[11px] font-semibold text-scarlet-600 bg-rose-50 px-2 py-0.5 rounded-full">15s Flow</span>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-surface-alt/60 border border-border">
                      <span className="text-[10px] font-bold text-scarlet-600 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded shrink-0">
                        0–3s HOOK
                      </span>
                      <div>
                        <p className="font-bold text-ink leading-tight">“Sau 7 ngày, da mình đỡ khô căng rõ rệt.”</p>
                        <span className="text-[10px] text-muted-foreground">Visual: Creator cận cảnh làn da căng mướt</span>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-surface-alt/60 border border-border">
                      <span className="text-[10px] font-bold text-purple-600 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded shrink-0">
                        3–6s REVEAL
                      </span>
                      <div>
                        <p className="font-bold text-ink leading-tight">“Nuvia Ceramide Barrier Cream — phục hồi màng ẩm 60H.”</p>
                        <span className="text-[10px] text-muted-foreground">Visual: Góc quay cận tuýp kem Nuvia sang trọng</span>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-surface-alt/60 border border-border">
                      <span className="text-[10px] font-bold text-sky-600 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded shrink-0">
                        6–11s DEMO
                      </span>
                      <div>
                        <p className="font-bold text-ink leading-tight">“Chất kem mịn tan nhanh, dưỡng sâu mà không hề nhờn rít.”</p>
                        <span className="text-[10px] text-muted-foreground">Visual: Texture thoa nhẹ trên gò má</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeStage === 4 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between pb-3 border-b border-border/70">
                    <span className="text-xs font-bold text-purple-800">Trạm 05: 3 Biến thể kiểm soát 1 biến</span>
                    <span className="text-[11px] font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">Thân 3–15s Khóa 100% 🔒</span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="rounded-2xl border-2 border-scarlet-500 bg-rose-50/30 p-3 space-y-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded bg-scarlet-500 text-white font-bold text-[10px]">A</span>
                      <h5 className="font-bold text-ink text-[11px]">Outcome Hook</h5>
                      <p className="text-[10px] text-muted-foreground italic leading-tight">“Sau 7 ngày, da mình đỡ khô căng rõ rệt.”</p>
                    </div>

                    <div className="rounded-2xl border border-border bg-surface p-3 space-y-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded bg-purple-600 text-white font-bold text-[10px]">B</span>
                      <h5 className="font-bold text-ink text-[11px]">Question Hook</h5>
                      <p className="text-[10px] text-muted-foreground italic leading-tight">“Da vẫn khô rát dù đã dùng kem dưỡng?”</p>
                    </div>

                    <div className="rounded-2xl border border-border bg-surface p-3 space-y-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded bg-teal-600 text-white font-bold text-[10px]">C</span>
                      <h5 className="font-bold text-ink text-[11px]">Proof Preview</h5>
                      <p className="text-[10px] text-muted-foreground italic leading-tight">“Ceramide có thực sự khóa ẩm 60 giờ?”</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Status bar */}
            <div className="pt-4 mt-6 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground font-medium">
              <div className="flex items-center gap-1.5 text-teal-700">
                <CheckCircle2 className="h-4 w-4 text-teal-600" />
                <span>Không có biến số ngoài ý muốn</span>
              </div>
              <span className="text-[11px] font-bold text-ink">Bước {activeStage + 1} / 5</span>
            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
