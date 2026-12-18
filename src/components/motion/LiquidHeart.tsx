import * as React from 'react';
import { cn } from '@/lib/utils';

export interface LiquidHeartProps {
  liked: boolean;
  onToggle: (next: boolean) => void;
  count?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  'aria-label'?: string;
}

export const LiquidHeart: React.FC<LiquidHeartProps> = ({
  liked,
  onToggle,
  count,
  size = 'md',
  className,
  'aria-label': ariaLabel = 'Favorite',
}) => {
  const clipId = React.useId();
  const [popping, setPopping] = React.useState(false);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setPopping(true);
    onToggle(!liked);
    window.setTimeout(() => setPopping(false), 420);
  };

  const iconSize = size === 'sm' ? 18 : size === 'lg' ? 26 : 22;

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={liked}
      aria-label={ariaLabel}
      className={cn(
        'group inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors',
        liked
          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
          : 'text-muted-foreground hover:bg-muted/70 hover:text-rose-500',
        className,
      )}
    >
      <span className={cn('relative inline-flex items-center justify-center', popping && 'animate-heart-pop')}>
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 24 24"
          className="overflow-visible"
        >
          <defs>
            <clipPath id={clipId}>
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </clipPath>
          </defs>

          {/* Liquid fill inside clipped heart */}
          <g clipPath={`url(#${clipId})`}>
            <rect
              x="0"
              y={liked ? 0 : 24}
              width="24"
              height="24"
              className="fill-rose-500 transition-all duration-500"
              style={{ transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }}
            />
            {liked && (
              <path
                d="M0 4 Q 6 1 12 4 T 24 4 T 36 4 T 48 4 V 24 H 0 Z"
                className="fill-rose-400/60 animate-liquid-wave"
              />
            )}
          </g>

          {/* Heart outline */}
          <path
            d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {typeof count === 'number' && <span>{count}</span>}
    </button>
  );
};

export default LiquidHeart;
