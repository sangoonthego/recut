import {
  CheckCircle2,
  ArrowRight,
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
import { supportReference, toUserFacingError } from '@/api/errors';
import { profileStateIsCurrent, profilePredatesProduct } from '../api/profile-readiness';
import { useProductReview } from '../queries/use-product-review';
import { ProductIdentityCard, ProductSupportColumn } from '../ui/ProductBentoCards';
import { VndPriceInput } from '../ui/VndPriceInput';

export function AnalyzePage() {
  const { navigate, projectId, isServerProfile, search, acceptedJob, referenceMismatch, profileState, confirmProfile, retryProfile, updateProduct, updateCommercial, regenerateProfile, data, activeHeroAssetId, setActiveHeroAssetId, activeHeroAsset, isEditInfoOpen, setIsEditInfoOpen, addChipType, setAddChipType, newChipValue, setNewChipValue, editForm, changeEditForm, reloadDraft, closeEdit, conflict, saveError, dirty, handleRemoveBenefit, handleRemoveClaim, handleRemoveIngredient, handleAddChip, handleSaveInfo, handleContinue, handleRetryProfile, startSavedProduct } = useProductReview();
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
    <div className="bg-transparent pb-4">
      {/* Main Container */}
      <div className="relative mx-auto max-w-[1440px] px-4 pt-2 sm:px-6 lg:px-10">
        {/* Compact Stage Header */}
        <div className="flex flex-col gap-2 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
            <h1 data-testid="product-profile-heading" className="text-2xl font-bold text-foreground font-heading sm:text-[26px]">
              Sản phẩm
            </h1>
            <p className="text-[13px] text-text-secondary">
              AI đã đọc thông tin sản phẩm. Kiểm tra hồ sơ bên dưới và xác nhận để tiếp tục.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 rounded-xl border border-border-selected bg-surface-selected px-3 py-1.5 text-xs font-semibold text-foreground shadow-xs">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            {isServerProfile ? (
              <span data-testid="profile-status" data-status={profileState.data?.profile?.status}>
                {profileState.data?.profile?.status === 'approved' ? 'Đã xác nhận' : 'Chưa xác nhận'}
              </span>
            ) : null}
            <span>Hồ sơ sản phẩm đã được lưu</span>
          </div>
        </div>

        {/* Balanced 2-Column Bento Grid */}
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <ProductIdentityCard
              data={data}
              onEdit={() => {
                reloadDraft();
                setIsEditInfoOpen(true);
              }}
              onRemoveBenefit={handleRemoveBenefit}
              onRemoveClaim={handleRemoveClaim}
              onRemoveIngredient={handleRemoveIngredient}
              onAddChip={setAddChipType}
            />
          </div>

          <div className="lg:col-span-5">
            <ProductSupportColumn
              projectId={projectId}
              isServerProfile={isServerProfile}
              data={data}
              activeHeroAssetId={activeHeroAssetId}
              activeHeroAsset={activeHeroAsset}
              onSelectHeroAsset={setActiveHeroAssetId}
            />
          </div>
        </div>

        {/* Compact Bottom Action Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {isServerProfile ? 'Hồ sơ được lưu theo phiên bản' : 'Dữ liệu demo'}
          </div>

          <Button
            data-testid="profile-confirm"
            disabled={confirmProfile.isPending || updateProduct.isPending || updateCommercial.isPending || regenerateProfile.isPending || isEditInfoOpen || dirty.current}
            onClick={handleContinue}
            className="h-10 gap-2 whitespace-normal rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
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
              <label htmlFor="edit-product-price" className="text-xs font-semibold text-text-secondary">Giá bán</label>
              <VndPriceInput
                id="edit-product-price"
                placeholder="349.000 vnđ"
                value={editForm.price}
                onValueChange={(nextPrice) => changeEditForm({ ...editForm, price: nextPrice })}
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
          {isServerProfile ? <p className="text-xs text-text-secondary">Lưu thay đổi tên, thương hiệu, danh mục hoặc mô tả sẽ tạo yêu cầu phân tích mới, chưa phải xác nhận Hồ sơ. Giá bán được lưu trực tiếp.</p> : null}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => closeEdit(false)} className="rounded-xl">
              Hủy
            </Button>
            <Button onClick={handleSaveInfo} disabled={conflict || updateProduct.isPending || updateCommercial.isPending || regenerateProfile.isPending} className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl">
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
