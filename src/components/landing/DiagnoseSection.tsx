import { AlertTriangle } from 'lucide-react';

export function DiagnoseSection() {
  return (
    <section id="diagnose" className="py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-16 items-start">
          {/* Text — 5 cols */}
          <div className="lg:col-span-5">
            <h2 className="text-3xl md:text-4xl font-bold text-ink leading-tight">
              Tìm đúng vùng cần điều tra.
            </h2>
            <p className="mt-4 text-base text-ink/60 leading-relaxed">
              ReCut phân tích creative theo từng phân đoạn chức năng — Móc câu, Vấn đề, Giới thiệu,
              Demo, Bằng chứng, CTA — và so sánh hiệu suất từng đoạn với benchmark ngành.
            </p>
            <div className="mt-8 space-y-4">
              <DiagnosticMetric label="Giữ chân vào đoạn Demo" value="55%" sub="tại 13s" />
              <DiagnosticMetric label="Giữ chân ra khỏi Demo" value="29%" sub="tại 21s" warn />
              <DiagnosticMetric label="Giảm tương đối" value="−47,3%" sub="trong 8 giây" warn />
            </div>
          </div>

          {/* Product UI preview — 7 cols */}
          <div className="lg:col-span-7">
            <div className="rounded-xl border border-border bg-surface overflow-hidden">
              {/* Mini header */}
              <div className="flex items-center gap-2 border-b border-border px-4 py-3 bg-surface-alt">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <span className="text-sm font-semibold text-ink">Căn chỉnh hiệu suất</span>
              </div>
              {/* Segment performance */}
              <div className="p-4 md:p-6">
                <div className="grid grid-cols-6 gap-1">
                  {[
                    { label: 'Móc câu', time: '0–3s', retention: 79, status: 'weak' },
                    { label: 'Vấn đề', time: '3–7s', retention: 65, status: 'neutral' },
                    { label: 'Giới thiệu', time: '7–13s', retention: 57, status: 'good' },
                    { label: 'Demo', time: '13–21s', retention: 30, status: 'weak' },
                    { label: 'Bằng chứng', time: '21–29s', retention: 22, status: 'neutral' },
                    { label: 'CTA', time: '29–33s', retention: 12, status: 'good' },
                  ].map((seg) => (
                    <div
                      key={seg.label}
                      className={`rounded-lg p-2 md:p-3 text-center ${
                        seg.label === 'Demo'
                          ? 'bg-amber-50 border-2 border-amber-400 ring-2 ring-amber-400/20'
                          : 'bg-surface-alt border border-border'
                      }`}
                    >
                      <p className="text-[10px] md:text-xs font-medium text-ink/70 truncate">{seg.label}</p>
                      <p className="text-xs text-ink/40 tabular-nums">{seg.time}</p>
                      <p className={`mt-1 text-sm md:text-base font-bold tabular-nums ${
                        seg.label === 'Demo' ? 'text-amber-600' : 'text-ink'
                      }`}>{seg.retention}%</p>
                    </div>
                  ))}
                </div>
                {/* Weak region annotation */}
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-amber-700">Vùng yếu: Demo (13–21s)</p>
                    <p className="text-xs text-amber-600 mt-0.5">
                      Giữ chân giảm −26 điểm % (55% → 29%). Đây là bằng chứng tương quan, không phải chẩn đoán nhân quả.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function DiagnosticMetric({
  label,
  value,
  sub,
  warn = false,
}: {
  label: string;
  value: string;
  sub: string;
  warn?: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-3">
      <span className="text-sm text-ink/70">{label}</span>
      <div className="text-right">
        <span className={`text-lg font-bold tabular-nums ${warn ? 'text-amber-600' : 'text-ink'}`}>
          {value}
        </span>
        <span className="ml-2 text-xs text-ink/40">{sub}</span>
      </div>
    </div>
  );
}
