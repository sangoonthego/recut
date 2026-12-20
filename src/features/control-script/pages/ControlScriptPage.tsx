import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clapperboard, Loader2, RotateCcw } from 'lucide-react';
import type { components } from '../../../../contracts/generated/public';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { scriptErrorMessage } from '../api/script-errors';
import { validSceneTimeline } from '../model/scene-operations';
import { useControlScriptWorkspace } from '../queries/use-control-script-workspace';
import { useControlScriptVersion } from '../queries/control-script-hooks';

type Scene = components['schemas']['ControlScriptScene'];
const roles: Scene['functionalRole'][] = ['HOOK', 'PROBLEM', 'SOLUTION', 'PRODUCT_REVEAL', 'DEMO',
  'PROOF', 'TESTIMONIAL', 'OFFER', 'CTA'];
const sources: Scene['evidence'][number]['source'][] = ['product-profile', 'creative-setup', 'creative-angle'];
const jobCopy: Record<components['schemas']['JobState'], string> = {
  QUEUED: 'Đang chờ tạo Script.', RUNNING: 'Đang tạo và kiểm tra Script.',
  SUCCEEDED: 'Đã tạo bản nháp Script.', FAILED_RETRYABLE: 'Tạo Script gián đoạn; có thể thử lại cùng Job.',
  FAILED_FINAL: 'Không thể tạo Script từ lần chạy này; không có bản nháp mới.',
  CANCELLED: 'Job đã hủy; không có bản nháp mới.',
};

