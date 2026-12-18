import * as React from 'react';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from '@/components/ui/button';

export type ProgressButtonState = 'idle' | 'loading' | 'success';

export interface ProgressButtonProps extends ButtonProps {
  loading?: boolean;
  success?: boolean;
  progress?: number; // 0-100 optional determinate progress
  loadingLabel?: string;
  successLabel?: string;
}

export const ProgressButton = React.forwardRef<HTMLButtonElement, ProgressButtonProps>(
  (
    {
      loading = false,
      success = false,
      progress,
      loadingLabel = 'Processing...',
      successLabel = 'Done',
      children,
      className,
      disabled,
      ...props
    },
    ref,
  ) => {
    const state: ProgressButtonState = success ? 'success' : loading ? 'loading' : 'idle';
    const hasDeterminate = typeof progress === 'number' && !Number.isNaN(progress);

    return (
      <Button
        ref={ref}
        disabled={disabled || state === 'loading'}
        className={cn(
          'relative overflow-hidden transition-all duration-300',
          state === 'loading' && 'min-w-[140px]',
          state === 'success' && 'bg-success text-success-foreground hover:bg-success/90',
          className,
        )}
        {...props}
      >
        {/* Determinate or indeterminate progress bar */}
        {state === 'loading' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 bg-white/20 transition-all duration-200"
            style={{
              width: hasDeterminate ? `${Math.max(4, Math.min(100, progress))}%` : '100%',
              animation: hasDeterminate ? undefined : 'shimmer 1.5s infinite',
            }}
          />
        )}

        <span className="relative z-10 inline-flex items-center justify-center gap-2">
          {state === 'loading' && (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{hasDeterminate ? `${Math.round(progress!)}%` : loadingLabel}</span>
            </>
          )}
          {state === 'success' && (
            <>
              <Check className="h-4 w-4 animate-in zoom-in-75 duration-200" />
              <span>{successLabel}</span>
            </>
          )}
          {state === 'idle' && children}
        </span>
      </Button>
    );
  },
);

ProgressButton.displayName = 'ProgressButton';
export default ProgressButton;
