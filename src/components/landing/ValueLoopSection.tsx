import { ArrowDown } from 'lucide-react';

const steps = [
  { label: 'Creative', color: 'text-white/80' },
  { label: 'Phân tích', color: 'text-white/80' },
  { label: 'Vùng yếu', color: 'text-amber-400' },
  { label: 'Vì sao', color: 'text-plum-400' },
  { label: 'MỘT thay đổi', color: 'text-scarlet-500' },
  { label: 'Remake', color: 'text-white/80' },
  { label: 'Test', color: 'text-white/80' },
  { label: 'Học', color: 'text-teal-400' },
];

export function ValueLoopSection() {
  return (
    <section id="value-loop" className="py-16 md:py-24 bg-dark-canvas">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto text-center mb-12 md:mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-white leading-tight">
            From weak creative to controlled learning.
          </h2>
          <p className="mt-4 text-lg text-white/50">
            Từ creative đang yếu → tìm đúng vùng → hiểu vì sao → sửa MỘT thứ → test có kiểm soát → học từ outcome.
          </p>
        </div>

        {/* Value loop flow */}
        <div className="flex flex-col md:flex-row items-center justify-center gap-2 md:gap-0">
          {steps.map((step, i) => (
            <div key={step.label} className="flex flex-col md:flex-row items-center">
              {i > 0 && (
                <>
                  <ArrowDown className="h-4 w-4 text-white/20 md:hidden" />
                  <div className="hidden md:block w-8 lg:w-12 h-px bg-white/15" />
                </>
              )}
              <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2.5 md:px-5 md:py-3">
                <span className="h-2 w-2 rounded-full bg-current opacity-80" style={{ color: step.color.includes('amber') ? '#FBBF24' : step.color.includes('plum') ? '#9B4D86' : step.color.includes('scarlet') ? '#F21B22' : step.color.includes('teal') ? '#12A594' : 'rgba(255,255,255,0.6)' }} />
                <span className={`text-sm font-medium ${step.color}`}>
                  {step.label}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Summary cards */}
        <div className="mt-16 grid md:grid-cols-3 gap-6">
          <ValueCard
            number="01"
            title="Tìm vùng yếu"
            description="Phân tích từng phân đoạn creative. Tìm đoạn nào đang mất giữ chân, engagement thấp nhất."
            accent="border-amber-500/30"
          />
          <ValueCard
            number="02"
            title="Hiểu và chọn MỘT thay đổi"
            description="AI tách bằng chứng khỏi giả thuyết. Bạn chọn một intervention có kiểm soát."
            accent="border-plum-500/30"
          />
          <ValueCard
            number="03"
            title="Test và học"
            description="Remake chỉ phần cần test. So sánh có kiểm soát. Lưu outcome thành bài học tái sử dụng."
            accent="border-teal-500/30"
          />
        </div>
      </div>
    </section>
  );
}

function ValueCard({
  number,
  title,
  description,
  accent,
}: {
  number: string;
  title: string;
  description: string;
  accent: string;
}) {
  return (
    <div className={`rounded-xl border ${accent} bg-white/5 p-6`}>
      <span className="text-xs font-bold text-white/30 tabular-nums">{number}</span>
      <h3 className="mt-2 text-base font-semibold text-white">{title}</h3>
      <p className="mt-2 text-sm text-white/50 leading-relaxed">{description}</p>
    </div>
  );
}
