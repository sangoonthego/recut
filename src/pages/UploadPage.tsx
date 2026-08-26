import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Loader2, CheckCircle2, Link2, Image as ImageIcon, FileText, Star, Dna, ArrowRight, Check, Droplet, Box, MessageCircle } from 'lucide-react';
import { useReCutStore } from '@/store/useReCutStore';
import { demoCreativeMetadata } from '@/data/demoProject';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ProductAnalysisModal } from '@/components/projects/ProductAnalysisModal';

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

  // Set mode to generation
  useEffect(() => {
    setProjectMode('Generation');
  }, [setProjectMode]);

  const isValidUrl = url.length > 0 && url.includes('http');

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

  const handleContinue = () => {
    store.startAnalysis();
    store.completeAnalysis();
    navigate('/app/projects/demo/analyze');
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-6 md:py-8 lg:px-8 bg-[#FAF9F8] min-h-full">
      <div className="mb-8 text-center max-w-2xl mx-auto">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-scarlet-50">
          <Link2 className="h-6 w-6 text-scarlet-500" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">Bắt đầu từ sản phẩm</h1>
        <p className="mt-3 text-sm md:text-base text-muted-foreground leading-relaxed">
          Dán link sản phẩm để ReCut đọc nội dung, hình ảnh, review và lợi ích, làm nền tảng cho creative hiệu quả.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-4 w-full">
        {/* Left Panel: Link Input */}
        <div className="flex flex-col rounded-2xl border border-border bg-white p-5 shadow-sm lg:col-span-5">
          <h2 className="text-base font-bold text-ink mb-3">Dán link sản phẩm</h2>
          <div className="relative mb-2">
            <Input 
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://lumina.vn/products/vitamin-c-serum" 
              className="h-12 pr-12 text-sm rounded-xl border-border focus-visible:ring-scarlet-500"
              disabled={isModalOpen || analysisComplete}
            />
            {isValidUrl && !isModalOpen && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-teal-500">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            )}
          </div>
          <p className="text-[10px] text-muted-foreground mb-4">
            Hỗ trợ: Website • Shopify • TikTok Shop • Shopee • Lazada • WooCommerce
          </p>

          <div className="mt-auto space-y-3">
            <Button
              onClick={() => startAnalysis(selectedDemo)}
              disabled={(!isValidUrl && !url) || isModalOpen}
              className="h-11 w-full rounded-xl bg-scarlet-500 text-sm font-bold text-white hover:bg-scarlet-600 shadow-sm shadow-scarlet-500/20"
            >
              {isModalOpen ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Đang mở...
                </>
              ) : (
                <>
                  <Play className="mr-2 h-4 w-4 fill-white" />
                  Phân tích sản phẩm
                </>
              )}
            </Button>
            
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase">
                <span className="bg-white px-2 text-muted-foreground">hoặc</span>
              </div>
            </div>

            <Button
              variant="outline"
              className="h-11 w-full rounded-xl border-border text-sm font-semibold hover:bg-surface-alt"
            >
              <FileText className="mr-2 h-4 w-4" />
              Nhập brief thủ công
            </Button>
          </div>
        </div>

        {/* Right Panel: Preview */}
        <div className="flex flex-col rounded-2xl border border-border bg-white p-5 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-ink">Xem trước sản phẩm</h2>
            {analysisComplete && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-600 bg-teal-50 px-2 py-0.5 rounded-md">
                Đã sẵn sàng phân tích
              </span>
            )}
          </div>

          {!analysisComplete ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-alt/50 p-6 text-center">
              <div className="mb-4 h-10 w-10 rounded-lg bg-surface flex items-center justify-center border border-border shadow-sm">
                <ImageIcon className="h-5 w-5 text-muted-foreground/50" />
              </div>
              <p className="text-sm font-medium text-muted-foreground">Sẽ hiển thị sau khi phân tích</p>
              <p className="mt-2 text-xs text-muted-foreground max-w-[240px]">
                ReCut sẽ tự động trích xuất: tiêu đề, mô tả, hình ảnh, lợi ích, claim, thành phần, review và giá.
              </p>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row gap-5 mt-2 flex-1">
              {/* Image Column */}
              <div className="flex flex-col w-[160px] shrink-0">
                <img 
                  src={selectedDemo.image} 
                  alt={selectedDemo.name} 
                  className="w-full aspect-[4/5] rounded-xl object-cover border border-border mb-2 shadow-sm"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  <img src={selectedDemo.image} className="aspect-square rounded-lg object-cover border border-scarlet-500 shadow-sm" />
                  <img src={selectedDemo.image} className="aspect-square rounded-lg object-cover border border-border opacity-60" />
                  <img src={selectedDemo.image} className="aspect-square rounded-lg object-cover border border-border opacity-60" />
                  <div className="aspect-square rounded-lg bg-surface-alt flex items-center justify-center text-[10px] font-semibold text-ink border border-border">
                    +2
                  </div>
                </div>
              </div>
              
              {/* Content Column */}
              <div className="flex flex-col flex-1">
                <h3 className="text-lg font-bold text-ink leading-tight">{selectedDemo.name}</h3>
                <p className="mt-1 text-[11px] text-muted-foreground flex items-center gap-1.5">
                  <span>{selectedDemo.brand}</span>
                  <span className="text-border text-[8px]">●</span>
                  <span>{selectedDemo.type}</span>
                  <span className="text-border text-[8px]">●</span>
                  <span>Skincare</span>
                </p>
                <p className="mt-1.5 text-lg font-bold text-scarlet-600 mb-4">{selectedDemo.price}</p>
                
                <div className="grid grid-cols-3 gap-2.5 mb-auto">
                  <div className="flex items-center gap-2 rounded-xl border border-border p-2 bg-white shadow-sm">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50">
                      <ImageIcon className="h-4 w-4 text-teal-500" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-ink leading-none mb-0.5">4</span>
                      <span className="text-[9px] font-medium text-muted-foreground">Hình ảnh</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 rounded-xl border border-border p-2 bg-white shadow-sm">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50">
                      <Star className="h-4 w-4 text-orange-500" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-ink leading-none mb-0.5">6</span>
                      <span className="text-[9px] font-medium text-muted-foreground">Lợi ích</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 rounded-xl border border-border p-2 bg-white shadow-sm">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50">
                      <FileText className="h-4 w-4 text-amber-500" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-ink leading-none mb-0.5">3</span>
                      <span className="text-[9px] font-medium text-muted-foreground">Claim</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 rounded-xl border border-border p-2 bg-white shadow-sm">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pink-50">
                      <MessageCircle className="h-4 w-4 text-pink-500" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-ink leading-none mb-0.5">128</span>
                      <span className="text-[9px] font-medium text-muted-foreground">Review</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 rounded-xl border border-border p-2 bg-white shadow-sm">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50">
                      <Droplet className="h-4 w-4 text-blue-500" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-ink leading-none mb-0.5">7</span>
                      <span className="text-[9px] font-medium text-muted-foreground">Thành phần</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 rounded-xl border border-border p-2 bg-white shadow-sm">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100">
                      <Box className="h-4 w-4 text-gray-600" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-ink leading-none mb-0.5">2</span>
                      <span className="text-[9px] font-medium text-muted-foreground">Biến thể</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <Button
                    onClick={handleContinue}
                    className="h-11 w-full rounded-xl bg-scarlet-50 text-sm font-bold text-scarlet-600 hover:bg-scarlet-100 hover:text-scarlet-700 transition-colors"
                  >
                    Xem phân tích sản phẩm
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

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
    </div>
  );
}
