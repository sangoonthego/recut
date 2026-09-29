import { useNavigate } from 'react-router-dom';
import { Trophy, Save, Upload, Plus, Sparkles, ArrowRight, Check } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { SceneSVG } from '@/components/media/SceneSVG';
import { useReCutStore } from '@/store/useReCutStore';
import { formatCurrency, formatNumber, formatPercent, formatPercentSigned } from '@/lib/format';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

export function LearnPage() {
  const navigate = useNavigate();
  const experimentResults = useReCutStore((s) => s.experimentResults);
  const winner = useReCutStore((s) => s.winner);
  const variants = useReCutStore((s) => s.variants);
  const saveLearning = useReCutStore((s) => s.saveLearning);
  const learningRecord = useReCutStore((s) => s.learningRecord);

  const handleSave = () => {
    saveLearning();
    toast.success('Đã lưu bài học vào Bộ nhớ học hỏi.');
  };

  if (experimentResults.length === 0 || !winner) {
    return (
      <div className="mx-auto max-w-[800px] px-6 py-16 text-center">
        <p className="text-muted-foreground">Chưa có kết quả thử nghiệm. Vui lòng chạy thử nghiệm trước.</p>
        <Button onClick={() => navigate('/app/projects/demo/test')} className="mt-4 bg-primary hover:bg-primary-hover text-white">
          Quay lại thử nghiệm
        </Button>
      </div>
    );
  }

  const winnerVariant = variants.find((v) => v.isWinner);
  const controlVariant = variants.find((v) => v.isControl);

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Kết quả thử nghiệm & Bài học"
        subtitle="Xem biến thể thắng, rút ra insight và lưu để tái sử dụng."
      />

      {/* Winner card */}
      <div className="mt-8 rounded-xl border border-border bg-surface p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <Trophy className="h-6 w-6 text-emerald-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-emerald-400">Đã tìm thấy biến thể thắng</p>
            <p className="text-2xl font-bold text-ink">Biến thể B</p>
          </div>
          <div className="ml-auto flex gap-6">
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Uplift CTR</p>
              <p className="text-2xl font-bold tabular-nums text-emerald-400">{formatPercentSigned(winner.ctrUplift)}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Độ tin cậy</p>
              <p className="text-2xl font-bold tabular-nums text-ink">{winner.confidence}%</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Xác suất thắng</p>
              <p className="text-2xl font-bold tabular-nums text-ink">&gt;95%</p>
            </div>
          </div>
        </div>
      </div>

      {/* Before / After */}
      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="mb-3 flex items-center gap-2">
            <span className="text-sm font-semibold text-ink">Bản gốc</span>
            <StatusBadge variant="muted">Control</StatusBadge>
          </div>
          {controlVariant && (
            <div className="mx-auto h-48 w-32 overflow-hidden rounded-lg bg-dark-canvas">
              <SceneSVG type={controlVariant.scenes[0].thumbnail as SceneThumb} variant="control" className="h-full w-full" />
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-surface-alt px-3 py-2">
              <p className="text-xs text-muted-foreground">CTR</p>
              <p className="font-semibold tabular-nums text-ink">{formatPercent(experimentResults[0].ctr)}</p>
            </div>
            <div className="rounded-lg bg-surface-alt px-3 py-2">
              <p className="text-xs text-muted-foreground">CPA</p>
              <p className="font-semibold tabular-nums text-ink">{formatCurrency(experimentResults[0].cpa)}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-surface p-5">
          <div className="mb-3 flex items-center gap-2">
            <span className="text-sm font-semibold text-ink">Biến thể thắng</span>
            <StatusBadge variant="success">
              <Trophy className="h-3 w-3" />
              Winner
            </StatusBadge>
          </div>
          {winnerVariant && (
            <div className="mx-auto h-48 w-32 overflow-hidden rounded-lg bg-dark-canvas">
              <SceneSVG type={winnerVariant.scenes[0].thumbnail as SceneThumb} variant="B" className="h-full w-full" />
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-surface-raised border border-border/60 px-3 py-2">
              <p className="text-xs text-muted-foreground">CTR</p>
              <p className="font-semibold tabular-nums text-emerald-400">{formatPercent(winner.ctr)}</p>
            </div>
            <div className="rounded-lg bg-surface-raised border border-border/60 px-3 py-2">
              <p className="text-xs text-muted-foreground">CPA</p>
              <p className="font-semibold tabular-nums text-emerald-400">{formatCurrency(winner.cpa)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Result table */}
      <div className="mt-8 overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold text-ink">Bảng kết quả chi tiết</h2>
        </div>
        <table className="w-full">
          <thead className="border-b border-border bg-surface-alt">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Biến thể</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">CTR</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Uplift CTR</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hold Rate</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">CPA</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mua hàng</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Độ tin cậy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {experimentResults.map((r) => (
              <tr key={r.variantId} className={cn('hover:bg-surface-alt', r.isWinner && 'bg-emerald-500/5')}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{r.variantLabel}</span>
                    {r.isWinner && (
                      <StatusBadge variant="success">
                        <Trophy className="h-3 w-3" />
                        Winner
                      </StatusBadge>
                    )}
                    {r.variantId === 'control' && <StatusBadge variant="muted">Control</StatusBadge>}
                  </div>
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-ink">{formatPercent(r.ctr)}</td>
                <td className={cn('px-4 py-3 text-right text-sm tabular-nums', r.ctrUplift > 0 ? 'text-emerald-400' : 'text-muted-foreground')}>
                  {r.ctrUplift > 0 ? formatPercentSigned(r.ctrUplift) : '—'}
                </td>
                <td className="px-4 py-3 text-right text-sm tabular-nums text-ink">{formatPercent(r.holdRate)}</td>
                <td className="px-4 py-3 text-right text-sm tabular-nums text-ink">{formatCurrency(r.cpa)}</td>
                <td className="px-4 py-3 text-right text-sm tabular-nums text-ink">{formatNumber(r.purchases)}</td>
                <td className="px-4 py-3 text-right">
                  {r.confidence > 0 ? (
                    <span className={cn('text-sm font-semibold tabular-nums', r.confidence >= 90 ? 'text-emerald-400' : r.confidence >= 70 ? 'text-amber-400' : 'text-muted-foreground')}>
                      {r.confidence}%
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Learning summary */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <h3 className="text-sm font-semibold text-foreground">Tóm tắt bài học (AI mô phỏng)</h3>
            </div>
            <p className="mt-3 text-sm font-medium text-ink">
              "Đưa lợi ích và sản phẩm lên sớm giúp CTR tăng và CPA giảm."
            </p>
            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vì sao</p>
              <ul className="space-y-1.5 text-sm text-ink">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Lợi ích được truyền đạt sớm hơn
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Sản phẩm trở nên trực quan nổi bật hơn
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Bằng chứng xuất hiện sớm hơn
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  CTA giữ nguyên không đổi
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Chỉ đúng một biến được thay đổi
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Save panel */}
        <div className="rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold text-ink">Lưu vào Bộ nhớ học hỏi</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Lưu bài học này để tái sử dụng trong các lần tái tạo tiếp theo.
          </p>

          {learningRecord && (
            <div className="mt-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2">
              <p className="text-xs font-medium text-emerald-400">Đã lưu bài học</p>
              <p className="text-xs text-muted-foreground">{learningRecord.pattern}</p>
            </div>
          )}

          <div className="mt-4 space-y-2">
            <Button
              onClick={handleSave}
              disabled={!!learningRecord}
              className="w-full bg-primary hover:bg-primary-hover active:bg-primary-active text-white disabled:opacity-50 cursor-pointer"
            >
              <Save className="mr-2 h-4 w-4" />
              {learningRecord ? 'Đã lưu bài học' : 'Lưu bài học'}
            </Button>
            <Button variant="outline" className="w-full" disabled={!learningRecord}>
              <Upload className="mr-2 h-4 w-4" />
              Đẩy biến thể thắng
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => navigate('/app/projects/demo/upload')}
            >
              <Plus className="mr-2 h-4 w-4" />
              Tạo thử nghiệm tiếp theo
            </Button>
            {learningRecord && (
              <Button
                variant="ghost"
                className="w-full text-foreground hover:bg-surface-overlay"
                onClick={() => navigate('/app/confidence-memory')}
              >
                Xem Bộ nhớ học hỏi
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
