import React from 'react';

export interface MagnificButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
  className?: string;
  asChild?: boolean;
}

export function MagnificButton({
  variant = 'primary',
  size = 'md',
  children,
  className = '',
  ...props
}: MagnificButtonProps) {
  const variantStyles = {
    primary:
      'bg-white text-black hover:bg-zinc-200 active:scale-[0.98] shadow-sm font-semibold',
    secondary:
      'bg-white/10 text-white hover:bg-white/15 active:scale-[0.98] border border-white/10 font-medium',
    outline:
      'border border-white/20 bg-white/5 text-white hover:bg-white/10 hover:border-white/35 active:scale-[0.98] font-medium',
    ghost:
      'text-zinc-400 hover:text-white hover:bg-white/5 active:scale-[0.98] font-medium',
  }[variant];

  const sizeStyles = {
    sm: 'px-4 py-1.5 text-xs rounded-full',
    md: 'px-6 py-2.5 text-sm rounded-full',
    lg: 'px-8 py-3 text-base rounded-full',
  }[size];

  return (
    <button
      className={`inline-flex items-center justify-center gap-2 transition-all duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50 disabled:pointer-events-none ${variantStyles} ${sizeStyles} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
