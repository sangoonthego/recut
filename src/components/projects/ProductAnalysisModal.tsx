import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { 
  Sparkles, 
  Clock, 
  CheckCircle2, 
  Heart,
  ExternalLink,
  ChevronDown,
  X
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';

interface DemoProduct {
  id: string;
  name: string;
  brand: string;
  type: string;
  tags: string[];
  price: string;
  image: string;
}

interface ProductAnalysisModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  product: DemoProduct | null;
  onComplete: () => void;
}

const TOTAL_STEPS = 8;

export function ProductAnalysisModal({ isOpen, onOpenChange, product, onComplete }: ProductAnalysisModalProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [timeMs, setTimeMs] = useState(0);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setCurrentStep(0);
      setTimeMs(0);
    }
  }, [isOpen]);

  // Main timer and step progression loop
  useEffect(() => {
    if (!isOpen) return;

    // Advance time by 100ms
    const timerInterval = setInterval(() => {
      setTimeMs(prev => prev + 100);
    }, 100);

    // Total duration ~4.8s => 4800ms / 8 steps ≈ 600ms per step
    const stepInterval = setInterval(() => {
      setCurrentStep(prev => {
        if (prev >= TOTAL_STEPS - 1) {
          clearInterval(stepInterval);
          clearInterval(timerInterval);
          
          // We no longer auto-complete. Wait for user to click "Tiếp tục"
          return TOTAL_STEPS;
        }
        return prev + 1;
      });
    }, 600);

    return () => {
      clearInterval(timerInterval);
      clearInterval(stepInterval);
    };
  }, [isOpen, onComplete]);

  const handleSkipAnimation = () => {
    setCurrentStep(TOTAL_STEPS);
    setTimeMs(TOTAL_STEPS * 600);
  };

  if (!product) return null;

  // Active step percentage calculation
  const activeTime = timeMs - (currentStep * 600);
  const stepPct = currentStep >= TOTAL_STEPS ? 100 : Math.max(0, Math.min(Math.floor((activeTime / 600) * 100), 99));
  
  // Overall progress bar
  const overallProgress = Math.min(((currentStep + (stepPct / 100)) / TOTAL_STEPS) * 100, 100);

  const stepsData = [
    {
      title: 'Đọc trang sản phẩm',
      desc: 'Tiêu đề, mô tả, giá, thương hiệu',
      chips: currentStep > 0 ? [product.name, product.price] : [],
    },
    {
      title: 'Thu thập thumbnail & gallery',
      desc: 'Hình ảnh hero và gallery sản phẩm',
      chips: currentStep > 1 ? ['4 ảnh'] : [],
    },
    {
      title: 'Trích xuất metadata',
      desc: 'Danh mục, brand, loại sản phẩm',
      chips: currentStep > 2 ? ['Skincare', product.type, ...product.tags, product.brand].slice(0, 4) : [],
    },
    {
      title: 'Phân tích lợi ích & claim',
      desc: 'Đang tìm selling points và claims nổi bật...',
      chips: currentStep > 3 ? ['Brightening', 'Hydration', 'Barrier Repair'] : currentStep === 3 ? ['Brightening', 'Hydration', 'Barrier Repair', 'Đang tìm...'] : [],
    },
    {
      title: 'Phân tích thành phần',
      desc: 'Đang quét bảng thành phần chính',
      chips: currentStep >= 4 ? ['Vitamin C'] : [],
    },
    {
      title: 'Đọc review & sentiment',
      desc: 'Đang tổng hợp review và cảm xúc khách hàng',
      chips: currentStep >= 5 ? ['128 review'] : [],
    },
    {
      title: 'Tạo Product DNA sơ bộ',
      desc: 'Xác định USP, audience, proof, tone',
      chips: [],
    },
    {
      title: 'Chuẩn bị chuyển sang bước Phân tích',
      desc: 'Sắp hoàn tất...',
      chips: [],
    },
  ];

  const currentPhaseLabel = currentStep < TOTAL_STEPS ? `Đang xử lý: ${stepsData[currentStep].title}` : 'Hoàn tất';

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      // Prevent closing by clicking outside during analysis
      if (open === false && currentStep < TOTAL_STEPS) {
        return; 
      }
      onOpenChange(open);
    }}>
      <DialogContent 
        className="max-w-[1080px] p-0 gap-0 bg-white sm:rounded-[24px] border border-border shadow-2xl outline-none flex flex-col overflow-hidden max-h-[90vh] h-[86vh] [&>button.absolute]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <VisuallyHidden>
          <DialogTitle>Đang phân tích sản phẩm</DialogTitle>
        </VisuallyHidden>
        
        {/* Header - More compact */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-purple-50 flex items-center justify-center shrink-0 border border-purple-100">
              <Sparkles className="h-5 w-5 text-purple-500" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-ink leading-tight">Đang phân tích sản phẩm...</h2>
              <p className="text-[12px] text-muted-foreground mt-0.5">
                ReCut đang đọc nội dung trang, thu thập hình ảnh, trích xuất metadata, phân tích review và xây Product DNA sơ bộ.
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-3 shrink-0">
            {currentStep < TOTAL_STEPS && (
              <Button variant="outline" size="sm" onClick={handleSkipAnimation} className="text-xs h-8 rounded-full border-border">
                Bỏ qua animation
              </Button>
            )}
            <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-sm font-bold text-ink shadow-sm">
              <Clock className="h-4 w-4 text-muted-foreground" /> 
              {(timeMs / 1000).toFixed(1)}s
            </div>
            <button onClick={() => onOpenChange(false)} className="h-8 w-8 rounded-full hover:bg-surface flex items-center justify-center text-muted-foreground ml-2">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body - 2 Columns */}
        <div className="flex flex-1 overflow-hidden">
          
          {/* Left Column (42%) */}
          <div className="w-[42%] border-r border-border bg-white flex flex-col p-6 overflow-y-auto scrollbar-thin">
            <div className="w-full bg-surface-alt rounded-2xl relative overflow-hidden group aspect-square md:aspect-[4/3] shrink-0">
              <img src={product.image} alt={product.name} className="w-full h-full object-cover absolute inset-0" />
              <button className="absolute top-3 right-3 h-8 w-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center text-white hover:bg-black/60 transition-colors shadow-sm">
                <Heart className="h-4 w-4" />
              </button>
            </div>
            
            <div className="grid grid-cols-5 gap-2 mt-3 mb-5 h-[60px] shrink-0">
              <div className="rounded-xl overflow-hidden bg-surface border-2 border-border p-0.5 opacity-60">
                <img src={product.image} className="w-full h-full object-cover rounded-lg" />
              </div>
              <div className="rounded-xl overflow-hidden bg-surface border-2 border-border p-0.5 opacity-60">
                <img src={product.image} className="w-full h-full object-cover rounded-lg" />
              </div>
              <div className="rounded-xl overflow-hidden bg-surface border-2 border-border p-0.5 opacity-60">
                <img src={product.image} className="w-full h-full object-cover rounded-lg" />
              </div>
              <div className="rounded-xl overflow-hidden bg-surface border-2 border-border p-0.5 opacity-60">
                <img src={product.image} className="w-full h-full object-cover rounded-lg" />
              </div>
              <div className="rounded-xl overflow-hidden bg-surface border border-border flex items-center justify-center text-[11px] font-bold text-ink bg-white">
                +1
              </div>
            </div>
            
            <div className="flex-1">
              <h3 className="text-xl font-bold text-ink leading-tight">{product.name}</h3>
              <a href="#" className="flex items-center gap-1 text-[12px] text-muted-foreground hover:text-ink transition-colors mt-1.5 mb-4">
                {product.brand.toLowerCase()}.vn <ExternalLink className="h-3 w-3" />
              </a>
              
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-green-50 text-green-700 px-2.5 py-1 rounded-md text-[11px] font-bold">Skincare</span>
                <span className="rounded-md bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground">{product.type}</span>
                {product.tags.length > 0 && <span className="bg-purple-50 text-purple-700 px-2.5 py-1 rounded-md text-[11px] font-bold">{product.tags[0]}</span>}
                <span className="rounded-md bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">{product.price}</span>
              </div>
            </div>
            
            <div className="mt-6 bg-teal-50 border border-teal-100 rounded-xl p-4 flex gap-3">
              <div className="mt-0.5">
                <div className="h-5 w-5 bg-teal-500 rounded-full flex items-center justify-center text-white">
                  <CheckCircle2 className="h-3 w-3" />
                </div>
              </div>
              <div>
                <h4 className="text-[13px] font-bold text-teal-800">Đã nhận diện link sản phẩm</h4>
                <p className="text-[11px] text-teal-600/80 mt-0.5">Bắt đầu phân tích và trích xuất dữ liệu...</p>
              </div>
            </div>
          </div>

          {/* Right Column (58%) */}
          <div className="w-[58%] bg-white flex flex-col overflow-hidden relative">
            {/* Right Header Summary */}
            <div className="px-6 py-5 shrink-0 bg-white z-10 border-b border-transparent">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <h3 className="text-[15px] font-bold text-ink">Tiến trình phân tích</h3>
                  <span className="text-[12px] font-bold text-teal-600 bg-teal-50 px-2.5 py-1 rounded-full">
                    {Math.min(currentStep, TOTAL_STEPS)} / {TOTAL_STEPS} bước hoàn tất
                  </span>
                </div>
                <div className="text-[12px] font-medium text-scarlet-500 bg-scarlet-50 px-3 py-1 rounded-full">
                  {currentPhaseLabel}
                </div>
              </div>
              
              <div className="h-1.5 w-full bg-surface-alt rounded-full overflow-hidden">
                <div 
                  className="h-full bg-teal-500 transition-all duration-300 ease-out rounded-full"
                  style={{ width: `${overallProgress}%` }}
                />
              </div>
            </div>

            {/* Steps List */}
            <div className="flex-1 overflow-y-auto scrollbar-thin px-6 pb-6 pt-2">
              <div className="flex flex-col gap-2">
                {stepsData.map((step, idx) => {
                  const isCompleted = currentStep > idx;
                  const isActive = currentStep === idx;
                  
                  return (
                    <div 
                      key={idx} 
                      className={cn(
                        "flex items-start gap-3 p-3 rounded-xl transition-all duration-300 border",
                        isCompleted ? "border-transparent bg-white" : 
                        isActive ? "border-scarlet-100 bg-scarlet-50/30" : 
                        "border-transparent bg-white opacity-60 grayscale-[0.5]"
                      )}
                    >
                      <div className="shrink-0 mt-0.5">
                        {isCompleted ? (
                          <div className="h-5 w-5 bg-teal-500 rounded-full flex items-center justify-center text-white">
                            <CheckCircle2 className="h-3 w-3" />
                          </div>
                        ) : isActive ? (
                          <div className="h-5 w-5 border-[2px] border-scarlet-200 border-t-scarlet-500 rounded-full animate-spin" />
                        ) : (
                          <div className="h-5 w-5 border border-border rounded-full flex items-center justify-center text-muted-foreground">
                            <Clock className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <h4 className={cn(
                              "text-[13px] font-bold",
                              isCompleted ? "text-ink" : isActive ? "text-ink" : "text-ink/70"
                            )}>
                              {step.title}
                            </h4>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {step.desc}
                            </p>
                          </div>
                          
                          <div className="flex items-center gap-2 shrink-0">
                            {isCompleted ? (
                              <span className="text-[12px] font-bold text-teal-600">100%</span>
                            ) : isActive ? (
                              <span className="text-[12px] font-bold text-scarlet-500">{stepPct}%</span>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">Chờ</span>
                            )}
                            <ChevronDown className="h-3 w-3 text-border" />
                          </div>
                        </div>
                        
                        {step.chips.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2.5">
                            {step.chips.map((chip, cIdx) => {
                              // Style chips based on their content to match the design roughly
                              let chipClass = "border-border text-muted-foreground bg-white";
                              if (isActive && chip.includes("Đang tìm")) {
                                chipClass = "border-scarlet-200 bg-scarlet-50 text-scarlet-600";
                              } else if (isActive) {
                                chipClass = "border-scarlet-200 text-scarlet-600 bg-white";
                              } else if (chip === "Skincare" || chip === "Cream" || chip === "Serum" || chip === "Nuvia") {
                                chipClass = "border-blue-100 bg-blue-50/50 text-blue-600";
                              } else if (chip === "4 ảnh") {
                                chipClass = "border-border bg-white text-ink";
                              } else if (chip === "Vitamin C" || chip === "128 review") {
                                chipClass = "border-blue-100 bg-blue-50/50 text-blue-700";
                              } else {
                                chipClass = "border-border bg-surface text-ink";
                              }
                              
                              return (
                                <span key={cIdx} className={cn("text-[10px] font-medium px-2 py-0.5 rounded border", chipClass)}>
                                  {chip}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              
              {/* Findings Block - stays at the bottom of scroll area */}
              <div className={cn(
                "mt-6 border border-border rounded-xl p-4 bg-green-50/30 transition-all duration-700",
                currentStep >= 3 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"
              )}>
                <div className="flex items-center gap-2 mb-3">
                  <Sparkles className="h-4 w-4 text-teal-600" />
                  <h4 className="text-[13px] font-bold text-ink">Phát hiện bước đầu</h4>
                </div>
                <div className="grid grid-cols-4 gap-4">
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Category</p>
                    <p className="text-[12px] font-bold text-ink">{product.type}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Key ingredient</p>
                    <p className="text-[12px] font-bold text-ink">{currentStep >= 4 ? 'Vitamin C' : '...'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Review tone</p>
                    <p className="text-[12px] font-bold text-ink">{currentStep >= 5 ? 'Tích cực 84%' : '...'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">USP</p>
                    <p className="text-[12px] font-bold text-ink">{currentStep >= 6 ? 'Glow + Hydration' : '...'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Strip */}
        <div className="px-6 py-3 bg-purple-50/50 border-t border-purple-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <Sparkles className="h-4 w-4 text-purple-500" />
            <div>
              <p className="text-[12px] font-bold text-purple-700">ReCut đang xây Product DNA cho bạn...</p>
              <p className="text-[11px] text-purple-600/70">Dữ liệu mô phỏng • Kết quả có thể thay đổi.</p>
            </div>
          </div>
          {currentStep >= TOTAL_STEPS && (
            <Button size="sm" onClick={onComplete} className="bg-scarlet-500 hover:bg-scarlet-600 text-white text-xs h-8">
              Tiếp tục <span className="ml-1">→</span>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
