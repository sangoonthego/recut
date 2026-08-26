import { useState } from 'react';
import { Sparkles, Play, Clock, Tag, Heart, Shield, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ShowcaseItem {
  id: string;
  title: string;
  category: string;
  hookType: string;
  duration: string;
  thumbnailSrc: string;
  quote: string;
  proofBadge: string;
}

const showcaseItems: ShowcaseItem[] = [
  {
    id: 'serum-vit-c',
    title: 'Lumina Vitamin C Serum',
    category: 'Serum dưỡng sáng',
    hookType: 'Outcome Hook',
    duration: '15s',
    thumbnailSrc: '/mock-media/projects/lumina-serum-creator.jpg',
    quote: '“Da sáng đều màu rõ rệt sau 7 ngày kiên trì thoa sáng tối.”',
    proofBadge: 'Vitamin C 15% + Niacinamide',
  },
  {
    id: 'nuvia-cream',
    title: 'Nuvia Barrier Cream',
    category: 'Kem dưỡng ẩm',
    hookType: 'Proof Preview Hook',
    duration: '15s',
    thumbnailSrc: '/mock-media/projects/nuvia-cream-creator.jpg',
    quote: '“Màng ẩm căng mướt suốt 60H mà hoàn toàn không bết dính.”',
    proofBadge: 'Ceramide NP 3% + 128 Reviews',
  },
  {
    id: 'solara-sunscreen',
    title: 'Solara Mineral Sunscreen',
    category: 'Kem chống nắng',
    hookType: 'Problem-first Hook',
    duration: '20s',
    thumbnailSrc: '/mock-media/projects/solara-sunscreen-creator.jpg',
    quote: '“Chống nắng không vệt trắng, kiềm dầu 8 tiếng cho da nhạy cảm.”',
    proofBadge: 'SPF 50+ PA++++ Kiểm nghiệm',
  },
  {
    id: 'herba-toner',
    title: 'Herba Calming Toner',
    category: 'Toner cân bằng',
    hookType: 'Question Hook',
    duration: '12s',
    thumbnailSrc: '/mock-media/generation/herba-toner.jpg',
    quote: '“Lỗ chân lông to và da đổ dầu liên tục dù đã làm sạch kỹ?”',
    proofBadge: 'BHA 0.5% + Rau má hữu cơ',
  },
  {
    id: 'clay-mask',
    title: 'Clay Detox Routine',
    category: 'Mặt nạ đất sét',
    hookType: 'Texture Demo Hook',
    duration: '15s',
    thumbnailSrc: '/images/inspiration/clay-mask-routine.jpg',
    quote: '“Chất đất sét mịn như bơ, hút sạch bã nhờn sau 10 phút.”',
    proofBadge: 'Kaolin Clay + Tràm trà',
  },
  {
    id: 'botanical-set',
    title: 'Botanical Barrier Set',
    category: 'Bộ phục hồi chuyên sâu',
    hookType: 'Routine Hook',
    duration: '18s',
    thumbnailSrc: '/images/inspiration/botanical-set.jpg',
    quote: '“Routine tối giản 3 bước lấy lại nền da khỏe khoắn.”',
    proofBadge: 'Chứng nhận da liễu',
  },
];

export function BeautyShowcaseSection() {
  const [activeItem, setActiveItem] = useState<string | null>(null);

  return (
    <section id="beauty-library" className="py-16 md:py-24 border-y border-border/70 bg-surface-alt/30 scroll-mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200/80 px-3 py-0.5 text-xs font-bold text-scarlet-600">
              <Sparkles className="h-3.5 w-3.5 text-scarlet-500" />
              <span>Built for Beauty & Skincare</span>
            </div>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-ink">
              Dành riêng cho ngành <span className="text-scarlet-500">Beauty & Skincare</span>
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground font-medium">
              Không áp dụng template đại trà. ReCut hiểu đặc thù cấu trúc hook, texture, bằng chứng thành phần và CTA của sản phẩm làm đẹp.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground shrink-0">
            <span className="h-2 w-2 rounded-full bg-scarlet-500" />
            <span>Format chuẩn 9:16 · 10–20s TikTok / Reels</span>
          </div>
        </div>

        {/* 9:16 Media Showcase Grid / Carousel */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4 overflow-x-auto pb-2">
          {showcaseItems.map((item) => {
            const isHovered = activeItem === item.id;

            return (
              <div
                key={item.id}
                onMouseEnter={() => setActiveItem(item.id)}
                onMouseLeave={() => setActiveItem(null)}
                className="group relative flex flex-col rounded-2xl border border-border/80 bg-surface overflow-hidden shadow-xs hover:shadow-lg transition-all duration-300 cursor-pointer"
              >
                {/* 9:16 Media Thumbnail Container */}
                <div className="relative aspect-[9/16] w-full overflow-hidden bg-ink">
                  <img
                    src={item.thumbnailSrc}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />

                  {/* Dark gradient overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/40 group-hover:from-black/90 transition-colors" />

                  {/* Top Badges */}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between">
                    <span className="rounded-md bg-white/90 backdrop-blur-xs px-2 py-0.5 text-[10px] font-bold text-ink shadow-xs">
                      {item.category}
                    </span>
                    <span className="flex items-center gap-1 rounded-md bg-black/60 backdrop-blur-xs px-1.5 py-0.5 text-[9px] font-bold text-white">
                      <Clock className="h-2.5 w-2.5" />
                      {item.duration}
                    </span>
                  </div>

                  {/* Center Play Button on Hover */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-scarlet-500 text-white shadow-xl shadow-scarlet-500/30 transform scale-90 group-hover:scale-100 transition-transform">
                      <Play className="h-5 w-5 fill-current ml-0.5" />
                    </div>
                  </div>

                  {/* Bottom Video Meta inside Media */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1 text-white">
                    <div className="flex items-center gap-1 text-[10px] font-bold text-purple-300">
                      <Tag className="h-3 w-3" />
                      <span>{item.hookType}</span>
                    </div>

                    <h4 className="text-xs font-bold leading-tight drop-shadow-xs line-clamp-1">
                      {item.title}
                    </h4>

                    <p className="text-[10px] text-white/80 line-clamp-2 leading-tight italic">
                      {item.quote}
                    </p>
                  </div>
                </div>

                {/* Bottom Card Footer */}
                <div className="p-2.5 bg-surface border-t border-border/60">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-teal-700 truncate">
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-teal-600" />
                    <span className="truncate">{item.proofBadge}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

      </div>
    </section>
  );
}
