import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Eye, EyeOff, FlaskConical, KeyRound, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { normalizeUnknownError } from '@/api/errors';
import { putAdminAiProviderKey, testAdminAiProviderKey } from '../api/ai-providers-api';
import {
  formatDateTimeVi,
  getAdminErrorMessage,
  getTestOutcomeMeta,
  validateApiKeyInput,
  validateOptionalKeyReason,
} from '../model/admin-rules';
import type { AiProviderKeyTestResultData, AiProviderStatusData } from '../model/admin-types';
import { adminQueryKeys } from '../queries/admin-query-keys';
import { useAdminAuthErrorHandler } from '../queries/use-admin-auth-effect';

/**
 * Secret-safe drawer/dialog for Mốc A global provider keys:
 * - Calls imperative API directly so plaintext `apiKey` NEVER enters TanStack Query MutationCache.
 * - Clears local secret state immediately on save, close, unmount, or auth failure.
 */
export function AiProviderKeyDrawer({
  open,
  onOpenChange,
  provider,
  storeEnabled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider: AiProviderStatusData | null;
  storeEnabled: boolean;
}) {
  const queryClient = useQueryClient();
  const handleAuthError = useAdminAuthErrorHandler();

  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [skipVerify, setSkipVerify] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<AiProviderKeyTestResultData | null>(null);

  const clearSecretState = () => {
    setApiKey('');
    setShowKey(false);
    setSkipVerify(false);
    setReason('');
    setErrorMessage(null);
    setTestResult(null);
  };

  useEffect(() => {
    if (!open) clearSecretState();
    return () => {
      setApiKey('');
    };
  }, [open, provider?.provider]);

  if (!provider) return null;

  const keyValidation = validateApiKeyInput(apiKey);
  const reasonValidation = validateOptionalKeyReason(reason);
  const canTestCandidate = !keyValidation && !testing && !saving;
  const canSave = storeEnabled && !keyValidation && !reasonValidation && !saving && !testing;

  const handleTestCandidate = async () => {
    if (!canTestCandidate) return;
    setTesting(true);
    setErrorMessage(null);
    setTestResult(null);
    try {
      const outcome = await testAdminAiProviderKey(provider.provider, { apiKey });
      setTestResult(outcome);
    } catch (error) {
      const authHandled = handleAuthError(error);
      if (authHandled !== 'other') {
        clearSecretState();
        onOpenChange(false);
        return;
      }
      const normalized = normalizeUnknownError(error);
      setErrorMessage(getAdminErrorMessage(normalized.code, 'Chưa thể kiểm tra API key vừa nhập.'));
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      const verify = !skipVerify;
      const updated = await putAdminAiProviderKey(provider.provider, {
        apiKey,
        verify,
        reason: reason.trim() || undefined,
      });
      // Immediately wipe secret buffer before updating cache or closing dialog.
      clearSecretState();
      await queryClient.invalidateQueries({ queryKey: adminQueryKeys.aiProviders });
      if (updated.health?.state === 'quota_limited') {
        toast.warning(
          `Đã lưu API key cho ${provider.label}, nhưng nhà cung cấp đang báo giới hạn quota (429).`,
        );
      } else {
        toast.success(`Đã lưu API key mã hóa cho ${provider.label} (••••${updated.last4 ?? ''}).`);
      }
      onOpenChange(false);
    } catch (error) {
      const authHandled = handleAuthError(error);
      if (authHandled !== 'other') {
        clearSecretState();
        onOpenChange(false);
        return;
      }
      const normalized = normalizeUnknownError(error);
      setErrorMessage(getAdminErrorMessage(normalized.code, 'Không thể lưu API key. Vui lòng thử lại.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) clearSecretState(); onOpenChange(next); }}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-card text-foreground">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg font-bold">
            <KeyRound className="h-4.5 w-4.5 text-primary" aria-hidden="true" />
            Cập nhật API key — {provider.label}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-text-secondary">
            Key được nhập một lần, mã hóa AES-256-GCM phía máy chủ và không thể xem lại sau khi lưu.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Global blast-radius warning */}
          <div className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/5 p-3 text-xs leading-relaxed text-foreground">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p>
              <strong>Key dùng chung toàn hệ thống:</strong> thay đổi này ảnh hưởng tới mọi dự án và bước AI đang dùng{' '}
              <strong>{provider.label}</strong>. Job bắt đầu sau khi lưu sẽ dùng key mới; Job đang chạy giữ key đã nhận.
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {testResult ? (
            <div
              role="status"
              className="rounded-xl border border-border bg-surface-raised p-3 text-xs space-y-1"
            >
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <CheckCircle2
                  className={
                    testResult.result === 'ok'
                      ? 'h-4 w-4 text-success'
                      : testResult.result === 'auth_rejected'
                        ? 'h-4 w-4 text-destructive'
                        : 'h-4 w-4 text-warning'
                  }
                  aria-hidden="true"
                />
                <span>{getTestOutcomeMeta(testResult.result).label}</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Kiểm tra lúc {formatDateTimeVi(testResult.testedAt)} · Chỉ kiểm tra kết nối GET /models, chưa lưu vào DB và không đảm bảo chất lượng sinh nội dung.
              </p>
            </div>
          ) : null}

          {/* Secret input */}
          <div className="space-y-1.5">
            <Label htmlFor="ai-provider-key-input" className="text-xs font-semibold text-foreground">
              API key mới (8–512 ký tự ASCII, không khoảng trắng)
            </Label>
            <div className="relative flex items-center">
              <Input
                id="ai-provider-key-input"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Dán API key của nhà cung cấp…"
                className="min-h-[44px] rounded-xl border-border bg-surface-interactive pr-11 font-mono text-sm focus:border-border-selected focus:ring-ring focus-visible:border-border-selected focus-visible:ring-ring sm:min-h-10"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Ẩn API key đang nhập' : 'Hiện API key đang nhập'}
                className="absolute right-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showKey ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {apiKey.length > 0 && keyValidation ? (
              <p className="text-xs text-destructive">{keyValidation}</p>
            ) : null}
          </div>

          {/* Optional reason */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="ai-provider-key-reason" className="text-xs font-semibold text-foreground">
                Lý do cập nhật (tùy chọn, tối đa 500 ký tự)
              </Label>
              <span className="text-[11px] tabular-nums text-muted-foreground">{reason.length} / 500</span>
            </div>
            <Input
              id="ai-provider-key-reason"
              type="text"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              placeholder="Ví dụ: Thay key mới sau khi key cũ chạm hạn mức"
              className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-sm focus:border-border-selected focus:ring-ring focus-visible:border-border-selected focus-visible:ring-ring sm:min-h-10"
            />
            {reasonValidation ? <p className="text-xs text-destructive">{reasonValidation}</p> : null}
          </div>

          {/* Explicit opt-out of verify-on-save */}
          <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface-raised p-3">
            <div className="space-y-0.5">
              <Label htmlFor="ai-provider-skip-verify" className="text-xs font-semibold text-foreground cursor-pointer">
                Bỏ qua kiểm tra kết nối trước khi lưu (verify = false)
              </Label>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Mặc định hệ thống gọi GET /models để xác thực key trước khi ghi DB. Chỉ bật tùy chọn này khi endpoint kiểm tra đang bảo trì.
              </p>
            </div>
            <Switch
              id="ai-provider-skip-verify"
              checked={skipVerify}
              onCheckedChange={setSkipVerify}
              className="border border-border-strong data-[state=unchecked]:bg-surface-interactive"
            />
          </div>
        </div>

        <DialogFooter className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={!canTestCandidate}
            onClick={() => { void handleTestCandidate(); }}
            className="min-h-[44px] gap-1.5 sm:min-h-9"
          >
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
            {testing ? 'Đang kiểm tra…' : 'Kiểm tra key vừa nhập'}
          </Button>

          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => { clearSecretState(); onOpenChange(false); }}
              disabled={saving || testing}
              className="min-h-[44px] sm:min-h-9"
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={!canSave}
              onClick={() => { void handleSave(); }}
              className="min-h-[44px] bg-primary text-primary-foreground hover:bg-primary-hover sm:min-h-9"
            >
              {saving
                ? 'Đang lưu…'
                : skipVerify
                  ? 'Lưu không kiểm tra'
                  : 'Kiểm tra và lưu'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
