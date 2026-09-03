import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Edit2,
  Plus,
  X,
  ThumbsUp,
  MessageSquare,
  Sparkles,
  ChevronRight,
  Heart,
  Star,
  Shield,
  Smile,
  Image as ImageIcon,
  Megaphone,
  FlaskConical,
  Boxes,
  Globe,
  Target,
  Smartphone,
  Clock,
  ArrowLeft,
  ArrowRight,
  Check,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { demoNuviaProductAnalysis, type ExtractedProductInfo } from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';

export function AnalyzePage() {
  const navigate = useNavigate();
  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);

  // Set mode to generation & step 2
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(2);
  }, [setProjectMode, setCurrentStep]);

  // Main state holding extracted product analysis data
  const [data, setData] = useState<ExtractedProductInfo>(demoNuviaProductAnalysis);
  const [activeHeroAssetId, setActiveHeroAssetId] = useState<string>(data.assets[0].id);

  // Edit Modals
  const [isEditInfoOpen, setIsEditInfoOpen] = useState(false);
  const [isEditSettingsOpen, setIsEditSettingsOpen] = useState(false);
  const [isAddAssetOpen, setIsAddAssetOpen] = useState(false);
  const [addChipType, setAddChipType] = useState<'benefit' | 'claim' | 'ingredient' | null>(null);
  const [newChipValue, setNewChipValue] = useState('');

  // Form states for modals
  const [editForm, setEditForm] = useState({
    name: data.name,
    brand: data.brand,
    category: data.category,
    price: data.price,
    description: data.description,
  });

  const [settingsForm, setSettingsForm] = useState({ ...data.preDnaSettings });

  // Currently active hero asset
  const activeHeroAsset = data.assets.find((a) => a.id === activeHeroAssetId) || data.assets[0];

  // Handlers for chip removal
  const handleRemoveBenefit = (index: number) => {
    setData((prev) => ({
      ...prev,
      benefits: prev.benefits.filter((_, i) => i !== index),
      signals: { ...prev.signals, benefits: Math.max(0, prev.benefits.length - 1) },
    }));
    toast.success('Đã xóa lợi ích');
  };

  const handleRemoveClaim = (index: number) => {
    setData((prev) => ({
      ...prev,
      claims: prev.claims.filter((_, i) => i !== index),
      signals: { ...prev.signals, claims: Math.max(0, prev.claims.length - 1) },
    }));
    toast.success('Đã xóa claim');
  };

  const handleRemoveIngredient = (index: number) => {
    setData((prev) => ({
      ...prev,
      ingredients: prev.ingredients.filter((_, i) => i !== index),
      signals: { ...prev.signals, ingredients: Math.max(0, prev.ingredients.length - 1) },
    }));
    toast.success('Đã xóa thành phần');
  };

  // Handler for adding new chip
  const handleAddChip = () => {
    if (!newChipValue.trim() || !addChipType) return;
    const val = newChipValue.trim();

    if (addChipType === 'benefit') {
      setData((prev) => ({
        ...prev,
        benefits: [...prev.benefits, val],
        signals: { ...prev.signals, benefits: prev.benefits.length + 1 },
      }));
    } else if (addChipType === 'claim') {
      setData((prev) => ({
        ...prev,
        claims: [...prev.claims, val],
        signals: { ...prev.signals, claims: prev.claims.length + 1 },
      }));
    } else if (addChipType === 'ingredient') {
      setData((prev) => ({
        ...prev,
        ingredients: [...prev.ingredients, val],
        signals: { ...prev.signals, ingredients: prev.ingredients.length + 1 },
      }));
    }

    toast.success('Đã thêm mục mới');
    setNewChipValue('');
    setAddChipType(null);
  };

  // Toggle asset selection
  const handleToggleAssetSelect = (id: string) => {
    setData((prev) => ({
      ...prev,
      assets: prev.assets.map((a) => (a.id === id ? { ...a, selected: !a.selected } : a)),
    }));
  };

  // Save Info Modal
  const handleSaveInfo = () => {
    setData((prev) => ({
      ...prev,
      name: editForm.name,
      brand: editForm.brand,
      category: editForm.category,
      price: editForm.price,
      description: editForm.description,
    }));
    setIsEditInfoOpen(false);
    toast.success('Đã cập nhật thông tin sản phẩm');
  };

  // Save Settings Modal
  const handleSaveSettings = () => {
    setData((prev) => ({
      ...prev,
      preDnaSettings: { ...settingsForm },
    }));
    setIsEditSettingsOpen(false);
    toast.success('Đã cập nhật thiết lập');
  };

  // Navigate to Step 3: Creative Settings
  const handleContinue = () => {
    toast.success('Chuyển sang bước 3: Thiết lập creative');
    navigate('/app/projects/demo/creative-settings');
  };

  return (
    <div className="min-h-screen bg-canvas pb-16">
      {/* Top Main Container */}
      <div className="mx-auto max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-8">
        {/* Stage Eyebrow & Title Area */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-6">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Bước 2 / 7 · Generation
            </span>
            <h1 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">
              Phân tích sản phẩm
            </h1>
            <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
              Kiểm tra và tinh chỉnh dữ liệu ReCut đã trích xuất từ trang sản phẩm trước khi tạo Product DNA.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <div className="flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50/80 px-3.5 py-1.5 text-xs font-bold text-teal-700 shadow-sm">
              <CheckCircle2 className="h-4 w-4 text-teal-600" />
              Đã phân tích xong
            </div>
          </div>
        </div>

        {/* 2-Column Main Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          
          {/* ======================================================== */}
          {/* LEFT COLUMN (lg:col-span-7)                             */}
          {/* ======================================================== */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            
            {/* 1. THÔNG TIN SẢN PHẨM CARD */}
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between pb-4">
                <h2 className="text-base font-bold text-ink">Thông tin sản phẩm</h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditForm({
                      name: data.name,
                      brand: data.brand,
                      category: data.category,
                      price: data.price,
                      description: data.description,
                    });
                    setIsEditInfoOpen(true);
                  }}
                  className="h-8 gap-1.5 rounded-lg border-border text-xs font-medium text-ink hover:bg-surface-alt"
                >
                  <Edit2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Chỉnh sửa
                </Button>
              </div>

              {/* Table Rows Grid */}
              <div className="divide-y divide-border rounded-xl border border-border/80 bg-surface text-sm">
                
                {/* Row 1: Tên sản phẩm & Thương hiệu */}
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">Tên sản phẩm</span>
                    <div className="flex flex-1 items-center justify-between gap-2 overflow-hidden pl-2">
                      <span className="font-semibold text-ink truncate">{data.name}</span>
                      <button 
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-muted-foreground/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa tên sản phẩm"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">Thương hiệu</span>
                    <div className="flex flex-1 items-center justify-between gap-2 pl-2">
                      <span className="font-semibold text-ink">{data.brand}</span>
                      <button 
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-muted-foreground/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa thương hiệu"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 2: Danh mục & Giá */}
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">Danh mục</span>
                    <div className="flex flex-1 items-center justify-between gap-2 pl-2">
                      <span className="inline-flex items-center rounded-md bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-700 border border-teal-100">
                        {data.category}
                      </span>
                      <button 
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-muted-foreground/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa danh mục"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">Giá</span>
                    <div className="flex flex-1 items-center justify-between gap-2 pl-2">
                      <span className="font-bold text-ink">{data.price}</span>
                      <button 
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-muted-foreground/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa giá"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 3: Mô tả ngắn */}
                <div className="flex flex-col md:flex-row md:items-start p-3.5 gap-2 md:gap-0">
                  <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground pt-0.5">Mô tả ngắn</span>
                  <div className="flex flex-1 items-start justify-between gap-3 pl-0 md:pl-2">
                    <p className="text-xs leading-relaxed text-ink/90 font-normal">{data.description}</p>
                    <button 
                      onClick={() => setIsEditInfoOpen(true)}
                      className="text-muted-foreground/60 hover:text-ink shrink-0 p-1 mt-0.5"
                      aria-label="Chỉnh sửa mô tả"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Row 4: Lợi ích phát hiện */}
                <div className="flex flex-col md:flex-row md:items-center p-3.5 gap-2 md:gap-0">
                  <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">Lợi ích phát hiện</span>
                  <div className="flex flex-1 flex-wrap items-center gap-1.5 pl-0 md:pl-2">
                    {data.benefits.map((benefit, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700 border border-teal-100"
                      >
                        {benefit}
                        <button
                          type="button"
                          onClick={() => handleRemoveBenefit(i)}
                          className="text-teal-500 hover:text-teal-800 ml-0.5"
                          aria-label={`Xóa ${benefit}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddChipType('benefit')}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-surface-alt hover:text-ink"
                    >
                      <Plus className="h-3 w-3" />
                      Thêm
                    </button>
                  </div>
                </div>

                {/* Row 5: Claim phát hiện */}
                <div className="flex flex-col md:flex-row md:items-center p-3.5 gap-2 md:gap-0">
                  <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">Claim phát hiện</span>
                  <div className="flex flex-1 flex-wrap items-center gap-1.5 pl-0 md:pl-2">
                    {data.claims.map((claim, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2.5 py-1 text-xs font-medium text-purple-700 border border-purple-100"
                      >
                        {claim}
                        <button
                          type="button"
                          onClick={() => handleRemoveClaim(i)}
                          className="text-purple-400 hover:text-purple-700 ml-0.5"
                          aria-label={`Xóa ${claim}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddChipType('claim')}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-surface-alt hover:text-ink"
                    >
                      <Plus className="h-3 w-3" />
                      Thêm
                    </button>
                  </div>
                </div>

                {/* Row 6: Thành phần chính */}
                <div className="flex flex-col md:flex-row md:items-center p-3.5 gap-2 md:gap-0">
                  <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">Thành phần chính</span>
                  <div className="flex flex-1 flex-wrap items-center gap-1.5 pl-0 md:pl-2">
                    {data.ingredients.map((ing, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-100"
                      >
                        {ing}
                        <button
                          type="button"
                          onClick={() => handleRemoveIngredient(i)}
                          className="text-blue-400 hover:text-blue-700 ml-0.5"
                          aria-label={`Xóa ${ing}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddChipType('ingredient')}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-surface-alt hover:text-ink"
                    >
                      <Plus className="h-3 w-3" />
                      Thêm
                    </button>
                  </div>
                </div>
              </div>

              {/* Sub-section: Review khách hàng */}
              <div className="mt-5 rounded-xl border border-border/80 bg-surface p-4">
                <div className="text-xs font-semibold text-ink mb-3">Review khách hàng</div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {/* Left Stats Badges */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="flex flex-col items-center justify-center rounded-xl bg-purple-50/70 border border-purple-100 p-2.5 w-20 text-center">
                      <MessageSquare className="h-4 w-4 text-purple-600 mb-0.5" />
                      <span className="text-base font-bold text-ink leading-tight">{data.reviews.total}</span>
                      <span className="text-[10px] text-muted-foreground font-medium">review</span>
                    </div>
                    <div className="flex flex-col items-center justify-center rounded-xl bg-teal-50/70 border border-teal-100 p-2.5 w-20 text-center">
                      <ThumbsUp className="h-4 w-4 text-teal-600 mb-0.5" />
                      <span className="text-base font-bold text-teal-700 leading-tight">{data.reviews.positivePercent}%</span>
                      <span className="text-[10px] text-teal-600/80 font-medium">tích cực</span>
                    </div>
                  </div>

                  {/* Middle Quotes */}
                  <div className="flex-1 space-y-1 text-xs text-muted-foreground border-l border-border/60 pl-4">
                    {data.reviews.quotes.map((quote, idx) => (
                      <p key={idx} className="line-clamp-1 italic text-ink/80">
                        {quote}
                      </p>
                    ))}
                  </div>

                  {/* Right Arrow */}
                  <div className="hidden sm:flex text-muted-foreground/40 hover:text-ink cursor-pointer p-1">
                    <ChevronRight className="h-4 w-4" />
                  </div>
                </div>
              </div>

              {/* Sub-section: AI phát hiện chính (Tag Strip) */}
              <div className="mt-3 flex items-center justify-between rounded-xl border border-purple-100 bg-purple-50/30 px-4 py-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-purple-700 mr-2 shrink-0">
                    <Sparkles className="h-3.5 w-3.5 text-purple-500" />
                    AI phát hiện chính
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-md border border-purple-200/80 bg-white px-2.5 py-1 text-xs font-medium text-purple-700">
                    <Heart className="h-3 w-3 text-purple-500" />
                    Cream
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-purple-200/80 bg-white px-2.5 py-1 text-xs font-medium text-purple-700">
                    <Star className="h-3 w-3 text-purple-500" />
                    Hydrating
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-purple-200/80 bg-white px-2.5 py-1 text-xs font-medium text-purple-700">
                    <Shield className="h-3 w-3 text-purple-500" />
                    Barrier repair
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-purple-200/80 bg-white px-2.5 py-1 text-xs font-medium text-purple-700">
                    <Smile className="h-3 w-3 text-purple-500" />
                    Sensitive skin
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 text-purple-400 shrink-0 hidden sm:block" />
              </div>
            </div>

            {/* 2. CHỌN TÀI SẢN SẼ DÙNG CARD */}
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <div className="mb-4">
                <h2 className="text-base font-bold text-ink">Chọn tài sản sẽ dùng</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Chọn ảnh và tài sản ReCut sẽ ưu tiên sử dụng để tạo nội dung.
                </p>
              </div>

              {/* Grid of assets */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                {data.assets.map((asset) => {
                  const isHero = asset.id === activeHeroAssetId;
                  return (
                    <div
                      key={asset.id}
                      onClick={() => setActiveHeroAssetId(asset.id)}
                      className={cn(
                        'group relative aspect-square cursor-pointer rounded-xl overflow-hidden border bg-surface-alt transition-all duration-200',
                        asset.selected
                          ? 'border-2 border-scarlet-500 shadow-sm'
                          : 'border-border hover:border-border/80 opacity-70 hover:opacity-100',
                        isHero && 'ring-2 ring-scarlet-500 ring-offset-1'
                      )}
                    >
                      <img
                        src={asset.src}
                        alt={asset.title}
                        className="h-full w-full object-cover"
                      />

                      {/* Top right Selection Checkbox */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleAssetSelect(asset.id);
                        }}
                        className={cn(
                          'absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full transition-colors shadow-sm',
                          asset.selected
                            ? 'bg-scarlet-500 text-white'
                            : 'bg-white/80 border border-border text-transparent hover:border-scarlet-500'
                        )}
                        aria-label={asset.selected ? 'Bỏ chọn ảnh' : 'Chọn ảnh'}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </button>
                    </div>
                  );
                })}

                {/* + Thêm tài sản */}
                <button
                  type="button"
                  onClick={() => setIsAddAssetOpen(true)}
                  className="flex aspect-square flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface hover:bg-surface-alt/70 transition-colors p-2 text-center text-muted-foreground hover:text-ink"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full border border-border mb-1">
                    <Plus className="h-4 w-4" />
                  </div>
                  <span className="text-[11px] font-medium leading-tight">Thêm tài sản</span>
                </button>
              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN (lg:col-span-5)                            */}
          {/* ======================================================== */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            
            {/* 1. TÀI SẢN SẢN PHẨM CARD */}
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between pb-3">
                <h2 className="text-base font-bold text-ink">Tài sản sản phẩm</h2>
                <span className="text-xs text-muted-foreground">
                  {data.assets.filter((a) => a.selected).length} ảnh được trích xuất
                </span>
              </div>

              {/* Large Hero Preview */}
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-surface-alt border border-border shadow-inner">
                <img
                  src={activeHeroAsset.src}
                  alt={activeHeroAsset.title}
                  className="h-full w-full object-cover transition-all duration-300"
                />
              </div>

              {/* 4 Thumbnails Row */}
              <div className="grid grid-cols-4 gap-2.5 mt-3">
                {data.assets.slice(0, 4).map((thumb) => {
                  const isSelected = thumb.id === activeHeroAssetId;
                  return (
                    <button
                      key={thumb.id}
                      type="button"
                      onClick={() => setActiveHeroAssetId(thumb.id)}
                      className={cn(
                        'relative aspect-[4/3] rounded-lg overflow-hidden border transition-all',
                        isSelected
                          ? 'border-2 border-scarlet-500 ring-1 ring-scarlet-500 shadow-sm'
                          : 'border-border opacity-70 hover:opacity-100'
                      )}
                    >
                      <img
                        src={thumb.src}
                        alt={thumb.title}
                        className="h-full w-full object-cover"
                      />
                      {isSelected && (
                        <div className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-scarlet-500 text-white">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. TÍN HIỆU ĐÃ TRÍCH XUẤT CARD */}
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <h2 className="text-base font-bold text-ink mb-4">Tín hiệu đã trích xuất</h2>
              
              <div className="grid grid-cols-3 gap-3">
                {/* 1. Ảnh */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-600 shrink-0">
                    <ImageIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.images}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">ảnh</div>
                  </div>
                </div>

                {/* 2. Lợi ích */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600 shrink-0">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.benefits}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">lợi ích</div>
                  </div>
                </div>

                {/* 3. Claim */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-600 shrink-0">
                    <Megaphone className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.claims}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">claim</div>
                  </div>
                </div>

                {/* 4. Review */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.reviews}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">review</div>
                  </div>
                </div>

                {/* 5. Thành phần */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 shrink-0">
                    <FlaskConical className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.ingredients}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">thành phần</div>
                  </div>
                </div>

                {/* 6. Biến thể */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600 shrink-0">
                    <Boxes className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.variants}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">biến thể</div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. THIẾT LẬP TRƯỚC PRODUCT DNA CARD */}
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between pb-3">
                <h2 className="text-base font-bold text-ink">Thiết lập trước Product DNA</h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSettingsForm({ ...data.preDnaSettings });
                    setIsEditSettingsOpen(true);
                  }}
                  className="h-8 gap-1.5 rounded-lg border-border text-xs font-medium text-ink hover:bg-surface-alt"
                >
                  <Edit2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Chỉnh sửa
                </Button>
              </div>

              {/* 5 Config Pills Row */}
              <div className="flex items-center gap-2 flex-wrap pt-1">
                {/* 1. Thị trường */}
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs shadow-sm">
                  <Globe className="h-3.5 w-3.5 text-blue-500" />
                  <span className="text-muted-foreground">Thị trường:</span>
                  <span className="font-semibold text-ink">{data.preDnaSettings.market}</span>
                </div>

                {/* 2. Ngôn ngữ */}
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs shadow-sm">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-teal-100 text-[9px] font-bold text-teal-800">
                    VN
                  </span>
                  <span className="text-muted-foreground">Ngôn ngữ:</span>
                  <span className="font-semibold text-ink">{data.preDnaSettings.language}</span>
                </div>

                {/* 3. Mục tiêu */}
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs shadow-sm">
                  <Target className="h-3.5 w-3.5 text-scarlet-500" />
                  <span className="text-muted-foreground">Mục tiêu:</span>
                  <span className="font-semibold text-ink">{data.preDnaSettings.objective}</span>
                </div>

                {/* 4. Định dạng */}
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs shadow-sm">
                  <Smartphone className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-muted-foreground">Định dạng:</span>
                  <span className="font-semibold text-ink">{data.preDnaSettings.format}</span>
                </div>

                {/* 5. Thời lượng */}
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs shadow-sm">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-muted-foreground">Thời lượng:</span>
                  <span className="font-semibold text-ink">{data.preDnaSettings.duration}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* BOTTOM ACTIONS (In-flow directly on the page canvas)    */}
        {/* ======================================================== */}
        <div className="mt-8 flex items-center justify-between">
          {/* Back button */}
          <Button
            variant="outline"
            onClick={() => navigate('/app/projects/demo/upload')}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-ink shadow-sm hover:bg-surface-alt"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </Button>

          {/* Center Autosave status */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
            <CheckCircle2 className="h-4 w-4 text-teal-600" />
            Đã lưu 2 phút trước
          </div>

          {/* Scarlet Primary CTA */}
          <Button
            onClick={handleContinue}
            className="h-10 gap-2 rounded-xl bg-scarlet-500 px-6 text-xs font-bold text-white shadow-md shadow-scarlet-500/20 hover:bg-scarlet-600"
          >
            Tiếp tục đến Thiết lập
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: CHỈNH SỬA THÔNG TIN SẢN PHẨM                   */}
      {/* ======================================================== */}
      <Dialog open={isEditInfoOpen} onOpenChange={setIsEditInfoOpen}>
        <DialogContent className="sm:max-w-lg bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-ink">Chỉnh sửa thông tin sản phẩm</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 text-sm">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Tên sản phẩm</label>
              <Input
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="mt-1 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Thương hiệu</label>
                <Input
                  value={editForm.brand}
                  onChange={(e) => setEditForm({ ...editForm, brand: e.target.value })}
                  className="mt-1 rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Danh mục</label>
                <Input
                  value={editForm.category}
                  onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                  className="mt-1 rounded-xl"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Giá bán</label>
              <Input
                value={editForm.price}
                onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                className="mt-1 rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Mô tả ngắn</label>
              <Textarea
                rows={3}
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                className="mt-1 rounded-xl text-xs"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsEditInfoOpen(false)} className="rounded-xl">
              Hủy
            </Button>
            <Button onClick={handleSaveInfo} className="bg-scarlet-500 hover:bg-scarlet-600 text-white rounded-xl">
              Lưu thay đổi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 2: CHỈNH SỬA THIẾT LẬP PRE-DNA                    */}
      {/* ======================================================== */}
      <Dialog open={isEditSettingsOpen} onOpenChange={setIsEditSettingsOpen}>
        <DialogContent className="sm:max-w-md bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-ink">Thiết lập trước Product DNA</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Thị trường</label>
              <Input
                value={settingsForm.market}
                onChange={(e) => setSettingsForm({ ...settingsForm, market: e.target.value })}
                className="mt-1 rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Ngôn ngữ</label>
              <Input
                value={settingsForm.language}
                onChange={(e) => setSettingsForm({ ...settingsForm, language: e.target.value })}
                className="mt-1 rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Mục tiêu chiến dịch</label>
              <Input
                value={settingsForm.objective}
                onChange={(e) => setSettingsForm({ ...settingsForm, objective: e.target.value })}
                className="mt-1 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Định dạng</label>
                <Input
                  value={settingsForm.format}
                  onChange={(e) => setSettingsForm({ ...settingsForm, format: e.target.value })}
                  className="mt-1 rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Thời lượng</label>
                <Input
                  value={settingsForm.duration}
                  onChange={(e) => setSettingsForm({ ...settingsForm, duration: e.target.value })}
                  className="mt-1 rounded-xl"
                />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsEditSettingsOpen(false)} className="rounded-xl">
              Hủy
            </Button>
            <Button onClick={handleSaveSettings} className="bg-scarlet-500 hover:bg-scarlet-600 text-white rounded-xl">
              Lưu thiết lập
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 3: THÊM MỤC MỚI (LỢI ÍCH / CLAIM / THÀNH PHẦN)   */}
      {/* ======================================================== */}
      <Dialog open={addChipType !== null} onOpenChange={(open) => !open && setAddChipType(null)}>
        <DialogContent className="sm:max-w-sm bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-ink">
              Thêm {addChipType === 'benefit' ? 'lợi ích phát hiện' : addChipType === 'claim' ? 'claim phát hiện' : 'thành phần chính'}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Input
              placeholder={
                addChipType === 'benefit'
                  ? 'Ví dụ: Tăng sinh collagen...'
                  : addChipType === 'claim'
                  ? 'Ví dụ: Mờ thâm sau 14 ngày...'
                  : 'Ví dụ: Hyaluronic Acid...'
              }
              value={newChipValue}
              onChange={(e) => setNewChipValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddChip();
              }}
              className="rounded-xl"
              autoFocus
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setAddChipType(null)} className="rounded-xl">
              Hủy
            </Button>
            <Button onClick={handleAddChip} className="bg-scarlet-500 hover:bg-scarlet-600 text-white rounded-xl">
              Thêm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 4: THÊM TÀI SẢN MỚI                                */}
      {/* ======================================================== */}
      <Dialog open={isAddAssetOpen} onOpenChange={setIsAddAssetOpen}>
        <DialogContent className="sm:max-w-md bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-ink">Thêm tài sản sản phẩm</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-alt/50 p-8 text-center my-2">
            <div className="h-12 w-12 rounded-full bg-surface border border-border flex items-center justify-center mb-3">
              <Upload className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-semibold text-ink">Kéo thả ảnh hoặc tải lên từ máy tính</p>
            <p className="text-xs text-muted-foreground mt-1">Hỗ trợ JPG, PNG, WEBP tối đa 10MB</p>
            <Button
              size="sm"
              onClick={() => {
                // Add a mock asset for demo
                const newAsset = {
                  id: `asset-${Date.now()}`,
                  title: 'Ảnh bổ sung từ người dùng',
                  src: '/mock/mock-18.jpg',
                  selected: true,
                };
                setData((prev) => ({
                  ...prev,
                  assets: [...prev.assets, newAsset],
                  signals: { ...prev.signals, images: prev.signals.images + 1 },
                }));
                setIsAddAssetOpen(false);
                toast.success('Đã tải lên tài sản mới');
              }}
              className="mt-4 bg-scarlet-500 hover:bg-scarlet-600 text-white rounded-xl text-xs font-semibold"
            >
              Chọn từ thư viện mẫu
            </Button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddAssetOpen(false)} className="rounded-xl w-full">
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
