import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Cpu,
  Info,
  PlugZap,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { aiConnectionsApi as api, type ConfigDto } from '../api/ai-connections-api';
import { canBind, connectionError, stepLabels, type Capability } from '../model/ai-connections';
import { videoConfigKey, useAiConfig, useModelSelections } from '../queries/use-ai-connections';
import { useAdminAuthErrorHandler, useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { AdminErrorState, AdminLoadingState } from '../ui/AdminStates';
import { DesignAiEditor } from '../ui/DesignAiEditor';
import { AdminSelect, type AdminSelectOption } from '../ui/AdminSelect';

const STEP_DESCRIPTIONS: Record<Capability, string> = {
  product_profile: 'Trích xuất cấu trúc sản phẩm, thành phần & bằng chứng an toàn.',
  creative_angle: 'Đề xuất góc tiếp cận sáng tạo và lý do chọn cho chiến dịch.',
  control_script: 'Sinh kịch bản Control Script chuẩn phân cảnh và CTA.',
};

const CAPABILITIES = Object.keys(stepLabels) as Capability[];

function ConfigEditor({ config: latest, projectId }: { config: ConfigDto; projectId?: string }) {
  const [config, setConfig] = useState(latest);
  const [saved, setSaved] = useState(false);
  const stale = latest.revision !== config.revision;
  const enabled = !('executionEnabled' in latest) || latest.executionEnabled;
  const [bindings, setBindings] = useState(config.bindings);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const models = useModelSelections();
  const cache = useQueryClient();
  const authError = useAdminAuthErrorHandler();
  useAdminQueryAuthSync(models.error);

  const controller = useRef<AbortController>();
  const active = useRef(false);
  const key = useRef(crypto.randomUUID());
  useEffect(() => () => controller.current?.abort(), []);

  const markDirty = () => {
    key.current = crypto.randomUUID();
    setSaved(false);
    setError('');
  };

  const selections = useMemo(
    () => models.data?.pages.flatMap((p) => p.items) ?? [],
    [models.data],
  );
  const changedSteps = CAPABILITIES.filter((c) => bindings[c] !== config.bindings[c]);

  const optionsByCapability = useMemo(() => {
    const map = {} as Record<Capability, AdminSelectOption[]>;
    for (const capability of CAPABILITIES) {
      const opts: AdminSelectOption[] = [
        {
          value: '',
          label: 'Dùng cấu hình máy chủ',
          description: 'Mặc định theo biến môi trường / routing của máy chủ',
          badge: 'Mặc định',
        },
      ];
      if (bindings[capability] && !selections.some((m) => m.id === bindings[capability])) {
        opts.push({
          value: bindings[capability]!,
          label: `Model đang gán: ${bindings[capability]}`,
          disabled: true,
          badge: 'Đang gán',
        });
      }
      for (const model of selections) {
        const eligible = canBind(model, capability);
        opts.push({
          value: model.id,
          label: `${model.name} — ${model.modelId}${eligible ? '' : ' (cần kiểm tra đúng bước)'}`,
          description: eligible
            ? `Đã xác minh tương thích bước ${stepLabels[capability]} (${model.protocol})`
            : `Chưa vượt qua kiểm tra bước ${stepLabels[capability]} trong 24 giờ gần nhất`,
          badge: eligible ? 'Sẵn sàng' : 'Chưa kiểm tra',
          badgeTone: eligible ? 'success' : 'warning',
          disabled: !eligible || !enabled,
          icon: <Cpu className="h-3.5 w-3.5" />,
        });
      }
      map[capability] = opts;
    }
    return map;
  }, [bindings, selections, enabled]);

  const verified = CAPABILITIES.every(step => !bindings[step] ||
    selections.some(model => model.id === bindings[step] && canBind(model, step)));
  const canSave = enabled && verified && !busy && !stale && !models.isPending && !models.error
    && changedSteps.length > 0 && reason.trim().length >= 10;
  const sync = (next: ConfigDto) => {
    setConfig(next);
    setBindings(next.bindings);
    setReason('');
    markDirty();
  };

  return (
    <form
      className="space-y-5 rounded-2xl border border-border bg-card p-5"
      onChange={markDirty}
      onSubmit={async (e) => {
        e.preventDefault();
        if (active.current || !canSave) return;
        active.current = true;
        setBusy(true);
        setError('');
        controller.current = new AbortController();
        try {
          const next = await api.apply(
            projectId,
            { expectedRevision: config.revision, bindings, reason: reason.trim() },
            key.current,
            controller.current.signal,
          );
          if (!controller.current.signal.aborted) {
            cache.setQueryData(videoConfigKey(projectId), next);
            sync(next);
            setSaved(true);
          }
        } catch (err) {
          if (!controller.current.signal.aborted && authError(err) === 'other') {
            setError(connectionError(err));
          }
        } finally {
          active.current = false;
          if (!controller.current.signal.aborted) setBusy(false);
        }
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="rounded-lg border border-border-selected bg-surface-selected px-2.5 py-0.5 font-mono text-xs font-bold text-foreground">
              Revision {config.revision}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-text-secondary">
            {projectId ? 'Lượt đã tạo và lượt thử lại giữ nguyên cấu hình.' : 'Chọn model đã kiểm tra đạt cho từng bước trong 24 giờ qua.'}
          </p>
        </div>
        {projectId && <span className="break-all font-mono text-xs text-muted-foreground">{projectId}</span>}
      </div>

      {!enabled && <p role="status">Máy chủ chưa bật quản lý model AI. Kiểm tra cấu hình máy chủ trước khi lưu.</p>}
      <div className="space-y-3.5">
        {CAPABILITIES.map((capability) => {
          const isModified = bindings[capability] !== config.bindings[capability];
          return (
            <div
              key={capability}
              className="rounded-xl border border-border bg-surface-raised/60 p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <label
                    htmlFor={`admin-project-binding-${capability}`}
                    className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    {stepLabels[capability]}
                  </label>
                  <p className="text-[11px] text-muted-foreground">{STEP_DESCRIPTIONS[capability]}</p>
                </div>
                {isModified ? (
                  <span className="rounded-md border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">
                    Đã chỉnh sửa
                  </span>
                ) : null}
              </div>

              <AdminSelect
                id={`admin-project-binding-${capability}`}
                ariaLabel={stepLabels[capability]}
                disabled={busy}
                value={bindings[capability] ?? ''}
                options={optionsByCapability[capability]}
                searchable={selections.length > 5}
                searchPlaceholder="Tìm model đã lưu…"
                onChange={(next) => {
                  setBindings((previous) => ({ ...previous, [capability]: next || null }));
                  markDirty();
                }}
              />
            </div>
          );
        })}
      </div>

      {models.hasNextPage ? (
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void models.fetchNextPage()}
            className="min-h-[44px] sm:min-h-9"
          >
            Thêm model đã lưu
          </Button>
        </div>
      ) : null}

      {models.error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{connectionError(models.error)}</span>
        </div>
      ) : null}

      <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised/50 px-3.5 py-2.5 text-xs text-text-secondary">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p>Thiết lập creative: nhập thủ công, không cần model. Biến thể/video: chưa hỗ trợ.</p>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="admin-project-reason" className="text-xs font-semibold text-text-secondary">
            Lý do thay đổi (bắt buộc, 10–500 ký tự)
          </label>
          <span className="text-[11px] tabular-nums text-muted-foreground">{reason.length} / 500</span>
        </div>
        <Input
          id="admin-project-reason"
          aria-label="Lý do thay đổi"
          placeholder="Ví dụ: Dùng model mới để phân tích sản phẩm"
          required
          minLength={10}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={busy}
          className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-sm sm:min-h-10"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised/60 px-3.5 py-2.5 text-xs">
        <p className="text-text-secondary">
          Thay đổi:{' '}
          <strong className="font-semibold text-foreground">
            {changedSteps.map((c) => stepLabels[c]).join(', ') || 'Chưa có thay đổi'}
          </strong>
        </p>
      </div>

      {saved && <p role="status" className="text-sm">Đã lưu cấu hình Video phiên bản {config.revision}.</p>}
      {stale && <p role="alert">Cấu hình đã thay đổi ở phiên khác. Tải lại trước khi lưu.</p>}
      {!verified && !models.isPending && <p role="status">Cần kiểm tra lại model đã chọn hoặc chuyển về cấu hình máy chủ trước khi lưu.</p>}
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
        <Button
          type="submit"
          disabled={!canSave}
          className="min-h-[44px] bg-primary text-primary-foreground hover:bg-primary-hover sm:min-h-10"
        >
          {busy ? 'Đang lưu…' : projectId ? 'Áp dụng cho lượt chạy mới' : 'Lưu mặc định Video'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            try {
              const next = await cache.fetchQuery({ queryKey: videoConfigKey(projectId), staleTime: 0,
                queryFn: ({signal}) => api.config(projectId, signal), retry: false });
              sync(next);
            } catch (err) {
              if (authError(err) === 'other') setError(connectionError(err));
            }
          }}
          className="min-h-[44px] gap-1.5 sm:min-h-10"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Tải lại cấu hình
        </Button>
      </div>
    </form>
  );
}

