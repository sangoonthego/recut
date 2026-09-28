import React, { useState, useRef, useCallback } from 'react';
import { ChevronsLeftRight } from 'lucide-react';

interface MagnificComparisonSliderProps {
  beforeImage: string;
  afterImage: string;
  beforeLabel?: string;
  afterLabel?: string;
  aspectRatio?: string;
  className?: string;
  initialPosition?: number;
}

export function MagnificComparisonSlider({
  beforeImage,
  afterImage,
  beforeLabel = 'Original',
  afterLabel = 'Upscaled with Magnific',
  aspectRatio = 'aspect-[16/10]',
  className = '',
  initialPosition = 50,
}: MagnificComparisonSliderProps) {
  const [sliderPosition, setSliderPosition] = useState(initialPosition);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMove = useCallback((clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSliderPosition(percentage);
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    setIsDragging(true);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    handleMove(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    handleMove(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    try {
      (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignored if capture already lost
    }
  };

  // Keyboard navigation support for accessibility
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSliderPosition((prev) => Math.max(0, prev - 5));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSliderPosition((prev) => Math.min(100, prev + 5));
    }
  };

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-label="Before and after image comparison slider"
      aria-valuenow={Math.round(sliderPosition)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative select-none overflow-hidden rounded-2xl border border-white/15 bg-black cursor-ew-resize shadow-2xl focus:outline-none focus:ring-2 focus:ring-white/40 ${aspectRatio} ${className}`}
    >
      {/* Background Image: Enhanced / Upscaled */}
      <img
        src={afterImage}
        alt="Magnific AI upscaled preview result"
        className="absolute inset-0 h-full w-full object-cover pointer-events-none"
        loading="eager"
      />

      {/* Foreground Image: Original (Clipped to sliderPosition%) */}
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{
          clipPath: `inset(0 ${100 - sliderPosition}% 0 0)`,
        }}
      >
        <img
          src={beforeImage}
          alt="Original low resolution input preview"
          className="absolute inset-0 h-full w-full object-cover filter blur-[0.6px]"
          loading="eager"
        />
      </div>

      {/* Floating Labels */}
      <div className="absolute top-4 left-4 pointer-events-none z-20">
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-black/70 text-zinc-300 backdrop-blur-md border border-white/10 shadow-lg">
          {beforeLabel}
        </span>
      </div>

      <div className="absolute top-4 right-4 pointer-events-none z-20">
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-white/90 text-black backdrop-blur-md shadow-lg">
          {afterLabel}
        </span>
      </div>

      {/* Vertical Divider Line */}
      <div
        className="absolute top-0 bottom-0 w-[2px] bg-white pointer-events-none z-30 shadow-[0_0_10px_rgba(255,255,255,0.7)]"
        style={{ left: `${sliderPosition}%` }}
      >
        {/* Draggable Circle Handle */}
        <div
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 rounded-full bg-white text-black shadow-xl flex items-center justify-center transition-transform ${
            isDragging ? 'scale-110 shadow-2xl' : 'scale-100 hover:scale-105'
          }`}
        >
          <ChevronsLeftRight className="w-5 h-5 text-black" />
        </div>
      </div>
    </div>
  );
}
