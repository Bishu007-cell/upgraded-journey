import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ToggleSquashProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  label?: string;
  id?: string;
  className?: string;
  'aria-label'?: string;
}

export const ToggleSquash = React.forwardRef<HTMLButtonElement, ToggleSquashProps>(
  ({ checked, onCheckedChange, disabled = false, size = 'md', label, id, className, 'aria-label': ariaLabel }, ref) => {
    const [squashing, setSquashing] = React.useState(false);

    const handleToggle = () => {
      if (disabled) return;
      setSquashing(true);
      onCheckedChange(!checked);
      window.setTimeout(() => setSquashing(false), 360);
    };

    const trackSize = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
    const thumbSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5 h-[18px] w-[18px]';
    const thumbTranslate = size === 'sm'
      ? checked ? 'translate-x-4' : 'translate-x-0.5'
      : checked ? 'translate-x-5' : 'translate-x-0.5';

    return (
      <button
        ref={ref}
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel || label}
        disabled={disabled}
        onClick={handleToggle}
        className={cn(
          'group inline-flex items-center gap-2.5 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
      >
        <span
          className={cn(
            'relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-200',
            'group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background',
            trackSize,
            checked
              ? 'border-primary/80 bg-primary shadow-inner shadow-primary/30'
              : 'border-border bg-muted/80 dark:bg-white/10',
          )}
        >
          <span
            className={cn(
              'pointer-events-none inline-block rounded-full bg-white shadow-md transition-transform duration-300',
              thumbSize,
              thumbTranslate,
              squashing && 'animate-squash',
            )}
            style={{
              transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
            }}
          />
        </span>
        {label && (
          <span className="text-sm font-medium text-foreground select-none">{label}</span>
        )}
      </button>
    );
  },
);

ToggleSquash.displayName = 'ToggleSquash';
export default ToggleSquash;
