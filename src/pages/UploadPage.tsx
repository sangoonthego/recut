import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Loader2,
  CheckCircle2,
  Link2,
  Image as ImageIcon,
  FileText,
  Star,
  Dna,
  Check,
  ArrowRight,
  ScanSearch,
  ShieldCheck,
  HelpCircle
} from 'lucide-react';
import { useReCutStore } from '@/store/useReCutStore';
import { demoCreativeMetadata } from '@/data/demoProject';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ProductAnalysisModal } from '@/components/projects/ProductAnalysisModal';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

const pipelineSteps = [
  { step: '01', icon: FileText, color: 'bg-pink-50 text-pink-600', title: 'Đọc nội dung trang', desc: 'Trích xuất tiêu đề, mô tả, giá, thông tin cơ bản' },
  { step: '02', icon: ImageIcon, color: 'bg-blue-50 text-blue-600', title: 'Thu thập hình ảnh', desc: 'Lấy hình ảnh sản phẩm, gallery và key visual' },
  { step: '03', icon: FileText, color: 'bg-amber-50 text-amber-600', title: 'Phân tích nội dung', desc: 'Xác định lợi ích, claim, thành phần, công dụng' },
  { step: '04', icon: Star, color: 'bg-orange-50 text-orange-600', title: 'Đọc review', desc: 'Tổng hợp đánh giá, phân tích sentiment' },
  { step: '05', icon: Dna, color: 'bg-teal-50 text-teal-600', title: 'Tạo Product DNA', desc: 'Đề xuất USP, audience, insight và proof chính' },
];

const demoProducts = [
  { id: 'lumina', name: 'Lumina Vitamin C Serum', brand: 'Lumina', type: 'Serum', tags: ['Serum', 'Brightening'], price: '299.000đ', image: '/mock-media/generation/lumina-serum.jpg' },
  { id: 'nuvia', name: 'Nuvia Ceramide Barrier Cream', brand: 'Nuvia', type: 'Cream', tags: ['Cream', 'Hydrating'], price: '349.000đ', image: '/mock-media/generation/nuvia-cream.jpg' },
  { id: 'solara', name: 'Solara Daily UV Shield SPF50+', brand: 'Solara', type: 'Sunscreen', tags: ['Sunscreen', 'SPF50+'], price: '259.000đ', image: '/mock-media/generation/solara-sunscreen.jpg' },
  { id: 'herba', name: 'Herba Tea Tree Toner', brand: 'Herba', type: 'Toner', tags: ['Toner', 'Purifying'], price: '199.000đ', image: '/mock-media/generation/herba-toner.jpg' },
];

