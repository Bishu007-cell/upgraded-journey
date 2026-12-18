import * as React from 'react';
import { cn } from '@/lib/utils';

export interface VelocityTiltProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTilt?: number;
  glare?: boolean;
}

export const VelocityTilt = React.forwardRef<HTMLDivElement, VelocityTiltProps>(
  ({ maxTilt = 7, glare = true, className, children, style, ...props }, ref) => {
    const [tilt, setTilt] = React.useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
    const lastPos = React.useRef<{ x: number; y: number; t: number } | null>(null);

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;

      const now = performance.now();
      let velocityBoost = 1;
      if (lastPos.current) {
        const dt = Math.max(8, now - lastPos.current.t);
        const dist = Math.hypot(e.clientX - lastPos.current.x, e.clientY - lastPos.current.y);
        const speed = dist / dt; // px/ms
        velocityBoost = Math.min(1.45, 1 + speed * 0.25);
      }
      lastPos.current = { x: e.clientX, y: e.clientY, t: now };

      const ry = (px - 0.5) * 2 * maxTilt * velocityBoost;
      const rx = -(py - 0.5) * 2 * maxTilt * velocityBoost;

      setTilt({
        rx: Math.max(-maxTilt * 1.4, Math.min(maxTilt * 1.4, rx)),
        ry: Math.max(-maxTilt * 1.4, Math.min(maxTilt * 1.4, ry)),
        gx: px * 100,
        gy: py * 100,
        active: true,
      });
      props.onPointerMove?.(e);
    };

    const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
      lastPos.current = null;
      setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
      props.onPointerLeave?.(e);
    };

    return (
      <div
        ref={ref}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={cn(
          'relative will-change-transform transition-transform duration-200',
          className,
        )}
        style={{
          transform: `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) ${
            tilt.active ? 'scale3d(1.01, 1.01, 1.01)' : 'scale3d(1, 1, 1)'
          }`,
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          ...style,
        }}
        {...props}
      >
        {glare && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200"
            style={{
              opacity: tilt.active ? 0.16 : 0,
              background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.7), transparent 55%)`,
            }}
          />
        )}
        {children}
      </div>
    );
  },
);

VelocityTilt.displayName = 'VelocityTilt';
export default VelocityTilt;
