import { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize, RotateCcw } from 'lucide-react';
import { SceneSVG } from '@/components/media/SceneSVG';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export type MediaOverlayLayer = 'ocr' | 'product' | 'face' | 'motion' | 'cta';

interface PlayerScene {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  thumbnail: string;
  signals?: Array<{ type: string; detected: boolean }>;
}

interface MockAdPlayerProps {
  scenes: PlayerScene[];
  variant?: 'control' | 'A' | 'B' | 'C';
  videoUrl?: string | null;
  className?: string;
  onTimeUpdate?: (time: number) => void;
  selectedSceneIndex?: number | null;
  compact?: boolean;
  overlayLayers?: MediaOverlayLayer[];
}

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

export function MockAdPlayer({
  scenes,
  variant = 'control',
  videoUrl = null,
  className,
  onTimeUpdate,
  selectedSceneIndex = null,
  compact = false,
  overlayLayers = [],
}: MockAdPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);
  const playerRef = useRef<HTMLDivElement | null>(null);

  const duration = scenes.length > 0 ? scenes[scenes.length - 1].endTime : 33;

  const getCurrentSceneIndex = useCallback(
    (time: number) => {
      const idx = scenes.findIndex((s) => time >= s.startTime && time < s.endTime);
      return idx >= 0 ? idx : scenes.length - 1;
    },
    [scenes]
  );

  const currentSceneIdx = getCurrentSceneIndex(currentTime);

  useEffect(() => {
    if (!isPlaying) return;

    const tick = (timestamp: number) => {
      if (lastTickRef.current === 0) lastTickRef.current = timestamp;
      const delta = (timestamp - lastTickRef.current) / 1000;
      lastTickRef.current = timestamp;

      setCurrentTime((prev) => {
        const next = prev + delta;
        if (next >= duration) {
          setIsPlaying(false);
          return duration;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTickRef.current = 0;
    };
  }, [isPlaying, duration]);

  useEffect(() => {
    if (onTimeUpdate) onTimeUpdate(currentTime);
  }, [currentTime, onTimeUpdate]);

  // Seek when selectedSceneIndex changes
  useEffect(() => {
    if (selectedSceneIndex !== null && selectedSceneIndex >= 0 && selectedSceneIndex < scenes.length) {
      setCurrentTime(scenes[selectedSceneIndex].startTime);
    }
  }, [selectedSceneIndex, scenes]);

  const togglePlay = () => {
    if (currentTime >= duration) {
      setCurrentTime(0);
    }
    setIsPlaying((p) => !p);
  };

  const seek = (time: number) => {
    setCurrentTime(Math.max(0, Math.min(time, duration)));
  };

  const handleScrub = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = (e.clientX - rect.left) / rect.width;
    seek(pct * duration);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    }
  };

  const enterFullscreen = () => {
    if (playerRef.current?.requestFullscreen) {
      void playerRef.current.requestFullscreen();
    }
  };

  // Real video mode
  if (videoUrl) {
    return (
      <div ref={playerRef} className={cn('overflow-hidden rounded-xl bg-dark-canvas', className)} tabIndex={0} onKeyDown={handleKeyDown}>
        <video
          src={videoUrl}
          className="h-full w-full object-contain"
          controls
          autoPlay={isPlaying}
          muted={muted}
        />
      </div>
    );
  }

  const currentScene = scenes[currentSceneIdx];

  return (
    <div
      ref={playerRef}
      className={cn('flex flex-col overflow-hidden rounded-xl bg-dark-canvas', className)}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Video area - 9:16 aspect */}
      <div className="relative flex flex-1 items-center justify-center bg-dark-canvas">
        <div
          className={cn(
            'relative max-w-full overflow-hidden',
            compact ? 'h-[280px]' : 'h-[420px] sm:h-[460px]'
          )}
          style={{ aspectRatio: '9/16' }}
        >
          {currentScene && (
            <SceneSVG
              type={currentScene.thumbnail as SceneThumb}
              variant={variant}
              className="h-full w-full"
            />
          )}

          <SceneDetectionOverlays scene={currentScene} layers={overlayLayers} />

          {/* Play overlay */}
          {!isPlaying && (
            <button
              onClick={togglePlay}
              className="absolute inset-0 flex items-center justify-center bg-black/30 transition-colors hover:bg-black/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-scarlet-500"
              aria-label="Phát video"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 shadow-lg">
                <Play className="ml-1 h-6 w-6 fill-ink text-ink" />
              </div>
            </button>
          )}

          {/* Scene label */}
          <div className="absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-1 text-xs text-white/80">
            {currentScene?.name}
          </div>
        </div>
      </div>

      {/* Controls bar */}
      <div className="bg-dark-surface px-3 py-2">
        {/* Scrubber */}
        <button
          type="button"
          className="group relative mb-2 h-1.5 cursor-pointer rounded-full bg-white/10"
          onClick={handleScrub}
          aria-label="Tua video"
        >
          <div
            className="absolute left-0 top-0 h-full rounded-full bg-scarlet-500"
            style={{ width: `${(currentTime / duration) * 100}%` }}
          />
          {/* Scene markers */}
          {scenes.map((s) => (
            <div
              key={s.id}
              className="absolute top-0 h-full w-px bg-white/20"
              style={{ left: `${(s.startTime / duration) * 100}%` }}
              title={s.name}
            />
          ))}
        </button>

        {/* Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={togglePlay}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500"
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            onClick={() => { setCurrentTime(0); setIsPlaying(false); }}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500"
            aria-label="Phát lại"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setMuted((m) => !m)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500"
            aria-label={muted ? 'Bật âm' : 'Tắt âm'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <span className="text-xs tabular-nums text-white/60">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
          <div className="flex-1" />
          <button
            onClick={enterFullscreen}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500"
            aria-label="Toàn màn hình"
          >
            <Maximize className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function SceneDetectionOverlays({
  scene,
  layers,
}: {
  scene: PlayerScene | undefined;
  layers: MediaOverlayLayer[];
}) {
  if (!scene || layers.length === 0) return null;

  const hasOcr = scene.signals?.some((signal) => signal.type === 'OCR' && signal.detected) ?? false;
  const hasCta = scene.signals?.some((signal) => signal.type === 'CTA' && signal.detected) ?? false;
  const productVisible = ['reveal', 'demo', 'proof'].includes(scene.thumbnail);
  const motionVisible = scene.thumbnail === 'demo';

  return (
    <div className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
      {layers.includes('product') && productVisible && (
        <div className="absolute left-[26%] top-[20%] h-[42%] w-[48%] rounded-lg border-2 border-plum-400 shadow-[0_0_0_1px_rgba(13,11,11,0.45)]">
          <span className="absolute -top-6 left-0 rounded bg-plum-500 px-1.5 py-1 text-[9px] font-semibold text-white">
            Sản phẩm
          </span>
        </div>
      )}
      {layers.includes('ocr') && hasOcr && (
        <div className="absolute inset-x-[8%] bottom-[15%] rounded border-2 border-teal-400 bg-teal-500/5 px-2 py-6">
          <span className="absolute -top-6 left-0 rounded bg-teal-500 px-1.5 py-1 text-[9px] font-semibold text-white">
            OCR
          </span>
        </div>
      )}
      {layers.includes('motion') && motionVisible && (
        <div className="absolute left-[18%] top-[28%] h-[28%] w-[64%] rounded-full border-2 border-dashed border-amber-500">
          <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-amber-500 px-1.5 py-1 text-[9px] font-semibold text-white">
            Chuyển động
          </span>
        </div>
      )}
      {layers.includes('cta') && hasCta && (
        <div className="absolute inset-x-[12%] top-[34%] h-[16%] rounded-xl border-2 border-scarlet-500 shadow-[0_0_18px_rgba(242,27,34,0.35)]">
          <span className="absolute -top-6 left-0 rounded bg-scarlet-500 px-1.5 py-1 text-[9px] font-semibold text-white">
            CTA
          </span>
        </div>
      )}
      {layers.includes('face') && (
        <span className="absolute right-2 top-10 rounded-md border border-white/10 bg-ink/75 px-2 py-1 text-[9px] font-medium text-white/75 backdrop-blur-md">
          Khuôn mặt: không phát hiện
        </span>
      )}
    </div>
  );
}
