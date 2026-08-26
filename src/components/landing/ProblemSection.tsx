import { TrendingDown, HelpCircle, Shuffle, Search, MessageCircle, Wrench, CheckCircle } from 'lucide-react';

export function ProblemSection() {
  return (
    <section className="py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto text-center mb-12 md:mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-ink leading-tight">
            Biết quảng cáo yếu là chưa đủ.
          </h2>
          <p className="mt-4 text-lg text-ink/60">
            Quan trọng là biết nên sửa đúng phần nào.
          </p>
        </div>

        {/* Problem columns */}
        <div className="grid md:grid-cols-3 gap-6 md:gap-8 mb-16">
          <ProblemCard
            icon={TrendingDown}
            title="Creative giảm hiệu suất"
            description="CTR giảm, CPA tăng — nhưng bạn không biết chính xác đoạn nào đang gây ra vấn đề."
          />
          <ProblemCard
            icon={HelpCircle}
            title="Không rõ đoạn nào cần sửa"
            description="Toàn bộ 33 giây đều có thể là nguyên nhân. Không có dữ liệu theo từng phân đoạn."
          />
          <ProblemCard
            icon={Shuffle}
            title="Team thay quá nhiều thứ cùng lúc"
            description="Remake toàn bộ video — thay hook, proof, CTA. Không biết thay đổi nào thực sự tạo ra kết quả."
          />
        </div>

        {/* ReCut answer */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6">
          {[
            { icon: Search, label: 'Tìm' },
            { icon: MessageCircle, label: 'Giải thích' },
            { icon: Wrench, label: 'Thay đổi MỘT thứ' },
            { icon: CheckCircle, label: 'Kiểm chứng' },
          ].map((step, i) => (
            <div key={step.label} className="flex items-center gap-3">
              {i > 0 && <span className="hidden sm:block text-border text-xl">→</span>}
              <div className="flex items-center gap-2 rounded-full bg-surface border border-border px-4 py-2">
                <step.icon className="h-4 w-4 text-scarlet-500" />
                <span className="text-sm font-medium text-ink">{step.label}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ProblemCard({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-6 md:p-8">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-alt mb-4">
        <Icon className="h-5 w-5 text-ink/50" />
      </div>
      <h3 className="text-base font-semibold text-ink mb-2">{title}</h3>
      <p className="text-sm text-ink/60 leading-relaxed">{description}</p>
    </div>
  );
}
