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
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Plus,
  X,
  Upload,
} from 'lucide-react';
import { useReCutStore } from '@/store/useReCutStore';
import { demoNuviaProductAnalysis } from '@/data/demoGeneration';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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
import { productInputFromDraft } from '../api/product-input';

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
  const [manualForm, setManualForm] = useState({
    name: '',
    brand: '',
    category: '',
    family: 'Skincare' as 'Skincare' | 'Cosmetics',
    price: '',
    targetAudience: '',
    description: '',
    benefits: [] as string[],
    ingredients: [] as string[],
    claims: [] as string[],
    selectedImage: demo ? '/mock-media/generation/nuvia-cream.jpg' : '',
    customImageUrl: '',
  });

  // Tag input temporary values
  const [benefitInput, setBenefitInput] = useState('');
  const [ingredientInput, setIngredientInput] = useState('');
  const [claimInput, setClaimInput] = useState('');

  // Progressive disclosure toggle for advanced manual details
  const [showAdvancedDetails, setShowAdvancedDetails] = useState(false);

  // Form validation errors
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => {
    if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current);
  }, []);
  const submission = useProductSubmission(projectId, (id) => {
    setAnalysisComplete(true);
    toast.success('Hồ sơ sản phẩm đã được xác nhận. Chuyển sang Thiết lập creative.');
    navigate(`/app/projects/${id}/creative-settings`);
  }, (id) => { if (projectId === 'new') setSearch({ pending: id }, { replace: true }); });

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WebP).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('Dung lượng hình ảnh không được vượt quá 10MB.');
      return;
    }

    if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current);
    const objectUrl = URL.createObjectURL(file);
    previewObjectUrlRef.current = objectUrl;
    setSelectedImageFile(file);
    setManualForm((prev) => ({
      ...prev,
      customImageUrl: objectUrl,
      selectedImage: objectUrl,
    }));
    toast.success(`Đã chọn ảnh "${file.name}" — sẽ được lưu khi tạo dự án.`);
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
    if (previewObjectUrlRef.current) { URL.revokeObjectURL(previewObjectUrlRef.current); previewObjectUrlRef.current = null; }
    setSelectedImageFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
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

    if (demo) { await handleAnalysisComplete(); return; }
    const errors = validateProductDraft(manualForm, url.trim() || undefined);

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      toast.error('Vui lòng hoàn thành các thông tin bắt buộc');
      return;
    }

    await submission.submit(productInputFromDraft(manualForm, url.trim() || undefined), selectedImageFile);
  };

  return (
    <div className="relative min-w-0 w-full bg-transparent min-h-full pb-16 overflow-hidden">
      {/* Decorative Brand Typography matching Image 3 */}
      <div className="pointer-events-none absolute top-4 right-6 lg:right-10 select-none hidden sm:block text-right">
        <div className="text-[9px] font-bold tracking-[0.3em] text-muted-foreground/75 uppercase leading-relaxed font-mono">
          B E A U T Y<br />I D E A S<br />T H A T<br />C O N V E R T
        </div>
      </div>

      <div className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 select-none hidden lg:block text-right pr-4">
        <div className="font-serif italic text-primary/30 transform rotate-6">
          <span className="block text-3xl leading-tight">Turn</span>
          <span className="block text-3xl leading-tight -mt-1">Products</span>
          <span className="block text-2xl leading-tight -mt-1">into</span>
          <span className="block text-3xl leading-tight -mt-1">Desirable</span>
          <span className="block text-3xl leading-tight -mt-1">Stories</span>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-6 select-none hidden md:block">
        <div className="font-serif italic text-primary/30 transform -rotate-12">
          <span className="block text-2xl leading-tight">Good</span>
          <span className="block text-2xl leading-tight -mt-1">Creative</span>
          <span className="block text-xl leading-tight -mt-1">Brings</span>
          <span className="block text-2xl leading-tight -mt-1">Good Beauty</span>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-4 md:px-6 md:py-6 lg:px-8 relative z-10">
        {/* Main Stage Content */}
        <div className="w-full">

          {/* Stage Header */}
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-surface-raised px-3 py-1 rounded-full border border-border">
              Bước 1 / 5 · Sản phẩm
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground font-heading md:text-3xl">
              Thông tin sản phẩm
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              Nhập thông tin bên dưới để tạo hồ sơ sản phẩm.
            </p>
            {demo ? <Link data-testid="product-real-mode" to="/app/projects/new/product" className="mt-3 inline-block text-sm font-semibold text-primary underline">Dùng sản phẩm của bạn — tạo dự án thực</Link>
              : null}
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
          {/* MODE B: MANUAL ENTRY QUICK PRODUCT FORM                 */}
          {/* ======================================================== */}
          {inputMode === 'manual' && (
            <div className="w-full animate-in fade-in-50 duration-200">
              <form onSubmit={handleManualSubmit} className="space-y-6">
                {!demo && <div role="status" className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {url === verifiedProductSource ? <>Nguồn thông tin: <a href={verifiedProductSource} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Trang chính thức CeraVe Việt Nam</a>. Kiểm tra thông tin trước khi lưu; ReCut không tự xác minh nội dung trang.</> : url ? `Source URL: ${url}` : 'Nhập facts của sản phẩm. Lợi ích, thành phần và claims có thể để trống.'}
                  {Object.entries(validationErrors).map(([field, message]) => <p role="alert" key={field}>{message}</p>)}
                </div>}

                {/* Form Top Banner */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-2xl bg-card border border-border shadow-xs">
                  <div>
                    <h3 data-testid={linkImportEnabled ? undefined : 'product-manual-mode'} className="text-sm font-bold text-ink flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-primary" />
                      Nhập thông tin sản phẩm trực tiếp
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Dữ liệu bạn nhập sẽ được lưu và chuyển ngay sang bước <strong>Thiết lập creative</strong>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!demo && <Button
                      type="button"
                      data-testid="product-verified-prefill"
                      variant="outline"
                      size="sm"
                      onClick={handlePrefillVerifiedProduct}
                      className="h-auto min-h-8 whitespace-normal text-xs font-semibold rounded-lg px-3.5"
                    >
                      Điền CeraVe từ nguồn hãng
                    </Button>}
                    {demo && <Button
                      type="button"
                      data-testid="product-prefill"
                      size="sm"
                      onClick={handlePrefillManualSample}
                      className="h-8 text-xs font-bold bg-primary hover:bg-primary-hover active:bg-primary-active text-white rounded-lg px-3.5 shadow-xs cursor-pointer transition-colors"
                    >
                      Điền mẫu Nuvia
                    </Button>}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Đặt lại form sản phẩm"
                      onClick={handleResetManualForm}
                      className="h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-ink hover:bg-surface-subtle"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Primary Fields Card */}
                <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-sm">

                  {/* Row 1: Tên sản phẩm & Thương hiệu */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-foreground mb-1.5">
                        Tên sản phẩm <span className="text-primary">*</span>
                      </label>
                      <Input
                        data-testid="product-name"
                        type="text"
                        value={manualForm.name}
                        onChange={(e) => {
                          setManualForm((prev) => ({ ...prev, name: e.target.value }));
                          if (validationErrors.name) {
                            setValidationErrors((prev) => {
                              const next = { ...prev };
                              delete next.name;
                              return next;
                            });
                          }
                        }}
                        placeholder="Nuvia Ceramide Barrier Cream"
                        className={cn(
                          "h-10 text-sm rounded-xl",
                          validationErrors.name && "border-red-400 focus:border-red-500 focus:ring-red-400/20 focus-visible:border-red-500 focus-visible:ring-red-400/20"
                        )}
                      />
                      {validationErrors.name && (
                        <p role="alert" className="mt-1 text-[11.5px] text-red-600 flex items-center gap-1">
                          <AlertCircle className="h-3.5 w-3.5" /> {validationErrors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-ink mb-1.5">
                        Thương hiệu {!demo && <span className="text-primary">*</span>}
                      </label>
                      <Input
                        data-testid="product-brand"
                        type="text"
                        value={manualForm.brand}
                        onChange={(e) => setManualForm((prev) => ({ ...prev, brand: e.target.value }))}
                        placeholder="Nuvia, Cocoon, La Roche-Posay"
                        className="h-10 text-sm rounded-xl"
                      />
                    </div>
                  </div>

                  {/* Row 2: Danh mục & Giá */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-ink mb-1.5">
                        Danh mục sản phẩm
                      </label>
                      {!demo && <select aria-label="Nhóm sản phẩm" value={manualForm.family} onChange={e => setManualForm(prev => ({ ...prev, family: e.target.value as 'Skincare' | 'Cosmetics' }))} className="mb-2 w-full rounded-xl border border-border bg-card p-2 text-sm">
                        <option value="Skincare">Skincare</option><option value="Cosmetics">Cosmetics</option>
                      </select>}
                      <Input
                        type="text"
                        value={manualForm.category}
                        onChange={(e) => setManualForm((prev) => ({ ...prev, category: e.target.value }))}
                        placeholder="Kem dưỡng ẩm / Serum"
                        className="h-10 text-sm rounded-xl mb-1.5"
                      />
                      <div className="flex flex-wrap gap-1">
                        {categorySuggestions.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setManualForm((prev) => ({ ...prev, category: cat }))}
                            className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-ink hover:bg-surface-alt/90 border border-border/70"
                          >
                            + {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-ink mb-1.5">
                        Giá sản phẩm
                      </label>
                      <Input
                        type="text"
                        value={manualForm.price}
                        onChange={(e) => setManualForm((prev) => ({ ...prev, price: e.target.value }))}
                        placeholder="349.000đ"
                        className="h-10 text-sm rounded-xl"
                      />
                    </div>
                  </div>

                  {/* Row 3: Khách hàng mục tiêu */}
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5">
                      Khách hàng mục tiêu (Target Audience)
                    </label>
                    <Input
                      type="text"
                      value={manualForm.targetAudience}
                      onChange={(e) => setManualForm((prev) => ({ ...prev, targetAudience: e.target.value }))}
                      placeholder="Nữ 22-35 tuổi, da nhạy cảm, da đang treatment cần phục hồi"
                      className="h-10 text-sm rounded-xl"
                    />
                  </div>

                  {/* Row 4: Mô tả ngắn sản phẩm */}
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5">
                      Mô tả ngắn sản phẩm <span className="text-primary">*</span>
                    </label>
                    <Textarea
                      data-testid="product-description"
                      rows={3}
                      value={manualForm.description}
                      onChange={(e) => {
                        setManualForm((prev) => ({ ...prev, description: e.target.value }));
                        if (validationErrors.description) {
                          setValidationErrors((prev) => {
                            const next = { ...prev };
                            delete next.description;
                            return next;
                          });
                        }
                      }}
                      placeholder="Mô tả công dụng cốt lõi, cảm giác khi dùng và điểm khác biệt của sản phẩm..."
                      className={cn(
                        "text-sm rounded-xl resize-none",
                        validationErrors.description && "border-red-400 focus:border-red-500 focus:ring-red-400/20 focus-visible:border-red-500 focus-visible:ring-red-400/20"
                      )}
                    />
                    {validationErrors.description && (
                      <p role="alert" className="mt-1 text-[11.5px] text-red-600 flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5" /> {validationErrors.description}
                      </p>
                    )}
                  </div>

                  {/* Row 5: Lợi ích chính (Chips tag input) */}
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5">
                      Lợi ích chính {demo && <span className="text-primary">*</span>}
                    </label>
                    <div className="flex items-center gap-2 mb-2">
                      <Input
                        type="text"
                        value={benefitInput}
                        onChange={(e) => setBenefitInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addBenefit(benefitInput);
                          }
                        }}
                        placeholder="Cấp ẩm sâu, Phục hồi da..."
                        className="min-w-0 h-9 text-xs sm:text-sm rounded-xl flex-1"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => addBenefit(benefitInput)}
                        className="h-9 text-xs font-semibold rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" /> Thêm
                      </Button>
                    </div>

                    {/* Selected benefits chips */}
                    <div className="flex flex-wrap gap-1.5 mb-2 min-h-[30px] p-2 rounded-xl bg-surface-alt/40 border border-border/60">
                      {manualForm.benefits.length === 0 ? (
                        <span className="text-xs text-muted-foreground/70 italic">Chưa có lợi ích nào được thêm</span>
                      ) : (
                        manualForm.benefits.map((benefit, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded-lg bg-surface-raised border border-border px-2.5 py-1 text-xs font-medium text-foreground shadow-2xs"
                          >
                            {benefit}
                            <button
                              type="button"
                              onClick={() => removeBenefit(idx)}
                              className="text-muted-foreground hover:text-foreground ml-0.5"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>

                    {/* Quick Suggestions */}
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      <span className="text-[11px] text-muted-foreground mr-1">Gợi ý nhanh:</span>
                      {benefitSuggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => addBenefit(sug)}
                          className="rounded-md bg-surface-interactive px-2 py-0.5 text-[11px] font-medium text-foreground-secondary hover:bg-surface-hover hover:text-foreground border border-border transition-colors"
                        >
                          + {sug}
                        </button>
                      ))}
                    </div>
                    {validationErrors.benefits && (
                      <p role="alert" className="mt-1.5 text-[11.5px] text-red-600 flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5" /> {validationErrors.benefits}
                      </p>
                    )}
                  </div>

                  {/* Row 6: Hình ảnh sản phẩm (Product Images) */}
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1.5">
                      Hình ảnh sản phẩm {demo && <span className="text-primary">*</span>}
                    </label>
                    <p className="text-xs text-muted-foreground mb-3">
                      {demo ? 'Chọn hình ảnh sản phẩm chính hoặc nhập URL ảnh chất lượng cao.' : 'Ảnh tải lên từ máy tính (PNG, JPG, WebP tối đa 10MB) sẽ được lưu làm ảnh chính của dự án; giá bán và URL ảnh ngoài chưa được lưu qua API.'}
                    </p>

                    {/* Preset Images Grid */}
                    {demo && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3">
                      {demoProducts.map((p) => {
                        const isChosen = manualForm.selectedImage === p.image && !manualForm.customImageUrl;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setManualForm((prev) => ({ ...prev, selectedImage: p.image, customImageUrl: '' }))}
                            className={cn(
                              "relative flex flex-col items-center rounded-xl border p-2 text-center transition-all cursor-pointer group",
                              isChosen
                                ? "border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card ring-1 ring-primary/20 bg-white dark:bg-card"
                                : "border-border/80 bg-white dark:bg-card hover:border-primary/40 hover:shadow-xs"
                            )}
                          >
                            <div className="w-full aspect-square rounded-lg overflow-hidden bg-card mb-1.5">
                              <img src={p.image} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                            </div>
                            <span className="text-[11px] font-semibold text-foreground line-clamp-1">{p.name}</span>
                            {isChosen && (
                              <span className="absolute top-1 right-1 bg-primary text-primary-foreground rounded-full p-0.5 shadow-sm">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>}

                    {/* Hidden file input */}
                    <input
                      type="file"
                      ref={fileInputRef}
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageFileUpload}
                    />

                    {/* Upload from machine & Custom Image URL */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 gap-2 rounded-xl border-dashed border-primary/50 bg-primary/[0.04] text-primary hover:bg-primary/10 hover:border-primary px-3.5 text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Tải ảnh từ máy tính
                      </Button>

                      <div className="relative min-w-0 flex-1 flex items-center gap-2">
                        <Input
                          type="url"
                          value={manualForm.customImageUrl}
                          onChange={(e) => {
                            if (previewObjectUrlRef.current) { URL.revokeObjectURL(previewObjectUrlRef.current); previewObjectUrlRef.current = null; }
                            setSelectedImageFile(null);
                            setManualForm((prev) => ({ ...prev, customImageUrl: e.target.value }));
                          }}
                          placeholder="Hoặc dán URL hình ảnh online (https://...)"
                          className="min-w-0 h-9 text-xs sm:text-sm rounded-xl flex-1"
                        />
                        {manualForm.customImageUrl && (
                          <div className="relative h-9 w-9 rounded-xl border overflow-hidden shrink-0 group">
                            <img src={manualForm.customImageUrl} alt="Preview" className="h-full w-full object-cover" />
                            <button
                              type="button"
                              onClick={() => {
                                if (previewObjectUrlRef.current) { URL.revokeObjectURL(previewObjectUrlRef.current); previewObjectUrlRef.current = null; }
                                setSelectedImageFile(null);
                                if (fileInputRef.current) fileInputRef.current.value = '';
                                setManualForm((prev) => ({ ...prev, customImageUrl: '', selectedImage: demo ? demoProducts[1].image : '' }));
                              }}
                              className="absolute inset-0 bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                              title="Xóa ảnh tùy chỉnh"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Progressive Disclosure: Thêm thông tin chi tiết */}
                <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedDetails(!showAdvancedDetails)}
                    className="w-full flex items-center justify-between p-4 sm:p-5 text-left font-bold text-ink hover:bg-surface-alt/50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" />
                      <span className="text-sm">Thêm thông tin chi tiết (Thành phần, Claims, Đánh giá)</span>
                      <span className="text-xs font-normal text-muted-foreground">({showAdvancedDetails ? 'Thu gọn' : 'Mở rộng'})</span>
                    </div>
                    {showAdvancedDetails ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>

                  {showAdvancedDetails && (
                    <div className="p-5 sm:p-6 border-t border-border space-y-5 bg-surface-alt/20 animate-in fade-in-50 duration-200">

                      {/* Thành phần nổi bật */}
                      <div>
                        <label className="block text-xs font-bold text-foreground mb-1.5">
                          Thành phần nổi bật (Ingredients)
                        </label>
                        <div className="flex items-center gap-2 mb-2">
                          <Input
                            type="text"
                            value={ingredientInput}
                            onChange={(e) => setIngredientInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addIngredient(ingredientInput);
                              }
                            }}
                            placeholder="Nhập thành phần và nhấn Enter (Ceramide, Panthenol...)"
                            className="min-w-0 h-9 text-xs sm:text-sm rounded-xl flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => addIngredient(ingredientInput)}
                            className="h-9 text-xs font-semibold rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Thêm
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mb-2 min-h-[30px] p-2 rounded-xl bg-surface-alt/40 border border-border/60">
                          {manualForm.ingredients.length === 0 ? (
                            <span className="text-xs text-muted-foreground/70 italic">Chưa có thành phần nào</span>
                          ) : (
                            manualForm.ingredients.map((ing, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded-lg bg-accent/15 border border-accent/30 px-2.5 py-1 text-xs font-semibold text-[#92540A] dark:text-gold"
                              >
                                {ing}
                                <button type="button" onClick={() => removeIngredient(idx)} className="text-[#92540A]/70 dark:text-gold/70 hover:text-[#92540A] dark:hover:text-gold ml-0.5">
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[11px] text-muted-foreground mr-1">Gợi ý:</span>
                          {ingredientSuggestions.map((ing) => (
                            <button
                              key={ing}
                              type="button"
                              onClick={() => addIngredient(ing)}
                              className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-ink border border-border/70"
                            >
                              + {ing}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Claims / Tuyên bố sản phẩm - Indian Red subtle */}
                      <div>
                        <label className="block text-xs font-bold text-ink mb-1.5">
                          Claims / Tuyên bố sản phẩm
                        </label>
                        <div className="flex items-center gap-2 mb-2">
                          <Input
                            type="text"
                            value={claimInput}
                            onChange={(e) => setClaimInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addClaim(claimInput);
                              }
                            }}
                            placeholder="Nhập claim (Phục hồi hàng rào da sau 7 ngày...)"
                            className="min-w-0 h-9 text-xs sm:text-sm rounded-xl flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => addClaim(claimInput)}
                            className="h-9 text-xs font-semibold rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Thêm
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mb-2 min-h-[30px] p-2 rounded-xl bg-surface-alt/40 border border-border/60">
                          {manualForm.claims.length === 0 ? (
                            <span className="text-xs text-muted-foreground/70 italic">Chưa có claim nào</span>
                          ) : (
                            manualForm.claims.map((claim, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded-lg bg-surface-raised border border-border px-2.5 py-1 text-xs font-medium text-foreground"
                              >
                                {claim}
                                <button type="button" onClick={() => removeClaim(idx)} className="text-muted-foreground hover:text-foreground ml-0.5">
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[11px] text-muted-foreground mr-1">Gợi ý:</span>
                          {claimSuggestions.map((claim) => (
                            <button
                              key={claim}
                              type="button"
                              onClick={() => addClaim(claim)}
                              className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-ink border border-border/70"
                            >
                              + {claim}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {submission.status !== 'idle' && submission.status !== 'succeeded' ? (
                  <div data-testid="product-submission-status" role="status" aria-live="polite"
                    className="rounded-2xl border border-border bg-card p-5">
                    <p className="text-sm text-foreground">{submission.message}</p>
                    {!submission.isPending && !['failed', 'cancelled'].includes(submission.status) ? (
                      <Button type="button" variant="outline" className="mt-3" onClick={() => { void submission.resume(); }}>
                        {submission.status === 'waiting' ? 'Kiểm tra tiến trình' : 'Thử lại cùng công việc'}
                      </Button>
                    ) : null}
                    {submission.projectId && !submission.isPending ? (
                      <Button type="button" variant="ghost" className="mt-3" onClick={() => navigate(`/app/projects/${submission.projectId}/product?review=legacy`)}>
                        Xem Hồ sơ sản phẩm
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {/* Primary Form Submission Actions */}
                <div className="flex flex-col lg:flex-row lg:flex-wrap items-center justify-between gap-4 pt-4 border-t border-border">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Chuyển sang Thiết lập creative sau khi Hồ sơ sản phẩm được tạo và xác nhận</span>
                  </div>

                  <div className="flex min-w-0 flex-col items-center gap-3 w-full sm:w-auto sm:flex-row">
                    {linkImportEnabled && <Button
                      type="button"
                      variant="outline"
                      onClick={() => setInputMode('link')}
                      className="w-full sm:w-auto sm:flex-none h-11 rounded-xl text-xs font-semibold text-ink"
                    >
                      Dùng liên kết thay thế
                    </Button>}
                    <Button
                      type="submit"
                      data-testid="product-submit"
                      disabled={submission.isPending}
                      className="w-full sm:w-auto sm:flex-none min-w-0 min-h-11 h-auto whitespace-normal py-3 px-4 sm:px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs sm:text-sm font-bold shadow-md shadow-primary/25 cursor-pointer"
                    >
                      {submission.isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                          <span>{submission.status === 'submitting' ? 'Đang lưu thông tin…' : 'Đang tạo Hồ sơ sản phẩm…'}</span>
                        </>
                      ) : (
                        <>
                          <span>{submission.status === 'failed' || submission.status === 'cancelled' ? 'Tạo lại Hồ sơ sản phẩm' : 'Tiếp tục sang Thiết lập creative'}</span>
                          <ArrowRight className="h-4 w-4 ml-1.5" />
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
