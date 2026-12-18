import { useEffect, useState } from 'react';
import { AlertCircle, Lock, ShieldAlert, Unlock } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { normalizeUnknownError } from '@/api/errors';
import {
  canConfirmRolePromotion,
  getAdminErrorMessage,
  validateAdminReason,
} from '../model/admin-rules';
import type { AdminUserDetailData, AssignableRole } from '../model/admin-types';
import { useAdminAuthErrorHandler } from '../queries/use-admin-auth-effect';
import { useUpdateAdminUserRole, useUpdateAdminUserStatus } from '../queries/use-admin-queries';
import { AdminSelect, type AdminSelectOption } from './AdminSelect';

const ASSIGNABLE_ROLE_OPTIONS: readonly AdminSelectOption[] = [
  { value: 'marketer', label: 'Marketer', description: 'Quyền người dùng tiêu chuẩn tạo và tối ưu chiến dịch' },
  { value: 'admin', label: 'Admin (Quản trị viên)', description: 'Toàn quyền quản trị hệ thống, người dùng và kết nối AI', badge: 'Cao' },
];

export function AdminUserStatusDialog({
  open,
  onOpenChange,
  user,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AdminUserDetailData;
}) {
  const nextStatus = user.status === 'active' ? 'disabled' : 'active';
  const isLocking = nextStatus === 'disabled';
  const [reason, setReason] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const mutation = useUpdateAdminUserStatus(user.id);
  const handleAuthError = useAdminAuthErrorHandler();

  useEffect(() => {
    if (!open) {
      setReason('');
      setSubmitError(null);
    }
  }, [open]);

  const reasonValidation = validateAdminReason(reason);
  const canSubmit = !reasonValidation && !mutation.isPending;

  const handleConfirm = async () => {
    if (reasonValidation) return;
    setSubmitError(null);
    try {
      await mutation.mutateAsync({ status: nextStatus, reason });
      toast.success(isLocking ? 'Đã khóa tài khoản thành công.' : 'Đã mở khóa tài khoản thành công.');
      onOpenChange(false);
    } catch (error) {
      const authHandled = handleAuthError(error);
      if (authHandled !== 'other') {
        onOpenChange(false);
        return;
      }
      const normalized = normalizeUnknownError(error);
      setSubmitError(getAdminErrorMessage(normalized.code, 'Không thể cập nhật trạng thái tài khoản.'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-card text-foreground">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg font-bold">
            {isLocking ? (
              <Lock className="h-4.5 w-4.5 text-destructive" aria-hidden="true" />
            ) : (
              <Unlock className="h-4.5 w-4.5 text-success" aria-hidden="true" />
            )}
            {isLocking ? 'Khóa tài khoản người dùng' : 'Mở khóa tài khoản người dùng'}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-text-secondary">
            Thay đổi có hiệu lực ngay ở request tiếp theo của <strong>{user.email}</strong> và được ghi vào nhật ký quản trị.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {submitError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="admin-status-reason" className="text-xs font-semibold text-foreground">
                Lý do thao tác (bắt buộc, 10–500 ký tự)
              </Label>
              <span className="text-[11px] tabular-nums text-muted-foreground">{reason.length} / 500</span>
            </div>
            <Textarea
              id="admin-status-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ghi rõ lý do khóa hoặc mở khóa tài khoản…"
              rows={3}
              maxLength={500}
              className="rounded-xl border-border bg-surface-interactive text-sm"
            />
            {reason.length > 0 && reasonValidation ? (
              <p className="text-xs text-destructive">{reasonValidation}</p>
            ) : null}
          </div>
        </div>

        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={mutation.isPending}
            className="min-h-[44px] sm:min-h-9"
          >
            Hủy
          </Button>
          <Button
            type="button"
            variant={isLocking ? 'destructive' : 'default'}
            disabled={!canSubmit}
            onClick={() => { void handleConfirm(); }}
            className="min-h-[44px] sm:min-h-9"
          >
            {mutation.isPending
              ? 'Đang xử lý…'
              : isLocking
                ? 'Xác nhận khóa'
                : 'Xác nhận mở khóa'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AdminUserRoleDialog({
  open,
  onOpenChange,
  user,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AdminUserDetailData;
}) {
  const defaultTargetRole: AssignableRole = user.role === 'admin' ? 'marketer' : 'admin';
  const [targetRole, setTargetRole] = useState<AssignableRole>(defaultTargetRole);
  const [reason, setReason] = useState('');
  const [typedEmail, setTypedEmail] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const mutation = useUpdateAdminUserRole(user.id);
  const handleAuthError = useAdminAuthErrorHandler();

  useEffect(() => {
    if (open) {
      setTargetRole(user.role === 'admin' ? 'marketer' : 'admin');
    } else {
      setReason('');
      setTypedEmail('');
      setSubmitError(null);
    }
  }, [open, user.role]);

  const isPromotingAdmin = targetRole === 'admin';
  const reasonValidation = validateAdminReason(reason);
  const emailMatched = !isPromotingAdmin || canConfirmRolePromotion(user.email, typedEmail);
  const canSubmit = !reasonValidation && emailMatched && !mutation.isPending;

  const handleConfirm = async () => {
    if (!canSubmit) return;
    setSubmitError(null);
    try {
      await mutation.mutateAsync({ role: targetRole, reason });
      toast.success(`Đã cập nhật vai trò của ${user.email} thành ${targetRole}.`);
      onOpenChange(false);
    } catch (error) {
      const authHandled = handleAuthError(error);
      if (authHandled !== 'other') {
        onOpenChange(false);
        return;
      }
      const normalized = normalizeUnknownError(error);
      setSubmitError(getAdminErrorMessage(normalized.code, 'Không thể cập nhật vai trò tài khoản.'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-card text-foreground">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg font-bold">
            <ShieldAlert className="h-4.5 w-4.5 text-primary" aria-hidden="true" />
            Đổi vai trò tài khoản
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-text-secondary">
            Chỉ hỗ trợ gán giữa <strong>marketer</strong> và <strong>admin</strong>. Quyền mới có hiệu lực ngay ở request tiếp theo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {submitError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="admin-role-select" className="text-xs font-semibold text-foreground">
              Vai trò mới
            </Label>
            <AdminSelect
              id="admin-role-select"
              ariaLabel="Vai trò mới"
              value={targetRole}
              options={ASSIGNABLE_ROLE_OPTIONS}
              onChange={(next) => setTargetRole(next as AssignableRole)}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="admin-role-reason" className="text-xs font-semibold text-foreground">
                Lý do đổi quyền (bắt buộc, 10–500 ký tự)
              </Label>
              <span className="text-[11px] tabular-nums text-muted-foreground">{reason.length} / 500</span>
            </div>
            <Textarea
              id="admin-role-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ghi rõ lý do cấp hoặc hạ quyền quản trị…"
              rows={3}
              maxLength={500}
              className="rounded-xl border-border bg-surface-interactive text-sm"
            />
            {reason.length > 0 && reasonValidation ? (
              <p className="text-xs text-destructive">{reasonValidation}</p>
            ) : null}
          </div>

          {isPromotingAdmin ? (
            <div className="space-y-1.5 rounded-xl border border-warning/40 bg-warning/5 p-3">
              <Label htmlFor="admin-role-confirm-email" className="text-xs font-semibold text-foreground">
                Nhập lại email để xác nhận nâng lên admin: <span className="font-mono">{user.email}</span>
              </Label>
              <Input
                id="admin-role-confirm-email"
                type="email"
                value={typedEmail}
                onChange={(event) => setTypedEmail(event.target.value)}
                placeholder={user.email}
                autoComplete="off"
                className="min-h-[44px] rounded-xl border-border bg-card text-sm focus:border-border-selected focus:ring-ring focus-visible:border-border-selected focus-visible:ring-ring sm:min-h-10"
              />
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={mutation.isPending}
            className="min-h-[44px] sm:min-h-9"
          >
            Hủy
          </Button>
          <Button
            type="button"
            disabled={!canSubmit}
            onClick={() => { void handleConfirm(); }}
            className="min-h-[44px] bg-primary text-primary-foreground hover:bg-primary-hover sm:min-h-9"
          >
            {mutation.isPending ? 'Đang cập nhật…' : 'Xác nhận đổi quyền'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
