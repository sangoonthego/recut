import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Loader2,
  CheckCircle2,
  Link2,
  FileEdit,
  Sparkles,
  Image as ImageIcon,
  FileText,
  Star,
  Dna,
  Check,
  ArrowRight,
  ScanSearch,
  ShieldCheck,
  HelpCircle,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { useReCutStore } from '@/store/useReCutStore';
import {
  buildDemoProductProfile,
  createEmptyManualForm,
  demoNuviaProductAnalysis,
  type DemoProductDraft,
} from '@/data/demoGeneration';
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
import { toast } from 'sonner';
import { useProductSubmission } from '../queries/use-product-submission';
import { secureSourceUrl, validateProductDraft } from '../model/product-draft';
import { parseVndAmount } from '../model/vnd-price';
import { productInputFromDraft } from '../api/product-input';
import type { PendingProductImage } from '../api/product-media';
import { ProductCoreFormCard, ProductSignalsMediaCard } from '../ui/ProductUploadBentoCards';

const pipelineSteps = [
  { step: '01', icon: FileText, title: 'Đọc nội dung trang', desc: 'Trích xuất tiêu đề, mô tả, giá, thông tin cơ bản' },
  { step: '02', icon: ImageIcon, title: 'Thu thập hình ảnh', desc: 'Lấy hình ảnh sản phẩm, gallery và key visual' },
  { step: '03', icon: FileText, title: 'Phân tích nội dung', desc: 'Xác định lợi ích, claim, thành phần, công dụng' },
  { step: '04', icon: Star, title: 'Đọc review', desc: 'Tổng hợp đánh giá, phân tích sentiment' },
  { step: '05', icon: Dna, title: 'Tạo Product DNA', desc: 'Đề xuất USP, audience, insight và proof chính' },
];

const demoProducts = [
  { id: 'lumina', name: 'Lumina Vitamin C Serum', brand: 'Lumina', type: 'Serum', tags: ['Serum', 'Brightening'], price: '299.000đ', image: '/mock-media/generation/lumina-serum.jpg' },
  { id: 'nuvia', name: 'Nuvia Ceramide Barrier Cream', brand: 'Nuvia', type: 'Cream', tags: ['Cream', 'Hydrating'], price: '349.000đ', image: '/mock-media/generation/nuvia-cream.jpg' },
  { id: 'solara', name: 'Solara Daily UV Shield SPF50+', brand: 'Solara', type: 'Sunscreen', tags: ['Sunscreen', 'SPF50+'], price: '259.000đ', image: '/mock-media/generation/solara-sunscreen.jpg' },
  { id: 'herba', name: 'Herba Tea Tree Toner', brand: 'Herba', type: 'Toner', tags: ['Toner', 'Purifying'], price: '199.000đ', image: '/mock-media/generation/herba-toner.jpg' },
];

const categorySuggestions = [
  'Kem dưỡng',
  'Serum',
  'Chống nắng',
  'Toner',
  'Sữa rửa mặt',
  'Tẩy tế bào chết',
];

const benefitSuggestions = [
  'Phục hồi hàng rào da',
  'Cấp ẩm sâu',
  'Làm dịu da tức thì',
  'Sáng da mờ thâm',
  'Chống oxy hóa',
  'Kiềm dầu thu nhỏ lỗ chân lông',
];

const ingredientSuggestions = [
  'Ceramide',
  'Panthenol (B5)',
  'Squalane',
  'Niacinamide',
  'Hyaluronic Acid',
  'Vitamin C',
  'Centella Asiatica',
];

const claimSuggestions = [
  'Phục hồi hàng rào da sau 7 ngày',
  'Dưỡng ẩm suốt 24 giờ',
  'Không cồn, không hương liệu',
  'Đã kiểm nghiệm da liễu cho da nhạy cảm',
];

const verifiedProductSource = 'https://www.cerave.com.vn/cham-soc-da/duong-am/kem-duong-am';

