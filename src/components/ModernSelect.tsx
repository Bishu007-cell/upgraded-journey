import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { Layout } from 'lucide-react';
import { cn } from '@/lib/utils';

const EMPTY_SENTINEL = '__modern_select_empty__';

export interface ModernSelectOption {
  id: string | number;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface ModernSelectProps {
  options: ModernSelectOption[];
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  icon?: React.ReactNode;
  hideIcon?: boolean;
  disabled?: boolean;
  hasError?: boolean;
  size?: 'sm' | 'md';
}

const ModernSelect: React.FC<ModernSelectProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Select an option',
  className,
  icon,
  hideIcon = false,
  disabled = false,
  hasError = false,
  size = 'md',
}) => {
  const stringVal = value === undefined || value === null ? '' : String(value);
  const selectedOption = options.find((o) => String(o.id) === stringVal);
  const displayIcon = selectedOption?.icon || icon || <Layout className="w-3.5 h-3.5" />;

  // Radix Select requires non-empty string values; map "" to EMPTY_SENTINEL when present in options
  const hasEmptyOption = options.some((o) => String(o.id) === '');
  const radixValue =
    stringVal === ''
      ? hasEmptyOption
        ? EMPTY_SENTINEL
        : undefined
      : stringVal;

  const handleValueChange = (next: string) => {
    onChange(next === EMPTY_SENTINEL ? '' : next);
  };

  return (
    <div className={cn('relative w-full', className)}>
      <Select value={radixValue} onValueChange={handleValueChange} disabled={disabled}>
        <SelectTrigger
          className={cn(
            'w-full rounded-xl border bg-card text-card-foreground shadow-sm transition-all duration-200',
            'hover:border-primary/40 focus:ring-2 focus:ring-ring/25 focus:border-primary',
            'data-[state=open]:border-primary data-[state=open]:ring-2 data-[state=open]:ring-ring/25',
            'disabled:cursor-not-allowed disabled:opacity-50',
            size === 'sm' ? 'h-9 px-3 text-xs' : 'h-10 px-3.5 text-sm',
            hasError ? 'border-destructive focus:ring-destructive/25' : 'border-input',
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
            {!hideIcon && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                {displayIcon}
              </span>
            )}
            <span className="truncate font-medium text-foreground">
              <SelectValue placeholder={placeholder} />
            </span>
          </div>
        </SelectTrigger>
        <SelectContent
          sideOffset={6}
          className="z-[120] max-h-72 rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl p-1.5 min-w-[var(--radix-select-trigger-width)] animate-in fade-in-0 zoom-in-95 duration-150"
        >
          {options.map((option) => {
            const rawId = String(option.id);
            const itemValue = rawId === '' ? EMPTY_SENTINEL : rawId;
            return (
              <SelectItem
                key={itemValue}
                value={itemValue}
                disabled={option.disabled}
                className="rounded-lg py-2 px-3 cursor-pointer text-sm transition-colors focus:bg-blue-50 focus:text-blue-700 dark:focus:bg-blue-950/50 dark:focus:text-blue-300 data-[state=checked]:bg-blue-50 data-[state=checked]:text-blue-700 dark:data-[state=checked]:bg-blue-950/50 dark:data-[state=checked]:text-blue-300"
              >
                <span className="font-medium truncate">{option.label}</span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </div>
  );
};

export default ModernSelect;
