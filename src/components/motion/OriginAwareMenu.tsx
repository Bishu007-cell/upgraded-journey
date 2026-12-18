import * as React from 'react';
import { cn } from '@/lib/utils';

export interface OriginAwareMenuItem {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

export interface OriginAwareMenuProps {
  trigger: React.ReactNode;
  items?: OriginAwareMenuItem[];
  children?: React.ReactNode;
  align?: 'left' | 'right';
  side?: 'top' | 'bottom';
  className?: string;
  menuClassName?: string;
}

export const OriginAwareMenu: React.FC<OriginAwareMenuProps> = ({
  trigger,
  items,
  children,
  align = 'right',
  side = 'bottom',
  className,
  menuClassName,
}) => {
  const [open, setOpen] = React.useState(false);
  const [origin, setOrigin] = React.useState<string>('top right');
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLDivElement | null>(null);

  const computeOrigin = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const horizontal = align === 'right' ? 'right' : 'left';
    const vertical = side === 'top' || rect.bottom + 220 > window.innerHeight ? 'bottom' : 'top';
    setOrigin(`${vertical} ${horizontal}`);
  }, [align, side]);

  const toggle = () => {
    if (!open) computeOrigin();
    setOpen((prev) => !prev);
  };

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const positionClass = cn(
    align === 'right' ? 'right-0' : 'left-0',
    side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
  );

  return (
    <div ref={rootRef} className={cn('relative inline-flex', className)}>
      <div ref={triggerRef} onClick={toggle} className="inline-flex">
        {trigger}
      </div>

      {open && (
        <div
          role="menu"
          style={{ transformOrigin: origin }}
          className={cn(
            'absolute z-50 min-w-[190px] rounded-2xl border border-border/80 bg-popover/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-xl animate-origin-menu',
            positionClass,
            menuClassName,
          )}
        >
          {items
            ? items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled) return;
                    item.onClick();
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors',
                    'focus:outline-none focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-40',
                    item.destructive
                      ? 'text-destructive hover:bg-destructive/10'
                      : 'text-foreground hover:bg-muted/80',
                  )}
                >
                  {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
                  <span className="truncate">{item.label}</span>
                </button>
              ))
            : children}
        </div>
      )}
    </div>
  );
};

export default OriginAwareMenu;
