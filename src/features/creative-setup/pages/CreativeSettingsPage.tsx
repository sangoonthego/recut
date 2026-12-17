import { useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  Loader2,
  AlertCircle,
  Save,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { supportReference, toUserFacingError } from '@/api/errors';
import { PublicApiError } from '@/api/client';
import { setupStateMatchesProject } from '../api/setup-readiness';
import { useSetupEditor } from '../queries/use-setup-editor';
import { CreativeConfigCard, CreativeConstraintsCard } from '../ui/CreativeSetupBentoCards';

export function CreativeSettingsPage() {
  const { projectId = 'demo' } = useParams();
  return <CreativeSettingsWorkspace key={projectId} />;
}

function CreativeSettingsWorkspace() {
  const { navigate, projectId, isServerSetup, setupState, saveSetup, confirmSetup, model, isDirty, fieldErrors, isInvalid, newCreativeConstraint, setNewCreativeConstraint, newClaimConstraint, setNewClaimConstraint, handleUpdateSetting, handleAddCreativeConstraint, handleRemoveCreativeConstraint, handleAddClaimConstraint, handleRemoveClaimConstraint, handleSaveDraft, handleContinue } = useSetupEditor();

  // Prerequisite check error state
  if (isServerSetup && (setupState.isError || setupState.data && !setupStateMatchesProject(setupState.data, projectId))) {
    const userError = toUserFacingError(setupState.error ?? new PublicApiError({ code: 'BAD_RESPONSE' }), 'load-creative-setup');
    const isPrerequisiteError = (setupState.error as { code?: string })?.code === 'PROFILE_NOT_CONFIRMED';
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-3xl items-center px-4 py-12">
        <div
          role="alert"
          aria-live="assertive"
          data-testid="setup-prerequisite-alert"
          className="w-full rounded-3xl border border-border bg-card p-8 text-center shadow-sm"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">
            {isPrerequisiteError ? 'Chưa xác nhận Hồ sơ sản phẩm' : userError.title}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">
            {isPrerequisiteError
              ? 'Hồ sơ sản phẩm phải được xác nhận trong bước Sản phẩm trước khi bạn có thể thiết lập creative.'
              : userError.message}
          </p>
          {supportReference(userError) ? (
            <p className="mt-3 text-xs text-text-secondary">{supportReference(userError)}</p>
          ) : null}
          <div className="mt-6 flex items-center justify-center gap-3">
            <Button
              onClick={() => navigate(`/app/projects/${projectId}/product`)}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại Sản phẩm
            </Button>
            {!isPrerequisiteError && userError.retryable ? (
              <Button
                variant="outline"
                onClick={() => { void setupState.refetch(); }}
                disabled={setupState.isFetching}
              >
                {setupState.isFetching ? 'Đang thử lại…' : 'Thử tải lại'}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // Loading state
  if (isServerSetup && setupState.isPending) {
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-3xl items-center px-4 py-12" data-testid="setup-loading">
        <div className="w-full rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">Đang tải thiết lập creative</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">
            Đang khôi phục thiết lập đã lưu…
          </p>
        </div>
      </div>
    );
  }

  const isApproved = model.status === 'approved' && !isDirty;
  const currentVersion = model.version ?? 1;
  const isAngleReady = !isDirty && !isInvalid && Boolean(isServerSetup ? setupState.data?.creativeAngleReady : isApproved);

  return (
    <div className="bg-transparent pb-6">
      <div className="mx-auto max-w-[1440px] px-4 pt-3 sm:px-6 lg:px-10">
        {/* Clean Compact Header (no step pill badge) */}
        <div className="flex flex-col gap-2.5 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <h1 data-testid="setup-heading" className="font-heading text-2xl font-bold text-foreground sm:text-[28px]">
              Thiết lập creative
            </h1>
            <p className="text-sm text-text-secondary">
              Xác định ràng buộc, thời lượng, định dạng và CTA trước khi xây dựng góc nội dung.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isServerSetup ? (
              <span
                data-testid="setup-status"
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-xs',
                  isApproved
                    ? 'border-success/20 bg-success/10 text-success'
                    : 'border-warning/20 bg-warning/10 text-warning',
                )}
              >
                {isApproved ? <CheckCircle2 className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Phiên bản {currentVersion} ({isDirty ? 'Đang chỉnh sửa' : isApproved ? 'Đã xác nhận' : 'Bản nháp'})
              </span>
            ) : null}

            {isAngleReady ? (
              <span
                data-testid="angle-ready-badge"
                className="flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1.5 text-xs font-bold text-primary shadow-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Có thể chọn hướng sáng tạo
              </span>
            ) : null}
          </div>
        </div>

        {/* Balanced 2-Column Bento Grid */}
        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <CreativeConfigCard
              model={model}
              isServerSetup={isServerSetup}
              fieldErrors={fieldErrors}
              onUpdate={handleUpdateSetting}
            />
          </div>

          <div className="lg:col-span-5">
            <CreativeConstraintsCard
              model={model}
              fieldErrors={fieldErrors}
              newCreativeConstraint={newCreativeConstraint}
              setNewCreativeConstraint={setNewCreativeConstraint}
              newClaimConstraint={newClaimConstraint}
              setNewClaimConstraint={setNewClaimConstraint}
              onAddCreative={handleAddCreativeConstraint}
              onRemoveCreative={handleRemoveCreativeConstraint}
              onAddClaim={handleAddClaimConstraint}
              onRemoveClaim={handleRemoveClaimConstraint}
              onNotesChange={(val) => handleUpdateSetting('notes', val)}
            />
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="mt-5 flex flex-col items-center justify-between gap-3 border-t border-border/60 pt-4 sm:flex-row">
          <Button
            variant="outline"
            onClick={() => navigate(`/app/projects/${projectId}/product`)}
            className="h-11 cursor-pointer gap-2 rounded-xl border-border bg-surface px-5 text-sm font-semibold text-foreground shadow-sm hover:bg-surface-interactive"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Sản phẩm
          </Button>

          <div className="flex flex-wrap items-center gap-3">
            {isServerSetup ? (
              <Button
                data-testid="setup-save-draft"
                variant="outline"
                onClick={handleSaveDraft}
                disabled={isInvalid || saveSetup.isPending || confirmSetup.isPending || (model.status === 'approved' && !isDirty)}
                className="h-11 cursor-pointer gap-2 rounded-xl border-border bg-surface px-5 text-sm font-semibold text-foreground shadow-sm hover:bg-surface-interactive"
              >
                {saveSetup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Lưu bản nháp
              </Button>
            ) : null}

            <Button
              data-testid="setup-continue"
              disabled={isInvalid || saveSetup.isPending || confirmSetup.isPending}
              onClick={handleContinue}
              className="h-11 cursor-pointer gap-2 whitespace-normal rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary-hover active:bg-primary-active"
            >
              {(saveSetup.isPending || confirmSetup.isPending) ? 'Đang xác nhận…' : 'Xác nhận thiết lập & tiếp tục'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
