import { useNavigate } from 'react-router-dom';
import { ArrowRight, Play } from 'lucide-react';
import { useReCutStore } from '@/store/useReCutStore';
import { SceneSVG } from '@/components/media/SceneSVG';

export function HeroSection() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);

  const handleDemo = () => {
    loadDemo();
    navigate('/app/projects/demo/upload');
  };

  return (
    <section className="relative pt-24 pb-16 md:pt-32 md:pb-24 overflow-hidden">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          {/* Left: copy */}
          <div className="max-w-xl">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.1] tracking-tight text-ink">
              Đừng remake cả video.
              <br />
              <span className="text-scarlet-500">Hãy sửa đúng phần đang yếu.</span>
            </h1>
            <p className="mt-6 text-lg text-ink/60 leading-relaxed max-w-lg">
              ReCut tìm vùng creative yếu, giải thích vì sao và giúp bạn test một thay đổi
              có kiểm soát — trước khi biến outcome thành bài học cho creative tiếp theo.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <button
                onClick={handleDemo}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-scarlet-500 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-scarlet-600"
              >
                <Play className="h-4 w-4" />
                Thử dự án demo
              </button>
              <button
                onClick={() => {
                  const el = document.querySelector('#value-loop');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-surface px-6 py-3 text-sm font-medium text-ink transition-colors hover:bg-surface-alt"
              >
                Xem ReCut hoạt động
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Right: product composition */}
          <div className="relative flex justify-center lg:justify-end">
            {/* 9:16 creative preview */}
            <div className="relative">
              <div className="w-[220px] sm:w-[260px] rounded-2xl overflow-hidden shadow-2xl border border-white/10">
                <SceneSVG type="demo" className="w-full" />
              </div>

              {/* Floating cards — stacked on mobile */}
              <div className="mt-4 space-y-3 lg:absolute lg:mt-0 lg:space-y-0">
                {/* Weak region card */}
                <div className="lg:absolute lg:-left-44 lg:top-8 rounded-xl border border-amber-200 bg-white p-3 shadow-lg lg:w-40">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span className="text-xs font-semibold text-amber-700">Vùng yếu</span>
                  </div>
                  <p className="text-xs text-ink/70">Demo 13–21s</p>
                  <p className="text-sm font-bold text-amber-600 tabular-nums mt-0.5">−47,3% giữ chân</p>
                </div>

                {/* Evidence card */}
                <div className="lg:absolute lg:-left-40 lg:top-40 rounded-xl border border-border bg-white p-3 shadow-lg lg:w-44">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span className="text-xs font-semibold text-ink/70">Bằng chứng</span>
                  </div>
                  <p className="text-xs text-ink/60">CTR đoạn Demo: 0,58%</p>
                  <p className="text-xs text-ink/60">vs benchmark: 2,50%</p>
                </div>

                {/* Intervention card */}
                <div className="lg:absolute lg:-right-8 lg:bottom-16 rounded-xl border border-scarlet-200 bg-white p-3 shadow-lg lg:w-48">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="h-2 w-2 rounded-full bg-plum-500" />
                    <span className="text-xs font-semibold text-plum-500">Can thiệp</span>
                  </div>
                  <p className="text-xs text-ink/70">Proof preview sớm hơn</p>
                  <p className="text-[11px] text-ink/50 mt-0.5">Chỉ thay đổi thời điểm preview</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
