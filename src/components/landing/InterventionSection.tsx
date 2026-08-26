import { Target, Lock } from 'lucide-react';

export function InterventionSection() {
  const lockedVars = [
    'Sản phẩm', 'Ưu đãi', 'CTA', 'Khán giả', 'Thông điệp chính',
  ];

  return (
    <section className="py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold text-ink leading-tight">
            Một giả thuyết.
            <br />
            <span className="text-scarlet-500">Một thay đổi.</span>
          </h2>
        </div>

        <div className="grid lg:grid-cols-2 gap-8 max-w-5xl mx-auto">
          {/* Selected intervention */}
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-scarlet-200 bg-scarlet-50 p-6">
              <div className="flex items-center gap-2 mb-3">
                <Target className="h-5 w-5 text-scarlet-500" />
                <span className="text-sm font-semibold text-scarlet-600">Intervention đã chọn</span>
              </div>
              <h3 className="text-lg font-bold text-ink mb-2">
                Thời điểm proof preview trong vùng Demo
              </h3>
              <p className="text-sm text-ink/60 leading-relaxed">
                Đưa proof preview (1,5s "Kết quả sau 7 ngày") vào vùng Demo sớm hơn.
                Chỉ thay đổi <code className="font-mono text-scarlet-600 bg-scarlet-100 px-1 rounded text-xs">proofPreviewStartTime</code>.
              </p>
            </div>

            <div className="rounded-xl border border-plum-200 bg-plum-50 p-5">
              <div className="flex items-center gap-2 mb-2">
                <span className="h-2 w-2 rounded-full bg-plum-500" />
                <span className="text-sm font-semibold text-plum-500">Giả thuyết</span>
              </div>
              <p className="text-sm text-ink/70">
                Viewers rời đi trong đoạn Demo vì proof outcome chỉ xuất hiện sau 21s.
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
              <div className="flex items-center gap-2 mb-2">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span className="text-sm font-semibold text-amber-700">Vùng mục tiêu</span>
              </div>
              <p className="text-sm text-ink/70">Demo 13–21s</p>
            </div>
          </div>

          {/* Locked variables */}
          <div className="rounded-xl border border-border bg-surface p-6">
            <div className="flex items-center gap-2 mb-4">
              <Lock className="h-4 w-4 text-ink/40" />
              <span className="text-sm font-semibold text-ink/70">Các biến được khóa</span>
            </div>
            <p className="text-sm text-ink/50 mb-4">
              Các biến thể cùng kiểm tra một hypothesis, không thay nhiều biến độc lập.
            </p>
            <div className="space-y-2">
              {lockedVars.map((v) => (
                <div key={v} className="flex items-center gap-3 rounded-lg bg-surface-alt px-3 py-2.5">
                  <Lock className="h-3.5 w-3.5 text-ink/30 shrink-0" />
                  <span className="text-sm text-ink/60">{v}</span>
                  <span className="ml-auto text-xs text-ink/30">Giữ nguyên</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
