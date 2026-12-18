import { format } from 'date-fns';
import { Calendar as CalendarIcon, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

interface DatePickerProps {
  date?: Date;
  onChange?: (date: Date | undefined) => void;
  label?: string;
  placeholder?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function DatePicker({
  date,
  onChange,
  label,
  placeholder = 'Pick a date',
  size = 'md',
  className,
}: DatePickerProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label className="text-xs font-medium text-muted-foreground">
          {label}
        </label>
      )}
      <Popover>
        <div className="relative flex items-center">
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                'flex w-full items-center gap-2 rounded-xl border border-input bg-card text-left font-medium transition-all shadow-sm',
                'hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-primary',
                size === 'sm' ? 'h-9 px-3 text-xs' : 'h-10 px-3.5 text-sm',
                date ? 'text-foreground pr-8' : 'text-muted-foreground',
              )}
            >
              <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate">
                {date ? format(date, 'MMM d, yyyy') : placeholder}
              </span>
            </button>
          </PopoverTrigger>
          {date && onChange && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange(undefined);
              }}
              aria-label="Clear date"
              className="absolute right-2 flex h-5 w-5 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <PopoverContent
          className="w-auto rounded-2xl border border-border bg-popover p-2 shadow-xl"
          align="start"
        >
          <Calendar
            mode="single"
            selected={date}
            onSelect={onChange}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
