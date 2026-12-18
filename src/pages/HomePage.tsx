import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CirclePlay,
  FlaskConical,
  Layers3,
  Play,
  ScanSearch,
  WandSparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { FadeContent, RECUT_FADE_PRESETS } from "@/shared/ui";
import {
  inspirationFilters,
  inspirationVideos,
  type InspirationFilter,
} from "@/data/homeInspiration";

export function HomePage() {
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState<InspirationFilter>("Tất cả");

  const filteredVideos = useMemo(() => {
    if (activeFilter === "Tất cả") return inspirationVideos;
    return inspirationVideos.filter((video) =>
      video.categories.includes(activeFilter)
    );
  }, [activeFilter]);

  return (
    <div className="flex flex-col w-full h-full bg-transparent">
      <main className="relative mx-auto w-full max-w-[1140px] px-6 pb-20 pt-6 lg:px-10">
        <FadeContent {...RECUT_FADE_PRESETS.homeWorkspace} data-fade-zone="home-workspace">
        {/* Top Decorative Eyebrow (Left) & Cursive Script (Right) matching Image 2 */}
        <div className="pointer-events-none relative mb-2 flex items-start justify-between">
          <div className="hidden sm:block text-left select-none pt-1">
            <div className="text-[9px] font-bold tracking-[0.25em] text-muted-foreground/80 uppercase leading-tight font-mono">
              BEAUTY<br />IDEAS<br />THAT CONVERT
            </div>
            <div className="w-5 h-[1.5px] bg-primary/30 mt-1.5" />
          </div>

          {/* Main Title Center */}
          <section className="mx-auto flex flex-col items-center text-center">
            <h1 className="text-[30px] sm:text-[34px] font-bold tracking-tight text-foreground font-heading">
              Bạn muốn bắt đầu từ đâu?
            </h1>
            <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground font-medium">
              <WandSparkles className="h-4 w-4 text-primary" />
              ReCut giúp bạn tạo, tối ưu và xác thực creative hiệu quả hơn.
            </p>
          </section>

          <div className="hidden md:block text-right select-none pr-2">
            <div className="font-serif italic text-muted-foreground/50 transform -rotate-12 inline-block">
              <span className="block text-xl leading-tight font-serif">Good</span>
              <span className="block text-xl leading-tight font-serif -mt-1">Creative</span>
              <span className="block text-lg leading-tight font-serif -mt-1">Brings</span>
              <span className="block text-xl leading-tight font-serif -mt-1">Good Beauty</span>
            </div>
          </div>
        </div>

        {/* Hero Cards matching Image 2 */}
        <section className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6">
          {/* Generation Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-border bg-card p-4 transition-all hover:border-border-strong hover:bg-surface-raised">
            <div className="flex h-full flex-col sm:flex-row gap-4 items-center">
              <div className="w-full sm:w-[170px] h-[160px] shrink-0 rounded-xl overflow-hidden bg-surface-raised relative">
                <img
                  src="/mock/skincare_gen.jpg"
                  alt="Generation"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex flex-col flex-1 justify-between h-full py-1">
                <div>
                  <div className="flex items-center justify-end gap-2 text-[9px] font-semibold text-muted-foreground/80 tracking-widest uppercase mb-1.5">
                    <span>TỪ Ý TƯỞNG ĐẾN HIỆN THỰC</span>
                    <span className="w-5 h-[1px] bg-border" />
                  </div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-bold text-foreground font-heading">
                      Generation
                    </h3>
                    <span className="rounded-full bg-surface-raised px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border border-border">
                      Tạo mới
                    </span>
                  </div>
                  <p className="mt-2 text-xs sm:text-[13px] leading-relaxed text-muted-foreground">
                    Tạo creative mới từ product link với AI. Tạo concept, script,
                    storyboard và video ready-to-test.
                  </p>
                </div>
                <div className="mt-4">
                  <button
                    onClick={() => navigate("/app/projects/demo/upload")}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary hover:bg-primary-hover active:bg-primary-active px-4 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer"
                  >
                    Bắt đầu Generation
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Design Generation Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-border bg-card p-4 transition-all hover:border-border-strong hover:bg-surface-raised">
            <div className="flex h-full flex-col sm:flex-row gap-4 items-center">
              <div className="w-full sm:w-[170px] h-[160px] shrink-0 rounded-xl overflow-hidden bg-surface-raised relative">
                <img
                  src="/theme/botanical-editorial.jpg"
                  alt="Thiết kế quảng cáo — Xem trước phong cách Cảm hứng thiên nhiên"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex flex-col flex-1 justify-between h-full py-1">
                <div>
                  <div className="flex items-center justify-end gap-2 text-[9px] font-semibold text-muted-foreground/80 tracking-widest uppercase mb-1.5">
                    <span>MỘT SẢN PHẨM · MỘT PHONG CÁCH · TRỌN BỘ CHIẾN DỊCH</span>
                    <span className="w-5 h-[1px] bg-border" />
                  </div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-bold text-foreground font-heading">
                      Thiết kế quảng cáo
                    </h3>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-raised px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border border-border">
                      Bản Demo
                    </span>
                  </div>
                  <p className="mt-2 text-xs sm:text-[13px] leading-relaxed text-muted-foreground">
                    Tạo bộ ảnh sản phẩm nghệ thuật đồng bộ theo phong cách sáng tạo cùng nội dung bài đăng riêng biệt từ hình ảnh sản phẩm của bạn.
                  </p>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => navigate("/app/design-generation")}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary hover:bg-primary-hover active:bg-primary-active px-4 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer"
                  >
                    Mở Thiết kế quảng cáo
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Optimizer Card */}
          {/* <div className="group relative overflow-hidden rounded-2xl border border-border bg-card p-4 transition-all hover:border-border-strong hover:bg-surface-raised">
            <div className="flex h-full flex-col sm:flex-row gap-4 items-center">
              <div className="w-full sm:w-[170px] h-[160px] shrink-0 rounded-xl overflow-hidden bg-surface-raised relative">
                <img
                  src="/mock/skincare_opt.jpg"
                  alt="Optimizer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex flex-col flex-1 justify-between h-full py-1">
                <div>
                  <div className="flex items-center justify-end gap-2 text-[9px] font-semibold text-muted-foreground/80 tracking-widest uppercase mb-1.5">
                    <span>TỐI ƯU HÔM NAY HIỆU QUẢ HƠN NGÀY MAI</span>
                    <span className="w-5 h-[1px] bg-border" />
                  </div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-bold text-foreground font-heading">
                      Optimizer
                    </h3>
                    <span className="rounded-full bg-surface-raised px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border border-border">
                      Tối ưu
                    </span>
                  </div>
                  <p className="mt-2 text-xs sm:text-[13px] leading-relaxed text-muted-foreground">
                    Phân tích hiệu suất, tìm điểm cải thiện và tạo variant thông
                    minh dựa trên dữ liệu thực tế.
                  </p>
                </div>
                <div className="mt-4">
                  <button
                    onClick={() => navigate("/app/projects")}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary hover:bg-primary-hover active:bg-primary-active px-4 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer"
                  >
                    Bắt đầu Optimizer
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div> */}
        </section>
        {/* Input Launcher */}
        {/* <section className="mt-6 flex flex-col rounded-2xl border border-border bg-card p-3 shadow-xs">
          <div className="flex items-center gap-2.5 px-3 py-1.5">
            <LinkIcon className="h-4 w-4 text-muted-foreground/80 shrink-0" />
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Dán product link hoặc upload creative để bắt đầu..."
              className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/60"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-2 pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button className="flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-foreground bg-surface-raised hover:bg-surface-hover border border-border transition-colors">
                <LinkIcon className="h-3.5 w-3.5 text-muted-foreground" /> Dán link
              </button>
              <button className="flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-foreground bg-surface-raised hover:bg-surface-hover border border-border transition-colors">
                <Upload className="h-3.5 w-3.5 text-muted-foreground" /> Upload file
              </button>
              <button className="flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-foreground bg-surface-raised hover:bg-surface-hover border border-border transition-colors">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current text-[#EA4335]">
                  <path d="M14.5 4H2.74L.26 8.3c-.35.59-.35 1.3 0 1.89l11.75 20.3c.35.6 1.01.97 1.7.97h11.77c.69 0 1.35-.37 1.7-.97L11.08 4h3.42zm2.08 19.3H4.82l-2.08-3.6 11.76-20.3 2.08 3.6-11.76 20.3zm5.1-8.84l-2.08-3.6-5.87 10.15 2.07 3.6h11.76l-5.88-10.15z" />
                </svg>
                Google Drive
              </button>
              <button className="flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-foreground bg-surface-raised hover:bg-surface-hover border border-border transition-colors">
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5 fill-current text-[#0061FF]"
                >
                  <path d="M12 0l-5.65 4.67L12 9.34l5.65-4.67zM.7 9.34L6.35 14 12 9.34 6.35 4.67zM23.3 9.34L17.65 4.67 12 9.34l5.65 4.66zM12 24l5.65-4.67L12 14.66l-5.65 4.67z" />
                </svg>
                Dropbox
              </button>
            </div>
            <button
              disabled={!inputValue.trim()}
              className="flex h-8 items-center gap-2 rounded-lg bg-primary hover:bg-primary-hover px-4 text-xs font-bold text-white shadow-xs disabled:opacity-40 disabled:hover:bg-primary transition-colors cursor-pointer"
            >
              Bắt đầu <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section> */}

        {/* Tiếp tục công việc matching Image 2 */}
        <section className="mt-8">
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-base font-bold text-foreground font-heading">Tiếp tục công việc</h2>
            <button
              onClick={() => navigate("/app/projects")}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 cursor-pointer"
            >
              Xem tất cả dự án &rarr;
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Project 1: Glow Serum */}
            <div
              onClick={() => navigate("/app/projects/demo/upload")}
              className="group flex flex-col bg-card rounded-2xl border border-border p-3 shadow-2xs hover:border-border-strong hover:bg-surface-raised transition-all cursor-pointer"
            >
              <div className="relative h-[160px] w-full rounded-xl overflow-hidden bg-surface-raised">
                <img
                  src="/mock/skincare_serum.jpg"
                  alt="Serum"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-102"
                />
                <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 rounded bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                  <Play className="h-3 w-3 fill-current" /> 00:28
                </div>
              </div>
              <div className="mt-3 px-1">
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-surface-raised px-2 py-0.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border border-border">
                    GENERATION
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                    className="text-muted-foreground hover:text-foreground p-1"
                  >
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
                <h3 className="mt-1.5 text-sm font-bold text-foreground">
                  Glow Serum – Launch Campaign
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Cập nhật 2 giờ trước
                </p>
              </div>
            </div>

            {/* Project 2: Hydra Lotion */}
            <div
              onClick={() => navigate("/app/projects")}
              className="group flex flex-col bg-card rounded-2xl border border-border p-3 shadow-2xs hover:border-border-strong hover:bg-surface-raised transition-all cursor-pointer"
            >
              <div className="relative h-[160px] w-full rounded-xl overflow-hidden bg-surface-raised">
                <img
                  src="/mock/skincare_lotion.jpg"
                  alt="Lotion"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-102"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 text-white">
                  <h4 className="text-xs font-bold leading-tight drop-shadow-sm">
                    DƯỠNG ẨM SÂU<br />CĂNG BÓNG TỨC THÌ
                  </h4>
                </div>
                <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                  <Play className="h-3 w-3 fill-current" /> 00:21
                </div>
              </div>
              <div className="mt-3 px-1">
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-surface-raised px-2 py-0.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border border-border">
                    OPTIMIZER
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                    className="text-muted-foreground hover:text-foreground p-1"
                  >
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
                <h3 className="mt-1.5 text-sm font-bold text-foreground">
                  Hydra Lotion – Performance Boost
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Cập nhật 5 giờ trước
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bắt đầu nhanh */}
        <section className="mt-10">
          <h2 className="mb-4 text-sm font-bold text-foreground">Bắt đầu nhanh</h2>
          <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              {
                id: "1",
                title: "Tạo từ product link",
                desc: "AI tạo concept & video",
                icon: WandSparkles,
              },
              {
                id: "2",
                title: "Phân tích creative",
                desc: "Đánh giá hiệu suất",
                icon: ScanSearch,
              },
              {
                id: "3",
                title: "Chẩn đoán điểm yếu",
                desc: "Tìm vấn đề & cơ hội",
                icon: ScanSearch,
              },
              {
                id: "4",
                title: "Tạo variant",
                desc: "Nhiều phiên bản khác nhau",
                icon: Layers3,
              },
              {
                id: "5",
                title: "Thử nghiệm A/B",
                desc: "So sánh & xác thực",
                icon: FlaskConical,
              },
            ].map((item) => (
              <button
                key={item.id}
                className="group flex min-w-[200px] shrink-0 items-center justify-between rounded-xl border border-border bg-card p-3 hover:border-border-strong hover:bg-surface-raised transition-all text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-foreground border border-border group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground transition-all">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-foreground">{item.title}</h3>
                    <p className="text-[10px] text-muted-foreground">
                      {item.desc}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary opacity-0 group-hover:opacity-100 transition-all -translate-x-2 group-hover:translate-x-0" />
              </button>
            ))}
          </div>
        </section>

        {/* Inspiration nổi bật */}
        <section className="mt-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-foreground">Inspiration nổi bật</h2>
            <button className="text-[11px] text-muted-foreground hover:text-foreground transition-colors">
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
                  "h-8 shrink-0 rounded-lg px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                  activeFilter === filter
                    ? "bg-primary border border-primary text-primary-foreground font-semibold shadow-xs"
                    : "bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-surface-interactive"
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
                className="group relative mb-3 block w-full break-inside-avoid overflow-hidden rounded-xl bg-surface-alt text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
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
        </FadeContent>
      </main>
    </div>
  );
}
