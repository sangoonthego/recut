import { Brain, ArrowRight, CheckCircle2, TrendingUp, Sparkles, Database, ShieldCheck } from 'lucide-react';

export function TestLearnSection() {
  return (
    <section className="py-16 md:py-24 border-t border-border/70 bg-canvas">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-14">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 border border-teal-200/80 px-3.5 py-1 text-xs font-bold text-teal-700">
            <Brain className="h-3.5 w-3.5 text-teal-600" />
            <span>Vòng lặp học hỏi khép kín</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Creative tốt hơn không đến từ đoán mò.
            <br />
            Nó đến từ <span className="text-scarlet-500">vòng lặp có tích lũy.</span>
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            Mọi kết quả thử nghiệm đều được đúc kết thành bài học và lưu vào Pattern Memory để thông minh hóa các đề xuất tiếp theo.
          </p>
        </div>

        {/* Closed Loop Visual Flow */}
        <div className="max-w-5xl mx-auto">
          
          {/* Step Nodes Flow */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-center mb-8">
            <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Bước 1</span>
              <h4 className="text-xs font-bold text-ink mt-1">Biến thể kiểm soát</h4>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Bước 2</span>
              <h4 className="text-xs font-bold text-ink mt-1">A/B Test mô phỏng</h4>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Bước 3</span>
              <h4 className="text-xs font-bold text-ink mt-1">Outcome & Winner</h4>
            </div>

            <div className="rounded-2xl border-2 border-teal-500 bg-teal-50/40 p-3.5 shadow-xs">
              <span className="text-[10px] font-bold text-teal-700 uppercase">Bước 4</span>
              <h4 className="text-xs font-bold text-teal-900 mt-1">Pattern Memory</h4>
            </div>

            <div className="col-span-2 md:col-span-1 rounded-2xl border-2 border-scarlet-500 bg-rose-50/30 p-3.5 shadow-xs">
              <span className="text-[10px] font-bold text-scarlet-700 uppercase">Bước 5</span>
              <h4 className="text-xs font-bold text-scarlet-900 mt-1">Đề xuất tiếp theo</h4>
            </div>
          </div>

          {/* Pattern Memory Card Showcase */}
          <div className="rounded-3xl border border-teal-200 bg-teal-50/20 p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-teal-200/60">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white font-bold shadow-xs">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                    Thẻ tri thức Pattern Memory đã lưu
                  </span>
                  <h4 className="text-sm font-bold text-ink">
                    Beauty/Skincare · Hook Execution cho Serum & Cream Phục hồi
                  </h4>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-teal-800 bg-teal-100/80 px-2.5 py-1 rounded-full">
                  Độ tin cậy: 92% (High Confidence)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5 text-xs">
              <div className="rounded-2xl border border-border bg-white p-4 space-y-1">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Ngữ cảnh & Đối tượng:</span>
                <p className="font-semibold text-ink">
                  Nữ 20–35 · TikTok Ads · Retargeting 30 ngày · Thời lượng 15–20s
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-white p-4 space-y-1">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Kết quả thử nghiệm:</span>
                <p className="font-bold text-teal-700">
                  Outcome Hook tăng +24% Retention 3s và +0,68% CTR so với Question Hook.
                </p>
              </div>

              <div className="rounded-2xl border-2 border-teal-500 bg-white p-4 space-y-1">
                <span className="text-[10px] font-bold uppercase text-teal-700">Bài học đúc kết:</span>
                <p className="font-medium text-ink">
                  Ưu tiên Outcome Preview làm phương án gợi ý số 1 cho các sản phẩm Beauty có claim kiểm nghiệm.
                </p>
              </div>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
}
