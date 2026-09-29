import { useCallback, useMemo, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Clock3,
  Eye,
  FileText,
  Gauge,
  Info,
  MousePointerClick,
  PackageSearch,
  RotateCcw,
  ScanText,
  ShoppingBag,
  Sparkles,
  UserRound,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/PageHeader';
import {
  MockAdPlayer,
  type MediaOverlayLayer,
} from '@/components/media/MockAdPlayer';
import { SceneSVG } from '@/components/media/SceneSVG';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { demoSceneAnalysis, decompositionSignals } from '@/data/demoDecomposition';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useReCutStore } from '@/store/useReCutStore';
import type { CreativeMetadata } from '@/types/project';
import type { Scene, SceneFunction, TimelineSegment } from '@/types/scene';

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

const overlayOptions: Array<{
  id: MediaOverlayLayer;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
    { id: 'ocr', label: 'OCR', icon: ScanText },
    { id: 'product', label: 'Sản phẩm', icon: PackageSearch },
    { id: 'face', label: 'Khuôn mặt', icon: UserRound },
    { id: 'motion', label: 'Chuyển động', icon: Activity },
    { id: 'cta', label: 'CTA', icon: MousePointerClick },
  ];

const defaultLayers: MediaOverlayLayer[] = ['ocr', 'product', 'motion', 'cta'];

const roleStyles: Record<SceneFunction, { dot: string; text: string; soft: string }> = {
  'Móc câu': {
    dot: 'bg-border-strong',
    text: 'text-foreground',
    soft: 'border-border bg-surface-interactive',
  },
  'Vấn đề': {
    dot: 'bg-border-strong',
    text: 'text-foreground',
    soft: 'border-border bg-surface-raised',
  },
  'Giới thiệu': {
    dot: 'bg-border-strong',
    text: 'text-foreground',
    soft: 'border-border bg-surface-raised',
  },
  Demo: {
    dot: 'bg-border-strong',
    text: 'text-foreground',
    soft: 'border-border bg-surface-raised',
  },
  'Bằng chứng': {
    dot: 'bg-border-strong',
    text: 'text-foreground',
    soft: 'border-border bg-surface-raised',
  },
  CTA: {
    dot: 'bg-border-strong',
    text: 'text-foreground',
    soft: 'border-border bg-surface-interactive',
  },
};