export function AdminAiProjectsPage() {
  const { projectId } = useParams();
  const [params, setParams] = useSearchParams();
  const design = params.get('module') === 'design';
  const config = useAiConfig(projectId, !design);
  const suffix = design ? '?module=design' : '';
  useAdminQueryAuthSync(config.error);

  return (
    <div data-testid="admin-ai-projects-page" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-primary">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
              {projectId ? 'Cấu hình riêng của dự án' : 'Model mặc định cho dự án mới'}
            </h2>
            <p className="text-xs text-text-secondary">
              {projectId ? 'Chỉ áp dụng cho các lượt chạy mới của dự án này.' :
                'Chọn model cho từng bước trước khi người dùng tạo dự án. Dự án mới tự nhận cấu hình khi tạo. Dự án cũ giữ nguyên.'}
            </p>
          </div>
        </div>
        <Link
          to="/app/admin/ai/connections"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface-raised px-3.5 text-xs font-semibold text-foreground transition-colors hover:border-border-strong hover:bg-surface-hover sm:min-h-9"
        >
          <PlugZap className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Quản lý kết nối & model
        </Link>
      </div>

      <div className="inline-flex max-w-full gap-1 rounded-xl border border-border bg-card p-1" role="group" aria-label="Chọn quy trình AI">
        {['Video', 'Thiết kế quảng cáo'].map((label, index) => (
          <Button key={label} type="button" aria-pressed={design === Boolean(index)}
            variant={design === Boolean(index) ? 'default' : 'ghost'} className="min-h-10 px-3 text-xs sm:text-sm"
            onClick={() => setParams(index ? { module: 'design' } : {})}>{label}</Button>
        ))}
      </div>
      {projectId && (
        <Link
          to={'/app/admin/ai/projects' + suffix}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-hover sm:min-h-9"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          AI mặc định
        </Link>
      )}
      {design ? <DesignAiEditor key={projectId} projectId={projectId} /> : (
        <>
          {config.isPending ? <AdminLoadingState label="Đang tải cấu hình…" rows={4} /> : null}
          {config.error ? (
            <AdminErrorState
              error={config.error}
              title="Không thể tải cấu hình Video"
              fallbackMessage={connectionError(config.error)}
              onRetry={() => void config.refetch()}
            />
          ) : null}
          {config.data ? <ConfigEditor key={projectId} projectId={projectId} config={config.data} /> : null}
        </>
      )}
    </div>
  );
}
