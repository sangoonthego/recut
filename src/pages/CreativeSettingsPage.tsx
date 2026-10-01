import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Sliders,
  Info,
  Check,
  CheckCircle2,
  Sparkles,
  Shield,
  Star,
  Smile,
  Heart,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Plus,
  X,
  RefreshCw,
  Loader2,
  AlertCircle,
  Save,
  Tag,
  FileCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  demoProductDnaSummary,
  type CreativeSettings,
} from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';
import {
  useCreativeSetupState,
  useSaveCreativeSetup,
  useConfirmCreativeSetup,
} from '@/api/creative-setup-hooks';
import { useProductProfileState } from '@/api/product-profile-hooks';
import {
  creativeSetupWorkspaceView,
  creativeSetupInputFromView,
  type CreativeSetupWorkspaceModel,
} from '@/api/creative-setup';
import { supportReference, toUserFacingError } from '@/api/errors';

// Platform icons
function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.589 6.686a4.793 4.793 0 0 1-3.77-4.245V2h-3.445v13.672a2.896 2.896 0 0 1-2.887 2.887 2.896 2.896 0 0 1-2.887-2.887 2.896 2.896 0 0 1 2.887-2.887c.294 0 .573.045.836.126V9.421a6.347 6.347 0 0 0-.836-.056A6.34 6.34 0 0 0 3.14 15.704a6.34 6.34 0 0 0 6.347 6.348 6.34 6.34 0 0 0 6.347-6.348V8.307a8.212 8.212 0 0 0 4.755 1.503v-3.124h-1z" />
    </svg>
  );
}

function MetaReelsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

function YouTubeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

const TONE_OPTIONS: Array<CreativeSettings['tone']> = [
  'Chuyên nghiệp',
  'Luxury',
  'Thân thiện',
  'Clinical',
  'Năng động',
  'Tối giản',
];

const DURATION_OPTIONS: Array<CreativeSettings['duration']> = ['15s', '30s', '45s'];
const FORMAT_OPTIONS: Array<CreativeSettings['format']> = ['9:16', '1:1', '16:9'];
const OBJECTIVE_OPTIONS: Array<CreativeSettings['objective']> = ['Chuyển đổi', 'Nhận biết', 'Click'];

const DEFAULT_CTA_SUGGESTIONS = [
  'Mua ngay nhận ưu đãi 30%',
  'Trải nghiệm da ẩm mượt ngay',
  'Đặt hàng chính hãng hôm nay',
  'Nhận quà tặng độc quyền',
];

const DEFAULT_CREATIVE_CONSTRAINTS = [
  'Xuất hiện sản phẩm trong 3s đầu',
  'Phụ đề chữ lớn, độ tương phản cao',
  'Không giật gân, phản cảm',
];

const DEFAULT_CLAIM_CONSTRAINTS = [
  'Không cam kết khỏi mụn 100%',
  'Tuân thủ quy định quảng cáo mỹ phẩm',
  'Minh bạch nguồn gốc thành phần',
];

