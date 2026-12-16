import React from 'react';

interface MagnificLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function MagnificLogo({ className = '', size = 'md' }: MagnificLogoProps) {
  const textSizeClass = {
    sm: 'text-base sm:text-xl',
    md: 'text-lg sm:text-2xl',
    lg: 'text-2xl sm:text-3xl',
  }[size];

  return (
    <div className={`inline-flex items-center select-none text-white ${className}`}>
      <span className={`font-bold tracking-tight text-white font-sans ${textSizeClass}`}>
        ReCut
      </span>
    </div>
  );
}
