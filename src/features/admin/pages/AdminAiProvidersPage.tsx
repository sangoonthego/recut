import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Info,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { normalizeUnknownError } from '@/api/errors';
import { cn } from '@/lib/utils';
import { deleteAdminAiProviderKey, testAdminAiProviderKey } from '../api/ai-providers-api';
import {
  formatDateTimeVi,
  getAdminErrorMessage,
  getProviderHealthMeta,
  getProviderStepLabel,
  getTestOutcomeMeta,
} from '../model/admin-rules';
import type {
  AiProviderId,
  AiProviderKeyTestResultData,
  AiProviderStatusData,
} from '../model/admin-types';
import { adminQueryKeys } from '../queries/admin-query-keys';
import { useAdminAuthErrorHandler, useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { useAdminAiProviders } from '../queries/use-admin-queries';
import { AdminErrorState, AdminLoadingState } from '../ui/AdminStates';
import { AiProviderKeyDrawer } from '../ui/AiProviderKeyDrawer';

interface ProviderProbeFeedback {
  readonly outcome?: AiProviderKeyTestResultData;
  readonly error?: string;
}

export function AdminAiProvidersPage() {
  const queryClient = useQueryClient();
  const providersQuery = useAdminAiProviders();
  useAdminQueryAuthSync(providersQuery.error);
  const handleAuthError = useAdminAuthErrorHandler();

  const [editingProvider, setEditingProvider] = useState<AiProviderStatusData | null>(null);
  const [removingProvider, setRemovingProvider] = useState<AiProviderStatusData | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  const [testingMap, setTestingMap] = useState<Partial<Record<AiProviderId, boolean>>>({});
  const [feedbackMap, setFeedbackMap] = useState<Partial<Record<AiProviderId, ProviderProbeFeedback>>>({});

  const handleTestActiveKey = async (provider: AiProviderStatusData) => {
    setTestingMap((prev) => ({ ...prev, [provider.provider]: true }));
    setFeedbackMap((prev) => ({ ...prev, [provider.provider]: {} }));
    try {
      const outcome = await testAdminAiProviderKey(provider.provider, {});
      setFeedbackMap((prev) => ({ ...prev, [provider.provider]: { outcome } }));
      await queryClient.invalidateQueries({ queryKey: adminQueryKeys.aiProviders });
    } catch (error) {
      const authHandled = handleAuthError(error);
      if (authHandled !== 'other') return;
      const normalized = normalizeUnknownError(error);
      const message = getAdminErrorMessage(normalized.code, 'Chưa thể kiểm tra kết nối tới nhà cung cấp.');
      setFeedbackMap((prev) => ({ ...prev, [provider.provider]: { error: message } }));
    } finally {
      setTestingMap((prev) => ({ ...prev, [provider.provider]: false }));
    }
  };

  const handleConfirmRemove = async () => {
    if (!removingProvider) return;
    setRemovingBusy(true);
    try {
      const updated = await deleteAdminAiProviderKey(removingProvider.provider);
      await queryClient.invalidateQueries({ queryKey: adminQueryKeys.aiProviders });
      toast.success(
        updated.source === 'env'
          ? `Đã gỡ key DB của ${removingProvider.label}; hệ thống đang quay về key từ .env.`
          : `Đã gỡ key DB của ${removingProvider.label}; nhà cung cấp hiện ở trạng thái chưa cấu hình.`,
      );
      setRemovingProvider(null);
    } catch (error) {
      const authHandled = handleAuthError(error);
      if (authHandled !== 'other') {
        setRemovingProvider(null);
        return;
      }
      const normalized = normalizeUnknownError(error);
      toast.error(getAdminErrorMessage(normalized.code, 'Không thể gỡ API key trong DB.'));
    } finally {
      setRemovingBusy(false);
    }
  };

  return (
    <div data-testid="admin-ai-providers-page" className="space-y-4">
      {/* Scope & Semantics Notice */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-1 text-xs leading-relaxed text-text-secondary">
            <p className="font-semibold text-foreground">
              API key dùng chung cho hệ thống
            </p>
            <p>
              Thứ tự ưu tiên: <strong>DB mã hóa → .env → Chưa cấu hình</strong>. Các khóa này dùng cho cấu hình mặc định.
            </p>
            <p>
              Để chọn AI cho Thiết kế quảng cáo, hãy <Link className="font-semibold text-primary hover:underline" to="/app/admin/ai/connections">thêm kết nối và kiểm tra model</Link>,
              sau đó <Link className="font-semibold text-primary hover:underline" to="/app/admin/ai/projects?module=design">đặt model mặc định cho dự án mới</Link>.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => { void providersQuery.refetch(); }}
          disabled={providersQuery.isFetching}
          className="min-h-[44px] shrink-0 gap-1.5 sm:min-h-9"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', providersQuery.isFetching && 'animate-spin')} aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      {providersQuery.isPending ? (
        <AdminLoadingState label="Đang tải trạng thái 4 nhà cung cấp AI…" rows={4} />
      ) : providersQuery.isError ? (
        <AdminErrorState
          error={providersQuery.error}
          title="Không thể tải danh sách nhà cung cấp AI"
          onRetry={() => { void providersQuery.refetch(); }}
        />
      ) : providersQuery.data ? (
        <>
          {/* Master-key disabled warning banner */}
          {!providersQuery.data.storeEnabled ? (
            <div
              role="alert"
              data-testid="credential-store-disabled-banner"
              className="flex items-start gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-4 text-xs leading-relaxed text-foreground"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">Kho khóa mã hóa đang tắt trên máy chủ (storeEnabled = false)</p>
                <p className="text-text-secondary">
                  Vận hành cần cấu hình biến môi trường <code className="rounded bg-surface-interactive px-1.5 py-0.5 font-mono text-[11px] text-foreground">RECUT_CREDENTIAL_KEY</code> (32-byte base64) trực tiếp trên máy chủ rồi khởi động lại backend. Không dán khóa mã hóa chính vào giao diện trình duyệt. Trong lúc tắt, hệ thống giữ nguyên hành vi đọc key từ <code className="font-mono">.env</code> và khóa mọi nút ghi/gỡ key DB.
                </p>
              </div>
            </div>
          ) : null}

          {/* 4 Fixed Provider Cards */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {providersQuery.data.providers.map((item) => {
              const healthMeta = getProviderHealthMeta(item.health?.state ?? null);
              const isTesting = Boolean(testingMap[item.provider]);
              const feedback = feedbackMap[item.provider];
              const storeEnabled = providersQuery.data.storeEnabled;

              return (
                <article
                  key={item.provider}
                  data-testid={`ai-provider-card-${item.provider}`}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5"
                >
                  <div className="space-y-3">
                    {/* Header row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="font-heading text-base font-bold text-foreground">{item.label}</h2>
                          <span className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {item.provider}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-xs text-text-secondary">
                          {item.last4 ? `••••${item.last4}` : 'Chưa có key hiệu lực'}
                        </p>
                      </div>

                      {/* Source badge */}
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold',
                          item.source === 'db'
                            ? 'border-primary/40 bg-primary/10 text-primary'
                            : item.source === 'env'
                              ? 'border-border-selected bg-surface-selected text-foreground'
                              : 'border-border bg-surface-raised text-muted-foreground',
                        )}
                      >
                        {item.source === 'db'
                          ? 'Nguồn: DB mã hóa'
                          : item.source === 'env'
                            ? 'Nguồn: .env'
                            : 'Chưa cấu hình'}
                      </span>
                    </div>

                    {/* Health badge & timestamps */}
                    <div className="rounded-xl border border-border bg-surface-raised p-3 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-muted-foreground">Tình trạng quan sát</span>
                        <span
                          className={cn(
                            'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                            healthMeta.tone === 'success'
                              ? 'border-success/40 bg-success/10 text-success'
                              : healthMeta.tone === 'destructive'
                                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                                : healthMeta.tone === 'warning'
                                  ? 'border-warning/40 bg-warning/10 text-warning'
                                  : 'border-border bg-surface-interactive text-text-secondary',
                          )}
                        >
                          {healthMeta.label}
                        </span>
                      </div>
                      {item.health ? (
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span>OK gần nhất: {formatDateTimeVi(item.health.lastOkAt)}</span>
                          {item.health.lastErrorAt ? (
                            <span>Lỗi gần nhất: {formatDateTimeVi(item.health.lastErrorAt)}</span>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Nhà cung cấp chưa có bản ghi quan sát sức khỏe nào.
                        </p>
                      )}
                    </div>

                    {/* Used-by steps & DB metadata */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground">Đang gán theo env:</span>
                        {item.usedBy.length === 0 ? (
                          <span className="text-[11px] text-muted-foreground">Chưa gắn bước nào</span>
                        ) : (
                          item.usedBy.map((step) => (
                            <span
                              key={step}
                              className="rounded-md border border-border bg-surface-interactive px-2 py-0.5 text-[11px] font-medium text-foreground"
                            >
                              {getProviderStepLabel(step)}
                            </span>
                          ))
                        )}
                      </div>
                      {item.source === 'db' && item.updatedAt ? (
                        <span className="text-[11px] text-muted-foreground">
                          Cập nhật DB: {formatDateTimeVi(item.updatedAt)}
                        </span>
                      ) : null}
                    </div>

                    {/* Explicit test feedback (only after click) */}
                    {feedback?.outcome ? (
                      <div role="status" className="rounded-xl border border-border bg-surface-raised p-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-foreground">
                          <CheckCircle2
                            className={cn(
                              'h-4 w-4',
                              feedback.outcome.result === 'ok'
                                ? 'text-success'
                                : feedback.outcome.result === 'auth_rejected'
                                  ? 'text-destructive'
                                  : 'text-warning',
                            )}
                            aria-hidden="true"
                          />
                          <span>{getTestOutcomeMeta(feedback.outcome.result).label}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Lúc {formatDateTimeVi(feedback.outcome.testedAt)} · Probe GET /models không chứng minh chất lượng sinh nội dung.
                        </p>
                      </div>
                    ) : null}

                    {feedback?.error ? (
                      <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{feedback.error}</span>
                      </div>
                    ) : null}
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isTesting}
                      onClick={() => { void handleTestActiveKey(item); }}
                      className="min-h-[44px] gap-1.5 text-xs sm:min-h-9"
                    >
                      <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                      {isTesting ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}
                    </Button>

                    <Button
                      type="button"
                      disabled={!storeEnabled}
                      onClick={() => setEditingProvider(item)}
                      className="min-h-[44px] gap-1.5 bg-primary text-xs text-primary-foreground hover:bg-primary-hover sm:min-h-9"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      Cập nhật key
                    </Button>

                    {item.source === 'db' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={!storeEnabled}
                        onClick={() => setRemovingProvider(item)}
                        className="min-h-[44px] gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive sm:min-h-9 sm:ml-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Gỡ key trong DB
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          <AiProviderKeyDrawer
            open={Boolean(editingProvider)}
            onOpenChange={(next) => { if (!next) setEditingProvider(null); }}
            provider={editingProvider}
            storeEnabled={providersQuery.data.storeEnabled}
          />

          <AlertDialog open={Boolean(removingProvider)} onOpenChange={(next) => { if (!next && !removingBusy) setRemovingProvider(null); }}>
            <AlertDialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-2xl border border-border bg-card text-foreground">
              <AlertDialogHeader>
                <AlertDialogTitle className="font-heading text-base font-bold">
                  Gỡ key trong DB của {removingProvider?.label}?
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-xs leading-relaxed text-text-secondary">
                    <p>
                      Bản ghi mã hóa trong DB sẽ bị xóa và hệ thống sẽ quay về dùng key trong .env (nếu máy chủ có cấu hình) hoặc chuyển sang trạng thái chưa cấu hình.
                    </p>
                    <p className="font-medium text-foreground">
                      Lưu ý: thao tác này không thu hồi key tại nhà cung cấp và không vô hiệu hóa nhà cung cấp. Thay đổi ảnh hưởng toàn hệ thống cho các Job mới.
                    </p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="flex flex-col-reverse gap-2 sm:flex-row">
                <AlertDialogCancel disabled={removingBusy} className="min-h-[44px] sm:min-h-9">
                  Hủy
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={removingBusy}
                  onClick={(event) => {
                    event.preventDefault();
                    void handleConfirmRemove();
                  }}
                  className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90 sm:min-h-9"
                >
                  {removingBusy ? 'Đang gỡ…' : 'Xác nhận gỡ key'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </div>
  );
}
