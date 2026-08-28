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
  ArrowUp,
  ArrowRight
} from 'lucide-react';
import { useReCutStore } from '@/store/useReCutStore';
import { demoCreativeMetadata } from '@/data/demoProject';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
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

      {/* ChatGPT-Style Product Link Input Box */}
      <div className="mx-auto max-w-3xl w-full mb-10">
        <div className="relative rounded-3xl border border-border bg-white p-3 sm:p-4 shadow-sm hover:shadow-md focus-within:border-scarlet-400 focus-within:ring-4 focus-within:ring-scarlet-500/10 transition-all">
          {/* Main Input Textarea */}
          <textarea
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (isValidUrl || url) {
                  startAnalysis(selectedDemo);
                }
              }
            }}
            placeholder="Dán link sản phẩm (Shopee, TikTok Shop, Lazada, Website)..."
            rows={2}
            className="w-full resize-none border-0 bg-transparent px-2 py-1.5 text-sm sm:text-base text-ink placeholder:text-muted-foreground/60 focus:outline-none focus:ring-0 leading-relaxed"
            disabled={isModalOpen}
          />

          {/* Bottom Bar: Action tools on the left, Send/Analyze button on the right */}
          <div className="flex items-center justify-between pt-2 px-1 mt-1 border-t border-border/40">
            {/* Left side: Quick actions & Link status */}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (!url) {
                    setUrl('https://lumina.vn/products/vitamin-c-serum');
                  }
                }}
                className="h-8 gap-1.5 rounded-full px-3 text-xs font-medium text-muted-foreground hover:text-ink hover:bg-surface-alt"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Nhập brief thủ công</span>
              </Button>

              {isValidUrl && (
                <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-teal-600 bg-teal-50 px-2.5 py-1 rounded-full">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Link hợp lệ</span>
                </span>
              )}
            </div>

            {/* Right side: Circular action button with relevant icon */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => startAnalysis(selectedDemo)}
                disabled={(!isValidUrl && !url) || isModalOpen}
                title="Phân tích sản phẩm"
                className={cn(
                  'flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full transition-all shrink-0',
                  (isValidUrl || url) && !isModalOpen
                    ? 'bg-scarlet-500 text-white hover:bg-scarlet-600 shadow-md shadow-scarlet-500/20 active:scale-95 cursor-pointer'
                    : 'bg-surface-alt text-muted-foreground/40 cursor-not-allowed'
                )}
              >
                {isModalOpen ? (
                  <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4 sm:h-5 sm:w-5 stroke-[2.5]" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Supported Platforms */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] sm:text-xs text-muted-foreground mt-3">
          <span>Hỗ trợ:</span>
          <span className="rounded-md bg-surface-alt border border-border/60 px-2 py-0.5 font-medium text-ink/80">Website</span>
          <span>•</span>
          <span className="rounded-md bg-surface-alt border border-border/60 px-2 py-0.5 font-medium text-ink/80">Shopify</span>
          <span>•</span>
          <span className="rounded-md bg-surface-alt border border-border/60 px-2 py-0.5 font-medium text-ink/80">TikTok Shop</span>
          <span>•</span>
          <span className="rounded-md bg-surface-alt border border-border/60 px-2 py-0.5 font-medium text-ink/80">Shopee</span>
          <span>•</span>
          <span className="rounded-md bg-surface-alt border border-border/60 px-2 py-0.5 font-medium text-ink/80">Lazada</span>
          <span>•</span>
          <span className="rounded-md bg-surface-alt border border-border/60 px-2 py-0.5 font-medium text-ink/80">WooCommerce</span>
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
