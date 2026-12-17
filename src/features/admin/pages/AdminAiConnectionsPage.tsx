import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Globe,
  Info,
  KeyRound,
  Layers,
  Loader2,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { aiConnectionsApi as api, type CatalogDto, type ConnectionDto, type DesignStep } from '../api/ai-connections-api';
import { connectionError, outcomeLabel, stepLabels, designSteps, designKeys, isDesignStep, type Capability } from '../model/ai-connections';
import { managedAiKey, useConnections, useModelSelections } from '../queries/use-ai-connections';
import { useAdminAuthErrorHandler, useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '../ui/AdminStates';
import { AdminSelect, type AdminSelectOption } from '../ui/AdminSelect';
import { DesignModelChecks } from '../ui/DesignAiEditor';
import { AiConnectionForm } from '../ui/AiConnectionForm';

function outcomeTone(result?: string | null): 'neutral' | 'success' | 'warning' | 'destructive' {
  if (!result) return 'neutral';
  if (result === 'ok') return 'success';
  if (result === 'auth_rejected' || result === 'endpoint_blocked') return 'destructive';
  return 'warning';
}

const OUTCOME_BADGE_CLASS: Record<'neutral' | 'success' | 'warning' | 'destructive', string> = {
  neutral: 'border-border bg-surface-raised text-muted-foreground',
  success: 'border-success/40 bg-success/10 text-success',
  warning: 'border-warning/40 bg-warning/10 text-warning',
  destructive: 'border-destructive/40 bg-destructive/10 text-destructive',
};

const WORKFLOW_STEPS = [
  { num: '1', label: 'Thêm Base URL & key' },
  { num: '2', label: 'Lấy danh sách model' },
  { num: '3', label: 'Chạy thử tương thích' },
  { num: '4', label: 'Đặt mặc định' },
] as const;

export function AdminAiConnectionsPage() {
  const connections = useConnections();
  const models = useModelSelections();
  const cache = useQueryClient();
  useAdminQueryAuthSync(connections.error ?? models.error);
  const authError = useAdminAuthErrorHandler();

  const [form, setForm] = useState<false | ConnectionDto | 'new'>(false);
  const [catalog, setCatalog] = useState<CatalogDto | null>(null);
  const [filter, setFilter] = useState('');
  const [chosen, setChosen] = useState('');
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [capability, setCapability] = useState<Capability | DesignStep | 'smoke'>('smoke');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const controller = useRef<AbortController>();
  const active = useRef(false);
  const retry = useRef<{ operation: string; key: string }>();
  useEffect(() => () => controller.current?.abort(), []);

  const refresh = () => {
    void cache.invalidateQueries({ queryKey: managedAiKey });
  };

  async function action(operation: string, run: (key: string, signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    controller.current = new AbortController();
    if (retry.current?.operation !== operation) {
      retry.current = { operation, key: crypto.randomUUID() };
    }
    try {
      await run(retry.current.key, controller.current.signal);
      if (!controller.current.signal.aborted) {
        retry.current = undefined;
        refresh();
      }
    } catch (e) {
      if (!controller.current.signal.aborted && authError(e) === 'other') {
        setError(connectionError(e));
      }
    } finally {
      active.current = false;
      if (!controller.current.signal.aborted) setBusy(false);
    }
  }

  const items = connections.data?.pages.flatMap((p) => p.items) ?? [];
  const selections = models.data?.pages.flatMap((p) => p.items) ?? [];
  const storeEnabled = Boolean(connections.data?.pages[0]?.storeEnabled);

  const filteredCatalogModels = useMemo(() => {
    if (!catalog) return [];
    const q = filter.trim().toLowerCase();
    return q ? catalog.models.filter((m) => m.id.toLowerCase().includes(q)) : catalog.models;
  }, [catalog, filter]);

  const catalogModelOptions = useMemo<AdminSelectOption[]>(() => {
    const base: AdminSelectOption[] = [
      { value: '', label: 'Chọn model' },
    ];
    for (const m of filteredCatalogModels) {
      base.push({
        value: m.id,
        label: m.id,
        mono: true,
        icon: <Cpu className="h-3.5 w-3.5" />,
      });
    }
    return base;
  }, [filteredCatalogModels]);

  const capabilityOptions = useMemo<AdminSelectOption[]>(() => [
    {
      value: 'smoke',
      label: 'Kết nối model',
      description: 'Kiểm tra phản hồi cơ bản của gateway và API key',
      badge: 'Smoke',
      icon: <PlugZap className="h-3.5 w-3.5" />,
    },
    ...designKeys.map(key => ({
      value: key,
      label: 'Thiết kế · ' + designSteps[key].title,
      description: designSteps[key].description,
      badge: designSteps[key].type,
      icon: <Sparkles className="h-3.5 w-3.5" />,
    })),
    ...(Object.entries(stepLabels) as [Capability, string][]).map(([key, label]) => ({
      value: key,
      label: `Tương thích ${label}`,
      description:
        key === 'product_profile'
          ? 'Kiểm tra sinh hồ sơ sản phẩm có cấu trúc JSON'
          : key === 'creative_angle'
            ? 'Kiểm tra đề xuất góc tiếp cận Creative Angle'
            : 'Kiểm tra sinh kịch bản Control Script chuẩn slot',
      badge: label,
      icon: <Sparkles className="h-3.5 w-3.5" />,
    })),
  ], []);

  const canSaveSelectedModel =
    !busy && Boolean(chosen) && name.trim().length > 0 && name.length <= 100 && reason.trim().length >= 10;

  return (
    <div data-testid="admin-ai-connections-page" className="space-y-5">
      {/* Hero Header & Workflow Overview Card */}
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-primary">
                <PlugZap className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
                Kết nối & model tùy chỉnh
              </h2>
              {connections.isSuccess ? (
                <span className="rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                  {items.length} kết nối · {selections.length} model đã lưu
                </span>
              ) : null}
            </div>
            <p className="text-xs leading-relaxed text-text-secondary sm:text-sm">
              Thêm Base URL và key → lấy model → chạy thử → đặt mặc định cho dự án mới.
            </p>

            {/* Step pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {WORKFLOW_STEPS.map((step, idx) => (
                <div key={step.num} className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-raised px-2 py-1 text-[11px] text-text-secondary">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-surface-interactive font-mono text-[10px] font-bold text-foreground">
                      {step.num}
                    </span>
                    <span>{step.label}</span>
                  </span>
                  {idx < WORKFLOW_STEPS.length - 1 ? (
                    <ArrowRight className="h-3 w-3 text-muted-foreground/60" aria-hidden="true" />
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              onClick={() => setForm('new')}
              disabled={!storeEnabled}
              className="min-h-[44px] gap-1.5 bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active sm:min-h-10"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm kết nối
            </Button>
          </div>
        </div>

        {/* Quick cross-navigation */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3.5 text-xs">
          <Link
            to="/app/admin/ai/providers"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface-raised px-3 py-1.5 font-medium text-text-secondary transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground"
          >
            <KeyRound className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            Key hệ thống hiện có
          </Link>
          <Link
            to="/app/admin/ai/projects"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface-raised px-3 py-1.5 font-medium text-text-secondary transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground"
          >
            <Layers className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            AI mặc định →
          </Link>
        </div>
      </section>

      {/* Global Live Status / Alert Banners */}
      {busy ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 text-xs font-medium text-foreground"
        >
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span>Đang xử lý…</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-xs font-medium text-success"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="break-words">{message}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage('')}
            aria-label="Đóng thông báo"
            className="rounded-md p-1 text-success/80 hover:bg-success/15 hover:text-success"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-medium text-destructive"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="break-words">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Đóng cảnh báo"
            className="rounded-md p-1 text-destructive/80 hover:bg-destructive/15 hover:text-destructive"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {connections.isPending ? (
        <AdminLoadingState label="Đang tải kết nối…" rows={3} />
      ) : null}

      {connections.error || models.error ? (
        <AdminErrorState
          error={connections.error ?? models.error}
          title="Không thể tải kết nối AI tùy chỉnh"
          fallbackMessage={connectionError(connections.error ?? models.error)}
          onRetry={refresh}
        />
      ) : null}

      {connections.data && !storeEnabled ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-4 text-xs leading-relaxed text-foreground"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p className="font-medium">Kho key chưa sẵn sàng trên máy chủ.</p>
        </div>
      ) : null}

      {/* Create / Version Connection Form */}
      {form ? (
        <AiConnectionForm
          key={form === 'new' ? 'new' : form.id}
          connection={form === 'new' ? undefined : form}
          onClose={() => setForm(false)}
          onSaved={refresh}
        />
      ) : null}

      {/* Saved Custom Connections Grid */}
      {items.length === 0 && connections.isSuccess ? (
        <AdminEmptyState
          title="Chưa có kết nối tùy chỉnh."
          description="Nhấn “Thêm kết nối” để cấu hình Base URL, API key mã hóa và bắt đầu khám phá danh sách model."
        />
      ) : null}

      {items.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((connection) => (
            <article
              key={connection.id}
              className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-border-strong"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-foreground">
                      <Globe className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate font-heading text-base font-bold text-foreground">
                        {connection.name}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Phiên bản {connection.latestVersion.revision} · ••••{connection.latestVersion.last4} ·{' '}
                        {connection.latestVersion.protocol === 'openai_responses' ? 'Responses' : 'Chat Completions'}
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex shrink-0 items-center rounded-lg border border-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-semibold text-text-secondary">
                    v{connection.latestVersion.revision}
                  </span>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-raised/80 px-3 py-2">
                  <span className="shrink-0 rounded bg-surface-interactive px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                    URL
                  </span>
                  <p className="min-w-0 break-all font-mono text-xs text-text-secondary">
                    {connection.latestVersion.baseUrl}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void action(`catalog:${connection.latestVersion.id}`, async (key, signal) => {
                      setCatalog(null);
                      setChosen('');
                      const result = await api.discover(connection.latestVersion.id, key, signal);
                      if (signal.aborted) return;
                      setCatalog(result);
                      setMessage(`Lấy model: ${outcomeLabel(result.result)}`);
                    })
                  }
                  className="min-h-[44px] gap-1.5 text-xs sm:min-h-9"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} aria-hidden="true" />
                  Lấy danh sách model
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setForm(connection)}
                  disabled={busy}
                  className="min-h-[44px] gap-1.5 text-xs sm:min-h-9"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Đổi key / Base URL
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {connections.hasNextPage ? (
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={connections.isFetchingNextPage}
            onClick={() => void connections.fetchNextPage()}
            className="min-h-[44px] sm:min-h-9"
          >
            Thêm kết nối đã lưu
          </Button>
        </div>
      ) : null}

      {/* Discovered Models Selection Card */}
      {catalog?.result === 'ok' ? (
        <section className="space-y-4 rounded-2xl border border-border-strong bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-primary" aria-hidden="true" />
                <h3 className="font-heading text-base font-bold text-foreground">
                  Model tìm thấy ({catalog.models.length})
                </h3>
              </div>
              <p className="text-xs text-text-secondary">
                Có trong danh sách chưa chứng minh model chạy được. Chọn và lưu trước khi chạy thử.
              </p>
            </div>
            {filter.trim() ? (
              <span className="rounded-lg border border-border bg-surface-raised px-2.5 py-1 text-[11px] font-medium tabular-nums text-text-secondary">
                Khớp {filteredCatalogModels.length} / {catalog.models.length}
              </span>
            ) : null}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* Filter search input */}
            <div className="space-y-1.5">
              <label htmlFor="admin-catalog-filter" className="text-xs font-semibold text-text-secondary">
                Lọc nhanh danh sách model
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="admin-catalog-filter"
                  aria-label="Tìm model"
                  placeholder="Tìm model…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive pl-9 pr-9 text-sm sm:min-h-10"
                />
                {filter ? (
                  <button
                    type="button"
                    onClick={() => setFilter('')}
                    aria-label="Xóa từ khóa tìm model"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Upgraded Custom Select for Model */}
            <div className="space-y-1.5">
              <label htmlFor="admin-discovered-model-select" className="text-xs font-semibold text-text-secondary">
                Model
              </label>
              <AdminSelect
                id="admin-discovered-model-select"
                ariaLabel="Model"
                value={chosen}
                options={catalogModelOptions}
                placeholder="Chọn model"
                searchable={catalog.models.length > 5}
                searchPlaceholder="Tìm trong danh sách model…"
                leadingIcon={<Cpu className="h-4 w-4" />}
                onChange={(next) => {
                  setChosen(next);
                  setName(next);
                }}
              />
            </div>

            {/* Alias name */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="admin-model-alias" className="text-xs font-semibold text-text-secondary">
                  Tên gợi nhớ
                </label>
                <span className="text-[11px] tabular-nums text-muted-foreground">{name.length} / 100</span>
              </div>
              <Input
                id="admin-model-alias"
                aria-label="Tên gợi nhớ"
                placeholder="Ví dụ: GPT-6 Luna Production"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-sm sm:min-h-10"
              />
            </div>

            {/* Reason */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="admin-model-reason" className="text-xs font-semibold text-text-secondary">
                  Lý do lưu model (tối thiểu 10 ký tự)
                </label>
                <span className="text-[11px] tabular-nums text-muted-foreground">{reason.length} / 500</span>
              </div>
              <Input
                id="admin-model-reason"
                aria-label="Lý do lưu model"
                placeholder="Ghi rõ mục đích dùng model này để ghi nhật ký…"
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-sm sm:min-h-10"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5">
            <p className="text-[11px] text-muted-foreground">
              {chosen
                ? <>Đã chọn: <span className="font-mono font-semibold text-foreground">{chosen}</span></>
                : 'Chọn một model ở mục trên và điền lý do từ 10 ký tự trở lên để lưu.'}
            </p>
            <Button
              type="button"
              disabled={!canSaveSelectedModel}
              onClick={() =>
                void action(`select:${catalog.id}:${chosen}:${name}:${reason}`, async (key, signal) => {
                  await api.select({ catalogId: catalog.id, modelId: chosen, name, reason }, key, signal);
                  if (!signal.aborted) {
                    setMessage('Đã lưu model. Chọn bước để kiểm tra tương thích.');
                    setChosen('');
                  }
                })
              }
              className="min-h-[44px] gap-1.5 bg-primary text-primary-foreground hover:bg-primary-hover sm:min-h-10"
            >
              <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
              Lưu model đã chọn
            </Button>
          </div>
        </section>
      ) : null}

      {/* Saved Models & Compatibility Test Section */}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="font-heading text-base font-bold text-foreground">Model đã chọn</h3>
              {selections.length > 0 ? (
                <span className="rounded-md border border-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-text-secondary">
                  {selections.length}
                </span>
              ) : null}
            </div>
            <p className="text-xs leading-relaxed text-text-secondary">
              Chạy thử gửi tối đa 1 request, tối đa 4.096 output token, chờ tối đa 60 giây; có thể phát sinh phí tại nhà cung cấp. Kiểm tra từng bước trước khi gán.
            </p>
          </div>
        </div>

        {/* Test Configuration & Consent Controls */}
        <div className="grid gap-3 rounded-xl border border-border bg-surface-raised/70 p-4 lg:grid-cols-12 lg:items-end">
          <div className="space-y-1.5 lg:col-span-5">
            <label htmlFor="admin-test-capability-select" className="text-xs font-semibold text-text-secondary">
              Nội dung kiểm tra
            </label>
            <AdminSelect
              id="admin-test-capability-select"
              ariaLabel="Nội dung kiểm tra"
              value={capability}
              options={capabilityOptions}
              onChange={(next) => {
                setCapability(next as Capability | DesignStep | 'smoke');
                setConsent(false);
              }}
            />
          </div>

          <div className="lg:col-span-7">
            <label
              className={cn(
                'flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-colors sm:min-h-10',
                consent
                  ? 'border-border-selected bg-surface-selected text-foreground font-medium'
                  : 'border-border bg-surface-interactive text-text-secondary hover:border-border-strong hover:bg-surface-hover hover:text-foreground',
              )}
            >
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="h-4 w-4 shrink-0 rounded border-border-strong accent-primary focus:ring-2 focus:ring-ring"
              />
              <span className="leading-snug">Tôi đồng ý gửi request chạy thử, có thể tính phí.</span>
            </label>
          </div>
        </div>

        {isDesignStep(capability) && (
          <p className="text-xs text-muted-foreground" role="status">
            {capability === 'product_understanding' ? 'Dùng ảnh màu mẫu để kiểm tra khả năng đọc ảnh.' : 'Dùng dữ liệu mẫu để kiểm tra đầu ra JSON.'}
            {' '}Không gửi dữ liệu dự án. Kết quả đạt có hiệu lực 24 giờ cho đúng bước đã chọn.
          </p>
        )}
        {/* Saved Model Cards */}
        {selections.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-raised/40 px-6 py-8 text-center">
            <Info className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-muted-foreground">Chưa lưu model nào.</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Lấy danh sách model từ một kết nối ở trên rồi lưu lại để bắt đầu kiểm tra tương thích.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {selections.map((model) => {
              const smokeOutcome = model.smokeTest ? outcomeLabel(model.smokeTest.result) : 'Chưa kiểm tra';
              const smokeTone = outcomeTone(model.smokeTest?.result);

              return (
                <article
                  key={model.id}
                  className="flex flex-col gap-3.5 rounded-xl border border-border bg-surface-raised/60 p-4 transition-colors hover:border-border-strong"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="break-all font-heading text-sm font-bold text-foreground">{model.name}</h4>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                            OUTCOME_BADGE_CLASS[smokeTone],
                          )}
                        >
                          Kết nối: {smokeOutcome}
                        </span>
                      </div>
                      <p className="break-all font-mono text-[11px] text-muted-foreground">
                        {model.modelId} · {model.protocol} · kết nối {model.connectionVersionId.slice(0, 8)}
                      </p>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || !consent}
                      onClick={() =>
                        void action(`test:${model.id}:${capability}`, async (key, signal) => {
                          const result = isDesignStep(capability)
                            ? await api.testDesign(model.id, capability, key, signal)
                            : await api.test(
                            model.id,
                            {
                              ...(capability === 'smoke'
                                ? { mode: 'smoke' as const, capability: null }
                                : { mode: 'capability' as const, capability }),
                              consentToProviderRequest: true,
                              maxOutputTokens: 4096,
                            },
                            key,
                            signal,
                          );
                          if (!signal.aborted) {
                            setMessage(`${model.name}: ${outcomeLabel(result.result)}`);
                            setConsent(false);
                          }
                        })
                      }
                      className="min-h-[44px] shrink-0 gap-1.5 text-xs sm:min-h-9"
                    >
                      <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                      Chạy thử {model.name}
                    </Button>
                  </div>

                  {/* Step Compatibility Matrix Pills */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3 text-xs">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Video:
                    </span>
                    {(Object.entries(stepLabels) as [Capability, string][]).map(([cap, label]) => {
                      const capResult = model.capabilityTests[cap]?.result ?? null;
                      const capTone = outcomeTone(capResult);
                      return (
                        <span
                          key={cap}
                          className={cn(
                            'inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold',
                            OUTCOME_BADGE_CLASS[capTone],
                          )}
                        >
                          {label}: {capResult ? outcomeLabel(capResult) : 'Chưa kiểm tra'}
                        </span>
                      );
                    })}
                  </div>
                  {isDesignStep(capability) && <DesignModelChecks selectionId={model.id} />}
                </article>
              );
            })}
          </div>
        )}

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
      </section>
    </div>
  );
}