export function CreativeSettingsPage() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const isServerSetup = projectId !== 'demo';

  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const localCreativeSettings = useReCutStore((state) => state.creativeSettings);
  const setLocalCreativeSettings = useReCutStore((state) => state.setCreativeSettings);

  // Server state hooks
  const setupState = useCreativeSetupState(isServerSetup ? projectId : undefined);
  const profileState = useProductProfileState(isServerSetup ? projectId : undefined);
  const saveSetup = useSaveCreativeSetup(projectId);
  const confirmSetup = useConfirmCreativeSetup(projectId);

  // Form model
  const [model, setModel] = useState<CreativeSetupWorkspaceModel>(() => ({
    ...localCreativeSettings,
    cta: 'Mua ngay nhận ưu đãi 30%',
    creativeConstraints: [...DEFAULT_CREATIVE_CONSTRAINTS],
    claimSafetyConstraints: [...DEFAULT_CLAIM_CONSTRAINTS],
    notes: '',
  }));
  const [isDirty, setIsDirty] = useState(false);
  const isDirtyRef = useRef(false);
  const editRevisionRef = useRef(0);

  // Extra constraints inputs
  const [newCreativeConstraint, setNewCreativeConstraint] = useState('');
  const [newClaimConstraint, setNewClaimConstraint] = useState('');

  // Mode & step sync
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(3);
  }, [setProjectMode, setCurrentStep]);

  // Server state hydration & refresh recovery
  useEffect(() => {
    if (!isServerSetup || !setupState.data?.setup || isDirtyRef.current) return;
    const restored = creativeSetupWorkspaceView(setupState.data);
    if (restored) {
      setModel(restored);
      isDirtyRef.current = false;
      setIsDirty(false);
    }
  }, [isServerSetup, setupState.data]);

  const handleUpdateSetting = <K extends keyof CreativeSetupWorkspaceModel>(key: K, val: CreativeSetupWorkspaceModel[K]) => {
    const updated = { ...model, [key]: val };
    setModel(updated);
    if (isServerSetup) {
      editRevisionRef.current += 1;
      isDirtyRef.current = true;
      setIsDirty(true);
    } else {
      setLocalCreativeSettings({ [key]: val as never });
    }
  };

  const handleAddCreativeConstraint = () => {
    if (!newCreativeConstraint.trim()) return;
    const updated = [...(model.creativeConstraints ?? []), newCreativeConstraint.trim()];
    handleUpdateSetting('creativeConstraints', updated);
    setNewCreativeConstraint('');
  };

  const handleRemoveCreativeConstraint = (index: number) => {
    const updated = (model.creativeConstraints ?? []).filter((_, i) => i !== index);
    handleUpdateSetting('creativeConstraints', updated);
  };

  const handleAddClaimConstraint = () => {
    if (!newClaimConstraint.trim()) return;
    const updated = [...(model.claimSafetyConstraints ?? []), newClaimConstraint.trim()];
    handleUpdateSetting('claimSafetyConstraints', updated);
    setNewClaimConstraint('');
  };

  const handleRemoveClaimConstraint = (index: number) => {
    const updated = (model.claimSafetyConstraints ?? []).filter((_, i) => i !== index);
    handleUpdateSetting('claimSafetyConstraints', updated);
  };

  // Save Draft Handler
  const handleSaveDraft = async () => {
    if (isServerSetup) {
      try {
        const submittedRevision = editRevisionRef.current;
        const input = creativeSetupInputFromView(model);
        const saved = await saveSetup.mutateAsync(input);
        setModel((prev) => ({
          ...prev,
          id: saved.id,
          version: saved.version,
          status: saved.status,
          confirmedAt: saved.confirmedAt,
        }));
        if (editRevisionRef.current === submittedRevision) {
          isDirtyRef.current = false;
          setIsDirty(false);
        }
        toast.success(`Đã lưu thiết lập creative (Phiên bản ${saved.version} - Bản nháp).`);
      } catch (error) {
        const userError = toUserFacingError(error, 'save-creative-setup');
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
      }
      return;
    }
    setLocalCreativeSettings(model);
    toast.success('Đã lưu thiết lập creative.');
  };

  // Confirm Setup Handler
  const handleConfirm = async (): Promise<boolean> => {
    if (isServerSetup) {
      try {
        const submittedRevision = editRevisionRef.current;
        const input = creativeSetupInputFromView(model);
        const saved = await saveSetup.mutateAsync(input);
        const confirmed = await confirmSetup.mutateAsync(saved.id);
        setModel((prev) => ({
          ...prev,
          id: confirmed.id,
          version: confirmed.version,
          status: confirmed.status,
          confirmedAt: confirmed.confirmedAt,
        }));
        if (editRevisionRef.current === submittedRevision) {
          isDirtyRef.current = false;
          setIsDirty(false);
        }
        toast.success(`Phiên bản ${confirmed.version} đã được xác nhận. CREATIVE_ANGLE_READY = YES.`);
        return true;
      } catch (error) {
        const userError = toUserFacingError(error, 'confirm-creative-setup');
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
        return false;
      }
    }
    setLocalCreativeSettings(model);
    toast.success('Thiết lập creative đã được xác nhận.');
    return true;
  };

  // Continue to Next Step (Creative Angle)
  const handleContinue = async () => {
    if (isServerSetup) {
      if (model.status !== 'approved' || isDirty) {
        const confirmed = await handleConfirm();
        if (!confirmed) return;
      }
      navigate(`/app/projects/${projectId}/angles`);
      return;
    }
    setLocalCreativeSettings(model);
    toast.success('Chuyển sang bước 4: Chọn góc nội dung');
    navigate('/app/projects/demo/angles');
  };

  // Prerequisite check error state
  if (isServerSetup && setupState.isError) {
    const userError = toUserFacingError(setupState.error, 'load-creative-setup');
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
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
            {isPrerequisiteError
              ? 'Hồ sơ sản phẩm phải được xác nhận ở Bước 2 trước khi bạn có thể thiết lập creative.'
              : userError.message}
          </p>
          {supportReference(userError) ? (
            <p className="mt-3 text-xs text-muted-foreground">{supportReference(userError)}</p>
          ) : null}
          <div className="mt-6 flex items-center justify-center gap-3">
            <Button
              onClick={() => navigate(`/app/projects/${projectId}/analyze`)}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại Bước 2 (Hồ sơ sản phẩm)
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
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
            Đang khôi phục trạng thái từ PostgreSQL…
          </p>
        </div>
      </div>
    );
  }

  const isApproved = model.status === 'approved';
  const currentVersion = model.version ?? 1;
  const isAngleReady = Boolean(isServerSetup ? setupState.data?.creativeAngleReady : isApproved);

  // Derived Product Insight Summary for Right Column
  const profileFacts = profileState.data?.profile?.facts;
  const productInfo = profileState.data?.product;
  const insightProductName = productInfo?.name || demoProductDnaSummary.productName;
  const insightCategory = productInfo?.productType || profileFacts?.category || 'Chăm sóc da';
  const insightBenefit = profileFacts?.benefits?.[0] || demoProductDnaSummary.benefit;
  const insightProof = profileFacts?.claims?.[0] || demoProductDnaSummary.proof;
  const insightAudience = profileFacts?.targetAudience || demoProductDnaSummary.audienceCue;
  const insightIngredients = profileFacts?.ingredients?.slice(0, 3).join(', ') || 'Ceramide NP, Niacinamide';

  return (
    <div className="min-h-screen bg-transparent pb-16">
      <div className="mx-auto max-w-[1140px] px-4 pt-4 sm:px-6 lg:px-10">

        {/* Stage Eyebrow & Title Area */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-surface-raised px-3 py-1 rounded-full border border-border">
              Bước 3 / 7 · Generation
            </span>
            <h1 data-testid="setup-heading" className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">
              Thiết lập creative
            </h1>
            <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
              Xác định các ràng buộc, thời lượng, nền tảng và thông điệp hành động trước khi xây dựng góc nội dung.
            </p>
          </div>

          {/* Status and Badges */}
          <div className="flex flex-wrap items-center gap-2 sm:self-center">
            {isServerSetup ? (
              <span
                data-testid="setup-status"
                className={cn(
                  'text-xs font-semibold px-3 py-1 rounded-full border flex items-center gap-1.5 shadow-xs',
                  isApproved
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                )}
              >
                {isApproved ? <CheckCircle2 className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Phiên bản {currentVersion} ({isApproved ? 'Đã xác nhận' : 'Bản nháp'})
              </span>
            ) : null}

            {isAngleReady ? (
              <span
                data-testid="angle-ready-badge"
                className="text-xs font-bold px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 flex items-center gap-1.5 shadow-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                CREATIVE_ANGLE_READY
              </span>
            ) : null}
          </div>
        </div>

        {/* 2-Column Main Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">

          {/* ======================================================== */}
          {/* LEFT COLUMN (lg:col-span-7): Cấu hình creative          */}
          {/* ======================================================== */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <div className="flex items-center gap-2 pb-4 border-b border-border/80">
                <Sliders className="h-5 w-5 text-foreground" />
                <h2 className="text-base font-bold text-foreground">Cấu hình creative</h2>
              </div>

              <div className="space-y-5 pt-4">

                {/* 1. Tone giọng & Ngôn ngữ */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  {/* Tone giọng (col-span-7) */}
                  <div className="md:col-span-7">
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <label className="text-xs font-bold text-foreground">Tone giọng</label>
                      <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {TONE_OPTIONS.map((tone) => {
                        const isSelected = model.tone === tone;
                        return (
                          <button
                            key={tone}
                            type="button"
                            onClick={() => handleUpdateSetting('tone', tone)}
                            className={cn(
                              'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                              isSelected
                                ? 'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-primary shadow-xs font-bold ring-1 ring-primary/20'
                                : 'border-border/80 bg-white dark:bg-card text-foreground-secondary hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-xs'
                            )}
                          >
                            {tone}
                            {isSelected && (
                              <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ngôn ngữ & Thời lượng (col-span-5) */}
                  <div className="md:col-span-5 space-y-4">
                    {/* Ngôn ngữ */}
                    <div>
                      <div className="flex items-center gap-1.5 mb-2.5">
                        <label className="text-xs font-bold text-foreground">Ngôn ngữ</label>
                        <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                      </div>
                      <div className="relative">
                        <div className="flex h-11 w-full items-center justify-between rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-foreground shadow-sm">
                          <div className="flex items-center gap-2">
                            <span className="flex h-4 w-5 items-center justify-center rounded text-sm">🇻🇳</span>
                            <span>{model.language || 'Tiếng Việt'}</span>
                          </div>
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </div>
                    </div>

                    {/* Thời lượng video */}
                    <div>
                      <div className="flex items-center gap-1.5 mb-2.5">
                        <label className="text-xs font-bold text-foreground">Thời lượng video</label>
                        <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {DURATION_OPTIONS.map((dur) => {
                          const isSelected = model.duration === dur;
                          return (
                            <button
                              key={dur}
                              type="button"
                              onClick={() => handleUpdateSetting('duration', dur)}
                              className={cn(
                                'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                                isSelected
                                  ? 'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-primary shadow-xs font-bold ring-1 ring-primary/20'
                                  : 'border-border/80 bg-white dark:bg-card text-foreground-secondary hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-xs'
                              )}
                            >
                              {dur}
                              {isSelected && (
                                <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Định dạng & Mục tiêu */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {/* Định dạng */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <label className="text-xs font-bold text-foreground">Định dạng</label>
                      <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {FORMAT_OPTIONS.map((fmt) => {
                        const isSelected = model.format === fmt;
                        return (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => handleUpdateSetting('format', fmt)}
                            className={cn(
                              'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                              isSelected
                                ? 'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-primary shadow-xs font-bold ring-1 ring-primary/20'
                                : 'border-border/80 bg-white dark:bg-card text-foreground-secondary hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-xs'
                            )}
                          >
                            {fmt}
                            {isSelected && (
                              <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mục tiêu */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <label className="text-xs font-bold text-foreground">Mục tiêu</label>
                      <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {OBJECTIVE_OPTIONS.map((obj) => {
                        const isSelected = model.objective === obj;
                        return (
                          <button
                            key={obj}
                            type="button"
                            onClick={() => handleUpdateSetting('objective', obj)}
                            className={cn(
                              'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                              isSelected
                                ? 'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-primary shadow-xs font-bold ring-1 ring-primary/20'
                                : 'border-border/80 bg-white dark:bg-card text-foreground-secondary hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-xs'
                            )}
                          >
                            {obj}
                            {isSelected && (
                              <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 3. Nền tảng */}
                <div className="pt-1">
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <label className="text-xs font-bold text-foreground">Nền tảng</label>
                    <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {/* TikTok */}
                    <button
                      type="button"
                      onClick={() => handleUpdateSetting('platform', 'TikTok')}
                      className={cn(
                        'relative flex h-13 items-center justify-center gap-2.5 rounded-xl border font-semibold transition-all py-3 cursor-pointer',
                        model.platform === 'TikTok'
                          ? 'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-primary shadow-xs font-bold ring-1 ring-primary/20'
                          : 'border-border/80 bg-white dark:bg-card text-foreground-secondary hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-xs'
                      )}
                    >
                      <TikTokIcon className="h-5 w-5 text-foreground" />
                      <span className="text-xs font-bold">TikTok</span>
                      {model.platform === 'TikTok' && (
                        <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>

                    {/* Meta Reels */}
                    <button
                      type="button"
                      onClick={() => handleUpdateSetting('platform', 'Meta Reels')}
                      className={cn(
                        'relative flex h-13 items-center justify-center gap-2.5 rounded-xl border font-semibold transition-all py-3 cursor-pointer',
                        model.platform === 'Meta Reels'
                          ? 'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-primary shadow-xs font-bold ring-1 ring-primary/20'
                          : 'border-border/80 bg-white dark:bg-card text-foreground-secondary hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-xs'
                      )}
                    >
                      <MetaReelsIcon className="h-5 w-5 text-foreground" />
                      <span className="text-xs font-bold">Meta Reels</span>
                      {model.platform === 'Meta Reels' && (
                        <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>

                    {/* YouTube Shorts */}
                    <button
                      type="button"
                      onClick={() => handleUpdateSetting('platform', 'YouTube Shorts')}
                      className={cn(
                        'relative flex h-13 items-center justify-center gap-2.5 rounded-xl border font-semibold transition-all py-3 cursor-pointer',
                        model.platform === 'YouTube Shorts'
                          ? 'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-primary shadow-xs font-bold ring-1 ring-primary/20'
                          : 'border-border/80 bg-white dark:bg-card text-foreground-secondary hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-xs'
                      )}
                    >
                      <YouTubeIcon className="h-5 w-5 text-foreground" />
                      <span className="text-xs font-bold">YouTube Shorts</span>
                      {model.platform === 'YouTube Shorts' && (
                        <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>
                  </div>
                </div>

                {/* 4. Call to Action (CTA) */}
                <div className="pt-2 border-t border-border/80">
                  <div className="flex items-center gap-1.5 mb-2">
                    <label className="text-xs font-bold text-foreground">Lời kêu gọi hành động (CTA)</label>
                    <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                  </div>
                  <Input
                    data-testid="setup-cta-input"
                    value={model.cta ?? ''}
                    onChange={(e) => handleUpdateSetting('cta', e.target.value)}
                    placeholder="Ví dụ: Mua ngay để nhận ưu đãi 30%..."
                    className="h-10 rounded-xl text-xs"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {DEFAULT_CTA_SUGGESTIONS.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => handleUpdateSetting('cta', sug)}
                        className="text-[11px] px-2.5 py-1 rounded-lg border border-border bg-surface-raised hover:bg-surface-interactive text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Ràng buộc sáng tạo (Creative Constraints) */}
                <div className="pt-2 border-t border-border/80">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-foreground">Ràng buộc sáng tạo</label>
                    <span className="text-[11px] text-muted-foreground">{model.creativeConstraints?.length ?? 0} ràng buộc</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {(model.creativeConstraints ?? []).map((constraint, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-lg bg-surface-raised border border-border px-2.5 py-1 text-xs font-medium text-foreground"
                      >
                        <Tag className="h-3 w-3 text-primary" />
                        {constraint}
                        <button
                          type="button"
                          onClick={() => handleRemoveCreativeConstraint(idx)}
                          className="ml-1 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={newCreativeConstraint}
                      onChange={(e) => setNewCreativeConstraint(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddCreativeConstraint(); } }}
                      placeholder="Thêm ràng buộc sáng tạo mới..."
                      className="h-9 rounded-xl text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddCreativeConstraint}
                      className="h-9 shrink-0 gap-1 rounded-xl text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" /> Thêm
                    </Button>
                  </div>
                </div>

                {/* 6. Ràng buộc an toàn & cam kết (Claim Constraints) */}
                <div className="pt-2 border-t border-border/80">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-foreground">Ràng buộc tuyên bố & an toàn (Claim Safety)</label>
                    <span className="text-[11px] text-muted-foreground">{model.claimSafetyConstraints?.length ?? 0} ràng buộc</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {(model.claimSafetyConstraints ?? []).map((claim, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-lg bg-surface-raised border border-border px-2.5 py-1 text-xs font-medium text-foreground"
                      >
                        <Shield className="h-3 w-3 text-emerald-500" />
                        {claim}
                        <button
                          type="button"
                          onClick={() => handleRemoveClaimConstraint(idx)}
                          className="ml-1 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={newClaimConstraint}
                      onChange={(e) => setNewClaimConstraint(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddClaimConstraint(); } }}
                      placeholder="Thêm ràng buộc an toàn/tuyên bố..."
                      className="h-9 rounded-xl text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddClaimConstraint}
                      className="h-9 shrink-0 gap-1 rounded-xl text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" /> Thêm
                    </Button>
                  </div>
                </div>

                {/* 7. Ghi chú & Yêu cầu riêng */}
                <div className="pt-2 border-t border-border/80">
                  <div className="flex items-center gap-1.5 mb-2">
                    <label className="text-xs font-bold text-foreground">Ghi chú & Yêu cầu định hướng</label>
                    <Info className="h-3.5 w-3.5 text-muted-foreground/60" />
                  </div>
                  <Textarea
                    data-testid="setup-notes-input"
                    value={model.notes ?? ''}
                    onChange={(e) => handleUpdateSetting('notes', e.target.value)}
                    placeholder="Ví dụ: Tập trung vào hiệu quả cấp ẩm mùa hanh khô, nhấn mạnh chất kem thẩm thấu nhanh..."
                    className="min-h-[72px] rounded-xl text-xs resize-none"
                  />
                </div>

              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN (lg:col-span-5): Tóm tắt insight sản phẩm  */}
          {/* ======================================================== */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-border/80">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h2 className="text-base font-bold text-foreground">Insight từ Hồ sơ sản phẩm</h2>
                </div>
                <span className="rounded-md bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-muted-foreground border border-border">
                  {isServerSetup ? 'Authoritative Profile' : 'Powered by Product DNA'}
                </span>
              </div>

              {/* Product Preview Box */}
              <div className="flex items-center gap-3.5 rounded-xl bg-surface-alt/60 p-3.5 border border-border/60">
                <div className="h-14 w-14 overflow-hidden rounded-xl bg-surface-raised border border-border shrink-0 flex items-center justify-center">
                  <img
                    src={demoProductDnaSummary.image}
                    alt={insightProductName}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">{insightProductName}</h3>
                  <p className="text-xs font-semibold text-muted-foreground mt-0.5">{insightCategory}</p>
                </div>
              </div>

              {/* Insight Rows */}
              <div className="space-y-2.5 text-xs">
                {/* Benefit chính */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Shield className="h-4 w-4" />
                  </div>
                  <div className="flex flex-1 flex-col">
                    <span className="text-[11px] text-muted-foreground font-medium">Lợi ích chính:</span>
                    <span className="font-semibold text-foreground">{insightBenefit}</span>
                  </div>
                </div>

                {/* Proof mạnh */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Star className="h-4 w-4" />
                  </div>
                  <div className="flex flex-1 flex-col">
                    <span className="text-[11px] text-muted-foreground font-medium">Cam kết & Chứng thực:</span>
                    <span className="font-semibold text-foreground">{insightProof}</span>
                  </div>
                </div>

                {/* Thành phần */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Smile className="h-4 w-4" />
                  </div>
                  <div className="flex flex-1 flex-col">
                    <span className="text-[11px] text-muted-foreground font-medium">Thành phần chính:</span>
                    <span className="font-semibold text-foreground">{insightIngredients}</span>
                  </div>
                </div>

                {/* Audience cue */}
                <div className="flex items-center gap-2.5 rounded-xl bg-surface-raised border border-border p-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-elevated text-primary shrink-0">
                    <Heart className="h-4 w-4" />
                  </div>
                  <div className="flex flex-1 flex-col">
                    <span className="text-[11px] text-muted-foreground font-medium">Đối tượng phù hợp:</span>
                    <span className="font-semibold text-foreground">{insightAudience}</span>
                  </div>
                </div>
              </div>

              {/* ReCut gợi ý */}
              <div className="pt-3 border-t border-border/80">
                <div className="flex items-center gap-2 mb-2.5">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h4 className="text-xs font-bold text-foreground">Gợi ý từ hệ thống</h4>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2 text-foreground-secondary font-medium">
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span>Nên chọn thời lượng 30s để cân đối giữa tốc độ hook và giải thích cơ chế dưỡng ẩm.</span>
                  </div>
                  <div className="flex items-start gap-2 text-foreground-secondary font-medium">
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span>Định dạng 9:16 tối ưu hiển thị cho TikTok và Meta Reels.</span>
                  </div>
                  <div className="flex items-start gap-2 text-foreground-secondary font-medium">
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span>Ràng buộc an toàn giúp kịch bản tuân thủ chính sách quảng cáo.</span>
                  </div>
                </div>
              </div>

            </div>
          </div>

        </div>

        {/* ======================================================== */}
        {/* BOTTOM ACTIONS (In-flow directly on the page canvas)    */}
        {/* ======================================================== */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-border/80">
          <Button
            variant="outline"
            onClick={() => navigate(isServerSetup ? `/app/projects/${projectId}/analyze` : '/app/projects/demo/analyze')}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-foreground shadow-sm hover:bg-surface-interactive cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Bước 2
          </Button>

          <div className="flex flex-wrap items-center gap-2.5">
            {isServerSetup ? (
              <>
                <Button
                  data-testid="setup-save-draft"
                  variant="outline"
                  onClick={handleSaveDraft}
                  disabled={saveSetup.isPending}
                  className="h-10 gap-2 rounded-xl border-border bg-surface px-4 text-xs font-semibold text-foreground shadow-sm hover:bg-surface-interactive cursor-pointer"
                >
                  {saveSetup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Lưu bản nháp
                </Button>

                <Button
                  data-testid="setup-confirm"
                  onClick={handleConfirm}
                  disabled={confirmSetup.isPending || saveSetup.isPending || (isApproved && !isDirty)}
                  className={cn(
                    'h-10 gap-2 rounded-xl px-5 text-xs font-bold text-white shadow-xs cursor-pointer transition-colors',
                    isApproved
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-primary hover:bg-primary-hover active:bg-primary-active'
                  )}
                >
                  {confirmSetup.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isApproved ? (
                    <FileCheck className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {isApproved ? 'Đã xác nhận thiết lập' : 'Xác nhận thiết lập'}
                </Button>
              </>
            ) : null}

            <Button
              data-testid="setup-continue"
              onClick={handleContinue}
              className="h-10 gap-2 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active px-6 text-xs font-bold text-white shadow-md shadow-primary/20 cursor-pointer"
            >
              Tiếp tục đến Góc nội dung
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

      </div>
    </div>
  );
}