export function ControlScriptPage() {
  const { projectId = '' } = useParams();
  const [inspectedSelection, setInspectedSelection] = useState<{ projectId: string; id: string }>();
  const inspectedId = inspectedSelection?.projectId === projectId ? inspectedSelection.id : undefined;
  const workspace = useControlScriptWorkspace(projectId);
  const version = useControlScriptVersion(projectId, inspectedId);
  const { state, data, loadError, script, approved, draft, conflict, referenceMismatch,
    activeJob, awaitingArtifact, canGenerate, canSave, canConfirm, mutationPending } = workspace;
  const retryAt = data?.job?.error?.details.retryAt;
  const retryDeadline = data?.job?.state === 'FAILED_RETRYABLE' && typeof retryAt === 'string'
    ? Date.parse(retryAt) : NaN;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!Number.isFinite(retryDeadline)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function tick() {
      const current = Date.now();
      setNow(current);
      if (current < retryDeadline) timer = setTimeout(tick, Math.min(1_000, retryDeadline - current));
    }
    tick();
    return () => clearTimeout(timer);
  }, [retryDeadline]);
  const waitSeconds = Number.isFinite(retryDeadline) ? Math.max(0, Math.ceil((retryDeadline - now) / 1_000)) : 0;

  if (state.isPending) return <div role="status" className="mx-auto max-w-4xl p-8 text-sm text-text-secondary">Đang tải trạng thái Script đã lưu…</div>;
  if (loadError || !data) return <div role="alert" className="mx-auto max-w-4xl space-y-3 rounded-2xl border border-border bg-card p-6 text-sm">
    <p>{scriptErrorMessage(loadError)}</p><Button variant="outline" onClick={() => void state.refetch()}>Thử tải lại</Button>
  </div>;
  const visibleScript = script ?? data.script;
  const validTimeline = Boolean(draft && validSceneTimeline(draft.scenes));

  const updateEvidence = (sceneIndex: number, evidenceIndex: number, patch: Partial<Scene['evidence'][number]>) => {
    if (!draft) return;
    const scene = draft.scenes[sceneIndex];
    workspace.updateScene(sceneIndex, { evidence: scene.evidence.map((item, index) =>
      index === evidenceIndex ? { ...item, ...patch } : item) });
  };

  return <div className="mx-auto w-full max-w-5xl min-w-0 space-y-7 px-4 py-6 text-foreground sm:px-6 lg:px-8"
    data-testid="control-script-workspace">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Bước 4 / 5 · Script & Storyboard</p>
        <h1 data-testid="control-script-heading" className="mt-2 text-3xl font-bold tracking-tight">Kịch bản kiểm soát</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-secondary">Tạo kịch bản từ Hồ sơ, Thiết lập và một hướng sáng tạo đã xác nhận. Nội dung chỉ trở thành Control sau khi bạn xác nhận bản hiện tại.</p>
      </div>
      <Clapperboard aria-hidden="true" className="h-8 w-8 text-text-secondary" />
    </header>

    {!data.currentContext && <section role="status" className="rounded-2xl border border-border bg-card p-5 text-sm">
      <p>Chưa có đủ Hồ sơ, Thiết lập và một Creative Angle đã xác nhận cho project này.</p>
      <Link className="mt-3 inline-block font-semibold underline" to={`/app/projects/${projectId}/angles`}>Quay lại Creative Angle</Link>
    </section>}

    {referenceMismatch && <section role="alert" className="rounded-2xl border border-border bg-card p-5 text-sm">
      <p>Job trong liên kết không còn là Job mới nhất. Hãy đối chiếu trước khi thao tác.</p>
      <Button className="mt-3" variant="outline" onClick={workspace.clearJobReference}>Xem trạng thái hiện tại</Button>
    </section>}

    {Boolean(workspace.operationError) && <section role="alert" className="flex gap-3 rounded-xl border border-destructive/40 bg-card p-4 text-sm">
      <AlertCircle aria-hidden="true" className="h-5 w-5 shrink-0 text-destructive" />
      <p>{scriptErrorMessage(workspace.operationError)}</p>
    </section>}

    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Tạo Script</h2>
          <p className="mt-1 text-xs text-text-secondary">Tạo lại sẽ sinh một phiên bản nháp mới; bản đã duyệt trước đó được giữ.</p>
        </div>
        <Button data-testid="script-generate" onClick={() => void workspace.runGeneration()} disabled={!canGenerate}
          className="min-h-11 whitespace-normal px-5 py-2">
          {workspace.mutationPending || activeJob ? <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" /> : <Clapperboard aria-hidden="true" className="mr-2 h-4 w-4" />}
          {script ? 'Tạo phiên bản mới' : 'Tạo Script'}
        </Button>
      </div>
      {data.job && <div data-testid="script-job-state" role="status" className="rounded-xl border border-border bg-surface-raised p-4 text-sm">
        <p className="font-medium">{waitSeconds > 0 ? 'Đang chờ để thử lại cùng Job.' : jobCopy[data.job.state]} <span className="text-xs text-text-secondary">Lần {data.job.attempt}</span></p>
        {waitSeconds > 0 && <p className="mt-2 text-text-secondary">
          Có thể thử lại lúc <time dateTime={retryAt as string}>{new Date(retryDeadline).toLocaleTimeString('vi-VN')}</time>.
          <span aria-hidden="true"> Còn {waitSeconds} giây.</span>
        </p>}
        {data.job.error && <p className="mt-2 text-text-secondary">{scriptErrorMessage(data.job.error)}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {data.job.state === 'FAILED_RETRYABLE' && <Button variant="outline" disabled={mutationPending || referenceMismatch || waitSeconds > 0}
            onClick={() => void workspace.runJobAction('retry')}>Thử lại cùng Job</Button>}
          {['QUEUED', 'FAILED_RETRYABLE'].includes(data.job.state) && <Button variant="outline" disabled={mutationPending || referenceMismatch}
            onClick={() => void workspace.runJobAction('cancel')}>Hủy Job</Button>}
          <Button variant="ghost" disabled={state.isFetching} onClick={() => void state.refetch()}><RotateCcw aria-hidden="true" className="mr-2 h-4 w-4" />Kiểm tra trạng thái</Button>
        </div>
      </div>}
      {activeJob && <p className="text-xs text-text-secondary">Bạn có thể tải lại trang; Job vẫn được lưu trên server.</p>}
      {awaitingArtifact && <p role="status" className="text-xs text-text-secondary">Job đã thành công; đang đối chiếu bản Script được lưu trước khi cho phép thao tác tiếp.</p>}
    </section>

    {data.script && !script && <section role="alert" className="rounded-2xl border border-border bg-card p-5 text-sm">
      Bản Script gần nhất thuộc bối cảnh cũ và chỉ còn để tham khảo. Hãy xác nhận dữ liệu đầu vào hiện tại rồi tạo bản mới.
      <Link className="ml-2 font-medium underline" to={`/app/projects/${projectId}/angles`}>Quay lại Creative Angle</Link>
      <Button className="mt-3" variant="outline" onClick={() => setInspectedSelection({ projectId, id: data.script!.id })}>Xem bản cũ chỉ đọc</Button>
    </section>}

    {approved && <div data-testid="script-approved" role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4 text-sm">
      <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
      <span>Control đã xác nhận: phiên bản {approved.version}, revision {approved.revision}.</span>
      {script?.id !== approved.id && <span className="text-text-secondary">Bản nháp mới chưa thay thế Control này.</span>}
      <Button variant="outline" onClick={() => setInspectedSelection({ projectId, id: approved.id })}>Xem Control đã lưu</Button>
    </div>}

    {script && script.id !== approved?.id && <Button variant="outline" onClick={() => setInspectedSelection({ projectId, id: script.id })}>Xem phiên bản Script</Button>}
    {inspectedId && <section data-testid="script-version-inspection" className="rounded-2xl border border-border bg-card p-5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Phiên bản đã lưu · chỉ đọc</h2>
        <Button variant="ghost" onClick={() => setInspectedSelection(undefined)}>Đóng</Button>
      </div>
      {version.isPending && <p role="status" className="mt-3 text-text-secondary">Đang tải phiên bản…</p>}
      {version.error && <p role="alert" className="mt-3">{scriptErrorMessage(version.error)}</p>}
      {version.data && (version.data.id !== inspectedId || version.data.projectId !== projectId
        ? <p role="alert" className="mt-3">Phiên bản trả về không thuộc project hiện tại.</p>
        : <div className="mt-3 space-y-2">
          <p className="font-medium">{version.data.content.title} · v{version.data.version} · revision {version.data.revision} · {version.data.status}</p>
          <p className="text-text-secondary">{version.data.content.scenes.length} cảnh · {version.data.content.durationSeconds}s · {version.data.provenance.simulated ? 'mô phỏng' : 'AI provider'}</p>
          <ol className="space-y-2">{version.data.content.scenes.map(scene => <li key={scene.id} className="rounded-lg border border-border p-3">
            {scene.order + 1}. {scene.functionalRole} · {scene.startSeconds}–{scene.endSeconds}s · {scene.onScreenText || scene.visualDirection}
          </li>)}</ol>
        </div>)}
    </section>}

    {visibleScript && draft && <section className="min-w-0 space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Biên tập Script</h2>
          <p className="mt-1 text-xs text-text-secondary">Phiên bản {visibleScript.version} · revision {visibleScript.revision} · {visibleScript.status === 'approved' ? 'đã xác nhận' : 'bản nháp'} · {visibleScript.provenance.simulated ? 'AI mô phỏng xác định' : 'AI provider'}</p>
        </div>
        {draft.dirty && <span className="rounded-full border border-border px-3 py-1 text-xs font-medium">Có thay đổi chưa lưu</span>}
      </div>
      {conflict && <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm">Phiên bản trên server đã đổi hoặc bối cảnh không còn hiện hành. Nội dung bạn đang sửa được giữ trên màn hình; kiểm tra và khôi phục bản đã lưu trước khi tiếp tục.</p>}
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="block min-w-0 text-sm font-medium">Tiêu đề
          <Input data-testid="script-title" className="mt-2" value={draft.title} onChange={event => workspace.updateTitle(event.target.value)} />
        </label>
        <div className="rounded-xl border border-border bg-surface-raised p-3 text-xs text-text-secondary">
          <p>Ngôn ngữ: {visibleScript.content.language} · Thời lượng: {visibleScript.content.durationSeconds}s</p>
          <p className="mt-1 break-words">CTA cố định từ Thiết lập: {visibleScript.content.cta || 'Không có'}</p>
        </div>
      </div>
      <div className="space-y-4">
        <h3 className="text-sm font-semibold">Các cảnh ({draft.scenes.length})</h3>
        <p className="text-xs text-text-secondary">Chia cảnh để thêm một bản sao; sau khi xóa hoặc đổi thứ tự, hãy kiểm tra lại CTA và nguồn thông tin.</p>
        {!validTimeline && <p role="status" className="text-xs text-text-secondary">Để thêm, xóa hoặc đổi thứ tự cảnh, hãy chỉnh thời gian liên tiếp và chính xác đến một phần nghìn giây.</p>}
        {draft.scenes.map((scene, index) => <article key={scene.id} className="min-w-0 space-y-4 rounded-xl border border-border bg-surface-raised p-4" data-testid="script-scene">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold">Cảnh {index + 1}</h4>
            <span className="text-xs text-text-secondary">{scene.startSeconds}s–{scene.endSeconds}s</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" aria-label={`Di chuyển cảnh ${index + 1} lên`}
              disabled={!validTimeline || index === 0} onClick={() => workspace.move(index, -1)}>Lên</Button>
            <Button type="button" variant="outline" size="sm" aria-label={`Di chuyển cảnh ${index + 1} xuống`}
              disabled={!validTimeline || index === draft.scenes.length - 1} onClick={() => workspace.move(index, 1)}>Xuống</Button>
            <Button type="button" variant="outline" size="sm" aria-label={`Chia cảnh ${index + 1}`}
              disabled={!validTimeline || draft.scenes.length >= 20 || Math.round(scene.endSeconds * 1000) - Math.round(scene.startSeconds * 1000) < 2}
              onClick={() => workspace.split(index)}>Chia cảnh</Button>
            <Button type="button" variant="outline" size="sm" aria-label={`Xóa cảnh ${index + 1}`}
              disabled={!validTimeline || draft.scenes.length <= 1} onClick={() => workspace.remove(index)}>Xóa cảnh</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="text-xs font-medium">
              <span>Vai trò</span>
              <Select
                value={scene.functionalRole}
                onValueChange={(value) =>
                  workspace.updateScene(index, { functionalRole: value as Scene['functionalRole'] })
                }
              >
                <SelectTrigger
                  aria-label={`Vai trò cảnh ${index + 1}`}
                  className="mt-1 h-10 w-full rounded-lg bg-card text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((role) => (
                    <SelectItem key={role} value={role}>
                      {role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="text-xs font-medium">Bắt đầu (giây)
              <Input className="mt-1" type="number" min="0" step="0.001" value={scene.startSeconds}
                onChange={event => workspace.updateScene(index, { startSeconds: Number(event.target.value) })} />
            </label>
            <label className="text-xs font-medium">Kết thúc (giây)
              <Input className="mt-1" type="number" min="0" step="0.001" value={scene.endSeconds}
                onChange={event => workspace.updateScene(index, { endSeconds: Number(event.target.value) })} />
            </label>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs font-medium">Lời đọc
              <Textarea className="mt-1 min-h-20" value={scene.voiceOver} onChange={event => workspace.updateScene(index, { voiceOver: event.target.value })} />
            </label>
            <label className="text-xs font-medium">Chữ trên màn hình
              <Textarea data-testid={`script-scene-text-${index}`} className="mt-1 min-h-20" value={scene.onScreenText}
                onChange={event => workspace.updateScene(index, { onScreenText: event.target.value })} />
            </label>
            <label className="text-xs font-medium">Hình ảnh / hành động
              <Textarea className="mt-1 min-h-20" value={scene.visualDirection}
                onChange={event => workspace.updateScene(index, { visualDirection: event.target.value })} />
            </label>
            <label className="text-xs font-medium">Chuyển động máy quay
              <Textarea className="mt-1 min-h-20" value={scene.cameraDirection ?? ''}
                onChange={event => workspace.updateScene(index, event.target.value
                  ? { cameraDirection: event.target.value } : { cameraDirection: undefined })} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-[auto_auto_1fr] sm:items-end">
            <label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={scene.productDirection.visible}
              onChange={event => workspace.updateScene(index, { productDirection: { ...scene.productDirection, visible: event.target.checked } })} />Hiện sản phẩm</label>
            <label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={scene.isCTA}
              onChange={event => workspace.updateScene(index, { isCTA: event.target.checked })} />Cảnh CTA</label>
            <label className="text-xs font-medium">Hành động của sản phẩm
              <Input className="mt-1" value={scene.productDirection.action}
                onChange={event => workspace.updateScene(index, { productDirection: { ...scene.productDirection, action: event.target.value } })} />
            </label>
          </div>
          <details className="border-t border-border pt-3 text-xs">
            <summary className="cursor-pointer font-medium">Nguồn thông tin ({scene.evidence.length})</summary>
            <p className="mt-2 text-text-secondary">Trích dẫn là thông tin đầu vào, không phải bằng chứng hiệu quả lâm sàng.</p>
            <div className="mt-3 space-y-3">
              {scene.evidence.map((item, evidenceIndex) => <div key={`${scene.id}-${evidenceIndex}`} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <Select
                  value={item.source}
                  onValueChange={(value) =>
                    updateEvidence(index, evidenceIndex, { source: value as typeof item.source })
                  }
                >
                  <SelectTrigger
                    aria-label={`Nguồn cảnh ${index + 1} mục ${evidenceIndex + 1}`}
                    className="h-10 rounded-lg bg-card text-sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sources.map((source) => (
                      <SelectItem key={source} value={source}>
                        {source}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input aria-label={`Đường dẫn nguồn cảnh ${index + 1} mục ${evidenceIndex + 1}`} value={item.field}
                  onChange={event => updateEvidence(index, evidenceIndex, { field: event.target.value })} />
                <Input aria-label={`Giá trị nguồn cảnh ${index + 1} mục ${evidenceIndex + 1}`} value={item.value}
                  onChange={event => updateEvidence(index, evidenceIndex, { value: event.target.value })} />
                <Button type="button" variant="outline" aria-label={`Bỏ nguồn cảnh ${index + 1} mục ${evidenceIndex + 1}`}
                  onClick={() => workspace.updateScene(index, { evidence: scene.evidence.filter((_, i) => i !== evidenceIndex) })}>Bỏ</Button>
              </div>)}
              <Button type="button" variant="outline" onClick={() => workspace.updateScene(index, { evidence: [...scene.evidence,
                { source: 'product-profile', field: '/facts/name', value: '' }] })}>Thêm nguồn</Button>
            </div>
          </details>
        </article>)}
      </div>
      <div className="flex flex-wrap gap-3 border-t border-border pt-5">
        <Button data-testid="script-save" variant="outline" disabled={!canSave} onClick={() => void workspace.saveDraft()}>Lưu bản nháp</Button>
        <Button data-testid="script-confirm" disabled={!canConfirm} onClick={() => void workspace.confirmDraft()}>Xác nhận Control Script</Button>
        <Button variant="ghost" disabled={!draft.dirty && !conflict} onClick={workspace.discard}>Khôi phục bản đã lưu</Button>
      </div>
      {draft.dirty && <p role="status" className="text-xs text-text-secondary">Hãy lưu nội dung trước khi xác nhận. Bản đã duyệt trước đó vẫn được giữ.</p>}
    </section>}

    <p className="text-xs leading-relaxed text-text-secondary">Biến thể video chưa được triển khai cho project thật. Script đã xác nhận là đầu vào cho bước này, chưa phải video hoặc kết quả thử nghiệm.</p>
    {data.currentContext && <Link to={`/app/projects/${projectId}/angles`} className="inline-block text-sm font-medium underline">Quay lại Creative Angle</Link>}
  </div>;
}
