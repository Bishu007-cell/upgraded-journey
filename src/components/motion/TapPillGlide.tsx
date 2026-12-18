import * as React from 'react';
import { cn } from '@/lib/utils';

export interface TapPillItem<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface TapPillGlideProps<T extends string = string> {
  items: TapPillItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  pillClassName?: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
}

export function TapPillGlide<T extends string = string>({
  items,
  value,
  onChange,
  className,
  pillClassName,
  size = 'md',
  fullWidth = false,
}: TapPillGlideProps<T>) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const itemRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const [pillStyle, setPillStyle] = React.useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const updatePill = React.useCallback(() => {
    const activeEl = itemRefs.current[value];
    const containerEl = containerRef.current;
    if (!activeEl || !containerEl) return;
    setPillStyle({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      ready: true,
    });
  }, [value]);

  React.useLayoutEffect(() => {
    updatePill();
  }, [updatePill, items]);

  React.useEffect(() => {
    const containerEl = containerRef.current;
    if (!containerEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updatePill());
    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [updatePill]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={cn(
        'relative inline-flex items-center gap-1 rounded-2xl border border-border/70 bg-muted/60 p-1 backdrop-blur-md dark:bg-white/5',
        fullWidth && 'flex w-full',
        className,
      )}
    >
      {/* Gliding active pill */}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-1 bottom-1 rounded-xl bg-background shadow-sm border border-border/60 dark:bg-white/15 dark:border-white/15',
          pillStyle.ready ? 'opacity-100' : 'opacity-0',
          pillClassName,
        )}
        style={{
          width: pillStyle.width,
          transform: `translate3d(${pillStyle.left - 4}px, 0, 0)`,
          transition:
            'transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1), width 280ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 150ms ease',
        }}
      />

      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              itemRefs.current[item.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            onClick={() => !item.disabled && onChange(item.value)}
            className={cn(
              'relative z-10 inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
              size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm',
              fullWidth && 'flex-1',
              active
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge !== null && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none',
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'bg-muted-foreground/15 text-muted-foreground',
                )}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default TapPillGlide;
