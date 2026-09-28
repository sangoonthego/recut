import React from 'react';

interface MagnificSectionProps extends React.HTMLAttributes<HTMLElement> {
  id?: string;
  className?: string;
  children: React.ReactNode;
}

export function MagnificSection({
  id,
  className = '',
  children,
  ...props
}: MagnificSectionProps) {
  return (
    <section
      id={id}
      className={`relative py-16 sm:py-20 lg:py-24 overflow-hidden ${className}`}
      {...props}
    >
      {children}
    </section>
  );
}
