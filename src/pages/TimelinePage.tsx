import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Film } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { MockAdPlayer } from '@/components/media/MockAdPlayer';
import { SceneSVG } from '@/components/media/SceneSVG';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

export function TimelinePage() {
  const navigate = useNavigate();
  const scenes = useReCutStore((s) => s.scenes);
  const timeline = useReCutStore((s) => s.functionalTimeline);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(timeline[0]?.id || null);
  const [selectedSceneIndex, setSelectedSceneIndex] = useState<number | null>(null);

  const selectedSegment = timeline.find((s) => s.id === selectedSegmentId);

  const handleSegmentClick = (segmentId: string) => {
    const segment = timeline.find((s) => s.id === segmentId);
    if (!segment) return;
    setSelectedSegmentId(segmentId);
    const sceneIdx = scenes.findIndex((s) => segment.sceneIds.includes(s.id));
    setSelectedSceneIndex(sceneIdx >= 0 ? sceneIdx : null);
  };

  const handleContinue = () => {
    toast.success('Dòng thời gian chức năng đã sẵn sàng.');
    navigate('/app/projects/demo/align');
  };

  if (scenes.length === 0) {
    return (
      <div className="mx-auto max-w-[800px] px-6 py-16 text-center">
        <p className="text-muted-foreground">Chưa có dữ liệu dòng thời gian.</p>
        <Button onClick={() => navigate('/app/projects/demo/upload')} className="mt-4 bg-scarlet-500 text-white hover:bg-scarlet-600">
          Bắt đầu từ đầu
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-8">
      <PageHeader
        title="Dòng thời gian chức năng"
        subtitle="Xem creative theo từng phân đoạn chức năng."
      >
        <Button onClick={handleContinue} className="bg-scarlet-500 text-white hover:bg-scarlet-600">
          Căn chỉnh với hiệu suất
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </PageHeader>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Player */}
        <div className="lg:col-span-7">
          <MockAdPlayer
            scenes={scenes}
            variant="control"
            selectedSceneIndex={selectedSceneIndex}
          />

          {/* Interactive timeline segments */}
          <div className="mt-4">
            <div className="flex h-12 w-full overflow-hidden rounded-lg border border-border">
              {timeline.map((segment) => {
                const width = ((segment.endTime - segment.startTime) / 33) * 100;
                const isSelected = selectedSegmentId === segment.id;
                return (
                  <button
                    key={segment.id}
                    onClick={() => handleSegmentClick(segment.id)}
                    style={{ width: `${width}%` }}
                    className={cn(
                      'flex flex-col items-center justify-center border-r border-border/50 text-xs font-medium transition-colors last:border-r-0',
                      isSelected
                        ? 'bg-scarlet-500 text-white'
                        : segment.name === 'Giới thiệu' || segment.name === 'CTA'
                        ? 'bg-teal-50 text-teal-600 hover:bg-teal-50/70'
                        : segment.name === 'Demo'
                        ? 'bg-amber-50 text-amber-600 hover:bg-amber-50/70'
                        : 'bg-surface-alt text-muted-foreground hover:bg-surface-alt/70'
                    )}
                  >
                    <span className="truncate px-1">{segment.name}</span>
                    <span className="text-[10px] opacity-70">{segment.startTime}–{segment.endTime}s</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scene filmstrip */}
          <div className="mt-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <Film className="h-4 w-4 text-muted-foreground" />
              Dải phân cảnh
            </h3>
            <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin">
              {scenes.map((scene, i) => (
                <button
                  key={scene.id}
                  onClick={() => setSelectedSceneIndex(i)}
                  className={cn(
                    'shrink-0 overflow-hidden rounded-md border-2 transition-all',
                    selectedSceneIndex === i ? 'border-scarlet-500' : 'border-transparent hover:border-border'
                  )}
                >
                  <div className="relative h-20 w-14">
                    <SceneSVG type={scene.thumbnail as SceneThumb} variant="control" className="h-full w-full" />
                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-1 py-0.5 text-[9px] text-white">
                      {scene.startTime}s
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Segment detail */}
        <div className="lg:col-span-5">
          {selectedSegment && (
            <div className="rounded-xl border border-border bg-surface p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-ink">
                  Chi tiết đoạn: {selectedSegment.name}
                </h3>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {selectedSegment.startTime}–{selectedSegment.endTime}s
                </span>
              </div>

              <dl className="mt-4 space-y-4">
                <DetailRow label="Mục đích" value={selectedSegment.purpose} />
                <DetailRow label="Thông điệp phát hiện" value={selectedSegment.message} />
                <DetailRow label="Vai trò thương mại" value={selectedSegment.commercialRole} />
                <DetailRow label="Tín hiệu nổi bật" value={selectedSegment.highlight} />
                <div className="flex items-center justify-between border-t border-border pt-3">
                  <dt className="text-sm text-muted-foreground">Độ tin cậy</dt>
                  <dd className="flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-border">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          selectedSegment.confidence >= 85 ? 'bg-teal-500' : selectedSegment.confidence >= 70 ? 'bg-amber-500' : 'bg-muted-foreground'
                        )}
                        style={{ width: `${selectedSegment.confidence}%` }}
                      />
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-ink">{selectedSegment.confidence}%</span>
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{value}</dd>
    </div>
  );
}
