import { AlertTriangle, Sparkles } from 'lucide-react';

export function ExplainSection() {
  return (
    <section className="py-16 md:py-24 bg-surface-alt">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold text-ink leading-tight">
            Evidence first. Hypothesis second.
          </h2>
          <p className="mt-4 text-base text-ink/60">
            ReCut tách biệt bằng chứng quan sát được từ dữ liệu và suy luận AI.
            Bằng chứng ≠ bằng chứng nhân quả.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
          {/* LEFT — Observed Evidence */}
          <div className="rounded-xl border-2 border-amber-200 bg-white p-6 md:p-8">
            <div className="flex items-center gap-2 mb-6">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <h3 className="text-base font-semibold text-amber-700">Bằng chứng quan sát được</h3>
            </div>
            <div className="space-y-3">
              {[
                { label: 'Giữ chân 13s → 21s', value: '55% → 29%' },
                { label: 'Giảm giữ chân tương đối', value: '−47,3%' },
                { label: 'Tương tác trung bình vùng Demo', value: '0,70%' },
                { label: 'CTR đoạn Demo', value: '0,58%' },
                { label: 'Delta CTR vs benchmark 2,50%', value: '−1,92 điểm %' },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2">
                  <span className="text-sm text-ink/70">{item.label}</span>
                  <span className="text-sm font-semibold text-amber-700 tabular-nums">{item.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT — AI Hypothesis */}
          <div className="rounded-xl border-2 border-plum-400/30 bg-white p-6 md:p-8">
            <div className="flex items-center gap-2 mb-6">
              <Sparkles className="h-5 w-5 text-plum-500" />
              <h3 className="text-base font-semibold text-plum-500">Giả thuyết của AI</h3>
            </div>
            <div className="rounded-lg bg-plum-50 p-4 mb-4">
              <p className="text-sm text-ink/80 leading-relaxed">
                "Người xem có thể rời đi trong đoạn ứng dụng vì bằng chứng kết quả chỉ xuất hiện
                sau khi vùng Demo kết thúc."
              </p>
            </div>
            <div className="rounded-lg bg-surface-alt p-3">
              <p className="text-xs font-medium text-ink/50 mb-1">Prior ước tính</p>
              <p className="text-sm text-ink/70">
                Đưa proof cue sớm hơn có thể cải thiện relevance — ước tính hướng, không phải outcome.
              </p>
            </div>
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-xs font-medium text-amber-700 text-center">
                Bằng chứng ≠ Bằng chứng nhân quả
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
