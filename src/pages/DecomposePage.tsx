import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { MockAdPlayer } from '@/components/media/MockAdPlayer';
import { SceneSVG } from '@/components/media/SceneSVG';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

export function DecomposePage() {
  const navigate = useNavigate();
  const scenes = useReCutStore((s) => s.scenes);
  const creativeMetadata = useReCutStore((s) => s.creativeMetadata);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(scenes[0]?.id || null);

  const selectedScene = scenes.find((s) => s.id === selectedSceneId);
  const selectedIndex = scenes.findIndex((s) => s.id === selectedSceneId);

  const handleContinue = () => {
    toast.success('Phân rã creative hoàn tất.');
    navigate('/projects/demo/timeline');
  };

  if (scenes.length === 0) {
    return (
      <div className="mx-auto max-w-[800px] px-6 py-16 text-center">
        <p className="text-muted-foreground">Chưa có dữ liệu phân rã. Vui lòng tải dự án demo hoặc tải video lên.</p>
        <Button onClick={() => navigate('/projects/demo/upload')} className="mt-4 bg-scarlet-500 text-white hover:bg-scarlet-600">
          Tải lên creative
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-8">
      <PageHeader
        title="Phân rã creative"
        subtitle="Phân tích cấu trúc nội dung, lời thoại, chữ trên màn hình và thành phần sản phẩm."
      >
        <Button onClick={handleContinue} className="bg-scarlet-500 text-white hover:bg-scarlet-600">
          Tiếp tục đến Dòng thời gian
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </PageHeader>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Player */}
        <div className="lg:col-span-4">
          <MockAdPlayer
            scenes={scenes}
            variant="control"
            selectedSceneIndex={selectedIndex >= 0 ? selectedIndex : null}
            compact
          />
        </div>

        {/* Middle: Creative info */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-semibold text-ink">Thông tin creative</h3>
            <dl className="mt-4 space-y-2.5">
              {creativeMetadata && Object.entries(creativeMetadata).map(([key, value]) => (
                <div key={key} className="flex items-center justify-between gap-2">
                  <dt className="text-sm text-muted-foreground">{metadataLabels[key] || key}</dt>
                  <dd className="text-sm font-medium text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Detected signals */}
          <div className="mt-4 rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-semibold text-ink">Tín hiệu phát hiện</h3>
            <div className="mt-3 space-y-2">
              {selectedScene?.signals.map((signal) => (
                <div key={signal.type} className="flex items-center justify-between gap-2 rounded-lg bg-surface-alt px-3 py-2">
                  <div className="flex items-center gap-2">
                    {signal.detected ? (
                      <CheckCircle2 className="h-4 w-4 text-teal-500" />
                    ) : (
                      <div className="h-4 w-4 rounded-full border-2 border-border" />
                    )}
                    <span className="text-sm text-ink">{signal.label}</span>
                  </div>
                  <span className={cn('text-xs', signal.detected ? 'text-ink font-medium' : 'text-muted-foreground')}>
                    {signal.detected ? signal.value : 'Không'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Scene preview */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-semibold text-ink">Phân cảnh được chọn</h3>
            {selectedScene && (
              <div className="mt-3">
                <div className="overflow-hidden rounded-lg" style={{ aspectRatio: '9/16', maxHeight: '280px' }}>
                  <SceneSVG type={selectedScene.thumbnail as SceneThumb} variant="control" className="h-full w-full" />
                </div>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-ink">{selectedScene.name}</span>
                    <StatusBadge variant="plum">
                      <Sparkles className="h-3 w-3" />
                      AI mô phỏng
                    </StatusBadge>
                  </div>
                  <p className="text-sm italic text-muted-foreground">"{selectedScene.quote}"</p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>Độ tin cậy:</span>
                    <span className="font-semibold text-ink">{selectedScene.confidence}%</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom: Scene table */}
      <div className="mt-8">
        <h2 className="text-lg font-semibold text-ink">Phân cảnh chi tiết</h2>
        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-surface">
          <table className="w-full">
            <thead className="border-b border-border bg-surface-alt">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Thumbnail</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Thời gian</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Chức năng</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Trích dẫn chính</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Độ tin cậy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {scenes.map((scene) => (
                <tr
                  key={scene.id}
                  onClick={() => setSelectedSceneId(scene.id)}
                  className={cn(
                    'cursor-pointer transition-colors',
                    selectedSceneId === scene.id ? 'bg-scarlet-50' : 'hover:bg-surface-alt'
                  )}
                >
                  <td className="px-4 py-3">
                    <div className="h-16 w-12 overflow-hidden rounded-md bg-dark-canvas">
                      <SceneSVG type={scene.thumbnail as SceneThumb} variant="control" className="h-full w-full" />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm tabular-nums text-ink">{scene.startTime}s – {scene.endTime}s</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={getFunctionVariant(scene.function)}>{scene.function}</StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground italic max-w-xs truncate">"{scene.quote}"</td>
                  <td className="px-4 py-3 text-right">
                    <span className="text-sm font-semibold tabular-nums text-ink">{scene.confidence}%</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const metadataLabels: Record<string, string> = {
  duration: 'Thời lượng',
  platform: 'Nền tảng',
  campaign: 'Chiến dịch',
  objective: 'Mục tiêu',
  product: 'Sản phẩm',
  format: 'Định dạng',
  language: 'Ngôn ngữ',
  uploadDate: 'Ngày tải',
  status: 'Trạng thái',
};

function getFunctionVariant(func: string) {
  switch (func) {
    case 'Móc câu': return 'scarlet' as const;
    case 'Vấn đề': return 'amber' as const;
    case 'Giới thiệu': return 'teal' as const;
    case 'Demo': return 'plum' as const;
    case 'Bằng chứng': return 'teal' as const;
    case 'CTA': return 'scarlet' as const;
    default: return 'default' as const;
  }
}
