import React from 'react';

interface MagnificCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  hoverEffect?: boolean;
  highlighted?: boolean;
}

export function MagnificCard({
  children,
  className = '',
  hoverEffect = true,
  highlighted = false,
  ...props
}: MagnificCardProps) {
  const hoverClass = hoverEffect
    ? 'hover:border-white/20 hover:bg-[#121215] transition-all duration-300'
    : '';

  const highlightClass = highlighted
    ? 'border-white/30 bg-gradient-to-b from-zinc-900/90 to-[#0C0C0E] shadow-[0_0_30px_rgba(255,255,255,0.08)]'
    : 'border-white/10 bg-[#0C0C0E]/80';

  return (
    <div
      className={`relative rounded-2xl border p-6 sm:p-8 backdrop-blur-sm ${highlightClass} ${hoverClass} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
