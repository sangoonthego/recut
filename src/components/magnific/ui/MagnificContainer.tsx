import React from 'react';

interface MagnificContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: 'default' | 'narrow' | 'wide' | 'full';
  children: React.ReactNode;
  className?: string;
}

export function MagnificContainer({
  size = 'default',
  children,
  className = '',
  ...props
}: MagnificContainerProps) {
  const sizeClasses = {
    narrow: 'max-w-4xl',
    default: 'max-w-7xl',
    wide: 'max-w-[1400px]',
    full: 'w-full',
  }[size];

  return (
    <div
      className={`mx-auto px-4 sm:px-6 lg:px-8 ${sizeClasses} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
