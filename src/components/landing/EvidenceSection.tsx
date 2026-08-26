import { Shield, Eye, Cpu, Compass, Sparkles, CheckCircle2 } from 'lucide-react';

export function EvidenceSection() {
  return (
    <section className="py-16 md:py-24 border-t border-border/70 bg-canvas">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-14">
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-50 border border-purple-200/80 px-3.5 py-1 text-xs font-bold text-purple-700">
            <Shield className="h-3.5 w-3.5 text-purple-600" />
            <span>Nguyên tắc sáng tạo dựa trên bằng chứng</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            <span className="text-scarlet-500">Bằng chứng</span> đi trước. <span className="text-scarlet-500">Giả thuyết</span> theo sau.
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            Tách biệt rành mạch giữa dữ liệu quan sát thực tế và suy luận AI. Không nhầm lẫn giữa tương quan và quan hệ nhân quả.
          </p>
        </div>

        {/* 4-Tier Structured Evidence Stack Visual */}
        <div className="max-w-4xl mx-auto space-y-3">
          
          {/* Tier 1: Observation */}
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 font-bold">
                <Eye className="h-5 w-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  Tầng 01 · Dữ liệu quan sát thực tế (Observation)
                </span>
                <h4 className="text-sm font-bold text-ink mt-0.5">
                  Retention rơi từ 55% xuống 29% tại phân đoạn 13–21s
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Dữ liệu ghi nhận từ 1.256.340 lượt hiển thị trên chiến dịch TikTok Ads.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 shrink-0">
              −47,3% Delta
            </span>
          </div>

          {/* Tier 2: Creative Signals */}
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-800 font-bold">
                <Cpu className="h-5 w-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  Tầng 02 · Tín hiệu Creative đa phương thức (Creative DNA)
                </span>
                <h4 className="text-sm font-bold text-ink mt-0.5">
                  Phát hiện sản phẩm vắng mặt & chuyển động khung hình thấp
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  OCR không tìm thấy claim sản phẩm, transcript thiếu từ khóa kích thích hành vi.
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 shrink-0">
              Multimodal Signal
            </span>
          </div>

          {/* Tier 3: Comparable References */}
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800 font-bold">
                <Compass className="h-5 w-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                  Tầng 03 · Đối sánh tham chiếu ngành (Comparable Benchmark)
                </span>
                <h4 className="text-sm font-bold text-ink mt-0.5">
                  Top 10% creative Beauty đưa Proof/Texture xuất hiện trước giây thứ 5
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Đối chiếu với tập dữ liệu ngành Skincare có cùng mục tiêu chuyển đổi.
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200 shrink-0">
              Beauty Benchmark
            </span>
          </div>

          {/* Tier 4: Hypothesis */}
          <div className="rounded-2xl border-2 border-scarlet-500 bg-rose-50/20 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-scarlet-500 text-white font-bold shadow-xs">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-scarlet-600">
                  Tầng 04 · Giả thuyết can thiệp (Hypothesis)
                </span>
                <h4 className="text-sm font-bold text-ink mt-0.5">
                  Đưa Proof Preview lên 0–3s hook sẽ cải thiện retention và kéo CTR tổng thể
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Được đóng gói thành 1 biến thể duy nhất để mang sang bước thử nghiệm A/B.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-white bg-scarlet-500 px-3 py-1 rounded-lg shrink-0 shadow-xs">
              Sẵn sàng test
            </span>
          </div>

        </div>

        {/* Bottom Disclaimer Pill */}
        <div className="mt-8 text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-surface-alt border border-border/80 px-4 py-1.5 text-xs text-muted-foreground font-medium">
            <span>⚠️</span>
            <span>Correlation ≠ Causation · Mọi đề xuất của ReCut đều được kiểm chứng qua A/B test thực tế.</span>
          </span>
        </div>

      </div>
    </section>
  );
}