export function UploadPage() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const demo = projectId === 'demo';
  const [, setSearch] = useSearchParams();
  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const demoProductDraft = useReCutStore((state) => state.demoProductDraft);
  const setDemoProductDraft = useReCutStore((state) => state.setDemoProductDraft);

  // Mode Selection: 'link' (Nhập từ liên kết) vs 'manual' (Nhập thủ công)
  const linkImportEnabled = import.meta.env.VITE_PRODUCT_LINK_IMPORT === 'true';
  const [inputMode, setInputMode] = useState<'link' | 'manual'>(linkImportEnabled ? 'link' : 'manual');

  // Mode A: Link Import States
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [analysisComplete, setAnalysisComplete] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState(demoProducts[1]); // Default to Nuvia
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  // Mode B: Manual Entry States
  // Demo drafts persist in Zustand across Step 1 ↔ Step 2 navigation; real projects stay isolated & fresh.
  const [localManualForm, setLocalManualForm] = useState<DemoProductDraft>(() => createEmptyManualForm(false));
  const manualForm = demo ? demoProductDraft : localManualForm;
  const setManualForm = demo ? setDemoProductDraft : setLocalManualForm;

  // Tag input temporary values
  const [benefitInput, setBenefitInput] = useState('');
  const [ingredientInput, setIngredientInput] = useState('');
  const [claimInput, setClaimInput] = useState('');

  // Form validation errors
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImage, setPendingImage] = useState<PendingProductImage>();
  const submission = useProductSubmission(projectId, (id) => {
    setAnalysisComplete(true);
    toast.success('Hồ sơ sản phẩm đã được xác nhận. Chuyển sang Thiết lập creative.');
    navigate(`/app/projects/${id}/creative-settings`);
  }, (id) => { if (projectId === 'new') setSearch({ pending: id }, { replace: true }); });

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WebP).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('Dung lượng hình ảnh không được vượt quá 10MB.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setManualForm((prev) => ({
      ...prev,
      customImageUrl: objectUrl,
      selectedImage: objectUrl,
    }));
    toast.success(`Đã chọn ảnh "${file.name}" để xem trước trong demo.`);
  };

  // Set mode to generation & step 1
  useEffect(() => {
    if (projectId !== 'demo') return;
    setProjectMode('Generation');
    setCurrentStep(1);
  }, [projectId, setProjectMode, setCurrentStep]);

  // Handle URL import trigger
  const handleStartLinkAnalysis = (product = selectedDemo) => {
    setUrlError(null);

    // If user typed a custom URL, validate it
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setUrlError('Vui lòng nhập liên kết sản phẩm (ví dụ: https://...)');
      return;
    }

    if (!secureSourceUrl(trimmedUrl)) {
      setUrlError('Liên kết sản phẩm không hợp lệ. Vui lòng nhập link bắt đầu bằng https://');
      return;
    }

    if (demo) { setSelectedDemo(product); setIsModalOpen(true); }
    else { setUrl(trimmedUrl); setInputMode('manual'); }
  };

  // 1-Click Demo Product Analysis
  const handleDemoProductClick = (product: typeof demoProducts[0]) => {
    setSelectedDemo(product);
    setUrl(`https://example.com/products/${product.id}`);
    setUrlError(null);
    setIsModalOpen(true);
  };

  // One lifecycle controller for both public submission entry points.
  const handleAnalysisComplete = async () => {
    setIsModalOpen(false);
    if (!demo) return;
    useReCutStore.getState().setProductProfile(demoNuviaProductAnalysis);
    navigate('/app/projects/demo/product?review=legacy');
  };

  // Mode B: Tag Helpers
  const addBenefit = (val: string) => {
    const trimmed = val.trim();
    if (trimmed && !manualForm.benefits.includes(trimmed)) {
      setManualForm((prev) => ({ ...prev, benefits: [...prev.benefits, trimmed] }));
      setBenefitInput('');
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next.benefits;
        return next;
      });
    }
  };

  const removeBenefit = (idx: number) => {
    setManualForm((prev) => ({
      ...prev,
      benefits: prev.benefits.filter((_, i) => i !== idx),
    }));
  };

  const addIngredient = (val: string) => {
    const trimmed = val.trim();
    if (trimmed && !manualForm.ingredients.includes(trimmed)) {
      setManualForm((prev) => ({ ...prev, ingredients: [...prev.ingredients, trimmed] }));
      setIngredientInput('');
    }
  };

  const removeIngredient = (idx: number) => {
    setManualForm((prev) => ({
      ...prev,
      ingredients: prev.ingredients.filter((_, i) => i !== idx),
    }));
  };

  const addClaim = (val: string) => {
    const trimmed = val.trim();
    if (trimmed && !manualForm.claims.includes(trimmed)) {
      setManualForm((prev) => ({ ...prev, claims: [...prev.claims, trimmed] }));
      setClaimInput('');
    }
  };

  const removeClaim = (idx: number) => {
    setManualForm((prev) => ({
      ...prev,
      claims: prev.claims.filter((_, i) => i !== idx),
    }));
  };

  // Pre-fill manual form with sample skincare data
  const handlePrefillManualSample = () => {
    setManualForm({
      name: 'Nuvia Ceramide Barrier Cream',
      brand: 'Nuvia',
      category: 'Kem dưỡng',
      family: 'Skincare',
      price: '349.000đ',
      targetAudience: 'Nữ 22-35 tuổi, da nhạy cảm hoặc đang phục hồi',
      description: 'Kem dưỡng phục hồi hàng rào da với Ceramide, Panthenol và Squalane giúp cấp ẩm sâu, làm dịu da tức thì và giảm khô rát sau liệu trình điều trị.',
      benefits: ['Phục hồi hàng rào da', 'Cấp ẩm sâu', 'Làm dịu da tức thì'],
      ingredients: ['Ceramide NP', 'Panthenol (B5)', 'Squalane thực vật', 'Niacinamide'],
      claims: ['Phục hồi hàng rào da sau 7 ngày', 'Không hương liệu nhân tạo', 'Đã kiểm nghiệm da liễu'],
      selectedImage: demo ? '/mock-media/generation/nuvia-cream.jpg' : '',
      customImageUrl: '',
    });
    setValidationErrors({});
    toast.success('Đã điền dữ liệu mẫu sản phẩm');
  };

  const handlePrefillVerifiedProduct = () => {
    setManualForm({
      name: 'CeraVe Kem dưỡng ẩm toàn thân',
      brand: 'CeraVe',
      category: 'Kem dưỡng ẩm',
      family: 'Skincare',
      price: '',
      targetAudience: 'Người có da khô đến rất khô; dùng cho mặt và cơ thể',
      description: 'Kem dưỡng ẩm cho mặt và cơ thể, phù hợp với da khô đến rất khô. Công thức có ba ceramide thiết yếu và hyaluronic acid giúp cấp ẩm, duy trì hàng rào độ ẩm tự nhiên của da.',
      benefits: ['Cấp ẩm cho da khô đến rất khô', 'Giúp duy trì hàng rào độ ẩm tự nhiên của da'],
      ingredients: ['Ceramide NP', 'Ceramide AP', 'Ceramide EOP', 'Sodium Hyaluronate'],
      claims: ['Không có chất tạo mùi', 'Không gây mụn'],
      selectedImage: '',
      customImageUrl: '',
    });
    setUrl(verifiedProductSource);
    setValidationErrors({});
    toast.success('Đã điền thông tin từ trang chính thức CeraVe. Vui lòng kiểm tra trước khi lưu.');
  };

  // Reset manual form
  const handleResetManualForm = () => {
    if (url === verifiedProductSource) setUrl('');
    setManualForm({
      name: '',
      brand: '',
      category: '',
      family: 'Skincare',
      price: '',
      targetAudience: '',
      description: '',
      benefits: [],
      ingredients: [],
      claims: [],
      selectedImage: demo ? '/mock-media/generation/nuvia-cream.jpg' : '',
      customImageUrl: '',
    });
    setValidationErrors({});
    toast('Đã đặt lại form nhập thủ công');
  };

  // Mode B: Submit Manual Form & Converge into Canonical Product Profile
  const handleManualSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (demo) {
      useReCutStore.getState().setProductProfile(buildDemoProductProfile(manualForm));
      navigate('/app/projects/demo/product?review=legacy');
      return;
    }
    const errors = validateProductDraft(manualForm, url.trim() || undefined);

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      toast.error('Vui lòng hoàn thành các thông tin bắt buộc');
      return;
    }

    await submission.submit(
      productInputFromDraft(manualForm, url.trim() || undefined),
      pendingImage,
      parseVndAmount(manualForm.price),
    );
  };

  return (
    <div className="relative min-w-0 w-full bg-transparent pb-4">
      <div className="relative z-10 mx-auto max-w-none px-1 pt-1 sm:px-2 lg:px-0">
        {/* Main Stage Content */}
        <div className="w-full">
          {/* Unified Compact Stage Header (Merges Title, Subtitle, Prefill & Reset) */}
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1
                data-testid={linkImportEnabled ? undefined : 'product-manual-mode'}
                className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-[26px]"
              >
                Thông tin sản phẩm
              </h1>
              <p className="text-[13px] text-muted-foreground">
                Nhập thông tin bên dưới để tạo hồ sơ sản phẩm; lợi ích, thành phần và claims có thể để trống.
              </p>
              {demo ? (
                <Link
                  data-testid="product-real-mode"
                  to="/app/projects/new/product"
                  className="text-xs font-semibold text-primary underline underline-offset-2"
                >
                  Dùng sản phẩm của bạn — tạo dự án thực
                </Link>
              ) : null}
            </div>

            {inputMode === 'manual' && (
              <div className="flex shrink-0 items-center gap-2">
                {!demo && (
                  <Button
                    type="button"
                    data-testid="product-verified-prefill"
                    variant="outline"
                    size="sm"
                    onClick={handlePrefillVerifiedProduct}
                    className="h-8 gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-semibold"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Điền CeraVe từ nguồn hãng
                  </Button>
                )}
                {demo && (
                  <Button
                    type="button"
                    data-testid="product-prefill"
                    size="sm"
                    onClick={handlePrefillManualSample}
                    className="h-8 cursor-pointer rounded-xl bg-primary px-3.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-primary-hover active:bg-primary-active"
                  >
                    Điền mẫu Nuvia
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Đặt lại form sản phẩm"
                  onClick={handleResetManualForm}
                  className="h-8 w-8 rounded-xl p-0 text-muted-foreground hover:bg-surface-subtle hover:text-ink"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>

          {/* Dual First-Class Input Mode Selector Cards */}
          {linkImportEnabled && <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6 mb-8">

            {/* Option A: Nhập từ liên kết */}
            <button
              type="button"
              onClick={() => setInputMode('link')}
              className={cn(
                "relative flex flex-col p-5 sm:p-6 rounded-2xl border text-left transition-all duration-200 cursor-pointer group",
                inputMode === 'link'
                  ? "border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card shadow-lg shadow-primary/10 ring-1 ring-primary/20 bg-white dark:bg-card"
                  : "border-border/80 bg-white dark:bg-card hover:border-primary/40 hover:shadow-md hover:-translate-y-0.5"
              )}
            >
              <div className="flex items-center justify-between w-full mb-3">
                <div className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-xl transition-colors",
                  inputMode === 'link' ? "bg-primary text-white shadow-md shadow-primary/25" : "bg-surface-raised text-muted-foreground group-hover:text-primary group-hover:bg-primary/10"
                )}>
                  <Link2 className="h-5 w-5" />
                </div>
                <span className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold border transition-colors",
                  inputMode === 'link'
                    ? "bg-primary/10 text-primary border-primary/25"
                    : "bg-surface-raised text-muted-foreground border-border group-hover:border-primary/25 group-hover:text-primary group-hover:bg-primary/5"
                )}>
                  Nhanh nhất
                </span>
              </div>
              <div className="flex items-center gap-2">
                <h3 className={cn(
                  "text-base sm:text-lg font-bold transition-colors",
                  inputMode === 'link' ? "text-primary" : "text-foreground group-hover:text-primary"
                )}>
                  Nhập từ liên kết
                </h3>
                {inputMode === 'link' && (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-white shrink-0 shadow-sm ring-2 ring-primary/20">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {demo ? 'Trải nghiệm mô phỏng với sản phẩm mẫu.' : 'Lưu liên kết HTTPS làm nguồn tham chiếu, sau đó bổ sung thông tin sản phẩm.'}
              </p>
            </button>

            {/* Option B: Nhập thủ công */}
            <button
              type="button"
              data-testid="product-manual-mode"
              onClick={() => setInputMode('manual')}
              className={cn(
                "relative flex flex-col p-5 sm:p-6 rounded-2xl border text-left transition-all duration-200 cursor-pointer group",
                inputMode === 'manual'
                  ? "border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card shadow-lg shadow-primary/10 ring-1 ring-primary/20 bg-white dark:bg-card"
                  : "border-border/80 bg-white dark:bg-card hover:border-primary/40 hover:shadow-md hover:-translate-y-0.5"
              )}
            >
              <div className="flex items-center justify-between w-full mb-3">
                <div className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-xl transition-colors",
                  inputMode === 'manual' ? "bg-primary text-white shadow-md shadow-primary/25" : "bg-surface-raised text-muted-foreground group-hover:text-primary group-hover:bg-primary/10"
                )}>
                  <FileEdit className="h-5 w-5" />
                </div>
                <span className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold border transition-colors",
                  inputMode === 'manual'
                    ? "bg-primary/10 text-primary border-primary/25"
                    : "bg-surface-raised text-muted-foreground border-border group-hover:border-primary/25 group-hover:text-primary group-hover:bg-primary/5"
                )}>
                  Kiểm soát nhiều hơn
                </span>
              </div>
              <div className="flex items-center gap-2">
                <h3 className={cn(
                  "text-base sm:text-lg font-bold transition-colors",
                  inputMode === 'manual' ? "text-primary" : "text-foreground group-hover:text-primary"
                )}>
                  Nhập thủ công
                </h3>
                {inputMode === 'manual' && (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-white shrink-0 shadow-sm ring-2 ring-primary/20">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Tự nhập thông tin, bảng thành phần và hình ảnh để kiểm soát dữ liệu chính xác theo ý bạn.
              </p>
            </button>
          </div>}

          {/* ======================================================== */}
          {/* MODE A: IMPORT FROM LINK WORKFLOW                       */}
          {/* ======================================================== */}
          {inputMode === 'link' && (
            <div className="w-full animate-in fade-in-50 duration-200">

              {/* Outer Input Card */}
              <div className="relative rounded-[22px] border border-border bg-surface-elevated p-3 shadow-sm transition-all hover:shadow-md sm:p-5">

                {/* Single Row Pill Bar */}
                <div className={cn(
                  "relative flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 transition-all sm:gap-3 sm:px-4 sm:py-2.5",
                  urlError
                    ? "border-red-400 bg-red-50/20 focus-within:ring-4 focus-within:ring-red-500/10"
                    : "border-border/80 bg-surface-alt/60 hover:bg-surface-alt/90 focus-within:border-primary/50 focus-within:bg-surface focus-within:ring-4 focus-within:ring-primary/10"
                )}>
                  <Link2 className="h-5 w-5 text-muted-foreground shrink-0" />

                  <input
                    type="url"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleStartLinkAnalysis();
                      }
                    }}
                    placeholder="https://www.tiktok.com/... hoặc https://shopee.vn/..."
                    disabled={isModalOpen}
                    className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-ink placeholder:text-muted-foreground/45 outline-none border-0 focus:outline-none focus:ring-0 font-normal leading-normal"
                  />

                  {/* Circular Analyze Button */}
                  <button
                    type="button"
                    onClick={() => handleStartLinkAnalysis()}
                    disabled={isModalOpen}
                    title="Nhập sản phẩm từ liên kết"
                    className={cn(
                      "relative flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full shrink-0 transition-all duration-200",
                      "bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/25",
                      "hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    )}
                  >
                    {isModalOpen ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <ScanSearch className="h-5 w-5 text-primary-foreground stroke-[2.2]" />
                    )}
                  </button>
                </div>

                {/* Validation Error Message with Recovery Actions */}
                {urlError && (
                  <div role="alert" className="mt-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 rounded-xl bg-red-50 p-3 border border-red-200 text-xs text-red-700">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                      <span>{urlError}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {demo && <button
                        type="button"
                        onClick={() => {
                          setUrl('https://nuvia.com/products/ceramide-cream');
                          setUrlError(null);
                        }}
                        className="font-bold underline hover:text-red-800 cursor-pointer"
                      >
                        Dùng link mẫu
                      </button>}
                      {demo && <span>·</span>}
                      <button
                        type="button"
                        onClick={() => setInputMode('manual')}
                        className="font-bold underline hover:text-red-800 cursor-pointer"
                      >
                        Nhập thủ công
                      </button>
                    </div>
                  </div>
                )}

                {/* Supported Platform Chips */}
                <div className="flex flex-wrap items-center justify-between pt-3.5 px-1 sm:px-2 gap-2 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap text-muted-foreground font-normal">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mr-1" />
                    <span className="text-[11.5px] sm:text-xs font-medium text-ink mr-1">Nền tảng hỗ trợ:</span>
                    <span className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-semibold text-ink border border-border/70">
                      TikTok Shop
                    </span>
                    <span className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-semibold text-ink border border-border/70">
                      Shopee
                    </span>
                    <span className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-semibold text-ink border border-border/70">
                      Amazon
                    </span>
                    <span className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-semibold text-ink border border-border/70">
                      Trang sản phẩm
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowHowItWorks(true)}
                    className="flex items-center gap-1.5 text-[11.5px] sm:text-xs text-muted-foreground hover:text-primary transition-colors cursor-pointer group shrink-0"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
                    <span className="underline-offset-4 group-hover:underline">Cách hoạt động?</span>
                  </button>
                </div>
              </div>

              {/* Quick switch to manual */}
              <div className="mt-3 flex items-center justify-center gap-4 text-xs text-muted-foreground">
                <span>Bạn chưa có link sản phẩm?</span>
                <button
                  type="button"
                  onClick={() => setInputMode('manual')}
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:text-primary/90 underline underline-offset-4 cursor-pointer"
                >
                  <FileEdit className="h-3.5 w-3.5" />
                  <span>Chuyển sang Nhập thủ công</span>
                </button>
              </div>

              {/* 5-Step Intelligence Pipeline Indicator */}
              {demo && <div className="w-full mt-8">
                <h3 className="text-base font-bold text-ink mb-4">Từ liên kết đến Product Profile</h3>
                <div className="flex flex-col md:flex-row items-stretch rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
                  {pipelineSteps.map((step, i) => {
                    const isCompleted = analysisComplete;
                    const isActive = isModalOpen;

                    return (
                      <div key={i} className="flex flex-col flex-1 relative p-4 group">
                        <div className="absolute top-3 left-4 text-[36px] font-black text-surface-alt/60 select-none tracking-tighter z-0 pointer-events-none">
                          {step.step}
                        </div>
                        <div className="relative z-10 flex flex-col h-full">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl mb-3 shadow-2xs bg-surface-raised text-foreground border border-border group-hover:border-primary/40 group-hover:text-primary transition-colors">
                            <step.icon className="h-4 w-4" />
                          </div>
                          <h4 className="text-xs sm:text-sm font-bold text-foreground">{step.title}</h4>
                          <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed flex-1">
                            {step.desc}
                          </p>
                          <div className="mt-3 h-5 flex items-center">
                            {isCompleted ? (
                              <div className="flex items-center gap-1 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full w-fit">
                                <Check className="h-3 w-3" /> Hoàn tất
                              </div>
                            ) : isActive ? (
                              <div className="flex items-center gap-1 text-[10.5px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full w-fit">
                                <Loader2 className="h-3 w-3 animate-spin" /> Đang xử lý
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground/50">
                                Chờ xử lý
                              </div>
                            )}
                          </div>
                        </div>
                        {i < pipelineSteps.length - 1 && (
                          <div className="hidden md:block absolute top-4 bottom-4 right-0 w-px bg-border/40 z-0 pointer-events-none" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>}

              {/* 1-Click Demo Products Section */}
              {demo && <div className="w-full mt-8">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-base font-bold text-ink">Thử nhanh với sản phẩm mẫu</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">Chọn một sản phẩm để tự động trích xuất và trải nghiệm toàn bộ quy trình.</p>
                  </div>
                  <span className="hidden sm:inline-flex text-xs font-medium text-foreground-secondary bg-surface-raised border border-border px-2.5 py-1 rounded-full">
                    Gợi ý mẫu
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {demoProducts.map((product) => {
                    const isSelected = selectedDemo.id === product.id && (isModalOpen || analysisComplete);
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => !isModalOpen && handleDemoProductClick(product)}
                        disabled={isModalOpen}
                        className={cn(
                          "flex flex-col rounded-2xl border bg-card p-3 shadow-sm transition-all text-left relative group cursor-pointer",
                          isSelected
                            ? "border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card shadow-md ring-1 ring-primary/20 bg-white dark:bg-card"
                            : "border-border/80 bg-white dark:bg-card hover:border-primary/40 hover:shadow-md hover:-translate-y-0.5"
                        )}
                      >
                        <div className="w-full aspect-video rounded-xl overflow-hidden bg-surface-alt mb-2.5">
                          <img
                            src={product.image}
                            alt={product.name}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                          <span>{product.brand}</span>
                          <span className="text-foreground-secondary font-semibold">{product.price}</span>
                        </div>
                        <h4 className="mt-1 text-xs sm:text-sm font-bold text-foreground line-clamp-1">{product.name}</h4>
                        <div className="mt-2 flex items-center justify-between pt-2 border-t border-border/60 text-[11px]">
                          <span className="text-muted-foreground">{product.type}</span>
                          <span className="text-primary font-semibold group-hover:underline flex items-center gap-0.5">
                            Phân tích ngay <ArrowRight className="h-3 w-3" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>}
            </div>
          )}

          {/* ======================================================== */}
          {/* MODE B: MANUAL ENTRY BENTO PRODUCT FORM                 */}
          {/* ======================================================== */}
          {inputMode === 'manual' && (
            <div className="w-full animate-in fade-in-50 duration-200">
              <form onSubmit={handleManualSubmit} className="space-y-3">
                {!demo && (url || Object.keys(validationErrors).length > 0) && (
                  <div
                    role="status"
                    className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs text-muted-foreground [overflow-wrap:anywhere]"
                  >
                    {url === verifiedProductSource ? (
                      <>
                        Nguồn thông tin:{' '}
                        <a
                          href={verifiedProductSource}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-foreground"
                        >
                          Trang chính thức CeraVe Việt Nam
                        </a>
                        . Kiểm tra thông tin trước khi lưu; ReCut không tự xác minh nội dung trang.
                      </>
                    ) : url ? (
                      `Source URL: ${url}`
                    ) : null}
                    {Object.entries(validationErrors).map(([field, message]) => (
                      <p role="alert" key={field}>
                        {message}
                      </p>
                    ))}
                  </div>
                )}

                {/* Balanced 2-Column Bento Form */}
                <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 xl:gap-6">
                  <div className="lg:col-span-7">
                    <ProductCoreFormCard
                      demo={demo}
                      manualForm={manualForm}
                      validationErrors={validationErrors}
                      categorySuggestions={categorySuggestions}
                      onChangeField={(field, value) =>
                        setManualForm((prev) => ({ ...prev, [field]: value }))
                      }
                      onClearError={(field) => {
                        if (validationErrors[field]) {
                          setValidationErrors((prev) => {
                            const next = { ...prev };
                            delete next[field];
                            return next;
                          });
                        }
                      }}
                    />
                  </div>

                  <div className="lg:col-span-5">
                    <ProductSignalsMediaCard
                      projectId={projectId}
                      demo={demo}
                      manualForm={manualForm}
                      validationErrors={validationErrors}
                      benefitInput={benefitInput}
                      setBenefitInput={setBenefitInput}
                      ingredientInput={ingredientInput}
                      setIngredientInput={setIngredientInput}
                      claimInput={claimInput}
                      setClaimInput={setClaimInput}
                      benefitSuggestions={benefitSuggestions}
                      ingredientSuggestions={ingredientSuggestions}
                      claimSuggestions={claimSuggestions}
                      onAddBenefit={addBenefit}
                      onRemoveBenefit={removeBenefit}
                      onAddIngredient={addIngredient}
                      onRemoveIngredient={removeIngredient}
                      onAddClaim={addClaim}
                      onRemoveClaim={removeClaim}
                      pendingImage={pendingImage}
                      onSelectPendingImage={setPendingImage}
                      submissionPending={submission.isPending}
                      demoProducts={demoProducts}
                      fileInputRef={fileInputRef}
                      onImageFileUpload={handleImageFileUpload}
                      onSelectDemoImage={(image) =>
                        setManualForm((prev) => ({ ...prev, selectedImage: image, customImageUrl: '' }))
                      }
                      onChangeCustomImageUrl={(customImageUrl) =>
                        setManualForm((prev) => ({ ...prev, customImageUrl }))
                      }
                      onClearCustomImageUrl={() =>
                        setManualForm((prev) => ({
                          ...prev,
                          customImageUrl: '',
                          selectedImage: demo ? demoProducts[1].image : '',
                        }))
                      }
                    />
                  </div>
                </div>

                {submission.status !== 'idle' && submission.status !== 'succeeded' ? (
                  <div
                    data-testid="product-submission-status"
                    role="status"
                    aria-live="polite"
                    className="rounded-xl border border-border bg-card px-4 py-3"
                  >
                    <p className="text-sm text-foreground">{submission.message}</p>
                    {!submission.isPending && !['failed', 'cancelled'].includes(submission.status) ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-2.5"
                        onClick={() => {
                          if (submission.status === 'image-error') void handleManualSubmit();
                          else void submission.resume();
                        }}
                      >
                        {submission.status === 'image-error'
                          ? 'Thử tải lại ảnh'
                          : submission.status === 'waiting'
                            ? 'Kiểm tra tiến trình'
                            : 'Thử lại cùng công việc'}
                      </Button>
                    ) : null}
                    {submission.projectId && !submission.isPending ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="mt-2.5"
                        onClick={() => navigate(`/app/projects/${submission.projectId}/product?review=legacy`)}
                      >
                        Xem Hồ sơ sản phẩm
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {/* Compact Bottom Submission Bar */}
                <div className="flex flex-col items-center justify-between gap-3 border-t border-border/60 pt-4 sm:flex-row">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Chuyển sang Thiết lập creative sau khi Hồ sơ sản phẩm được tạo và xác nhận</span>
                  </div>

                  <div className="flex w-full min-w-0 flex-col items-center gap-2.5 sm:w-auto sm:flex-row">
                    {linkImportEnabled && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setInputMode('link')}
                        className="h-10 w-full rounded-xl text-xs font-semibold text-ink sm:w-auto sm:flex-none"
                      >
                        Dùng liên kết thay thế
                      </Button>
                    )}
                    <Button
                      type="submit"
                      data-testid="product-submit"
                      disabled={submission.isPending}
                      className="h-10 w-full min-w-0 cursor-pointer whitespace-normal rounded-xl bg-primary px-5 text-xs font-bold text-primary-foreground shadow-md shadow-primary/25 hover:bg-primary/90 sm:w-auto sm:flex-none sm:text-sm"
                    >
                      {submission.isPending ? (
                        <>
                          <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          <span>
                            {submission.status === 'submitting'
                              ? 'Đang lưu thông tin…'
                              : 'Đang tạo Hồ sơ sản phẩm…'}
                          </span>
                        </>
                      ) : (
                        <>
                          <span>
                            {submission.status === 'failed' || submission.status === 'cancelled'
                              ? 'Tạo lại Hồ sơ sản phẩm'
                              : 'Tiếp tục sang Thiết lập creative'}
                          </span>
                          <ArrowRight className="ml-1.5 h-4 w-4" />
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Product Analysis Modal for Link Import */}
      <ProductAnalysisModal
        isOpen={isModalOpen}
        onOpenChange={setIsModalOpen}
        product={selectedDemo}
        onComplete={handleAnalysisComplete}
      />

      {/* "Cách hoạt động?" Dialog Modal */}
      <Dialog open={showHowItWorks} onOpenChange={setShowHowItWorks}>
        <DialogContent className="sm:max-w-md bg-card">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-ink">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <ScanSearch className="h-4 w-4" />
              </div>
              <span>Cách ReCut xử lý thông tin sản phẩm</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1">
              Dù bắt đầu từ liên kết hay nhập thủ công, dữ liệu đều hội tụ vào một Hồ sơ sản phẩm chuẩn:
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 py-3 text-xs">
            <div className="flex items-start gap-3 p-3 rounded-xl bg-surface-alt/70 border border-border/50">
              <div className="h-6 w-6 rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                01
              </div>
              <div>
                <p className="font-semibold text-ink">Thu thập thông tin cốt lõi</p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  {demo ? 'Mô phỏng với dữ liệu mẫu đã chuẩn bị.' : 'Lưu liên kết làm nguồn tham chiếu và lấy facts trực tiếp từ form bạn nhập; chưa có thu thập trang.'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-surface-raised border border-border">
              <div className="h-6 w-6 rounded-full bg-surface-selected text-foreground border border-border flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                02
              </div>
              <div>
                <p className="font-semibold text-foreground">Xác thực tại Hồ sơ sản phẩm</p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  {demo ? 'Cho phép bạn kiểm tra dữ liệu và tài sản hình ảnh mẫu.' : 'Kiểm tra và bổ sung facts; claims do bạn cung cấp chưa được xác minh. Ảnh và giá chỉ xem trước, chưa được lưu qua API.'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-surface-raised border border-border">
              <div className="h-6 w-6 rounded-full bg-surface-selected text-foreground border border-border flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                03
              </div>
              <div>
                <p className="font-semibold text-foreground">Đồng bộ vào Generation Pipeline</p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  Tạo Product DNA để xây dựng góc sáng tạo, kịch bản và biến thể video tối ưu.
                </p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => setShowHowItWorks(false)}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold h-9 rounded-xl"
            >
              Đã hiểu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
