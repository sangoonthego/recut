import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Loader2, Lock, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useCreativeAngleState, useGenerateCreativeAngles, useConfirmCreativeAngle, useCreativeAngleJobAction } from '@/api/creative-angle-hooks';
import { supportReference, toUserFacingError, type UserErrorContext } from '@/api/errors';

function AngleError({ error, context }: { error: unknown; context: UserErrorContext }) {
  const copy = toUserFacingError(error, context);
  return <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-foreground">
    <p className="font-semibold">{copy.title}</p><p className="mt-1">{copy.message}</p>
    {supportReference(copy) && <p className="mt-2 text-xs text-muted-foreground">{supportReference(copy)}</p>}
  </div>;
}

export function CreativeAnglePage() {
  const { projectId = '' } = useParams();
  // Remount transient selection/key when navigating between project identities.
  return <CreativeAngleWorkspace key={projectId} projectId={projectId} />;
}

export function CreativeAngleWorkspace({ projectId }: { projectId: string }) {
  const state = useCreativeAngleState(projectId);
  const generate = useGenerateCreativeAngles(projectId);
  const confirm = useConfirmCreativeAngle(projectId);
  const jobAction = useCreativeAngleJobAction(projectId);
  const [selection, setSelection] = useState<{ id: string; generationId: string }>();
  const generationKey = useRef<string>();
  const data = state.data;
  const pending = Boolean(generate.isPending || ['QUEUED', 'RUNNING'].includes(data?.job?.state ?? ''));
  const confirmed = data?.candidates.find(c => c.status === 'selected');
  const selectedId = confirmed?.id ?? (selection?.generationId === data?.job?.id ? selection?.id : undefined);
  const canConfirm = Boolean(!pending && !confirm.isPending && !confirmed && data?.contextCurrent
    && data.job?.state === 'SUCCEEDED' && data.candidates.some(c => c.id === selectedId && c.status === 'candidate'));
  const mutationError = generate.error ?? confirm.error ?? jobAction.error;
  const mutationContext: UserErrorContext = confirm.error ? 'confirm-creative-angle' : 'generate-creative-angles';
  const runGeneration = () => {
    generationKey.current ??= crypto.randomUUID();
    confirm.reset();
    jobAction.reset();
    generate.mutate(generationKey.current, { onSuccess: () => { generationKey.current = undefined; setSelection(undefined); } });
  };

  return <div className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 pb-16 text-foreground sm:px-6 lg:px-10">
    <header>
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Bước 4 / 7 · Generation</p>
      <h1 data-testid="angle-heading" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Chọn góc nội dung</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">Ba hướng thuyết phục từ hồ sơ và thiết lập đã xác nhận. Bạn chọn một hướng, rồi xác nhận để làm nền tảng cho kịch bản.</p>
    </header>
    {state.isPending && <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Đang tải dữ liệu đã lưu…</p>}
    {state.isError && <><AngleError error={state.error} context="load-creative-angles" /><Button variant="outline" onClick={() => void state.refetch()}>Tải lại dữ liệu</Button>
      <div className="flex flex-wrap gap-4 text-sm underline"><Link to={`/app/projects/${projectId}/analyze`}>Hồ sơ sản phẩm</Link><Link to={`/app/projects/${projectId}/creative-settings`}>Thiết lập creative</Link></div></>}
    {data && <>
      <section data-testid="angle-context" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Lock className="h-4 w-4" />Bối cảnh kế thừa · Đã xác nhận</h2>
        <p className="mt-3 text-lg font-semibold break-words">{data.profile.facts.name}</p>
        <p className="mt-1 text-xs text-muted-foreground">Hồ sơ v{data.profile.version} · Thiết lập v{data.setup.version}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {[data.profile.facts.category, data.setup.platform, data.setup.aspectRatio, data.setup.language, `${data.setup.durationSeconds}s`, data.setup.objective, data.setup.tone].map((label, index) =>
            <span key={index} className="rounded-lg border border-border bg-surface-interactive px-3 py-1.5 text-xs font-medium break-words">{label}</span>)}
        </div>
        {data.setup.cta && <p className="mt-4 text-sm break-words"><span className="text-muted-foreground">CTA kế thừa: </span>{data.setup.cta}</p>}
        {(data.setup.creativeConstraints?.length || data.setup.claimSafetyConstraints?.length || data.setup.notes) ? <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Giới hạn creative và an toàn</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{[...(data.setup.creativeConstraints ?? []), ...(data.setup.claimSafetyConstraints ?? []), ...(data.setup.notes ? [data.setup.notes] : [])].map((c, i) => <li key={i} className="break-words">{c}</li>)}</ul>
        </details> : null}
      </section>
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><h2 className="text-lg font-semibold">{pending ? 'Đang tạo 3 hướng nội dung' : data.candidates.length ? 'Đọc bằng chứng, chọn một hướng' : 'Bắt đầu từ dữ liệu đã xác nhận'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Đề xuất mô phỏng xác định, không phải dự báo hiệu suất hay kết quả chiến dịch.</p>
          {data.job && <p role="status" className="mt-2 text-xs text-muted-foreground">Trạng thái: {({ QUEUED: 'Đã tiếp nhận', RUNNING: 'Đang phân tích hướng nội dung', SUCCEEDED: 'Đã tạo và lưu', FAILED_RETRYABLE: 'Có thể thử lại', FAILED_FINAL: 'Chưa thể tạo đề xuất', CANCELLED: 'Đã hủy' })[data.job.state]}</p>}
        </div>
        <Button data-testid="angle-generate" disabled={pending || confirm.isPending || jobAction.isPending || data.job?.state === 'FAILED_RETRYABLE'} onClick={runGeneration}
          variant={data.job ? 'outline' : 'default'} className="shrink-0 gap-2">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {pending ? 'Đang tạo…' : data.job ? 'Tạo bộ đề xuất mới' : 'Tạo 3 góc nội dung'}
        </Button>
      </section>
      {mutationError && <AngleError error={mutationError} context={mutationContext} />}
      {data.job?.error && <AngleError error={data.job.error} context="generate-creative-angles" />}
      {data.job?.state === 'FAILED_RETRYABLE' && <Button disabled={jobAction.isPending} onClick={() => jobAction.mutate({ jobId: data.job!.id, action: 'retry' })}>Thử lại cùng công việc</Button>}
      {['QUEUED', 'FAILED_RETRYABLE'].includes(data.job?.state ?? '') && <Button variant="outline" disabled={jobAction.isPending} onClick={() => jobAction.mutate({ jobId: data.job!.id, action: 'cancel' })}>Hủy công việc</Button>}
      {data.candidates.length > 0 && !data.contextCurrent && <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">Bối cảnh đã thay đổi. Bộ đề xuất cũ chỉ để tham khảo; hãy tạo bộ mới trước khi xác nhận.</p>}
      <div role="radiogroup" aria-label="Chọn một góc nội dung" className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.candidates.map(angle => {
          const c = angle.candidate;
          const selected = selectedId === angle.id;
          return <article key={angle.id} data-testid="angle-card" data-angle-id={angle.id} className={cn('min-w-0 rounded-2xl border p-5 sm:p-6 transition-all duration-200',
            selected ? 'border-2 border-primary bg-primary/[0.04] dark:bg-primary/[0.08] shadow-md ring-1 ring-primary/20' : 'border-border bg-card')}>
            <div className="mb-4 flex items-start justify-between gap-3"><span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Hướng {angle.position}</span>
              {angle.status === 'selected' && <span className="flex items-center gap-1 text-xs font-semibold text-primary"><CheckCircle2 className="h-4 w-4" />Đã xác nhận</span>}</div>
            <h3 className="text-xl font-semibold leading-snug">{c.title}</h3>
            <p className="mt-3 text-sm font-medium leading-relaxed break-words">{c.corePromise}</p>
            <dl className="mt-5 space-y-4 text-sm leading-relaxed">
              {[
                ['Vấn đề / nhu cầu', c.targetProblem], ['Vai trò sản phẩm', c.productRole],
                ['Hướng mở đầu', c.hookDirection], ['Hướng bằng chứng', c.proofDirection],
                ['Động lực cảm xúc', c.emotionalDriver], ['Vì sao phù hợp', c.whyFits],
                ['Cơ sở tin tưởng', c.reasonToBelieve],
              ].map(([label, text]) => <div key={label}><dt className="mb-1 text-xs font-semibold text-text-secondary">{label}</dt><dd className="break-words">{text}</dd></div>)}
            </dl>
            <div className="mt-5 border-t border-border pt-4"><p className="text-xs font-semibold">Nguồn grounding · thông tin được cung cấp</p>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-text-secondary">{c.grounding.map((g, i) => <li key={i} className="break-words">{g.source === 'product-profile' ? 'Hồ sơ' : 'Thiết lập'} · {g.field}: {g.value}</li>)}</ul>
            </div>
            <button type="button" role="radio" aria-checked={selected} disabled={Boolean(confirmed || pending || confirm.isPending || !data.contextCurrent)}
              onClick={() => setSelection({ id: angle.id, generationId: angle.generationId })}
              className={cn(
                "mt-5 w-full rounded-xl px-4 py-3 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                selected
                  ? "bg-primary text-white shadow-sm hover:bg-primary-hover active:scale-[0.99]"
                  : "border border-border-strong bg-surface-interactive hover:bg-surface-hover"
              )}>
              {angle.status === 'selected' ? 'Hướng đã xác nhận' : selected ? 'Đang chọn · chưa xác nhận' : 'Chọn hướng này'}
            </button>
          </article>;
        })}
      </div>
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><h2 className="text-base font-semibold">{data.controlScriptReady ? 'Góc nội dung đã được xác nhận' : 'Xác nhận một hướng duy nhất'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{data.controlScriptReady ? 'Sẵn sàng cho Control Script / Storyboard. Chưa tạo kịch bản.' : 'Chọn thẻ chỉ là bước xem xét; nhấn xác nhận để lưu quyết định.'}</p>
          {data.controlScriptReady && <p data-testid="control-script-ready" className="mt-2 text-xs font-semibold">CONTROL_SCRIPT_READY = YES</p>}
        </div>
        <Button data-testid="angle-confirm" disabled={!canConfirm} onClick={() => selectedId && confirm.mutate(selectedId)} className="shrink-0 gap-2">
          {confirm.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{confirmed ? 'Đã xác nhận' : 'Xác nhận góc nội dung'}
        </Button>
      </section>
      {data.history.length > 0 && <details className="rounded-2xl border border-border bg-card p-5 text-sm">
        <summary className="cursor-pointer font-semibold">Lịch sử hướng đã xác nhận ({data.history.length})</summary>
        <ul className="mt-3 space-y-2">{data.history.map(a => <li key={a.id}>Bộ {a.batch} · {a.candidate.title} · Hồ sơ {a.profileId.slice(0, 8)}</li>)}</ul>
      </details>}
      <Link to={`/app/projects/${projectId}/creative-settings`} className="inline-block text-sm text-muted-foreground underline">Quay lại thiết lập creative</Link>
    </>}
  </div>;
}
