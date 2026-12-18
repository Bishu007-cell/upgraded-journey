import * as React from 'react';
import { cn } from '@/lib/utils';

export interface HoldToConfirmButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onConfirm: () => void | Promise<void>;
  holdDurationMs?: number;
  holdLabel?: string;
  variant?: 'destructive' | 'primary' | 'warning';
  size?: 'sm' | 'md' | 'lg';
}

export const HoldToConfirmButton = React.forwardRef<HTMLButtonElement, HoldToConfirmButtonProps>(
  (
    {
      onConfirm,
      holdDurationMs = 900,
      holdLabel = 'Hold to confirm...',
      variant = 'destructive',
      size = 'md',
      children,
      className,
      disabled,
      ...props
    },
    ref,
  ) => {
    const [holding, setHolding] = React.useState(false);
    const [progress, setProgress] = React.useState(0);
    const [confirmed, setConfirmed] = React.useState(false);
    const rafRef = React.useRef<number | null>(null);
    const startRef = React.useRef<number>(0);

    const cancelHold = React.useCallback(() => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setHolding(false);
      setProgress(0);
    }, []);

    const startHold = React.useCallback(() => {
      if (disabled || confirmed) return;
      setHolding(true);
      startRef.current = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startRef.current;
        const pct = Math.min(100, (elapsed / holdDurationMs) * 100);
        setProgress(pct);

        if (pct >= 100) {
          rafRef.current = null;
          setHolding(false);
          setConfirmed(true);
          Promise.resolve(onConfirm()).finally(() => {
            window.setTimeout(() => {
              setConfirmed(false);
              setProgress(0);
            }, 450);
          });
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    }, [disabled, confirmed, holdDurationMs, onConfirm]);

    React.useEffect(() => {
      return () => {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      };
    }, []);

    const variantStyles = {
      destructive:
        'border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15 dark:bg-destructive/15',
      primary:
        'border-primary/30 bg-primary/10 text-primary hover:bg-primary/15',
      warning:
        'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15',
    }[variant];

    const fillStyles = {
      destructive: 'bg-destructive text-destructive-foreground',
      primary: 'bg-primary text-primary-foreground',
      warning: 'bg-amber-500 text-white',
    }[variant];

    const sizeStyles = {
      sm: 'h-8 px-3 text-xs rounded-lg',
      md: 'h-10 px-4 text-sm rounded-xl',
      lg: 'h-11 px-6 text-sm rounded-xl',
    }[size];

    return (
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        onPointerDown={startHold}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            startHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            cancelHold();
          }
        }}
        className={cn(
          'relative inline-flex select-none items-center justify-center gap-2 overflow-hidden border font-semibold transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
          holding && 'scale-[0.97]',
          variantStyles,
          sizeStyles,
          className,
        )}
        {...props}
      >
        {/* Fill layer */}
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-y-0 left-0 transition-none',
            fillStyles,
          )}
          style={{ width: `${progress}%`, opacity: progress > 0 ? 0.92 : 0 }}
        />
        <span className="relative z-10 inline-flex items-center gap-2">
          {holding && progress > 8 ? (
            <span className="text-white drop-shadow-sm">{holdLabel}</span>
          ) : (
            children
          )}
        </span>
      </button>
    );
  },
);

HoldToConfirmButton.displayName = 'HoldToConfirmButton';
export default HoldToConfirmButton;
