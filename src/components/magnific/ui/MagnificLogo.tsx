import React from 'react';

interface MagnificLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function MagnificLogo({ className = '', size = 'md' }: MagnificLogoProps) {
  const heightClass = {
    sm: 'h-6',
    md: 'h-7',
    lg: 'h-8',
  }[size];

  return (
    <div className={`inline-flex items-center gap-2.5 select-none text-white ${className}`}>
      {/* Live Magnific Geometric 'M' Symbol */}
      <svg
        className={`${heightClass} w-auto`}
        viewBox="0 0 32 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Crisp geometric M glyph */}
        <path d="M4 22V2h5.5l6.5 11.5L22.5 2H28v20h-5V8.8l-5.6 9.8h-2.8L9 8.8V22H4z" />
      </svg>
      {/* Wordmark */}
      <span className="font-bold tracking-tight text-white text-xl sm:text-2xl font-sans">
        Magnific
      </span>
    </div>
  );
}
