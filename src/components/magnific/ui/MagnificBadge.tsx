import React from 'react';

interface MagnificBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  children: React.ReactNode;
  className?: string;
  variant?: 'subtle' | 'glow' | 'outline';
}

export function MagnificBadge({
  children,
  className = '',
  variant = 'subtle',
  ...props
}: MagnificBadgeProps) {
  const variantStyles = {
    subtle:
      'bg-white/[0.06] text-zinc-300 border border-white/[0.12] shadow-inner',
    glow: 'bg-white/[0.08] text-white border border-white/20 shadow-[0_0_15px_rgba(255,255,255,0.15)]',
    outline: 'bg-transparent text-zinc-400 border border-white/10',
  }[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium tracking-wide ${variantStyles} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
