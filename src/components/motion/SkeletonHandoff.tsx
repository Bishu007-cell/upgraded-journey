import * as React from 'react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

export interface SkeletonHandoffProps {
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const SkeletonHandoff: React.FC<SkeletonHandoffProps> = ({
  loading,
  skeleton,
  children,
  className,
}) => {
  if (loading) {
    return (
      <div className={cn('animate-in fade-in-0 duration-150', className)}>
        {skeleton}
      </div>
    );
  }

  return (
    <div className={cn('animate-skeleton-handoff', className)}>
      {children}
    </div>
  );
};

export const SkeletonCardGrid: React.FC<{ count?: number; className?: string }> = ({
  count = 4,
  className,
}) => (
  <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4', className)}>
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="surface-panel p-5 space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-24 rounded-lg" />
          <Skeleton className="h-9 w-9 rounded-xl" />
        </div>
        <Skeleton className="h-8 w-20 rounded-lg" />
        <Skeleton className="h-3 w-32 rounded-lg" />
      </div>
    ))}
  </div>
);

export const SkeletonTableRows: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 5,
  cols = 5,
}) => (
  <div className="space-y-2.5 p-4">
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="flex items-center gap-3">
        {Array.from({ length: cols }).map((__, c) => (
          <Skeleton
            key={c}
            className={cn(
              'h-9 rounded-xl',
              c === 0 ? 'w-12 shrink-0' : 'flex-1',
            )}
          />
        ))}
      </div>
    ))}
  </div>
);

export default SkeletonHandoff;
