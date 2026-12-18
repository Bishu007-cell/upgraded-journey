import * as React from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SearchExpandProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  expandedWidthClass?: string;
  alwaysOpen?: boolean;
  className?: string;
  inputId?: string;
}

export const SearchExpand: React.FC<SearchExpandProps> = ({
  value,
  onChange,
  placeholder = 'Search...',
  expandedWidthClass = 'w-64 sm:w-72',
  alwaysOpen = false,
  className,
  inputId,
}) => {
  const [expanded, setExpanded] = React.useState(alwaysOpen || Boolean(value));
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const isOpen = alwaysOpen || expanded || Boolean(value);

  const handleOpen = () => {
    setExpanded(true);
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleBlur = () => {
    if (!alwaysOpen && !value.trim()) {
      setExpanded(false);
    }
  };

  return (
    <div
      className={cn(
        'relative flex items-center overflow-hidden rounded-xl border border-input bg-background/80 backdrop-blur-sm transition-all duration-300',
        isOpen ? cn(expandedWidthClass, 'ring-1 ring-primary/20 shadow-sm') : 'w-10 hover:bg-muted/60',
        'h-10',
        className,
      )}
      style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
    >
      <button
        type="button"
        onClick={handleOpen}
        aria-label={placeholder}
        className="flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground focus:outline-none"
      >
        <Search className="h-4 w-4" />
      </button>

      <input
        ref={inputRef}
        id={inputId}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (value) onChange('');
            else if (!alwaysOpen) {
              setExpanded(false);
              inputRef.current?.blur();
            }
          }
        }}
        placeholder={placeholder}
        tabIndex={isOpen ? 0 : -1}
        className={cn(
          'h-full w-full bg-transparent pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none transition-opacity duration-200',
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      {isOpen && value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

export default SearchExpand;
