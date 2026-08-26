import { XCircle, CheckCircle2, ArrowRight, Sparkles, Shield, ArrowRightLeft } from 'lucide-react';

interface ComparisonRow {
  before: string;
  after: string;
  badge?: string;
}

const comparisonRows: ComparisonRow[] = [
  {
    before: 'Brief rời rạc / ý tưởng cảm tính',
    after: 'Bắt đầu từ product link hoặc creative hiện có',
    badge: 'Đầu vào chuẩn hóa',
  },
  {
    before: 'Tự gom insight sản phẩm thủ công',
    after: 'ReCut tự động cấu trúc product info, benefit, claim, review và media',
    badge: 'Product DNA',
  },
  {
    before: 'Chọn angle chủ yếu bằng kinh nghiệm cá nhân',
    after: 'AI đề xuất angle xếp hạng kèm lý do WHY + evidence minh bạch',
    badge: 'Xếp hạng có căn cứ',
  },
  {
    before: 'Biết creative yếu nhưng khó xác định đoạn cần xử lý',
    after: 'Functional Timeline + dữ liệu giữ chân giúp khoanh vùng chính xác',
    badge: 'Khoanh vùng giây',
  },
  {
    before: 'Sửa nhiều thứ cùng lúc khi hiệu suất giảm',
    after: 'Ưu tiên ONE justified change / 1 chiều thay đổi kiểm soát duy nhất',
    badge: '1 Biến kiểm soát',
  },
  {
    before: 'Đập đi làm lại / remake cả video tốn kém',
    after: 'Giữ lại 100% phần tốt, chỉ chỉnh sửa đoạn yếu cần thay đổi',
    badge: 'Tối ưu cục bộ',
  },
  {
    before: 'Tạo các variants khác nhau quá nhiều, không so sánh được',
    after: 'Variants giữ cùng strategy/script và chỉ thay đổi cách thực thi có kiểm soát',
    badge: 'Biến thể đồng chuẩn',
  },
  {
    before: 'A/B test nhưng hypothesis mơ hồ',
    after: 'Mỗi test đều có hypothesis rõ ràng, changed region và locked variables',
    badge: 'Hypothesis rõ ràng',
  },
  {
    before: 'Variant thắng nhưng khó biết học được bài học gì',
    after: 'Lưu cấu trúc: Ngữ cảnh → Biến thể → Outcome → Điểm tin cậy',
    badge: 'Tích lũy kết quả',
  },
  {
    before: 'Campaign sau gần như phải bắt đầu đoán lại từ đầu',
    after: 'Pattern Memory tự động tái sử dụng bài học cho các đề xuất sau',
    badge: 'Pattern Memory',
  },
];

export function BeforeAfterSection() {
  return (
    <section className="py-16 md:py-24 border-t border-border/70 bg-canvas">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200/80 px-3.5 py-1 text-xs font-bold text-scarlet-600">
            <ArrowRightLeft className="h-3.5 w-3.5 text-scarlet-500" />
            <span>Chuyển dịch phương pháp làm việc</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Từ creative theo cảm tính đến <span className="text-scarlet-500">creative có quy trình kiểm chứng</span>
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            ReCut không chỉ giúp tạo video nhanh hơn. Nó thay đổi cách marketer hiểu creative, ra quyết định, tạo biến thể và học từ kết quả test.
          </p>
        </div>

        {/* Transition Flow Indicator */}
        <div className="flex justify-center mb-10">
          <div className="inline-flex items-center gap-2 sm:gap-3 rounded-2xl bg-surface-alt/70 border border-border/80 px-4 py-2 text-xs font-bold text-ink/80 shadow-xs">
            <span className="text-muted-foreground">Thủ công</span>
            <span className="text-scarlet-500 font-bold">→</span>
            <span className="text-purple-700 font-bold">Có cấu trúc</span>
            <span className="text-scarlet-500 font-bold">→</span>
            <span className="text-amber-700 font-bold">Kiểm soát 1 biến</span>
            <span className="text-scarlet-500 font-bold">→</span>
            <span className="text-teal-700 font-bold">Có tích lũy</span>
          </div>
        </div>

        {/* Comparison Surfaces Grid (2 Cohesive Side-by-Side Cards) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-6xl mx-auto items-stretch">
          
          {/* ======================================================== */}
          {/* LEFT: TRƯỚC RECUT                                        */}
          {/* ======================================================== */}
          <div className="flex flex-col rounded-3xl border border-border/80 bg-surface-alt/40 p-6 sm:p-8 shadow-xs">
            
            {/* Card Header */}
            <div className="flex items-center justify-between pb-4 border-b border-border/70 mb-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground font-bold text-xs">
                  ✕
                </span>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Cách làm cũ
                  </span>
                  <h3 className="text-base font-bold text-ink">Trước ReCut</h3>
                </div>
              </div>

              <span className="text-[11px] font-semibold text-muted-foreground bg-surface px-2.5 py-1 rounded-full border border-border/60">
                Nhiều phỏng đoán
              </span>
            </div>

            {/* 10 Comparison Rows (Aligned) */}
            <div className="space-y-3.5 text-xs text-muted-foreground font-medium flex-1">
              {comparisonRows.map((row, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 p-2.5 rounded-xl bg-white/60 border border-border/50 min-h-[58px]"
                >
                  <XCircle className="h-4 w-4 text-muted-foreground/70 shrink-0 mt-0.5" />
                  <span className="leading-snug text-ink/75 pt-0.5">{row.before}</span>
                </div>
              ))}
            </div>

          </div>

          {/* ======================================================== */}
          {/* RIGHT: VỚI RECUT                                         */}
          {/* ======================================================== */}
          <div className="flex flex-col rounded-3xl border-2 border-scarlet-500/80 bg-surface p-6 sm:p-8 shadow-md ring-2 ring-scarlet-500/10">
            
            {/* Card Header */}
            <div className="flex items-center justify-between pb-4 border-b border-rose-200/80 mb-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-scarlet-500 text-white font-bold text-xs shadow-xs">
                  ✓
                </span>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-scarlet-600">
                    Hệ điều hành Creative OS
                  </span>
                  <h3 className="text-base font-bold text-ink">Với ReCut</h3>
                </div>
              </div>

              <span className="text-[11px] font-bold text-scarlet-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-full">
                Quy trình kiểm chứng
              </span>
            </div>

            {/* 10 Comparison Rows (Aligned) */}
            <div className="space-y-3.5 text-xs text-ink font-semibold flex-1">
              {comparisonRows.map((row, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-rose-50/30 border border-rose-200/70 min-h-[58px]"
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0 mt-0.5 stroke-[2.5]" />
                    <span className="leading-snug text-ink pt-0.5">{row.after}</span>
                  </div>

                  {row.badge && (
                    <span className="hidden sm:inline-flex text-[10px] font-bold text-purple-700 bg-purple-50 border border-purple-200/80 px-2 py-0.5 rounded-md shrink-0 self-center">
                      {row.badge}
                    </span>
                  )}
                </div>
              ))}
            </div>

          </div>

        </div>

        {/* Bottom Payoff Banner */}
        <div className="mt-10 text-center max-w-2xl mx-auto">
          <div className="rounded-2xl bg-surface-alt/70 border border-border/80 px-6 py-3.5 text-xs font-bold text-ink shadow-xs">
            ✨ Ít phỏng đoán hơn. Ít sửa lan man hơn. Mỗi test để lại một bài học có thể tái sử dụng.
          </div>
        </div>

      </div>
    </section>
  );
}
