import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useNavigate } from 'react-router-dom';
import { RotateCcw, Settings as SettingsIcon, Bell, Globe, Shield, CreditCard } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

export function SettingsPage() {
  const navigate = useNavigate();
  const resetDemo = useReCutStore((s) => s.resetDemo);
  const demoMode = useReCutStore((s) => s.demoMode);

  const handleReset = () => {
    resetDemo();
    toast.success('Đã đặt lại demo về trạng thái ban đầu.');
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-[900px] px-6 py-8">
      <PageHeader
        title="Cài đặt"
        subtitle="Quản lý tài khoản, demo và tùy chọn hệ thống."
      />

      <div className="mt-8 space-y-6">
        {/* Demo section */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <SettingsIcon className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Chế độ demo</h2>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Đặt lại toàn bộ dữ liệu demo về trạng thái ban đầu. Điều này sẽ khôi phục dự án, creative, dữ liệu hiệu suất, giả thuyết, biến thể, thử nghiệm và bộ nhớ học hỏi về giá trị mặc định.
          </p>
          <div className="mt-4 flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-ink">Trạng thái demo</span>
              <StatusBadge variant={demoMode ? 'success' : 'muted'}>
                {demoMode ? 'Đang hoạt động' : 'Chưa kích hoạt'}
              </StatusBadge>
            </div>
            <Button
              onClick={handleReset}
              variant="outline"
              className="border-primary/30 text-primary hover:bg-primary/10"
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Đặt lại demo
            </Button>
          </div>
        </div>

        {/* General settings */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Cài đặt chung</h2>
          </div>
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
              <span className="text-sm text-muted-foreground">Chế độ hiển thị (Sáng / Tối)</span>
              <ThemeToggle className="h-8 w-8" />
            </div>
            <SettingRow label="Ngôn ngữ" value="Tiếng Việt" />
            <SettingRow label="Múi giờ" value="ICT (UTC+7)" />
            <SettingRow label="Đơn vị tiền tệ" value="VND (đ)" />
          </div>
        </div>

        {/* Notifications */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Thông báo</h2>
          </div>
          <div className="mt-4 space-y-3">
            <ToggleRow label="Email thông báo" defaultChecked />
            <ToggleRow label="Thông báo trong ứng dụng" defaultChecked />
            <ToggleRow label="Thông báo thử nghiệm hoàn tất" defaultChecked />
            <ToggleRow label="Thông báo bài học mới" defaultChecked={false} />
          </div>
        </div>

        {/* Security */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Bảo mật</h2>
          </div>
          <div className="mt-4 space-y-3">
            <ToggleRow label="Xác thực hai yếu tố" defaultChecked={false} />
            <ToggleRow label="Lịch sử đăng nhập" defaultChecked />
          </div>
        </div>

        {/* Billing */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-base font-semibold text-ink">Thanh toán</h2>
          </div>
          <div className="mt-4 rounded-lg bg-surface-alt p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-ink">Gói Pro</p>
                <p className="text-xs text-muted-foreground">Đã sử dụng 78% giới hạn</p>
              </div>
              <Button className="bg-primary hover:bg-primary-hover active:bg-primary-active text-white">
                Nâng cấp gói
              </Button>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-primary" style={{ width: '78%' }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-ink">{value}</span>
    </div>
  );
}

function ToggleRow({ label, defaultChecked }: { label: string; defaultChecked: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface-alt px-4 py-3">
      <span className="text-sm text-ink">{label}</span>
      <Switch defaultChecked={defaultChecked} />
    </div>
  );
}
