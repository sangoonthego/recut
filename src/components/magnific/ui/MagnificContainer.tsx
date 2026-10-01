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
    default: 'max-w-[1440px]',
    wide: 'max-w-[1440px]',
    full: 'w-full',
  }[size];

  return (
    <div
      className={`w-full mx-auto px-4 sm:px-6 md:px-8 xl:px-12 ${sizeClasses} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