export function UploadPage() {
  const navigate = useNavigate();
  const store = useReCutStore();
  const setProjectMode = useReCutStore(state => state.setProjectMode);

  const [url, setUrl] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [analysisComplete, setAnalysisComplete] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState(demoProducts[0]);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  // Set mode to generation
  useEffect(() => {
    setProjectMode('Generation');
  }, [setProjectMode]);

  const startAnalysis = (product = selectedDemo) => {
    setSelectedDemo(product);
    if (!url) {
      setUrl(`https://example.com/products/${product.id}`);
    }
    setIsModalOpen(true);
  };

  const handleAnalysisComplete = () => {
    setIsModalOpen(false);
    setAnalysisComplete(true);

    store.setProject({
      id: `demo-${selectedDemo.id}`,
      name: selectedDemo.name,
      brand: selectedDemo.brand,
      market: 'Việt Nam',
      category: `Skincare · ${selectedDemo.type}`,
      status: 'Đang phân tích',
      createdAt: new Date().toISOString().split('T')[0],
    });
    store.setCreativeMetadata(demoCreativeMetadata);

    store.startAnalysis();
    store.completeAnalysis();
    navigate('/app/projects/demo/analyze');
  };

  return (
    <div className="w-full bg-canvas min-h-full">
      <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-6 md:py-8 lg:px-8">
        <section className="w-full rounded-[28px] border border-border bg-surface px-4 py-7 shadow-[0_12px_36px_rgba(24,20,20,0.055)] sm:px-8 sm:py-9 lg:px-12 lg:py-10">
          <div className="mx-auto mb-7 max-w-2xl text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-scarlet-50">
              <Link2 className="h-6 w-6 text-scarlet-500" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">Bắt đầu từ sản phẩm</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground md:text-base">
              Dán link sản phẩm để ReCut đọc nội dung, hình ảnh, review và lợi ích, làm nền tảng cho creative hiệu quả.
            </p>
          </div>

      {/* Product Link Bar (Light theme with Brand Scarlet color) */}
      <div className="mx-auto w-full max-w-3xl">
        {/* Outer Light Container Card */}
        <div className="relative rounded-[22px] border border-border bg-surface-elevated p-3 shadow-sm transition-all hover:shadow-md sm:p-4">
          {/* Inner Input Pill - Link Input & Analyze Button in the same row */}
          <div className="relative flex items-center gap-2.5 rounded-2xl border border-border/80 bg-surface-alt/60 px-3.5 py-2 transition-all hover:bg-surface-alt/90 focus-within:border-scarlet-400 focus-within:bg-surface focus-within:ring-4 focus-within:ring-scarlet-500/10 sm:gap-3 sm:px-4 sm:py-2.5">
            {/* Link icon */}
            <Link2 className="h-5 w-5 text-muted-foreground shrink-0" />

            {/* Input field */}
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  startAnalysis(selectedDemo);
                }
              }}
              placeholder="https://www.amazon.com/dp/..."
              disabled={isModalOpen}
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-ink placeholder:text-muted-foreground/60 outline-none border-0 focus:outline-none focus:ring-0 font-normal leading-normal"
            />

            {/* Analyze Button (circular scarlet button on the exact same row) */}
            <button
              type="button"
              onClick={() => startAnalysis(selectedDemo)}
              disabled={isModalOpen}
              title="Phân tích sản phẩm"
              className={cn(
                "relative flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full shrink-0 transition-all duration-200",
                "bg-scarlet-500 hover:bg-scarlet-600 text-white shadow-md shadow-scarlet-500/25",
                "hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              )}
            >
              {isModalOpen ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ScanSearch className="h-5 w-5 text-white stroke-[2.2]" />
              )}
            </button>
          </div>

          {/* Bottom Info Row */}
          <div className="flex items-center justify-between pt-3 px-1 sm:px-2 text-xs">
            {/* Left: Supported Platforms */}
            <div className="flex items-center gap-2 text-muted-foreground font-normal">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="text-[11.5px] sm:text-xs">
                Hỗ trợ các nền tảng Amazon, TikTok Shop, Shopee, App Store
              </span>
            </div>

            {/* Right: How it works? */}
            <button
              type="button"
              onClick={() => setShowHowItWorks(true)}
              className="flex items-center gap-1.5 text-[11.5px] sm:text-xs text-muted-foreground hover:text-scarlet-600 transition-colors cursor-pointer group"
            >
              <HelpCircle className="h-3.5 w-3.5 text-muted-foreground group-hover:text-scarlet-600 transition-colors" />
              <span className="underline-offset-4 group-hover:underline">Cách hoạt động?</span>
            </button>
          </div>
        </div>

        {/* Alternative: Quick action to manual brief */}
        <div className="mt-3 flex items-center justify-center gap-4 text-xs text-muted-foreground">
          <button
            type="button"
            onClick={() => {
              if (!url) {
                setUrl('https://lumina.vn/products/vitamin-c-serum');
              }
            }}
            className="inline-flex items-center gap-1.5 font-medium hover:text-ink transition-colors cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Hoặc nhập brief thủ công</span>
          </button>
        </div>
      </div>
        </section>

      {/* Intelligence Pipeline */}
      <div className="w-full mt-8">
        <h3 className="text-base font-bold text-ink mb-6">Từ product link đến Product DNA</h3>
        <div className="flex flex-col md:flex-row items-stretch rounded-2xl border border-border bg-white shadow-sm overflow-hidden">
          {pipelineSteps.map((step, i) => {
            const isCompleted = analysisComplete;
            const isActive = isModalOpen;

            return (
              <div key={i} className="flex flex-col flex-1 relative p-5 group">
                {/* Number watermark */}
                <div className="absolute top-4 left-5 text-[40px] font-black text-surface-alt/60 select-none tracking-tighter z-0 pointer-events-none">
                  {step.step}
                </div>

                <div className="relative z-10 flex flex-col h-full">
                  <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl mb-4 shadow-sm", step.color)}>
                    <step.icon className="h-5 w-5" />
                  </div>
                  <h4 className="text-sm font-bold text-ink">{step.title}</h4>
                  <p className="mt-1.5 text-[11px] text-muted-foreground leading-relaxed flex-1">
                    {step.desc}
                  </p>
                  <div className="mt-5 h-6 flex items-center">
                    {isCompleted ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-teal-600 bg-teal-50 px-2.5 py-1 rounded-full w-fit">
                        <Check className="h-3 w-3" /> Hoàn tất
                      </div>
                    ) : isActive ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-scarlet-500 bg-scarlet-50 px-2.5 py-1 rounded-full w-fit">
                        <Loader2 className="h-3 w-3 animate-spin" /> Đang xử lý
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground/50 px-2.5 py-1 w-fit">
                        Chờ xử lý
                      </div>
                    )}
                  </div>
                </div>

                {/* Connecting line */}
                {i < pipelineSteps.length - 1 && (
                  <div className="hidden md:block absolute top-1/2 right-0 translate-x-1/2 w-6 h-[1px] bg-border/60 z-20 pointer-events-none">
                    {isCompleted && (
                      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-scarlet-500 text-white p-0.5 shadow-sm">
                        <Check className="h-2.5 w-2.5" />
                      </div>
                    )}
                  </div>
                )}

                {/* Vertical separator for all but the last item (faint) */}
                {i < pipelineSteps.length - 1 && (
                  <div className="hidden md:block absolute top-4 bottom-4 right-0 w-px bg-border/30 z-0 pointer-events-none" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Demo Products Carousel */}
      <div className="w-full mt-12 mb-12">
        <div className="mb-6">
          <h3 className="text-base font-bold text-ink">Thử nhanh với sản phẩm demo</h3>
          <p className="mt-1 text-sm text-muted-foreground">Chọn một sản phẩm demo để trải nghiệm khả năng ReCut Generation.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {demoProducts.map((product) => {
            const isSelected = selectedDemo.id === product.id && (isModalOpen || analysisComplete);
            return (
              <button
                key={product.id}
                onClick={() => !isModalOpen && startAnalysis(product)}
                disabled={isModalOpen}
                className={cn(
                  "flex flex-row items-center rounded-2xl border bg-white p-2 shadow-sm transition-all relative group text-left",
                  isSelected ? "border-scarlet-500 ring-1 ring-scarlet-500" : "border-border hover:border-border/80 hover:shadow-md"
                )}
              >
                {isSelected && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-scarlet-500 text-white text-[10px] font-bold px-3 py-1 rounded-full z-10 flex items-center gap-1 shadow-sm whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Được chọn
                  </div>
                )}

                <div className="w-1/2 aspect-square md:aspect-auto md:h-36 rounded-xl overflow-hidden bg-surface-alt shrink-0">
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>

                <div className="flex flex-col flex-1 p-3 pl-4 justify-between h-full">
                  <div>
                    <h4 className="text-xs font-bold text-ink leading-tight line-clamp-2 mb-2" title={product.name}>
                      {product.name}
                    </h4>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {product.tags.map(tag => (
                        <span key={tag} className="bg-surface px-1.5 py-0.5 rounded text-[10px] font-medium text-muted-foreground border border-border">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-auto">
                    <p className="text-[13px] font-bold text-teal-600 mb-2">{product.price}</p>
                    <div className="flex items-center text-[10px] font-bold text-scarlet-600">
                      Dùng sản phẩm này
                      <ArrowRight className="ml-1 h-3 w-3" />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Analysis Modal */}
      <ProductAnalysisModal
        isOpen={isModalOpen}
        onOpenChange={setIsModalOpen}
        product={selectedDemo}
        onComplete={handleAnalysisComplete}
      />

      {/* How it works modal */}
      <Dialog open={showHowItWorks} onOpenChange={setShowHowItWorks}>
        <DialogContent className="sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-ink">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-scarlet-50 text-scarlet-600">
                <ScanSearch className="h-4 w-4" />
              </div>
              <span>Cách ReCut phân tích sản phẩm</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1">
              Chỉ với một link sản phẩm, ReCut tự động trích xuất dữ liệu để chuẩn bị cho quy trình sáng tạo:
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 py-3 text-xs">
            <div className="flex items-start gap-3 p-3 rounded-xl bg-surface-alt/70 border border-border/50">
              <div className="h-6 w-6 rounded-full bg-pink-100 text-pink-700 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                01
              </div>
              <div>
                <p className="font-semibold text-ink">Đọc nội dung & key visuals</p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  Trích xuất tiêu đề, mô tả, bảng thành phần, hình ảnh chất lượng cao và USP sản phẩm.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-surface-alt/70 border border-border/50">
              <div className="h-6 w-6 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                02
              </div>
              <div>
                <p className="font-semibold text-ink">Phân tích review & cảm nhận người dùng</p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  Lọc ra lý do khách hàng mua, điểm thích nhất và các rào cản do dự phổ biến.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-surface-alt/70 border border-border/50">
              <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                03
              </div>
              <div>
                <p className="font-semibold text-ink">Xây dựng Product DNA</p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  Định hình chân dung khách hàng, hook đề xuất và góc kịch bản chuẩn cho video ngắn.
                </p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => setShowHowItWorks(false)}
              className="w-full bg-scarlet-500 hover:bg-scarlet-600 text-white text-xs font-semibold h-9 rounded-xl"
            >
              Đã hiểu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}
