import { useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Eye, FlaskConical, Info, Lightbulb, Loader2, RotateCcw, Sparkles, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { useAngleWorkspace } from '../queries/use-angle-workspace';
import { supportReference, toUserFacingError, type UserErrorContext } from '@/api/errors';

function AngleError({ error, context }: { error: unknown; context: UserErrorContext }) {
  const copy = toUserFacingError(error, context);
  return <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-foreground">
    <p className="font-semibold">{copy.title}</p><p className="mt-1">{copy.message}</p>
    {supportReference(copy) && <p className="mt-2 text-xs text-text-secondary">{supportReference(copy)}</p>}
  </div>;
}

export function CreativeAnglePage() {
  const { projectId = '' } = useParams();
  return <CreativeAngleWorkspace key={projectId} projectId={projectId} />;
}

export function CreativeAngleWorkspace({ projectId }: { projectId: string }) {
  const { state, data, loadError, confirm, jobAction, setSelection, pending, confirmed, selectedId,
    canConfirm, canContinue, selectionLocked, referenceMismatch, mutationError, mutationContext,
    requestGeneration, regeneration, confirmRegeneration, cancelRegeneration, advance, runJobAction } = useAngleWorkspace(projectId);
  const radios = useRef<Array<HTMLButtonElement | null>>([]);
  const generateButton = useRef<HTMLButtonElement>(null);

  return <div className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 pb-12 text-foreground sm:px-6 lg:px-10">
    {state.isPending && <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Đang tải dữ liệu đã lưu…</p>}
    {loadError && <><AngleError error={loadError} context="load-creative-angles" /><Button variant="outline" onClick={() => void state.refetch()}>Tải lại dữ liệu</Button>
      <div className="flex flex-wrap gap-4 text-sm underline"><Link to={`/app/projects/${projectId}/product`}>Sản phẩm</Link><Link to={`/app/projects/${projectId}/creative-settings`}>Thiết lập creative</Link></div></>}
    {data && <>
      <section data-testid="angle-context" aria-label="Bối cảnh creative đã xác nhận" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-xl font-semibold leading-snug break-words sm:text-2xl">{data.profile.facts.name}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[data.profile.facts.category, data.setup.platform, data.setup.aspectRatio, `${data.setup.durationSeconds}s`, data.setup.language, data.setup.objective, data.setup.tone].map((label, index) =>
                <span key={index} className="rounded-lg border border-border bg-surface-interactive px-3 py-1.5 text-xs font-medium break-words">{label}</span>)}
            </div>
          </div>
          <div className="min-w-0 border-t border-border pt-4 text-sm lg:max-w-sm lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <p className="break-words"><span className="text-text-secondary">CTA: </span><span className="font-medium">{data.setup.cta || 'Chưa có CTA bổ sung'}</span></p>
            <p className="mt-2 text-xs text-text-secondary">Hồ sơ v{data.profile.version} · Thiết lập v{data.setup.version} · Đã xác nhận</p>
          </div>
        </div>
        <details className="mt-4 text-sm">
          <summary className="w-fit cursor-pointer rounded-sm text-text-secondary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Xem đầy đủ brief</summary>
          <div className="mt-4 grid gap-5 border-t border-border pt-4 md:grid-cols-2">
            <div className="min-w-0 space-y-3">
              <h2 className="font-semibold">Thông tin sản phẩm đã xác nhận</h2>
              <p className="break-words text-text-secondary">{data.profile.facts.summary}</p>
              {[['Thương hiệu', data.profile.facts.brand], ['Lợi ích', data.profile.facts.benefits.join(' · ')], ['Thành phần', data.profile.facts.ingredients.join(' · ')], ['Claim được cung cấp', data.profile.facts.claims.join(' · ')]].map(([label, value]) => <p key={label} className="break-words"><span className="font-medium">{label}: </span><span className="text-text-secondary">{value || 'Chưa cung cấp'}</span></p>)}
            </div>
            <div className="min-w-0 space-y-3">
              <h2 className="font-semibold">Giới hạn và ghi chú</h2>
              {[['Giới hạn creative', data.setup.creativeConstraints?.join(' · ')], ['An toàn claim', data.setup.claimSafetyConstraints?.join(' · ')], ['Ghi chú', data.setup.notes]].map(([label, value]) => <p key={label} className="break-words"><span className="font-medium">{label}: </span><span className="text-text-secondary">{value || 'Không có bổ sung'}</span></p>)}
            </div>
          </div>
        </details>
      </section>

      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-3xl">
          <p className="text-xs font-medium text-text-secondary">Bước 3 / 5 · Creative Angle</p>
          <h1 data-testid="angle-heading" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Chọn một hướng sáng tạo</h1>
          <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">Dựa trên sản phẩm và thiết lập đã xác nhận, chọn một cách kể chuyện phù hợp nhất với mục tiêu của bạn.</p>
        </div>
        <aside className="flex max-w-md items-start gap-3 rounded-xl border border-border bg-card p-4 text-xs leading-relaxed text-text-secondary">
          <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>Các hướng gợi ý hỗ trợ sáng tạo, không phải dự đoán hiệu suất hay cam kết kết quả.</p>
        </aside>
      </header>

      {mutationError && <AngleError error={mutationError} context={mutationContext} />}
      {!referenceMismatch && data.job?.error && <AngleError error={data.job.error} context="generate-creative-angles" />}
      {!referenceMismatch && data.job && <p role="status" data-testid="angle-job-state" className="text-sm text-text-secondary">{data.job.state === 'CANCELLED' ? 'Công việc đã được hủy; chưa có bộ đề xuất hoàn tất.' : data.job.state === 'FAILED_FINAL' ? 'Công việc chưa thể hoàn tất; bạn có thể tạo một bộ mới.' : data.job.state === 'FAILED_RETRYABLE' ? 'Có thể thử lại cùng công việc.' : data.job.state === 'QUEUED' ? 'Đang chờ xử lý.' : data.job.state === 'RUNNING' ? 'Đang tạo bộ đề xuất.' : 'Đã hoàn tất tạo bộ đề xuất.'}<span className="sr-only"> {data.job.state}</span></p>}
      {!referenceMismatch && data.job?.state === 'FAILED_RETRYABLE' && <Button disabled={jobAction.isPending} onClick={() => void runJobAction('retry')}>Thử lại cùng công việc</Button>}
      {!referenceMismatch && ['QUEUED', 'FAILED_RETRYABLE'].includes(data.job?.state ?? '') && <Button variant="outline" disabled={jobAction.isPending} onClick={() => void runJobAction('cancel')}>Hủy công việc</Button>}
      {referenceMismatch && <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm">Đang đối chiếu công việc đã lưu. Không dùng bộ đề xuất cũ để xác nhận.</p>}
      {(referenceMismatch || data.job?.state === 'SUCCEEDED' && selectionLocked && !confirmed) && <Button variant="outline" onClick={() => void state.refetch()} disabled={state.isFetching}>Kiểm tra bộ đề xuất mới</Button>}
      {data.candidates.length > 0 && !data.contextCurrent && <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">Bối cảnh đã thay đổi. Bộ đề xuất cũ chỉ để tham khảo; hãy tạo bộ mới trước khi xác nhận.</p>}
      {!data.candidates.length && <div role="status" className="rounded-2xl border border-dashed border-border-strong bg-card px-6 py-10 text-center">
        <Sparkles aria-hidden="true" className="mx-auto h-6 w-6 text-text-secondary" />
        <h2 className="mt-3 text-lg font-semibold">{pending ? 'Đang tạo 3 hướng sáng tạo…' : 'Sẵn sàng khám phá 3 hướng sáng tạo'}</h2>
        <p className="mt-2 text-sm text-text-secondary">Các hướng sẽ dựa trên brief đã xác nhận của sản phẩm này.</p>
      </div>}

      <div role="radiogroup" aria-label="Chọn một hướng sáng tạo" className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.candidates.map((angle, index) => {
          const c = angle.candidate;
          const selected = selectedId === angle.id;
          const Icon = c.angleType === 'demo' ? Eye : c.angleType === 'ingredient' ? FlaskConical : Target;
          const choose = () => { if (!selectionLocked) setSelection({ id: angle.id, generationId: angle.generationId }); };
          return <article key={`${angle.id}/${index}`} data-testid="angle-card" data-angle-id={angle.id}
            onClick={event => { if (!(event.target as HTMLElement).closest('details')) choose(); }}
            className={cn('relative flex min-w-0 flex-col rounded-2xl border p-5 transition-colors sm:p-6',
              selected ? 'border-border-selected bg-surface-selected ring-1 ring-border-selected shadow-sm' : 'border-border bg-card')}>
            <button type="button" ref={el => { radios.current[index] = el; }} role="radio" aria-checked={selected}
              aria-labelledby={`angle-title-${angle.id}-${index}`} aria-describedby={`angle-promise-${angle.id}-${index}`}
              disabled={selectionLocked} tabIndex={selected || (!selectedId && index === 0) ? 0 : -1}
              onClick={event => { event.stopPropagation(); choose(); }}
              onKeyDown={event => {
                const offset = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
                if (!offset || selectionLocked) return;
                event.preventDefault();
                const next = (index + offset + data.candidates.length) % data.candidates.length;
                const candidate = data.candidates[next];
                setSelection({ id: candidate.id, generationId: candidate.generationId });
                radios.current[next]?.focus();
              }}
              className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-default" />
            <div className="mb-5 flex items-center justify-between gap-3">
              <span className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold">HƯỚNG {angle.position}</span>
              <span aria-hidden="true" className={cn('flex h-6 w-6 items-center justify-center rounded-full border', selected ? 'border-foreground bg-foreground text-card' : 'border-border-strong bg-card')}>{selected && <Check className="h-3.5 w-3.5" />}</span>
            </div>
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface-interactive text-foreground"><Icon aria-hidden="true" className="h-6 w-6" /></div>
            <h3 id={`angle-title-${angle.id}-${index}`} className="text-xl font-semibold leading-snug break-words sm:text-2xl">{c.title}</h3>
            <p id={`angle-promise-${angle.id}-${index}`} className="mt-3 text-sm leading-relaxed break-words text-text-secondary">{c.corePromise}</p>
            <dl className="mt-6 flex-1 space-y-5 text-sm leading-relaxed">
              {[[Target, 'Vấn đề / nhu cầu', c.targetProblem], [Eye, 'Vai trò sản phẩm', c.productRole], [Lightbulb, 'Điểm nhấn', c.hookDirection]].map(([FieldIcon, label, value], i) => {
                const Symbol = FieldIcon as typeof Target;
                return <div key={i} className="flex items-start gap-3"><Symbol aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-foreground" /><div className="min-w-0"><dt className="font-medium">{label as string}</dt><dd className="mt-1 break-words text-text-secondary">{value as string}</dd></div></div>;
              })}
            </dl>
            <p className="mt-5 flex min-h-5 items-center gap-2 text-xs font-medium" aria-live="polite">
              {confirmed?.id === angle.id
                ? <><CheckCircle2 aria-hidden="true" className="h-4 w-4" />Đã xác nhận</>
                : angle.status === 'selected'
                  ? 'Lựa chọn đã lưu · chỉ để tham khảo'
                  : selected ? 'Đang chọn · chưa xác nhận' : null}
            </p>
            <details className="relative z-20 mt-4 border-t border-border pt-4 text-xs leading-relaxed">
              <summary className="w-fit cursor-pointer rounded-sm text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Vì sao hướng này phù hợp?</summary>
              <dl className="mt-3 space-y-3">{[['Hướng bằng chứng', c.proofDirection], ['Động lực cảm xúc', c.emotionalDriver], ['Vì sao phù hợp', c.whyFits], ['Cơ sở tin tưởng', c.reasonToBelieve]].map(([label, value]) => <div key={label}><dt className="font-medium">{label}</dt><dd className="mt-1 break-words text-text-secondary">{value}</dd></div>)}</dl>
              <p className="mt-4 font-medium">Thông tin làm cơ sở</p>
              <ul className="mt-2 space-y-2 text-text-secondary">{c.grounding.map((g, i) => <li key={i} className="break-words">{g.source === 'product-profile' ? 'Hồ sơ' : 'Thiết lập'} · {g.field}: {g.value}</li>)}</ul>
            </details>
          </article>;
        })}
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Button ref={generateButton} data-testid="angle-generate" variant="outline" disabled={pending || confirm.isPending || jobAction.isPending || data.job?.state === 'FAILED_RETRYABLE'} onClick={requestGeneration} className="h-auto min-h-11 gap-2 rounded-xl px-5 py-3">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
          {pending ? 'Đang tạo…' : data.candidates.length ? 'Tạo lại 3 hướng' : 'Tạo 3 hướng sáng tạo'}
        </Button>
        <Button data-testid="angle-confirm" disabled={!canConfirm && !canContinue} onClick={() => void advance()} className="h-auto min-h-11 gap-2 whitespace-normal rounded-xl px-6 py-3 text-sm leading-relaxed">
          {confirm.isPending && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
          {confirmed ? 'Tiếp tục đến Script & Storyboard' : 'Xác nhận hướng đã chọn & tiếp tục'}<ArrowRight className="h-4 w-4 shrink-0" />
        </Button>
      </div>
      <AlertDialog open={Boolean(regeneration)} onOpenChange={open => { if (!open) cancelRegeneration(); }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-xl" onCloseAutoFocus={event => { event.preventDefault(); generateButton.current?.focus(); }}>
          <AlertDialogHeader>
            <AlertDialogTitle>Tạo lại 3 hướng sáng tạo?</AlertDialogTitle>
            <AlertDialogDescription>Bộ đề xuất mới sẽ xóa lựa chọn hiện tại. Lịch sử các hướng đã xác nhận vẫn được lưu.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRegeneration}>Tạo lại 3 hướng</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="space-y-2 text-xs leading-relaxed text-text-secondary">
        <p role="status">{pending ? 'Đang xử lý và lưu các hướng. Bạn có thể tải lại trang để khôi phục tiến trình.' : confirmed ? 'Hướng đã xác nhận được lưu theo phiên bản; chưa tạo kịch bản.' : 'Chọn thẻ chỉ là xem xét. Quyết định được lưu khi bạn xác nhận.'}</p>
        {confirmed && <p data-testid="control-script-ready" className="font-medium text-foreground">Hướng sáng tạo đã xác nhận · Sẵn sàng cho bước tiếp theo</p>}
        <p>{data.candidates.length > 0 && data.candidates.every(a => a.provenance.simulated) ? 'Đề xuất mô phỏng xác định, không phải kết quả chiến dịch thực tế.' : 'Đề xuất hỗ trợ sáng tạo, không phải kết quả chiến dịch hay cam kết hiệu suất.'}</p>
      </div>
      {data.history.length > 0 && <details className="rounded-2xl border border-border bg-card p-5 text-sm">
        <summary className="cursor-pointer font-medium">Lịch sử hướng đã xác nhận ({data.history.length})</summary>
        <ul className="mt-3 space-y-2">{data.history.map(a => <li key={a.id} className="break-words">Bộ {a.batch} · {a.candidate.title} · Hồ sơ v{a.profileId === data.profile.id ? data.profile.version : 'trước'}</li>)}</ul>
      </details>}
      <Link to={`/app/projects/${projectId}/creative-settings`} className="inline-block text-sm text-text-secondary underline">Quay lại thiết lập creative</Link>
    </>}
  </div>;
}
