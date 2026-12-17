import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Cpu,
  FolderKanban,
  Info,
  PlugZap,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { aiConnectionsApi as api, type ConfigDto } from '../api/ai-connections-api';
import { canBind, connectionError, stepLabels, type Capability } from '../model/ai-connections';
import { managedAiKey, useAiConfig, useAiProjects, useModelSelections } from '../queries/use-ai-connections';
import { useAdminAuthErrorHandler, useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '../ui/AdminStates';
import { AdminSelect, type AdminSelectOption } from '../ui/AdminSelect';

const STEP_DESCRIPTIONS: Record<Capability, string> = {
  product_profile: 'Trích xuất cấu trúc sản phẩm, thành phần & bằng chứng an toàn.',
  creative_angle: 'Đề xuất góc tiếp cận sáng tạo và lý do chọn cho chiến dịch.',
  control_script: 'Sinh kịch bản Control Script chuẩn phân cảnh và CTA.',
};

const CAPABILITIES = Object.keys(stepLabels) as Capability[];

function ConfigEditor({ config }: { config: ConfigDto }) {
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
          label: 'Dùng cấu hình hệ thống hiện có',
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
          disabled: !eligible,
          icon: <Cpu className="h-3.5 w-3.5" />,
        });
      }
      map[capability] = opts;
    }
    return map;
  }, [bindings, selections]);

  return (
    <form
      className="space-y-5 rounded-2xl border border-border bg-card p-5"
      onChange={markDirty}
      onSubmit={async (e) => {
        e.preventDefault();
        if (active.current) return;
        active.current = true;
        setBusy(true);
        setError('');
        controller.current = new AbortController();
        try {
          await api.apply(
            config.projectId,
            { expectedRevision: config.revision, bindings, reason },
            key.current,
            controller.current.signal,
          );
          if (!controller.current.signal.aborted) {
            await cache.invalidateQueries({ queryKey: [...managedAiKey, 'config', config.projectId] });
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
            Áp dụng cho Job mới. Job đã tạo và lượt retry giữ nguyên cấu hình đã chốt.
          </p>
        </div>
        <span className="rounded-lg border border-border bg-surface-raised px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
          Project: {config.projectId}
        </span>
      </div>

      {/* Capability Binding Rows */}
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
          placeholder="Ghi rõ lý do đổi model cho các bước của dự án này…"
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
          disabled={busy || models.isPending || !!models.error || reason.trim().length < 10}
          className="min-h-[44px] bg-primary text-primary-foreground hover:bg-primary-hover sm:min-h-10"
        >
          Áp dụng cho lượt chạy mới
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void cache.invalidateQueries({ queryKey: [...managedAiKey, 'config', config.projectId] })}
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
  const { projectId = '' } = useParams();
  const [q, setQ] = useState('');
  const projects = useAiProjects(q, !projectId);
  const config = useAiConfig(projectId);
  useAdminQueryAuthSync(projects.error ?? config.error);

  const projectItems = projects.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div data-testid="admin-ai-projects-page" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-primary">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
              Cấu hình model theo dự án
            </h2>
            <p className="text-xs text-text-secondary">
              Gán model đã xác minh tương thích cho từng bước sinh nội dung của từng dự án.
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

      {!projectId ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Tìm dự án"
                placeholder="Tên hoặc ID dự án"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="min-h-[44px] rounded-xl border-border bg-surface-interactive pl-9 text-sm sm:min-h-10"
              />
            </div>
          </div>

          {projects.isPending ? <AdminLoadingState label="Đang tải dự án…" rows={4} /> : null}
          {projects.error ? (
            <AdminErrorState
              error={projects.error}
              title="Không thể tải danh sách dự án"
              fallbackMessage={connectionError(projects.error)}
              onRetry={() => void projects.refetch()}
            />
          ) : null}

          {projects.isSuccess && projectItems.length === 0 ? (
            <AdminEmptyState
              title="Chưa tìm thấy dự án nào"
              description="Thử thay đổi từ khóa tìm kiếm theo tên hoặc UUID của dự án."
            />
          ) : null}

          {projectItems.length > 0 ? (
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {projectItems.map((project) => (
                <Link
                  key={project.id}
                  to={`/app/admin/ai/projects/${project.id}`}
                  className="group flex items-center justify-between gap-4 p-4 transition-colors hover:bg-surface-raised"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-muted-foreground group-hover:border-border-strong group-hover:text-foreground">
                      <FolderKanban className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <span className="block break-all text-sm font-semibold text-foreground">{project.name}</span>
                      <span className="mt-0.5 block break-all font-mono text-[11px] text-muted-foreground">
                        {project.id}
                      </span>
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          ) : null}

          {projects.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void projects.fetchNextPage()}
              className="min-h-[44px] sm:min-h-9"
            >
              Thêm dự án
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <Link
              to="/app/admin/ai/projects"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-hover sm:min-h-9"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              ← Danh sách dự án
            </Link>
          </div>
          {config.isPending ? <AdminLoadingState label="Đang tải cấu hình…" rows={4} /> : null}
          {config.error ? (
            <AdminErrorState
              error={config.error}
              title="Không thể tải cấu hình AI của dự án"
              fallbackMessage={connectionError(config.error)}
              onRetry={() => void config.refetch()}
            />
          ) : null}
          {config.data ? <ConfigEditor key={`${projectId}:${config.data.revision}`} config={config.data} /> : null}
        </div>
      )}
    </div>
  );
}
