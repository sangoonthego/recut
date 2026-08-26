import { Lock, Sparkles, Check, ArrowRight, ShieldCheck } from 'lucide-react';

export function ControlledChangeSection() {
  return (
    <section className="py-16 md:py-24 border-t border-border/70 bg-surface-alt/30">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200/80 px-3.5 py-1 text-xs font-bold text-scarlet-600">
            <ShieldCheck className="h-3.5 w-3.5 text-scarlet-500" />
            <span>Khoa học thực nghiệm</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Một giả thuyết. <span className="text-scarlet-500">Một thay đổi duy nhất.</span>
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            Khi thay đổi quá nhiều biến cùng lúc, bạn sẽ không bao giờ biết yếu tố nào tạo ra chiến thắng. ReCut cô lập một biến duy nhất để thử nghiệm.
          </p>
        </div>

        {/* Side-by-Side Controlled Comparison Card */}
        <div className="max-w-5xl mx-auto rounded-3xl border border-border bg-surface p-6 sm:p-8 shadow-sm">
          
          {/* Top Invariant Lock Banner */}
          <div className="rounded-2xl bg-surface-alt/70 border border-border/80 p-4 mb-6">
            <div className="flex items-center gap-2 text-xs font-bold text-ink mb-2">
              <Lock className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Các biến số giữ nguyên tuyệt đối (Locked Variables)</span>
            </div>
            
            <div className="flex flex-wrap gap-2 text-xs font-medium">
              <span className="bg-white border border-border px-2.5 py-1 rounded-lg text-muted-foreground">
                🔒 Góc nội dung (Angle)
              </span>
              <span className="bg-white border border-border px-2.5 py-1 rounded-lg text-muted-foreground">
                🔒 Thân kịch bản 3–15s / 3–33s
              </span>
              <span className="bg-white border border-border px-2.5 py-1 rounded-lg text-muted-foreground">
                🔒 Bằng chứng hoạt chất Ceramide / Vitamin C
              </span>
              <span className="bg-white border border-border px-2.5 py-1 rounded-lg text-muted-foreground">
                🔒 CTA & Ưu đãi
              </span>
              <span className="bg-white border border-border px-2.5 py-1 rounded-lg text-muted-foreground">
                🔒 Thời lượng & Khung hình 9:16
              </span>
            </div>
          </div>

          {/* Comparison Grid: Control vs Variant */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            
            {/* Control (Bản gốc) */}
            <div className="flex flex-col rounded-2xl border border-border bg-surface-alt/30 p-5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-border">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Bản gốc (Control)
                </span>
                <span className="text-[11px] font-semibold text-muted-foreground bg-surface-alt px-2 py-0.5 rounded">
                  Baseline
                </span>
              </div>

              {/* 0-3s Hook Details */}
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-muted-foreground">Voice-over 0–3s:</span>
                  <p className="font-semibold text-ink mt-0.5 bg-white p-2.5 rounded-xl border border-border">
                    “Da bạn có đang xỉn màu và thiếu sức sống?”
                  </p>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-muted-foreground">On-screen Text:</span>
                  <p className="font-bold text-muted-foreground mt-0.5">
                    DA XỈN MÀU THIẾU SỨC SỐNG?
                  </p>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-muted-foreground">Visual mở đầu:</span>
                  <p className="text-muted-foreground mt-0.5">
                    Bàn trang điểm tĩnh, creator chạm nhẹ má
                  </p>
                </div>
              </div>
            </div>

            {/* Remake Variant (Biến thể cải tiến) */}
            <div className="flex flex-col rounded-2xl border-2 border-scarlet-500 bg-rose-50/20 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between pb-2 border-b border-rose-200">
                <span className="text-xs font-bold uppercase tracking-wider text-scarlet-700">
                  Biến thể Remake (Variant A)
                </span>
                <span className="text-[11px] font-bold text-white bg-scarlet-500 px-2 py-0.5 rounded">
                  1 Thay đổi duy nhất
                </span>
              </div>

              {/* 0-3s Hook Details */}
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-scarlet-600">Voice-over 0–3s (Outcome Hook):</span>
                  <p className="font-bold text-ink mt-0.5 bg-white p-2.5 rounded-xl border border-rose-200">
                    “Sau 7 ngày, da mình đỡ khô căng rõ rệt.”
                  </p>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-scarlet-600">On-screen Text:</span>
                  <p className="font-extrabold text-scarlet-600 mt-0.5">
                    SAU 7 NGÀY, DA MÌNH ĐỠ KHÔ CĂNG RÕ RỆT.
                  </p>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-scarlet-600">Visual mở đầu:</span>
                  <p className="text-ink font-medium mt-0.5">
                    Cận cảnh làn da căng mướt và texture kem thoa mượt mà
                  </p>
                </div>
              </div>
            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