export function DecomposePage() {
  const navigate = useNavigate();
  const scenes = useReCutStore((state) => state.scenes);
  const timeline = useReCutStore((state) => state.functionalTimeline);
  const creativeMetadata = useReCutStore((state) => state.creativeMetadata);
  const advanceToTimeline = useReCutStore((state) => state.advanceToTimeline);

  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(scenes[0]?.id ?? null);
  const [currentTime, setCurrentTime] = useState(0);
  const [overlayLayers, setOverlayLayers] = useState<MediaOverlayLayer[]>(defaultLayers);

  const selectedScene = scenes.find((scene) => scene.id === selectedSceneId) ?? scenes[0];
  const selectedSceneIndex = scenes.findIndex((scene) => scene.id === selectedScene?.id);
  const selectedSegment = timeline.find((segment) =>
    selectedScene ? segment.sceneIds.includes(selectedScene.id) : false
  );
  const selectedAnalysis = demoSceneAnalysis.find(
    (analysis) => analysis.sceneId === selectedScene?.id
  );

  const overallConfidence = useMemo(() => {
    if (scenes.length === 0) return 0;
    return Math.round(
      scenes.reduce((total, scene) => total + scene.confidence, 0) / scenes.length
    );
  }, [scenes]);

  const handlePlayerTime = useCallback(
    (time: number) => {
      setCurrentTime(time);
      const activeScene = scenes.find(
        (scene, index) =>
          time >= scene.startTime &&
          (time < scene.endTime || (index === scenes.length - 1 && time <= scene.endTime))
      );
      if (activeScene) {
        setSelectedSceneId((current) => (current === activeScene.id ? current : activeScene.id));
      }
    },
    [scenes]
  );

  const selectScene = (scene: Scene) => {
    setSelectedSceneId(scene.id);
    setCurrentTime(scene.startTime);
  };

  const selectSegment = (segment: TimelineSegment) => {
    const scene = scenes.find((item) => segment.sceneIds.includes(item.id));
    if (scene) selectScene(scene);
  };

  const toggleLayer = (layer: MediaOverlayLayer) => {
    setOverlayLayers((current) =>
      current.includes(layer)
        ? current.filter((item) => item !== layer)
        : [...current, layer]
    );
  };

  const handleContinue = () => {
    advanceToTimeline();
    toast.success('Phân rã creative hoàn tất.');
    navigate('/app/projects/demo/timeline');
  };

  if (scenes.length === 0) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-[800px] flex-col items-center justify-center px-6 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-alt text-muted-foreground">
          <FileText className="h-6 w-6" />
        </span>
        <h1 className="mt-5 text-xl font-bold text-ink">Chưa có dữ liệu phân rã</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
          Hãy tải creative hoặc dùng dự án Lumina để chạy phân tích đa phương thức mô phỏng.
        </p>
        <Button
          onClick={() => navigate('/app/projects/demo/upload')}
          className="mt-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
        >
          Tải lên creative
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1140px] px-4 pb-12 pt-2 sm:px-6 sm:pt-4 xl:px-8 xl:pt-6">
      <PageHeader
        title="Phân rã creative"
        subtitle="Đọc cấu trúc, tín hiệu và thông điệp để hiểu creative được xây dựng như thế nào."
      >
        <Button
          onClick={handleContinue}
          className="mt-2 h-11 rounded-xl bg-primary px-4 text-primary-foreground shadow-sm hover:bg-primary/90 sm:mt-0"
        >
          Tiếp tục đến Dòng thời gian
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </PageHeader>

      <div className="mt-7 grid min-w-0 items-stretch gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
        <section
          className="min-w-0 overflow-hidden rounded-2xl bg-card border border-border shadow-xs"
          aria-labelledby="media-workspace-title"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0">
              <h2 id="media-workspace-title" className="truncate text-xs font-semibold text-foreground">
                lumina_serum_tiktok_33s.mp4
              </h2>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                Preview mô phỏng · 9:16 · {formatTime(currentTime)} / 00:33
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-border bg-surface-interactive px-2.5 py-1 text-[10px] font-medium text-foreground-secondary">
              Dữ liệu mô phỏng
            </span>
          </div>

          <div className="grid min-w-0 xl:grid-cols-[minmax(0,1fr)_168px]">
            <div className="min-w-0 p-3 sm:p-4">
              <MockAdPlayer
                scenes={scenes}
                variant="control"
                selectedSceneIndex={selectedSceneIndex >= 0 ? selectedSceneIndex : null}
                onTimeUpdate={handlePlayerTime}
                overlayLayers={overlayLayers}
                className="min-h-[470px] border border-white/10 bg-dark-canvas shadow-none"
              />
            </div>

            <div className="border-t border-border p-3 xl:border-l xl:border-t-0 xl:p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Lớp phân tích
                </p>
                <button
                  type="button"
                  onClick={() => setOverlayLayers(defaultLayers)}
                  className="flex h-8 items-center gap-1 rounded-lg px-2 text-[10px] font-medium text-muted-foreground hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:hidden"
                >
                  <RotateCcw className="h-3 w-3" />
                  Đặt lại
                </button>
              </div>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1 scrollbar-thin xl:flex-col xl:overflow-visible xl:pb-0">
                {overlayOptions.map((option) => {
                  const Icon = option.icon;
                  const isActive = overlayLayers.includes(option.id);

                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => toggleLayer(option.id)}
                      className={cn(
                        'flex h-11 min-w-[132px] shrink-0 items-center gap-2 rounded-xl border px-3 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:min-w-0',
                        isActive
                          ? 'border-white/15 bg-white/10 text-white'
                          : 'border-white/[0.06] bg-white/[0.03] text-muted-foreground hover:bg-white/[0.07] hover:text-white/75'
                      )}
                      aria-pressed={isActive}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{option.label}</span>
                      <span
                        className={cn(
                          'ml-auto h-2.5 w-2.5 shrink-0 rounded-full border',
                          isActive
                            ? 'border-primary bg-primary shadow-sm'
                            : 'border-border-strong bg-transparent'
                        )}
                      />
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setOverlayLayers(defaultLayers)}
                className="mt-4 hidden h-10 w-full items-center justify-center gap-2 rounded-xl border border-border text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:flex"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Đặt lại lớp
              </button>
            </div>
          </div>
        </section>

        <AnalysisInspector
          scenes={scenes}
          metadata={creativeMetadata}
          overallConfidence={overallConfidence}
        />
      </div>

      <section className="mt-7" aria-labelledby="functional-structure-title">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="functional-structure-title" className="text-lg font-bold tracking-[-0.02em] text-foreground">
              Cấu trúc creative
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              6 vai trò chức năng · mốc thời gian canonical 0–33 giây
            </p>
          </div>
          <span className="hidden rounded-lg border border-border bg-surface px-3 py-2 text-[11px] text-muted-foreground sm:inline-flex">
            Xem theo: <strong className="ml-1 font-semibold text-foreground">Vai trò</strong>
          </span>
        </div>
        <div className="mt-3 flex min-w-0 snap-x snap-mandatory gap-2 overflow-x-auto pb-2 scrollbar-thin lg:overflow-visible lg:pb-0">
          {timeline.map((segment) => {
            const isSelected = selectedSegment?.id === segment.id;
            const style = roleStyles[segment.name];

            return (
              <button
                key={segment.id}
                type="button"
                onClick={() => selectSegment(segment)}
                className={cn(
                  'min-w-[158px] flex-1 snap-start rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:min-w-0',
                  isSelected
                    ? 'bg-surface-selected border-border-selected ring-1 ring-border-selected shadow-sm'
                    : 'bg-surface border-border hover:border-border-strong hover:bg-surface-hover'
                )}
                aria-pressed={isSelected}
              >
                <div className="flex items-center gap-2">
                  <span className={cn('flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white', isSelected ? 'bg-surface-interactive' : style.dot)}>
                    {timeline.indexOf(segment) + 1}
                  </span>
                  <span className={cn('truncate text-xs font-semibold', isSelected ? 'text-foreground font-bold' : style.text)}>{segment.name}</span>
                </div>
                <p className="mt-2 text-xs font-medium tabular-nums text-foreground">
                  {formatTime(segment.startTime)} – {formatTime(segment.endTime)}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {segment.endTime - segment.startTime} giây
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-7" aria-labelledby="storyboard-title">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="storyboard-title" className="text-lg font-bold tracking-[-0.02em] text-foreground">
              Storyboard phân cảnh
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Chọn một cảnh để tua player và cập nhật inspector.
            </p>
          </div>
          <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
            {selectedScene?.index ?? 0} / {scenes.length}
          </span>
        </div>

        <div className="mt-3 grid grid-flow-col auto-cols-[78%] snap-x snap-mandatory gap-3 overflow-x-auto pb-3 scrollbar-thin sm:auto-cols-[42%] lg:grid-flow-row lg:grid-cols-3 lg:overflow-visible lg:pb-0 xl:grid-cols-6">
          {scenes.map((scene) => {
            const isSelected = selectedScene?.id === scene.id;
            const style = roleStyles[scene.function];

            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => selectScene(scene)}
                className={cn(
                  'group min-w-0 snap-start overflow-hidden rounded-xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  isSelected
                    ? 'border-border-selected bg-surface-selected ring-1 ring-border-selected shadow-sm'
                    : 'border-border bg-surface hover:border-border-strong hover:bg-surface-hover'
                )}
                aria-label={`Chọn phân cảnh ${scene.function}, ${scene.startTime} đến ${scene.endTime} giây`}
                aria-pressed={isSelected}
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-black">
                  <SceneSVG
                    type={scene.thumbnail as SceneThumb}
                    variant="control"
                    className="h-full w-full transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <span className={cn('absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-sm', isSelected ? 'bg-surface-interactive' : style.dot)}>
                    {scene.index}
                  </span>
                  <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-2 py-1 text-[10px] font-medium tabular-nums text-white backdrop-blur-md">
                    {formatTime(scene.startTime)}–{formatTime(scene.endTime)}
                  </span>
                </div>
                <div className="p-3">
                  <p className={cn('text-xs font-semibold', isSelected ? 'text-foreground font-bold' : style.text)}>{scene.function}</p>
                  <p className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">{scene.name}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {selectedScene && selectedAnalysis && (
        <SelectedSceneInspector
          scene={selectedScene}
          segment={selectedSegment}
          analysis={selectedAnalysis}
        />
      )}
    </div>
  );
}

function AnalysisInspector({
  scenes,
  metadata,
  overallConfidence,
}: {
  scenes: Scene[];
  metadata: CreativeMetadata | null;
  overallConfidence: number;
}) {
  const ocrSignals = scenes.flatMap((scene) =>
    scene.signals
      .filter((signal) => signal.type === 'OCR' && signal.detected)
      .map((signal) => ({ ...signal, time: scene.startTime }))
  );

  return (
    <aside className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_8px_28px_rgba(24,20,20,0.045)]">
      <Tabs defaultValue="overview" className="h-full">
        <div className="overflow-x-auto border-b border-border scrollbar-thin">
          <TabsList className="h-12 w-max min-w-full justify-start rounded-none bg-transparent p-0">
            {[
              ['overview', 'Tổng quan'],
              ['signals', 'Tín hiệu'],
              ['dna', 'Creative DNA'],
              ['metadata', 'Metadata'],
            ].map(([value, label]) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-12 rounded-none border-b-2 border-transparent px-4 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="overview" className="m-0 p-4 focus-visible:ring-0 sm:p-5">
          <div className="grid grid-cols-2 gap-x-5 gap-y-4">
            <OverviewDatum icon={FileText} label="Số phân cảnh" value={`${scenes.length}`} />
            <OverviewDatum icon={Clock3} label="Thời lượng" value={`${metadata?.duration ?? 33} giây`} />
            <OverviewDatum icon={Eye} label="Nền tảng" value={metadata?.platform ?? 'TikTok'} />
            <OverviewDatum icon={ScanText} label="Tỷ lệ" value="9:16" />
            <OverviewDatum icon={AudioLines} label="Ngôn ngữ" value={metadata?.language ?? 'Tiếng Việt'} />
            <OverviewDatum icon={Gauge} label="Độ tin cậy" value={`${overallConfidence}%`} />
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 min-[1500px]:grid-cols-2">
            <div className="rounded-xl border border-border p-3.5">
              <div className="flex items-center gap-2">
                <ScanText className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-xs font-semibold text-foreground">OCR nổi bật</h3>
              </div>
              <div className="mt-3 space-y-2.5">
                {ocrSignals.map((signal) => (
                  <div key={`${signal.time}-${signal.value}`} className="flex gap-3 text-[11px] leading-4">
                    <span className="min-w-0 flex-1 text-foreground/80">“{signal.value}”</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{formatTime(signal.time)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface-raised p-3.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-xs font-semibold text-foreground">Insight nhanh · AI mô phỏng</h3>
              </div>
              <ul className="mt-3 space-y-2.5">
                <InsightBullet>Hook truyền đạt lời hứa trong 3 giây đầu.</InsightBullet>
                <InsightBullet>Product reveal bắt đầu tại 00:07.</InsightBullet>
                <InsightBullet>CTA kết thúc rõ ràng ở 00:29–00:33.</InsightBullet>
                <InsightBullet>Chưa có kết luận hiệu suất hoặc quan hệ nhân quả ở Stage 2.</InsightBullet>
              </ul>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="signals" className="m-0 p-4 focus-visible:ring-0 sm:p-5">
          <div className="space-y-3">
            {decompositionSignals.map((signal, index) => {
              const signalIcons = [
                AudioLines,
                ScanText,
                PackageSearch,
                UserRound,
                Activity,
                MousePointerClick,
                ShoppingBag,
              ];
              const Icon = signalIcons[index];

              return (
                <div key={signal.id} className="flex items-start gap-3 rounded-xl bg-surface-interactive border border-border p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-muted-foreground shadow-sm">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="text-xs font-semibold text-foreground">{signal.label}</p>
                      <span className="text-[11px] font-semibold text-foreground">{signal.value}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{signal.detail}</p>
                  </div>
                </div>
              );
            })}
            <div className="rounded-xl border border-border bg-surface-raised p-3.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-foreground">Confidence tổng thể</span>
                <span className="text-lg font-bold tabular-nums text-foreground">{overallConfidence}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
                <div className="h-full rounded-full bg-border-strong" style={{ width: `${overallConfidence}%` }} />
              </div>
              <p className="mt-2 text-[10px] leading-4 text-muted-foreground">
                Trung bình từ confidence của 6 phân cảnh trong deterministic simulation.
              </p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="dna" className="m-0 p-4 focus-visible:ring-0 sm:p-5">
          <div className="rounded-xl border border-border p-4">
            <div className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">Creative DNA · 33 giây</h3>
            </div>
            <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface-raised">
              {scenes.map((scene) => (
                <span
                  key={scene.id}
                  className={roleStyles[scene.function].dot}
                  style={{ width: `${((scene.endTime - scene.startTime) / 33) * 100}%` }}
                  title={`${scene.function}: ${scene.startTime}–${scene.endTime}s`}
                />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {scenes.map((scene) => (
                <div key={scene.id} className="flex items-center gap-2 rounded-lg bg-surface-interactive border border-border px-2.5 py-2">
                  <span className={cn('h-2 w-2 shrink-0 rounded-full', roleStyles[scene.function].dot)} />
                  <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">{scene.function}</span>
                  <span className="text-[10px] tabular-nums text-muted-foreground">{scene.endTime - scene.startTime}s</span>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-border bg-surface-raised p-4">
            <p className="text-xs font-semibold text-foreground">Mẫu cấu trúc được nhận diện</p>
            <p className="mt-2 text-sm font-semibold leading-5 text-foreground">
              Benefit hook → Pain point → Product reveal → Application demo → Proof → Offer CTA
            </p>
            <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
              Nhãn cấu trúc được suy ra từ nội dung creative mô phỏng, không phải kết quả experiment.
            </p>
          </div>
        </TabsContent>

        <TabsContent value="metadata" className="m-0 p-4 focus-visible:ring-0 sm:p-5">
          <dl className="space-y-1">
            {metadata &&
              Object.entries(metadata).map(([key, value]) => (
                <div key={key} className="flex items-start justify-between gap-5 border-b border-border py-3 last:border-b-0">
                  <dt className="text-xs text-muted-foreground">{metadataLabels[key] ?? key}</dt>
                  <dd className="max-w-[62%] text-right text-xs font-semibold leading-5 text-foreground">{value}</dd>
                </div>
              ))}
          </dl>
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-surface-interactive border border-border p-3 text-[11px] leading-5 text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            Metadata và phân tích trên trang là deterministic simulation phục vụ prototype.
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  );
}

function OverviewDatum({
  icon: Icon,
  label,
  value,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-[10px] text-muted-foreground">{label}</p>
        <p className="mt-1 truncate text-xs font-semibold text-foreground">{value}</p>
      </div>
    </div>
  );
}

function InsightBullet({ children }: { children: string }) {
  return (
    <li className="flex items-start gap-2 text-[11px] leading-4 text-foreground/80">
      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span>{children}</span>
    </li>
  );
}

function SelectedSceneInspector({
  scene,
  segment,
  analysis,
}: {
  scene: Scene;
  segment: TimelineSegment | undefined;
  analysis: (typeof demoSceneAnalysis)[number];
}) {
  const style = roleStyles[scene.function];
  const asrSignal = scene.signals.find((signal) => signal.type === 'ASR' && signal.detected);
  const ocrSignal = scene.signals.find((signal) => signal.type === 'OCR' && signal.detected);

  return (
    <section
      className="mt-5 overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_8px_28px_rgba(24,20,20,0.045)]"
      aria-labelledby="selected-scene-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Phân cảnh được chọn
          </p>
          <h2 id="selected-scene-title" className="mt-1 text-base font-bold text-foreground">
            {scene.index}. {scene.name}
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-interactive px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
          <Sparkles className="h-3 w-3 text-muted-foreground" />
          AI insight mô phỏng
        </span>
      </div>

      <div className="grid min-w-0 lg:grid-cols-[190px_minmax(170px,0.62fr)_minmax(0,1.25fr)_minmax(0,0.95fr)]">
        <div className="bg-black p-3">
          <div className="mx-auto h-[260px] w-[146px] overflow-hidden rounded-xl">
            <SceneSVG type={scene.thumbnail as SceneThumb} variant="control" className="h-full w-full" />
          </div>
        </div>

        <div className="border-t border-border p-4 lg:border-l lg:border-t-0">
          <SceneField label="Vai trò">
            <span className={cn('inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold', style.soft, style.text)}>
              {scene.function}
            </span>
          </SceneField>
          <SceneField label="Thời gian">
            <span className="text-sm font-semibold tabular-nums text-foreground">
              {formatTime(scene.startTime)} – {formatTime(scene.endTime)} ({scene.endTime - scene.startTime}s)
            </span>
          </SceneField>
          <SceneField label="Mục đích thương mại">
            <span className="text-sm leading-5 text-foreground">{segment?.purpose ?? analysis.commercialMeaning}</span>
          </SceneField>
          <SceneField label="Độ tin cậy">
            <div className="flex items-center gap-2">
              <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-border">
                <div className="h-full rounded-full bg-border-strong" style={{ width: `${scene.confidence}%` }} />
              </div>
              <span className="text-sm font-bold tabular-nums text-foreground">{scene.confidence}%</span>
            </div>
          </SceneField>
        </div>

        <div className="border-t border-border p-4 lg:border-l lg:border-t-0">
          <div>
            <p className="text-xs font-semibold text-foreground">ASR / OCR trong phân cảnh</p>
            <blockquote className="mt-2 rounded-xl bg-surface-raised border border-border p-3 text-sm italic leading-6 text-foreground/80">
              “{asrSignal?.value ?? ocrSignal?.value ?? scene.quote}”
            </blockquote>
            <div className="mt-2 flex flex-wrap gap-2">
              {asrSignal && <SignalTag>ASR</SignalTag>}
              {ocrSignal && <SignalTag>OCR</SignalTag>}
              {!asrSignal && !ocrSignal && <SignalTag>Lời thoại creative</SignalTag>}
            </div>
          </div>
          <div className="mt-5">
            <p className="text-xs font-semibold text-foreground">Tóm tắt hình ảnh</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{analysis.visualSummary}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {analysis.visualTags.map((tag) => (
                <span key={tag} className="rounded-full border border-border bg-surface-interactive px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-border p-4 lg:border-l lg:border-t-0">
          <div className="rounded-xl border border-border bg-surface-raised p-3.5">
            <div className="flex items-center gap-2 text-foreground">
              <Sparkles className="h-4 w-4 text-muted-foreground" />
              <p className="text-xs font-semibold">AI insight</p>
            </div>
            <p className="mt-2 text-sm leading-6 text-foreground/80">{analysis.aiInsight}</p>
          </div>
          <div className="mt-3 rounded-xl border border-border p-3.5">
            <p className="text-xs font-semibold text-foreground">Ý nghĩa thương mại</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{analysis.commercialMeaning}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function SceneField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 last:mb-0">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </p>
      {children}
    </div>
  );
}

function SignalTag({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-border bg-surface-interactive px-2.5 py-1 text-[10px] font-medium text-foreground">
      {children}
    </span>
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
