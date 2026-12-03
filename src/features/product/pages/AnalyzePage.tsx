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
  Loader2,
  RefreshCw,
} from 'lucide-react';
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
import { supportReference, toUserFacingError } from '@/api/errors';
import { profileStateIsCurrent, profilePredatesProduct } from '../api/profile-readiness';
import { useProductReview } from '../queries/use-product-review';

export function AnalyzePage() {
  const { navigate, projectId, isServerProfile, search, acceptedJob, referenceMismatch, profileState, confirmProfile, retryProfile, updateProduct, regenerateProfile, data, activeHeroAssetId, setActiveHeroAssetId, activeHeroAsset, isEditInfoOpen, setIsEditInfoOpen, addChipType, setAddChipType, newChipValue, setNewChipValue, editForm, changeEditForm, reloadDraft, closeEdit, conflict, saveError, dirty, handleRemoveBenefit, handleRemoveClaim, handleRemoveIngredient, handleAddChip, handleSaveInfo, handleContinue, handleRetryProfile, startSavedProduct } = useProductReview();
  if (isServerProfile && profileState.isError) {
    const userError = toUserFacingError(profileState.error, 'load-product-profile');
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-3xl items-center px-4 py-12">
        <div role="alert" aria-live="assertive" className="w-full rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <RefreshCw className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">{userError.title}</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">{userError.message}</p>
          {supportReference(userError) ? <p className="mt-3 text-xs text-text-secondary">{supportReference(userError)}</p> : null}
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

  const regenerationRequired = search.get('productChanged') === profileState.data?.product.id;
  const awaitingAccepted = acceptedJob && (profileState.data?.job?.id !== acceptedJob || !profileStateIsCurrent(profileState.data, projectId));
  if (isServerProfile && (profileState.isPending || !profileStateIsCurrent(profileState.data, projectId) || awaitingAccepted || regenerationRequired)) {
    const job = referenceMismatch ? undefined : profileState.data?.job;
    const unscheduled = !referenceMismatch && !profileState.isPending && profileState.data?.product.projectId === projectId
      && (regenerationRequired || !job || job.state === 'SUCCEEDED' && profilePredatesProduct(profileState.data));
    const cancelled = job?.state === 'CANCELLED';
    const failed = cancelled || job?.state === 'FAILED_FINAL' || job?.state === 'FAILED_RETRYABLE';
    const jobError = failed && job?.error ? toUserFacingError(job.error, 'regenerate-product-profile') : undefined;
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-3xl items-center px-4 py-12" data-testid="profile-recovery-state">
        <div role={failed ? 'alert' : undefined} aria-live={failed ? 'assertive' : 'polite'} className="w-full rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            {failed || unscheduled ? <RefreshCw className="h-6 w-6" /> : <Loader2 className="h-6 w-6 animate-spin" />}
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">
            {unscheduled ? 'Sản phẩm đã lưu, chưa có Hồ sơ hiện tại' : cancelled ? 'Đã hủy tạo Hồ sơ sản phẩm' : failed ? 'Chưa thể tạo Hồ sơ sản phẩm' : 'Đang tạo Hồ sơ sản phẩm'}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">
            {cancelled ? 'Công việc đã được hủy, chưa có Hồ sơ hoàn tất. Bạn có thể quay lại Dự án để xem hoặc cập nhật sản phẩm.'
              : failed ? jobError?.message : 'Thông tin sản phẩm đã được lưu. Bạn có thể tải lại trang; tiến trình phân tích sẽ được khôi phục.'}
          </p>
          {jobError && supportReference(jobError) ? <p className="mt-3 text-xs text-text-secondary">{supportReference(jobError)}</p> : null}
          {unscheduled ? <Button className="mt-5" onClick={() => { void startSavedProduct(); }} disabled={regenerateProfile.isPending}>Phân tích sản phẩm đã lưu</Button> : null}
          {job?.state === 'FAILED_FINAL' ? <Button className="mt-5" onClick={() => { void startSavedProduct(); }} disabled={regenerateProfile.isPending}>Phân tích lại sản phẩm đã lưu</Button> : null}
          {saveError ? <p role="alert" className="mt-4 text-sm text-destructive">{saveError}</p> : null}
          {awaitingAccepted ? <Button variant="outline" className="mt-5" disabled={profileState.isFetching} onClick={() => { void profileState.refetch(); }}>Kiểm tra phiên bản mới</Button> : null}
          {job ? <p className="mt-4 text-xs font-semibold text-text-secondary" data-testid="profile-job-state">{job.state}</p> : null}
          {job?.state === 'FAILED_RETRYABLE' ? (
            <Button className="mt-5" onClick={() => { void handleRetryProfile(job.id); }} disabled={retryProfile.isPending}>
              {retryProfile.isPending ? 'Đang thử lại…' : 'Thử lại cùng công việc'}
            </Button>
          ) : null}
          {failed && job?.state !== 'FAILED_RETRYABLE' ? (
            <Button variant="outline" className="mt-5" onClick={() => navigate('/app/projects')}>Về Dự án</Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-transparent pb-16">
      {/* Top Main Container */}
      <div className="relative mx-auto max-w-[1440px] px-4 pt-6 sm:px-6 lg:px-10">
        {/* Decorative Brand Watermark */}
        <div className="pointer-events-none absolute top-4 right-6 lg:right-10 select-none hidden lg:block text-right pr-2">
          <div className="font-sans italic text-text-secondary/15 transform -rotate-12 inline-block">
            <span className="block text-2xl leading-tight font-sans">Good</span>
            <span className="block text-2xl leading-tight font-sans -mt-1">Creative</span>
            <span className="block text-xl leading-tight font-sans -mt-1">Brings</span>
            <span className="block text-2xl leading-tight font-sans -mt-1">Good Beauty</span>
          </div>
        </div>

        {/* Stage Eyebrow & Title Area */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary bg-surface-raised px-3 py-1 rounded-full border border-border">
              Bước 1 / 5 · Sản phẩm
            </span>
            <h1 data-testid="product-profile-heading" className="mt-2 text-2xl font-bold text-foreground font-heading sm:text-3xl">
              Sản phẩm
            </h1>
            <p className="mt-1 text-sm text-text-secondary max-w-2xl">
              AI đã đọc thông tin sản phẩm. Kiểm tra hồ sơ bên dưới và xác nhận để tiếp tục.
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-2 shrink-0 relative z-10">
            {/* Success Notification Banner */}
            <div className="flex items-center gap-2 rounded-xl bg-surface-selected border border-border-selected px-3.5 py-2 text-xs font-semibold text-foreground shadow-xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              {isServerProfile ? <span data-testid="profile-status" data-status={profileState.data?.profile?.status}>{profileState.data?.profile?.status === 'approved' ? 'Đã xác nhận' : 'Chưa xác nhận'}</span> : null}
              <span>Hồ sơ sản phẩm đã được lưu</span>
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
                    reloadDraft();
                    setIsEditInfoOpen(true);
                  }}
                  className="h-8 gap-1.5 rounded-lg border-border text-xs font-medium text-ink hover:bg-surface-alt"
                >
                  <Edit2 className="h-3.5 w-3.5 text-text-secondary" />
                  Chỉnh sửa
                </Button>
              </div>

              {/* Table Rows Grid */}
              <div className="divide-y divide-border rounded-xl border border-border/80 bg-surface text-sm">

                {/* Row 1: Tên sản phẩm & Thương hiệu */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x lg:divide-y lg:divide-x-0 2xl:divide-y-0 2xl:divide-x divide-border">
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">Tên sản phẩm</span>
                    <div className="flex flex-1 items-center justify-between gap-2 overflow-hidden pl-2">
                      <span className="font-semibold text-ink break-words">{data.name}</span>
                      <button
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-text-secondary/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa tên sản phẩm"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">Thương hiệu</span>
                    <div className="flex flex-1 items-center justify-between gap-2 pl-2">
                      <span className="font-semibold text-ink">{data.brand}</span>
                      <button
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-text-secondary/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa thương hiệu"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 2: Danh mục & Giá */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x lg:divide-y lg:divide-x-0 2xl:divide-y-0 2xl:divide-x divide-border">
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">Danh mục</span>
                    <div className="flex flex-1 items-center justify-between gap-2 pl-2">
                      <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary border border-primary/20">
                        {data.category}
                      </span>
                      <button
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-text-secondary/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa danh mục"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">Giá</span>
                    <div className="flex flex-1 items-center justify-between gap-2 pl-2">
                      <span className="font-bold text-ink">{data.price}</span>
                      <button
                        onClick={() => setIsEditInfoOpen(true)}
                        className="text-text-secondary/60 hover:text-ink shrink-0 p-1"
                        aria-label="Chỉnh sửa giá"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 3: Mô tả ngắn */}
                <div className="flex flex-col md:flex-row md:items-start p-3.5 gap-2 md:gap-0">
                  <span className="w-28 shrink-0 text-xs font-medium text-text-secondary pt-0.5">Mô tả ngắn</span>
                  <div className="flex flex-1 items-start justify-between gap-3 pl-0 md:pl-2">
                    <p className="text-xs leading-relaxed text-ink/90 font-normal">{data.description}</p>
                    <button
                      onClick={() => setIsEditInfoOpen(true)}
                      className="text-text-secondary/60 hover:text-ink shrink-0 p-1 mt-0.5"
                      aria-label="Chỉnh sửa mô tả"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Row 4: Lợi ích phát hiện */}
                <div className="flex flex-col md:flex-row md:items-center p-3.5 gap-2 md:gap-0">
                  <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">Lợi ích phát hiện</span>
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
                          className="text-text-secondary hover:text-foreground ml-0.5"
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
                  <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">Claim phát hiện</span>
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
                          className="text-text-secondary hover:text-foreground ml-0.5"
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
                  <span className="w-28 shrink-0 text-xs font-medium text-text-secondary">Thành phần chính</span>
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
                          className="text-text-secondary hover:text-foreground ml-0.5"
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
                {isServerProfile ? <p className="text-xs text-text-secondary">Chưa có review khách hàng được cung cấp trong hồ sơ này.</p> : <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {/* Left Stats Badges */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2.5 py-1 text-xs font-bold text-foreground border border-border">
                      4.8 / 5.0
                    </span>
                    <span className="text-xs text-text-secondary">
                      ({(data.reviews?.total ?? 128).toLocaleString()} đánh giá)
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary/80 italic">
                    Dữ liệu được tổng hợp tự động từ phản hồi người mua trên sàn thương mại điện tử.
                  </p>
                </div>}
              </div>

              {/* Sub-section: Gợi ý creative từ AI (Tag Strip) */}
              <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground mr-2 shrink-0">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    {isServerProfile ? 'Thông tin làm cơ sở creative' : 'Gợi ý creative từ AI'}
                  </div>

                  {isServerProfile ? data.aiTags.map(tag => <span key={tag.id} className="rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs text-text-secondary">{tag.label}</span>) : <>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Heart className="h-3 w-3 text-text-secondary" />
                    Cream
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Star className="h-3 w-3 text-text-secondary" />
                    Hydrating
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Shield className="h-3 w-3 text-text-secondary" />
                    Barrier repair
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    <Smile className="h-3 w-3 text-text-secondary" />
                    Sensitive skin
                  </span></>}

                </div>
                <ChevronRight className="h-4 w-4 text-text-secondary shrink-0 hidden sm:block" />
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
                <span className="text-xs text-text-secondary" data-testid="product-media-summary">
                  {isServerProfile
                    ? data.signals.images > 0
                      ? `${data.signals.images} ảnh đã lưu`
                      : 'Chưa có ảnh được lưu'
                    : `${data.assets.filter((a) => a.selected).length} ảnh được trích xuất`}
                </span>
              </div>

              {/* Large Hero Preview */}
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-surface-alt border border-border shadow-inner">
                {isServerProfile && data.signals.images === 0 ? <div className="flex h-full flex-col items-center justify-center gap-3 p-5 text-center text-text-secondary">
                  <Boxes aria-hidden="true" className="h-10 w-10" />
                  <p className="max-w-xs text-sm">Chưa có hình ảnh sản phẩm được lưu. Nội dung creative dựa trên thông tin trong hồ sơ đã xác nhận.</p>
                </div> : (<>
                  <img
                    data-testid="product-hero-image"
                    src={activeHeroAsset.src}
                    alt={activeHeroAsset.title}
                    className="h-full w-full object-contain bg-surface-alt transition-all duration-300"
                  />
                  {isServerProfile && activeHeroAsset.isHero ? (
                    <span className="absolute top-2.5 left-2.5 rounded-md bg-primary/90 px-2 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-xs">
                      Ảnh chính (Hero)
                    </span>
                  ) : null}
                </>)}

              </div>

              {/* 4 Thumbnails Row */}
              {(!isServerProfile || data.signals.images > 1) && <div className="grid grid-cols-4 gap-2.5 mt-3">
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
              </div>}
            </div>

            {/* 2. TÍN HIỆU ĐÃ TRÍCH XUẤT CARD */}
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <h2 className="text-base font-bold text-ink mb-4">Tín hiệu đã trích xuất</h2>

              <div className="grid grid-cols-2 gap-3">
                {/* 1. Ảnh */}
                <div className="flex min-h-20 items-center gap-2 rounded-xl border border-border/80 bg-surface p-2.5 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <ImageIcon className="h-4 w-4 text-text-secondary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-bold leading-5 tabular-nums text-ink">{data.signals.images}</div>
                    <div className="mt-1 whitespace-nowrap text-xs leading-4 text-text-secondary">ảnh</div>
                  </div>
                </div>

                {/* 2. Lợi ích */}
                <div className="flex min-h-20 items-center gap-2 rounded-xl border border-border/80 bg-surface p-2.5 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <Sparkles className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-bold leading-5 tabular-nums text-ink">{data.signals.benefits}</div>
                    <div className="mt-1 whitespace-nowrap text-xs leading-4 text-text-secondary">lợi ích</div>
                  </div>
                </div>

                {/* 3. Claim */}
                <div className="flex min-h-20 items-center gap-2 rounded-xl border border-border/80 bg-surface p-2.5 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <Megaphone className="h-4 w-4 text-text-secondary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-bold leading-5 tabular-nums text-ink">{data.signals.claims}</div>
                    <div className="mt-1 whitespace-nowrap text-xs leading-4 text-text-secondary">claim</div>
                  </div>
                </div>

                {/* 4. Review */}
                <div className="flex min-h-20 items-center gap-2 rounded-xl border border-border/80 bg-surface p-2.5 shadow-sm">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground">
                    <MessageSquare className="h-4 w-4 text-text-secondary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-bold leading-5 tabular-nums text-ink">{data.signals.reviews}</div>
                    <div className="mt-1 whitespace-nowrap text-xs leading-4 text-text-secondary">review</div>
                  </div>
                </div>

                {/* 5. Thành phần */}
                <div className="flex min-h-20 items-center gap-2 rounded-xl border border-border/80 bg-surface p-2.5 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <FlaskConical className="h-4 w-4 text-text-secondary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-bold leading-5 tabular-nums text-ink">{data.signals.ingredients}</div>
                    <div className="mt-1 whitespace-nowrap text-xs leading-4 text-text-secondary">thành phần</div>
                  </div>
                </div>

                {/* 6. Biến thể */}
                <div className="flex min-h-20 items-center gap-2 rounded-xl border border-border/80 bg-surface p-2.5 shadow-sm">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised border border-border text-foreground shrink-0">
                    <Boxes className="h-4 w-4 text-text-secondary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-bold leading-5 tabular-nums text-ink">{data.signals.variants}</div>
                    <div className="mt-1 whitespace-nowrap text-xs leading-4 text-text-secondary">biến thể</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* BOTTOM ACTIONS (In-flow directly on the page canvas)    */}
        {/* ======================================================== */}
        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Back button */}
          <Button
            variant="outline"
            onClick={() => navigate('/app/projects')}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-ink shadow-sm hover:bg-surface-alt"
          >
            <ArrowLeft className="h-4 w-4" />
            Về dự án
          </Button>

          {/* Center Autosave status */}
          <div className="flex items-center gap-1.5 text-xs text-text-secondary font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {isServerProfile ? 'Hồ sơ được lưu theo phiên bản' : 'Dữ liệu demo'}
          </div>

          {/* Primary CTA */}
          <Button
            data-testid="profile-confirm"
            disabled={confirmProfile.isPending || updateProduct.isPending || regenerateProfile.isPending || isEditInfoOpen || dirty.current}
            onClick={handleContinue}
            className="h-auto min-h-11 gap-2 whitespace-normal rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            {confirmProfile.isPending ? 'Đang xác nhận…' : profileState.data?.profile?.status === 'approved' ? 'Tiếp tục đến thiết lập creative' : 'Xác nhận sản phẩm & tiếp tục'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: CHỈNH SỬA THÔNG TIN SẢN PHẨM                   */}
      {/* ======================================================== */}
      <Dialog open={isEditInfoOpen} onOpenChange={closeEdit}>
        <DialogContent className="sm:max-w-lg bg-card rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-ink">Chỉnh sửa thông tin sản phẩm</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 text-sm">
            <div>
              <label className="text-xs font-semibold text-text-secondary">Tên sản phẩm</label>
              <Input
                value={editForm.name}
                onChange={(e) => changeEditForm({ ...editForm, name: e.target.value })}
                className="mt-1 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-text-secondary">Thương hiệu</label>
                <Input
                  value={editForm.brand}
                  onChange={(e) => changeEditForm({ ...editForm, brand: e.target.value })}
                  className="mt-1 rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-text-secondary">Danh mục</label>
                <Input
                  value={editForm.category}
                  onChange={(e) => changeEditForm({ ...editForm, category: e.target.value })}
                  className="mt-1 rounded-xl"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-text-secondary">Giá bán</label>
              <Input
                value={editForm.price}
                disabled={isServerProfile}
                onChange={(e) => changeEditForm({ ...editForm, price: e.target.value })}
                className="mt-1 rounded-xl"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-text-secondary">Mô tả ngắn</label>
              <Textarea
                rows={3}
                value={editForm.description}
                onChange={(e) => changeEditForm({ ...editForm, description: e.target.value })}
                className="mt-1 rounded-xl text-xs"
              />
            </div>
          </div>
          {conflict ? <div role="alert" className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">Hồ sơ nguồn đã thay đổi; nháp được giữ. <Button variant="outline" onClick={reloadDraft}>Tải bản mới (bỏ nháp)</Button></div> : null}
          {saveError ? <p role="alert" className="text-sm text-destructive">{saveError}</p> : null}
          {isServerProfile ? <p className="text-xs text-text-secondary">Giá và hình ảnh chưa được API hỗ trợ. Lưu sẽ tạo yêu cầu phân tích mới, chưa phải xác nhận Hồ sơ.</p> : null}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => closeEdit(false)} className="rounded-xl">
              Hủy
            </Button>
            <Button onClick={handleSaveInfo} disabled={conflict || updateProduct.isPending || regenerateProfile.isPending} className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl">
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
