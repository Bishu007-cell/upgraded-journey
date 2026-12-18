import * as React from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface MagneticButtonProps extends ButtonProps {
  strength?: number;
}

export const MagneticButton = React.forwardRef<HTMLButtonElement, MagneticButtonProps>(
  ({ strength = 0.28, className, children, onPointerMove, onPointerLeave, ...props }, ref) => {
    const innerRef = React.useRef<HTMLButtonElement | null>(null);
    const [offset, setOffset] = React.useState({ x: 0, y: 0 });

    const setRefs = React.useCallback(
      (node: HTMLButtonElement | null) => {
        innerRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) (ref as React.MutableRefObject<HTMLButtonElement | null>).current = node;
      },
      [ref],
    );

    const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
      if (props.disabled) return;
      const el = innerRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const relX = e.clientX - (rect.left + rect.width / 2);
        const relY = e.clientY - (rect.top + rect.height / 2);
        const maxShift = 10;
        const x = Math.max(-maxShift, Math.min(maxShift, relX * strength));
        const y = Math.max(-maxShift, Math.min(maxShift, relY * strength));
        setOffset({ x, y });
      }
      onPointerMove?.(e);
    };

    const handlePointerLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
      setOffset({ x: 0, y: 0 });
      onPointerLeave?.(e);
    };

    return (
      <Button
        ref={setRefs}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={cn(
          'transition-transform duration-200 will-change-transform',
          className,
        )}
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          ...props.style,
        }}
        {...props}
      >
        {children}
      </Button>
    );
  },
);

MagneticButton.displayName = 'MagneticButton';
export default MagneticButton;
