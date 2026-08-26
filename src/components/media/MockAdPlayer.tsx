import { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize, RotateCcw } from 'lucide-react';
import { SceneSVG } from '@/components/media/SceneSVG';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

interface MockAdPlayerProps {
  scenes: { id: string; startTime: number; endTime: number; thumbnail: string; name: string }[];
  variant?: 'control' | 'A' | 'B' | 'C';
  videoUrl?: string | null;
  className?: string;
  onTimeUpdate?: (time: number) => void;
  selectedSceneIndex?: number | null;
  compact?: boolean;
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
}: MockAdPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);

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

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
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

  // Real video mode
  if (videoUrl) {
    return (
      <div className={cn('overflow-hidden rounded-xl bg-dark-canvas', className)} tabIndex={0} onKeyDown={handleKeyDown}>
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
      className={cn('flex flex-col overflow-hidden rounded-xl bg-dark-canvas', className)}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Video area - 9:16 aspect */}
      <div className="relative flex flex-1 items-center justify-center bg-dark-canvas">
        <div className={cn('relative', compact ? 'max-h-[280px]' : 'max-h-[420px]')} style={{ aspectRatio: '9/16' }}>
          {currentScene && (
            <SceneSVG
              type={currentScene.thumbnail as SceneThumb}
              variant={variant}
              className="h-full w-full"
            />
          )}

          {/* Play overlay */}
          {!isPlaying && (
            <button
              onClick={togglePlay}
              className="absolute inset-0 flex items-center justify-center bg-black/30 transition-colors hover:bg-black/40"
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
        <div
          className="group relative mb-2 h-1.5 cursor-pointer rounded-full bg-white/10"
          onClick={handleScrub}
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
        </div>

        {/* Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={togglePlay}
            className="flex h-7 w-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10"
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            onClick={() => { setCurrentTime(0); setIsPlaying(false); }}
            className="flex h-7 w-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10"
            aria-label="Phát lại"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setMuted((m) => !m)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10"
            aria-label={muted ? 'Bật âm' : 'Tắt âm'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <span className="text-xs tabular-nums text-white/60">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
          <div className="flex-1" />
          <button
            className="flex h-7 w-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10"
            aria-label="Toàn màn hình"
          >
            <Maximize className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
