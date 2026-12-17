import { useEffect, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, FlaskConical, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { aiConnectionsApi, type DesignConfig } from '../api/ai-connections-api';
import { connectionError, designKeys, designSteps, designVerified, outcomeLabel } from '../model/ai-connections';
import { managedAiKey, designCheckQuery, designConfigKey, useDesignConfig, useModelSelections } from '../queries/use-ai-connections';
import { useAdminAuthErrorHandler, useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { AdminSelect, type AdminSelectOption } from './AdminSelect';

export function DesignModelChecks({ selectionId }: { selectionId: string }) {
  const checks = useQuery(designCheckQuery(selectionId));
  useAdminQueryAuthSync(checks.error);
  if (checks.isPending) return <p role="status">Đang tải kết quả kiểm tra…</p>;
  if (checks.error) return <p role="alert" className="text-xs text-destructive">{connectionError(checks.error)}</p>;
  return <div className="flex flex-wrap gap-2 text-xs">
    {designKeys.map(step => {
      const test = checks.data[step];
      const valid = designVerified(checks.data, step, selectionId);
      return <span key={step} className={'rounded-lg bg-surface-raised px-2 py-1 ' + (valid ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
        {designSteps[step].title} · {valid ? 'Đạt' : test?.result === 'ok' ? 'Cần kiểm tra lại' : test ? outcomeLabel(test.result) : 'Chưa kiểm tra'}
      </span>;
    })}
  </div>;
}

export function DesignAiEditor({ projectId }: { projectId?: string }) {
  const config = useDesignConfig(projectId);
  useAdminQueryAuthSync(config.error);
  if (config.isPending) return <p role="status">Đang tải cấu hình thiết kế…</p>;
  if (config.error) return <div role="alert" className="space-y-3 rounded-xl border border-border bg-card p-5 text-sm">
    <h3 className="font-heading text-base font-bold">AI cho Thiết kế quảng cáo</h3>
    {designKeys.map(step => <div className="rounded-xl border border-border p-3" key={step}>
      <p className="font-semibold">{designSteps[step].title} · {designSteps[step].type}</p>
      <p className="text-xs text-muted-foreground">{designSteps[step].description}</p>
    </div>)}
    <p>{connectionError(config.error)}</p>
    <Button variant="outline" onClick={() => void config.refetch()}>Thử lại</Button>
  </div>;
  return <DesignForm config={config.data} projectId={projectId} />;
}

function DesignForm({ config, projectId }: { config: DesignConfig; projectId?: string }) {
  const client = useQueryClient();
  const handleAuth = useAdminAuthErrorHandler();
  const models = useModelSelections();
  const selections = models.data?.pages.flatMap(page => page.items) ?? [];
  const checks = useQueries({ queries: selections.map(item => designCheckQuery(item.id)) });
  const fetchError = models.error ?? checks.find(item => item.error)?.error;
  useAdminQueryAuthSync(fetchError);
  const [base, setBase] = useState(config);
  const [bindings, setBindings] = useState(base.bindings);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const controller = useRef<AbortController>();
  const replay = useRef(crypto.randomUUID());
  useEffect(() => () => controller.current?.abort(), []);
  const changed = designKeys.filter(step => bindings[step] !== base.bindings[step]);
  const stale = base.revision !== config.revision;
  const eligible = designKeys.every(step => {
    const id = bindings[step];
    const index = selections.findIndex(item => item.id === id);
    return !id || (index >= 0 && !checks[index].error && designVerified(checks[index].data, step, id));
  });
  const canApply = (config.executionEnabled || !Object.values(bindings).some(Boolean)) && changed.length > 0 && eligible && !stale && !busy && reason.trim().length >= 10 && !fetchError;
  const resetFeedback = () => {
    replay.current = crypto.randomUUID();
    setSaved(false);
    setError('');
  };

  return <form data-testid="design-ai-config" className="space-y-5 rounded-2xl border border-border bg-card p-4 sm:p-5"
    onSubmit={async event => {
      event.preventDefault();
      if (!canApply || controller.current) return;
      const ctrl = new AbortController();
      controller.current = ctrl;
      setBusy(true);
      setError('');
      try {
        const result = await aiConnectionsApi.applyDesign(projectId,
          { expectedRevision: base.revision, bindings, reason: reason.trim() }, replay.current, ctrl.signal);
        if (ctrl.signal.aborted) return;
        client.setQueryData(designConfigKey(projectId), result);
        setBase(result);
        setBindings(result.bindings);
        setReason('');
        setSaved(true);
        replay.current = crypto.randomUUID();
      } catch (cause) {
        if (!ctrl.signal.aborted && handleAuth(cause) === 'other') {
          setError(connectionError(cause));
          await client.invalidateQueries({ queryKey: designConfigKey(projectId) });
        }
      } finally {
        controller.current = undefined;
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-heading text-base font-bold">AI cho Thiết kế quảng cáo</h3>
        <p className="mt-1 break-words font-mono text-xs text-muted-foreground">{projectId && <span className="break-all">{projectId} · </span>}<span className="whitespace-nowrap">Phiên bản {base.revision}</span></p>
      </div>
      <Link className="inline-flex items-center gap-2 text-sm font-semibold text-primary" to="/app/admin/ai/connections">
        <FlaskConical className="h-4 w-4" />Kiểm tra model
      </Link>
    </header>
    <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised p-3 text-xs leading-relaxed">
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p>Chọn model đã kiểm tra đạt cho từng bước trong 24 giờ qua. Bạn có thể dùng cùng một model cho nhiều bước.</p>
        <p>FLUX Worker tạo ảnh theo kế hoạch. Cấu hình Video được lưu riêng.</p>
        {!config.executionEnabled && <p role="status" className="mt-2 font-semibold text-amber-700 dark:text-amber-300">
          Máy chủ chưa bật AI cho thiết kế. Bạn chỉ có thể gỡ cấu hình đã gán.
        </p>}
      </div>
    </div>
    {designKeys.map((step, i) => {
      const meta = designSteps[step];
      const options: AdminSelectOption[] = [{ value: '', label: 'Dùng cấu hình máy chủ', badge: 'Mặc định' }];
      if (bindings[step] && !selections.some(m => m.id === bindings[step])) {
        options.push({ value: bindings[step]!, label: 'Đang gán · ' + bindings[step], disabled: true });
      }
      selections.forEach((m, index) => {
        const valid = !checks[index].error && designVerified(checks[index].data, step, m.id);
        options.push({ value: m.id, label: m.name + ' · ' + m.modelId, disabled: !valid || !config.executionEnabled,
          badge: valid ? 'Đạt' : checks[index].isPending ? 'Đang kiểm tra' : 'Cần kiểm tra',
          description: m.protocol + ' · ' + m.connectionVersionId.slice(0, 8),
          badgeTone: valid ? 'success' : 'warning' });
      });
      return <section key={step} className="grid items-center gap-3 rounded-xl border border-border p-4 lg:grid-cols-2">
        <div>
          <label htmlFor={'design-' + step} className="flex items-center gap-2 text-sm font-semibold">
            <span className="text-muted-foreground">0{i+1}</span>{meta.title}
            <span className="rounded bg-surface-raised px-2 py-0.5 text-xs text-muted-foreground">{meta.type}</span>
          </label>
          <p className="mt-1 text-xs text-muted-foreground">{meta.description}</p>
        </div>
        <AdminSelect id={'design-' + step} ariaLabel={meta.title} options={options} disabled={busy}
          value={bindings[step] ?? ''} searchable={selections.length > 5}
          onChange={value => { resetFeedback(); setBindings(old => ({ ...old, [step]: value || null })); }} />
      </section>;
    })}
    {models.hasNextPage && <Button type="button" variant="outline" onClick={() => void models.fetchNextPage()}>Tải thêm model</Button>}
    {fetchError && <p role="alert" className="text-sm text-destructive">{connectionError(fetchError)}</p>}
    {!eligible && !fetchError && <p className="text-sm text-muted-foreground">Cần xác minh lại model đã chọn hoặc chuyển về mặc định trước khi lưu.</p>}
    <div className="space-y-2">
      <label htmlFor="design-reason" className="text-sm font-semibold">Lý do thay đổi (10–500 ký tự)</label>
      <Input id="design-reason" minLength={10} maxLength={500} required value={reason} disabled={busy}
        placeholder="Ví dụ: Dùng model đọc ảnh cho bước phân tích sản phẩm"
        onChange={e => { resetFeedback(); setReason(e.target.value); }} />
    </div>
    {stale && <p role="alert">Cấu hình đã thay đổi ở phiên khác. Tải lại cấu hình trước khi lưu.</p>}
    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    {saved && <p role="status" className="flex gap-2 text-sm"><CheckCircle2 className="h-4 w-4" />Đã lưu cấu hình thiết kế phiên bản {base.revision}.</p>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={!canApply}>{busy ? 'Đang lưu…' : projectId ? 'Áp dụng cho lượt thiết kế mới' : 'Lưu mặc định Thiết kế'}</Button>
      <Button type="button" disabled={busy} variant="outline" onClick={async () => {
        await client.invalidateQueries({ queryKey: [...managedAiKey, 'design-checks'] });
        const next = await client.fetchQuery({ queryKey: designConfigKey(projectId), staleTime: 0,
          queryFn: ({signal}) => aiConnectionsApi.designConfig(projectId, signal), retry: false }).catch(() => null);
        if (next) { resetFeedback(); setBase(next); setBindings(next.bindings); setReason(''); }
      }}>Tải lại cấu hình</Button>
      <p className="text-xs text-muted-foreground">{projectId ? 'Lượt đã tạo và lượt thử lại giữ nguyên phiên bản cũ.' : 'Chỉ áp dụng cho dự án tạo sau khi lưu.'}</p>
    </div>
  </form>;
}
