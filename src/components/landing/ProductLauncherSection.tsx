import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Target, ArrowRight, Link as LinkIcon, Upload, Check, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useReCutStore } from '@/store/useReCutStore';

export function ProductLauncherSection() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);
  const [activeTab, setActiveTab] = useState<'generation' | 'optimizer'>('generation');
  const [productUrl, setProductUrl] = useState('https://nuviacosmetics.vn/products/ceramide-barrier-cream-50ml');

  const handleStartGeneration = () => {
    loadDemo();
    navigate('/app/projects/demo/upload');
  };

  const handleStartOptimizer = () => {
    loadDemo();
    navigate('/app/projects/demo/decompose');
  };

  return (
    <section className="py-16 md:py-24 border-t border-border/70 bg-surface-alt/20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200/80 px-3.5 py-1 text-xs font-bold text-scarlet-600">
            <Sparkles className="h-3.5 w-3.5 text-scarlet-500" />
            <span>Thử nghiệm trực tiếp</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            <span className="text-scarlet-500">Bắt đầu</span> từ đâu?
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground font-medium">
            Chọn điểm xuất phát phù hợp với tài nguyên hiện có của bạn.
          </p>
        </div>

        {/* Launcher Box Frame */}
        <div className="max-w-3xl mx-auto rounded-3xl border border-border bg-surface p-6 sm:p-8 shadow-sm">

          {/* Top Selector Tabs */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-surface-alt rounded-2xl border border-border/80 mb-6">
            <button
              type="button"
              onClick={() => setActiveTab('generation')}
              className={cn(
                'flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all',
                activeTab === 'generation'
                  ? 'bg-white text-scarlet-600 shadow-sm border border-scarlet-100 ring-1 ring-scarlet-500/20'
                  : 'text-muted-foreground hover:text-ink'
              )}
            >
              <Sparkles className="h-3.5 w-3.5 text-scarlet-500" />
              <span>Tạo từ link sản phẩm (Generation)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('optimizer')}
              className={cn(
                'flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all',
                activeTab === 'optimizer'
                  ? 'bg-white text-scarlet-600 shadow-sm border border-scarlet-100 ring-1 ring-scarlet-500/20'
                  : 'text-muted-foreground hover:text-ink'
              )}
            >
              <Target className="h-3.5 w-3.5 text-scarlet-500" />
              <span>Tối ưu creative hiện có (Optimizer)</span>
            </button>
          </div>

          {/* Tab Content */}
          {activeTab === 'generation' ? (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div>
                <label className="text-xs font-bold text-ink block mb-1.5">
                  Dán link sản phẩm (Shopee, TikTok Shop, Website...)
                </label>
                <div className="relative flex items-center">
                  <LinkIcon className="absolute left-3.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    className="h-11 pl-10 pr-4 rounded-xl text-xs font-medium"
                    placeholder="https://yourstore.vn/product/..."
                  />
                </div>
              </div>

              {/* Quick Template Chips */}
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <span className="text-[11px] text-muted-foreground font-semibold">Mẫu thử sẵn:</span>
                <button
                  type="button"
                  onClick={() => setProductUrl('https://nuviacosmetics.vn/products/ceramide-barrier-cream-50ml')}
                  className="rounded-lg bg-surface-alt hover:bg-surface border border-border px-2.5 py-1 text-[11px] font-medium text-ink"
                >
                  Nuvia Cream
                </button>
                <button
                  type="button"
                  onClick={() => setProductUrl('https://luminaskincare.vn/products/vitamin-c-brightening-serum')}
                  className="rounded-lg bg-surface-alt hover:bg-surface border border-border px-2.5 py-1 text-[11px] font-medium text-ink"
                >
                  Lumina Serum
                </button>
                <button
                  type="button"
                  onClick={() => setProductUrl('https://solarasun.vn/products/mineral-sunscreen-spf50')}
                  className="rounded-lg bg-surface-alt hover:bg-surface border border-border px-2.5 py-1 text-[11px] font-medium text-ink"
                >
                  Solara Sunscreen
                </button>
              </div>

              <div className="pt-3">
                <Button
                  onClick={handleStartGeneration}
                  className="w-full h-11 rounded-xl bg-scarlet-500 hover:bg-scarlet-600 text-white font-bold text-xs gap-2 shadow-sm"
                >
                  <span>Bắt đầu tạo kịch bản & biến thể</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="rounded-2xl border-2 border-dashed border-border bg-surface-alt/40 p-6 text-center space-y-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-border text-ink mx-auto shadow-xs">
                  <Upload className="h-5 w-5" />
                </div>
                <h4 className="text-xs font-bold text-ink">Tải lên video quảng cáo hiện có (9:16)</h4>
                <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
                  Kèm file số liệu hiệu suất (CTR, Retention) hoặc sử dụng bộ dữ liệu mẫu chuẩn của ReCut.
                </p>
              </div>

              <div className="pt-2">
                <Button
                  onClick={handleStartOptimizer}
                  className="w-full h-11 rounded-xl bg-scarlet-500 hover:bg-scarlet-600 text-white font-bold text-xs gap-2 shadow-sm"
                >
                  <span>Phân tích & chẩn đoán vùng yếu</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

        </div>

      </div>
    </section>
  );
}
