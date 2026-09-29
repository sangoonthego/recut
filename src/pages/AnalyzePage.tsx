import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Edit2,
  Plus,
  X,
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
  ArrowLeft,
  ArrowRight,
  Check,
  FileEdit,
  CirclePlay,
  Loader2,
  RefreshCw,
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
import {
  useConfirmProductProfile,
  useProductProfileState,
  useRegenerateProductProfile,
  useRetryProductProfile,
  useUpdateProduct,
} from '@/api/product-profile-hooks';
import { productProfileWorkspaceView } from '@/api/product-profile';
import { supportReference, toUserFacingError } from '@/api/errors';

export function AnalyzePage() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const isServerProfile = projectId !== 'demo';
  const profileState = useProductProfileState(isServerProfile ? projectId : undefined);
  const confirmProfile = useConfirmProductProfile(projectId);
  const retryProfile = useRetryProductProfile(projectId);
  const updateProduct = useUpdateProduct(projectId);
  const regenerateProfile = useRegenerateProductProfile(projectId);
  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const productProfile = useReCutStore((state) => state.productProfile);
  const setProductProfile = useReCutStore((state) => state.setProductProfile);

  // Set mode to generation & step 2
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(2);
  }, [setProjectMode, setCurrentStep]);

  // Main state holding extracted product analysis data
  const [data, setData] = useState<ExtractedProductInfo>(productProfile || demoNuviaProductAnalysis);
  const [activeHeroAssetId, setActiveHeroAssetId] = useState<string>(data.assets[0].id);

  // Edit Modals
  const [isEditInfoOpen, setIsEditInfoOpen] = useState(false);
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

  useEffect(() => {
    if (!isServerProfile || !profileState.data) return;
    const restored = productProfileWorkspaceView(profileState.data);
    if (!restored) return;
    setData(restored);
    setActiveHeroAssetId(restored.assets[0].id);
    setEditForm({ name: restored.name, brand: restored.brand, category: restored.category,
      price: restored.price, description: restored.description });
  }, [isServerProfile, profileState.data]);

  // Currently active hero asset
  const activeHeroAsset = data.assets.find((a) => a.id === activeHeroAssetId) || data.assets[0];

  // Handlers for chip removal
  const handleRemoveBenefit = (index: number) => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
    setData((prev) => ({
      ...prev,
      benefits: prev.benefits.filter((_, i) => i !== index),
      signals: { ...prev.signals, benefits: Math.max(0, prev.benefits.length - 1) },
    }));
    toast.success('Đã xóa lợi ích');
  };

  const handleRemoveClaim = (index: number) => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
    setData((prev) => ({
      ...prev,
      claims: prev.claims.filter((_, i) => i !== index),
      signals: { ...prev.signals, claims: Math.max(0, prev.claims.length - 1) },
    }));
    toast.success('Đã xóa claim');
  };

  const handleRemoveIngredient = (index: number) => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
    setData((prev) => ({
      ...prev,
      ingredients: prev.ingredients.filter((_, i) => i !== index),
      signals: { ...prev.signals, ingredients: Math.max(0, prev.ingredients.length - 1) },
    }));
    toast.success('Đã xóa thành phần');
  };

  // Handler for adding new chip
  const handleAddChip = () => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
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

  // Save Info Modal
  const handleSaveInfo = async () => {
    const updated = {
      ...data,
      name: editForm.name,
      brand: editForm.brand,
      category: editForm.category,
      price: editForm.price,
      description: editForm.description,
    };
    if (isServerProfile && profileState.data) {
      let productSaved = false;
      try {
        const product = await updateProduct.mutateAsync({ productId: profileState.data.product.id, input: {
          name: editForm.name,
          brand: editForm.brand,
          productType: editForm.category,
          description: editForm.description,
        } });
        productSaved = true;
        await regenerateProfile.mutateAsync(product.id);
        setIsEditInfoOpen(false);
        toast.success('Đã cập nhật sản phẩm và tạo phiên bản hồ sơ mới.');
      } catch (error) {
        const userError = toUserFacingError(error,
          productSaved ? 'regenerate-product-profile-after-save' : 'update-product');
        if (productSaved) setIsEditInfoOpen(false);
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
      }
      return;
    }
    setData(updated);
    setProductProfile(updated);
    setIsEditInfoOpen(false);
    toast.success('Đã cập nhật thông tin sản phẩm');
  };

  // Navigate to Step 3: Creative Settings
  const handleContinue = async () => {
    if (isServerProfile && profileState.data?.profile) {
      try {
        await confirmProfile.mutateAsync(profileState.data.profile.id);
        toast.success('Hồ sơ sản phẩm đã được xác nhận và lưu trên PostgreSQL.');
      } catch (error) {
        const userError = toUserFacingError(error, 'confirm-product-profile');
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
      }
      return;
    }
    setProductProfile(data);
    toast.success('Chuyển sang bước 3: Thiết lập creative');
    navigate('/app/projects/demo/creative-settings');
  };

  const handleRetryProfile = async (jobId: string) => {
    try {
      await retryProfile.mutateAsync(jobId);
      toast.success('Đã khởi động lại quá trình phân tích.');
    } catch (error) {
      const userError = toUserFacingError(error, 'retry-product-profile');
      toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
    }
  };

  if (isServerProfile && profileState.isError) {
    const userError = toUserFacingError(profileState.error, 'load-product-profile');
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-3xl items-center px-4 py-12">
        <div role="alert" aria-live="assertive" className="w-full rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <RefreshCw className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">{userError.title}</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{userError.message}</p>
          {supportReference(userError) ? <p className="mt-3 text-xs text-muted-foreground">{supportReference(userError)}</p> : null}
          {userError.retryable ? (
            <Button className="mt-5" onClick={() => { void profileState.refetch(); }} disabled={profileState.isFetching}>
              {profileState.isFetching ? 'Đang thử lại…' : 'Thử tải lại'}
            </Button>
          ) : (
            <Button className="mt-5" variant="outline" onClick={() => navigate('/app/projects')}>Về Dự án</Button>
          )}
        </div>
      </div>
    );
  }

  if (isServerProfile && (profileState.isPending || !profileState.data?.profile)) {
    const job = profileState.data?.job;
    const failed = job?.state === 'FAILED_FINAL' || job?.state === 'FAILED_RETRYABLE';
    const jobError = failed && job?.error ? toUserFacingError(job.error, 'regenerate-product-profile') : undefined;
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-3xl items-center px-4 py-12" data-testid="profile-recovery-state">
        <div role={failed ? 'alert' : undefined} aria-live={failed ? 'assertive' : 'polite'} className="w-full rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            {failed ? <RefreshCw className="h-6 w-6" /> : <Loader2 className="h-6 w-6 animate-spin" />}
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">
            {failed ? 'Chưa thể tạo Hồ sơ sản phẩm' : 'Đang tạo Hồ sơ sản phẩm'}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
            {failed ? jobError?.message : 'Thông tin sản phẩm đã được lưu. Bạn có thể tải lại trang; trạng thái công việc sẽ được khôi phục từ PostgreSQL.'}
          </p>
          {jobError && supportReference(jobError) ? <p className="mt-3 text-xs text-muted-foreground">{supportReference(jobError)}</p> : null}
          {job ? <p className="mt-4 text-xs font-semibold text-muted-foreground" data-testid="profile-job-state">{job.state}</p> : null}
          {job?.state === 'FAILED_RETRYABLE' ? (
            <Button className="mt-5" onClick={() => { void handleRetryProfile(job.id); }} disabled={retryProfile.isPending}>
              {retryProfile.isPending ? 'Đang thử lại…' : 'Thử lại cùng công việc'}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-transparent pb-16">
      {/* Top Main Container */}
      <div className="relative mx-auto max-w-[1140px] px-4 pt-4 sm:px-6 lg:px-10">
        {/* Decorative Brand Watermark */}
        <div className="pointer-events-none absolute top-4 right-6 lg:right-10 select-none hidden lg:block text-right pr-2">
          <div className="font-serif italic text-muted-foreground/15 transform -rotate-12 inline-block">
            <span className="block text-2xl leading-tight font-serif">Good</span>
            <span className="block text-2xl leading-tight font-serif -mt-1">Creative</span>
            <span className="block text-xl leading-tight font-serif -mt-1">Brings</span>
            <span className="block text-2xl leading-tight font-serif -mt-1">Good Beauty</span>
          </div>
        </div>

        {/* Stage Eyebrow & Title Area */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-surface-raised px-3 py-1 rounded-full border border-border">
              Bước 2 / 7 · Generation
            </span>
            <h1 data-testid="product-profile-heading" className="mt-2 text-2xl font-bold text-foreground font-heading sm:text-3xl">
              Hồ sơ sản phẩm
            </h1>
            <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
              Kiểm tra và xác nhận dữ liệu sản phẩm trước khi tạo Product DNA và thiết lập creative.
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-2 shrink-0 relative z-10">
            {/* Success Notification Banner */}
            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-400 shadow-xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              {isServerProfile ? <span data-testid="profile-status">{profileState.data?.profile?.status}</span> : null}
              <span>Đã lưu thông tin sản phẩm và tạo Hồ sơ sản phẩm</span>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 mt-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/app/projects/demo/upload')}
                className="h-9 gap-1.5 rounded-xl border-border bg-surface text-foreground hover:bg-surface-interactive text-xs font-semibold shadow-xs"
              >
                <FileEdit className="h-3.5 w-3.5 text-muted-foreground" />
                Nhập thủ công
              </Button>

              <Button
                onClick={handleContinue}
                data-testid="profile-confirm"
                disabled={confirmProfile.isPending || profileState.data?.profile?.status === 'approved'}
                className="h-9 gap-2 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
              >
                <CirclePlay className="h-4 w-4 fill-current text-white" />
                {profileState.data?.profile?.status === 'approved' ? 'Đã xác nhận hồ sơ' : 'Sẵn sàng tạo creative'}
              </Button>

              {isServerProfile && profileState.data?.profile?.status === 'approved' ? (
                <Button
                  onClick={() => navigate(`/app/projects/${projectId}/creative-settings`)}
                  data-testid="continue-creative-setup"
                  className="h-9 gap-2 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  <ArrowRight className="h-4 w-4 text-white" />
                  Tiếp tục thiết lập creative
                </Button>
              ) : null}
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
                      <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary border border-primary/20">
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
                        className="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground border border-border"
                      >
                        {benefit}
                        <button
                          type="button"
                          onClick={() => handleRemoveBenefit(i)}
                          className="text-muted-foreground hover:text-foreground ml-0.5"
                          aria-label={`Xóa ${benefit}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddChipType('benefit')}
                      className="inline-flex items-center gap-1 rounded-md bg-surface-interactive hover:bg-surface-hover text-foreground border border-border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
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
                        className="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground border border-border"
                      >
                        {claim}
                        <button
                          type="button"
                          onClick={() => handleRemoveClaim(i)}
                          className="text-muted-foreground hover:text-foreground ml-0.5"
                          aria-label={`Xóa ${claim}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddChipType('claim')}
                      className="inline-flex items-center gap-1 rounded-md bg-surface-interactive hover:bg-surface-hover text-foreground border border-border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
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
                        className="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground border border-border"
                      >
                        {ing}
                        <button
                          type="button"
                          onClick={() => handleRemoveIngredient(i)}
                          className="text-muted-foreground hover:text-foreground ml-0.5"
                          aria-label={`Xóa ${ing}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddChipType('ingredient')}
                      className="inline-flex items-center gap-1 rounded-md bg-surface-interactive hover:bg-surface-hover text-foreground border border-border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Thêm
                    </button>
                  </div>
                </div>
              </div>

              {/* Sub-section: Review khách hàng */}
              <div className="mt-5 rounded-xl border border-border/80 bg-surface p-4">
                <div className="text-xs font-semibold text-foreground mb-3">Review khách hàng</div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {/* Left Stats Badges */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2.5 py-1 text-xs font-bold text-foreground border border-border">
                      4.8 / 5.0
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ({(data.reviews?.total ?? 128).toLocaleString()} đánh giá)
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground/80 italic">
                    Dữ liệu được tổng hợp tự động từ phản hồi người mua trên sàn thương mại điện tử.
                  </p>
                </div>
              </div>

              {/* Sub-section: Gợi ý creative từ AI (Tag Strip) */}
              <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground mr-2 shrink-0">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Gợi ý creative từ AI
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Heart className="h-3 w-3 text-muted-foreground" />
                    Cream
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Star className="h-3 w-3 text-muted-foreground" />
                    Hydrating
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Shield className="h-3 w-3 text-muted-foreground" />
                    Barrier repair
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Smile className="h-3 w-3 text-muted-foreground" />
                    Sensitive skin
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 hidden sm:block" />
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
                          ? 'border-2 border-border-selected ring-1 ring-border-selected shadow-sm'
                          : 'border-border opacity-70 hover:opacity-100'
                      )}
                    >
                      <img
                        src={thumb.src}
                        alt={thumb.title}
                        className="h-full w-full object-cover"
                      />
                      {isSelected && (
                        <div className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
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
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <ImageIcon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.images}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">ảnh</div>
                  </div>
                </div>

                {/* 2. Lợi ích */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <Sparkles className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.benefits}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">lợi ích</div>
                  </div>
                </div>

                {/* 3. Claim */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <Megaphone className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.claims}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">claim</div>
                  </div>
                </div>

                {/* 4. Review */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground">
                    <MessageSquare className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.reviews}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">review</div>
                  </div>
                </div>

                {/* 5. Thành phần */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <FlaskConical className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.ingredients}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">thành phần</div>
                  </div>
                </div>

                {/* 6. Biến thể */}
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface p-3 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <Boxes className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-ink leading-none">{data.signals.variants}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">biến thể</div>
                  </div>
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
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Đã lưu 2 phút trước
          </div>

          {/* Primary CTA */}
          <Button
            onClick={handleContinue}
            className="h-10 gap-2 rounded-xl bg-primary px-6 text-xs font-bold text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary/90"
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
        <DialogContent className="sm:max-w-lg bg-card rounded-2xl p-6">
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
            <Button onClick={handleSaveInfo} className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl">
              Lưu thay đổi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 3: THÊM MỤC MỚI (LỢI ÍCH / CLAIM / THÀNH PHẦN)   */}
      {/* ======================================================== */}
      <Dialog open={addChipType !== null} onOpenChange={(open) => !open && setAddChipType(null)}>
        <DialogContent className="sm:max-w-sm bg-card rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-ink">
              Thêm {addChipType === 'benefit' ? 'lợi ích phát hiện' : addChipType === 'claim' ? 'claim phát hiện' : 'thành phần chính'}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Input
              placeholder={
                addChipType === 'benefit'
                  ? 'Tăng sinh collagen...'
                  : addChipType === 'claim'
                    ? 'Mờ thâm sau 14 ngày...'
                    : 'Hyaluronic Acid...'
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
            <Button onClick={handleAddChip} className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl">
              Thêm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
