import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  Check,
  CirclePlay,
  FlaskConical,
  Gift,
  HelpCircle,
  Layers3,
  Link as LinkIcon,
  Play,
  ScanSearch,
  Upload,
  WandSparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  inspirationFilters,
  inspirationVideos,
  type InspirationFilter,
} from "@/data/homeInspiration";

export function HomePage() {
  const navigate = useNavigate();
  const [inputValue, setInputValue] = useState("");
  const [activeFilter, setActiveFilter] = useState<InspirationFilter>("Tất cả");

  const filteredVideos = useMemo(() => {
    if (activeFilter === "Tất cả") return inspirationVideos;
    return inspirationVideos.filter((video) =>
      video.categories.includes(activeFilter)
    );
  }, [activeFilter]);

  return (
    <div className="flex flex-col w-full h-full bg-transparent">
      {/* Top Header */}
      <header className="flex h-16 items-center justify-end px-6 lg:px-10 py-3">
        <div className="flex items-center gap-4">
          <button className="text-muted-foreground hover:text-ink transition-colors">
            <Gift className="h-5 w-5" />
          </button>
          <button className="relative text-muted-foreground hover:text-ink transition-colors">
            <Bell className="h-5 w-5" />
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-scarlet-500 text-[9px] font-bold text-white border border-white">
              3
            </span>
          </button>
          <button className="text-muted-foreground hover:text-ink transition-colors">
            <HelpCircle className="h-5 w-5" />
          </button>
          <button className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-alt text-xs font-semibold text-ink border border-border">
            NT
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1100px] px-6 lg:px-10 pb-20 pt-4">
        {/* Main Title */}
        <section className="mx-auto flex flex-col items-center text-center">
          <h1 className="text-[32px] font-bold tracking-tight text-ink">
            Bạn muốn bắt đầu từ đâu?
          </h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground font-medium">
            <WandSparkles className="h-4 w-4 text-plum-500" />
            ReCut giúp bạn tạo, tối ưu và xác thực creative hiệu quả hơn.
          </p>
        </section>

        {/* Hero Cards */}
        <section className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Generation Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-scarlet-200 bg-white p-1 transition-shadow hover:shadow-lg hover:border-scarlet-300">
            <div className="flex h-full flex-col sm:flex-row bg-white rounded-xl">
              <div className="w-full sm:w-[180px] shrink-0 p-4">
                <div className="h-[120px] sm:h-full w-full rounded-lg bg-scarlet-50 overflow-hidden relative">
                  <img
                    src="/mock/skincare_gen.jpg"
                    alt="Generation"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-scarlet-500/10 mix-blend-multiply" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-scarlet-500 shadow-sm backdrop-blur-sm">
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex flex-col p-4 pl-0 justify-center">
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-scarlet-600">
                    Generation
                  </h3>
                  <span className="rounded-full bg-scarlet-50 px-2 py-0.5 text-[10px] font-semibold text-scarlet-600 uppercase tracking-wider">
                    Tạo mới
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Tạo creative mới từ product link với AI. Tạo concept, script,
                  storyboard và video ready-to-test.
                </p>
                <div className="mt-5">
                  <button
                    onClick={() => navigate("/app/projects/demo/upload")}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-scarlet-500 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-scarlet-600"
                  >
                    Bắt đầu Generation
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Optimizer Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-plum-200 bg-white p-1 transition-shadow hover:shadow-lg hover:border-plum-300">
            <div className="flex h-full flex-col sm:flex-row bg-white rounded-xl">
              <div className="w-full sm:w-[180px] shrink-0 p-4">
                <div className="h-[120px] sm:h-full w-full rounded-lg bg-plum-50 overflow-hidden relative">
                  <img
                    src="/mock/skincare_opt.jpg"
                    alt="Optimizer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-plum-500/10 mix-blend-multiply" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-plum-500 shadow-sm backdrop-blur-sm">
                      <ScanSearch className="h-5 w-5" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex flex-col p-4 pl-0 justify-center">
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-plum-600">Optimizer</h3>
                  <span className="rounded-full bg-plum-50 px-2 py-0.5 text-[10px] font-semibold text-plum-600 uppercase tracking-wider">
                    Tối ưu
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Phân tích hiệu suất, tìm điểm cải thiện và tạo variant thông
                  minh dựa trên dữ liệu thực tế.
                </p>
                <div className="mt-5">
                  <button
                    onClick={() => navigate("/app/projects")}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-plum-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-plum-700"
                  >
                    Bắt đầu Optimizer
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Input Launcher */}
        <section className="mt-6 flex flex-col rounded-2xl border border-border bg-white p-2 shadow-sm">
          <div className="flex items-center gap-2 px-3 py-2">
            <LinkIcon className="h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Dán product link hoặc upload creative để bắt đầu..."
              className="flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-2 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <button className="flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-ink bg-surface-alt hover:bg-black/5 transition-colors">
                <LinkIcon className="h-3.5 w-3.5" /> Dán link
              </button>
              <button className="flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-ink bg-surface-alt hover:bg-black/5 transition-colors">
                <Upload className="h-3.5 w-3.5" /> Upload file
              </button>
              <button className="flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-ink bg-surface-alt hover:bg-black/5 transition-colors">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
                  <path d="M14.5 4H2.74L.26 8.3c-.35.59-.35 1.3 0 1.89l11.75 20.3c.35.6 1.01.97 1.7.97h11.77c.69 0 1.35-.37 1.7-.97L11.08 4h3.42zm2.08 19.3H4.82l-2.08-3.6 11.76-20.3 2.08 3.6-11.76 20.3zm5.1-8.84l-2.08-3.6-5.87 10.15 2.07 3.6h11.76l-5.88-10.15z" />
                </svg>{" "}
                Google Drive
              </button>
              <button className="flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-ink bg-surface-alt hover:bg-black/5 transition-colors">
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5 fill-current text-[#0061FF]"
                >
                  <path d="M12 0l-5.65 4.67L12 9.34l5.65-4.67zM.7 9.34L6.35 14 12 9.34 6.35 4.67zM23.3 9.34L17.65 4.67 12 9.34l5.65 4.66zM12 24l5.65-4.67L12 14.66l-5.65 4.67z" />
                </svg>{" "}
                Dropbox
              </button>
            </div>
            <button
              disabled={!inputValue.trim()}
              className="flex h-8 items-center gap-2 rounded-md bg-surface-alt px-4 text-xs font-semibold text-muted-foreground disabled:opacity-50 hover:bg-black/5 transition-colors"
            >
              Bắt đầu <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* Tiếp tục công việc */}
        <section className="mt-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-ink">Tiếp tục công việc</h2>
            <button className="text-[11px] text-muted-foreground hover:text-ink transition-colors">
              Xem tất cả dự án &rarr;
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Project 1 */}
            <div className="flex flex-col bg-white rounded-xl border border-border p-3 shadow-sm">
              <div className="relative h-[160px] w-full rounded-lg overflow-hidden bg-surface-alt">
                <img
                  src="/mock/skincare_serum.jpg"
                  alt="Serum"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/10" />
                <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                  <Play className="h-3 w-3 fill-current" /> 00:28
                </div>
              </div>
              <div className="mt-3 px-1">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-scarlet-50 px-1.5 py-0.5 text-[9px] font-semibold text-scarlet-600 uppercase">
                    Generation
                  </span>
                  <button className="text-muted-foreground hover:text-ink">
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <circle cx="5" cy="12" r="1.5" />
                      <circle cx="12" cy="12" r="1.5" />
                      <circle cx="19" cy="12" r="1.5" />
                    </svg>
                  </button>
                </div>
                <h3 className="mt-1 text-sm font-bold text-ink">
                  Glow Serum – Launch Campaign
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Cập nhật lần cuối • Hôm qua
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Check className="h-3 w-3 text-scarlet-500" /> DNA
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex items-center gap-1">
                      <Check className="h-3 w-3 text-scarlet-500" /> Hook
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex items-center gap-1">
                      <Check className="h-3 w-3 text-scarlet-500" /> Script
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex items-center gap-1">
                      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-scarlet-500 text-[8px] text-white">
                        4
                      </span>{" "}
                      Video
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-surface-alt text-[8px]">
                      5
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                  <p className="text-[11px] text-muted-foreground">
                    Bước tiếp theo
                    <br />
                    <strong className="text-ink font-semibold">
                      Xuất bản & Test creative
                    </strong>
                  </p>
                  <button className="flex h-8 items-center gap-1.5 rounded-lg bg-scarlet-50 px-3 text-xs font-semibold text-scarlet-600 hover:bg-scarlet-100 transition-colors">
                    Tiếp tục <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Project 2 */}
            <div className="flex flex-col bg-white rounded-xl border border-border p-3 shadow-sm">
              <div className="relative h-[160px] w-full rounded-lg overflow-hidden bg-surface-alt">
                <img
                  src="/mock/skincare_lotion.jpg"
                  alt="Lotion"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/10" />
                <div className="absolute bottom-4 left-4 text-white">
                  <h4 className="text-lg font-bold">
                    DƯỠNG ẨM SÂU
                    <br />
                    CĂNG BÓNG TỨC THÌ
                  </h4>
                </div>
                <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
                  <Play className="h-3 w-3 fill-current" /> 00:21
                </div>
              </div>
              <div className="mt-3 px-1">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-plum-50 px-1.5 py-0.5 text-[9px] font-semibold text-plum-600 uppercase">
                    Optimizer
                  </span>
                  <button className="text-muted-foreground hover:text-ink">
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <circle cx="5" cy="12" r="1.5" />
                      <circle cx="12" cy="12" r="1.5" />
                      <circle cx="19" cy="12" r="1.5" />
                    </svg>
                  </button>
                </div>
                <h3 className="mt-1 text-sm font-bold text-ink">
                  Hydra Lotion – Performance Boost
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Cập nhật lần cuối • 2 ngày trước
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Check className="h-3 w-3 text-plum-500" /> Analyze
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex items-center gap-1">
                      <Check className="h-3 w-3 text-plum-500" /> Insight
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex items-center gap-1">
                      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-plum-500 text-[8px] text-white">
                        3
                      </span>{" "}
                      Intervention
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-surface-alt text-[8px]">
                      4
                    </span>
                    <span className="text-border">—</span>
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-surface-alt text-[8px]">
                      5
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                  <p className="text-[11px] text-muted-foreground">
                    Bước tiếp theo
                    <br />
                    <strong className="text-ink font-semibold">
                      Tạo variant & Test
                    </strong>
                  </p>
                  <button className="flex h-8 items-center gap-1.5 rounded-lg bg-plum-50 px-3 text-xs font-semibold text-plum-600 hover:bg-plum-100 transition-colors">
                    Tiếp tục <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bắt đầu nhanh */}
        <section className="mt-10">
          <h2 className="mb-4 text-sm font-bold text-ink">Bắt đầu nhanh</h2>
          <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              {
                id: "1",
                title: "Tạo từ product link",
                desc: "AI tạo concept & video",
                icon: WandSparkles,
                color: "text-scarlet-500",
                bg: "bg-scarlet-50",
              },
              {
                id: "2",
                title: "Phân tích creative",
                desc: "Đánh giá hiệu suất",
                icon: ScanSearch,
                color: "text-plum-500",
                bg: "bg-plum-50",
              },
              {
                id: "3",
                title: "Chẩn đoán điểm yếu",
                desc: "Tìm vấn đề & cơ hội",
                icon: ScanSearch,
                color: "text-amber-500",
                bg: "bg-amber-50",
              },
              {
                id: "4",
                title: "Tạo variant",
                desc: "Nhiều phiên bản khác nhau",
                icon: Layers3,
                color: "text-teal-500",
                bg: "bg-teal-50",
              },
              {
                id: "5",
                title: "Thử nghiệm A/B",
                desc: "So sánh & xác thực",
                icon: FlaskConical,
                color: "text-slate-500",
                bg: "bg-slate-50",
              },
            ].map((item) => (
              <button
                key={item.id}
                className="group flex min-w-[200px] shrink-0 items-center justify-between rounded-xl border border-border bg-white p-3 hover:border-scarlet-200 hover:shadow-sm transition-all text-left"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                      item.bg,
                      item.color,
                    )}
                  >
                    <item.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-ink">{item.title}</h3>
                    <p className="text-[10px] text-muted-foreground">
                      {item.desc}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity -translate-x-2 group-hover:translate-x-0" />
              </button>
            ))}
          </div>
        </section>

        {/* Inspiration nổi bật */}
        <section className="mt-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-ink">Inspiration nổi bật</h2>
            <button className="text-[11px] text-muted-foreground hover:text-ink transition-colors">
              Xem tất cả &rarr;
            </button>
          </div>

          <div className="mt-3 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {inspirationFilters.map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setActiveFilter(filter)}
                className={cn(
                  "h-8 shrink-0 rounded-lg px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500",
                  activeFilter === filter
                    ? "bg-scarlet-50 text-scarlet-600 ring-1 ring-inset ring-scarlet-200"
                    : "bg-white border border-border text-muted-foreground hover:text-ink"
                )}
                aria-pressed={activeFilter === filter}
              >
                {filter}
              </button>
            ))}
          </div>

          <div className="mt-3 columns-2 gap-3 sm:columns-3 xl:columns-4 2xl:columns-5">
            {filteredVideos.map((video) => (
              <button
                key={video.id}
                type="button"
                className="group relative mb-3 block w-full break-inside-avoid overflow-hidden rounded-xl bg-surface-alt text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500 focus-visible:ring-offset-2"
              >
                <div style={{ aspectRatio: video.aspectRatio }}>
                  <img
                    src={video.image}
                    alt={`${video.title} — ${video.product}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0 opacity-90" />
                <div className="absolute inset-x-0 bottom-0 p-3 text-white">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium text-white/80">
                    <CirclePlay className="h-3.5 w-3.5" />
                    <span>{video.duration}</span>
                    <span className="mx-0.5 text-white/40">•</span>
                    <span className="truncate">{video.categories[0]}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs font-semibold leading-4">
                    {video.title}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
