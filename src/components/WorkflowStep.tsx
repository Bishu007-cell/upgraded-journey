import { cn } from "@/lib/utils";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { ReactNode } from "react";

interface WorkflowStepProps {
  stepNumber: number;
  title: string;
  description?: string;
  isComplete: boolean;
  isActive: boolean;
  isDisabled: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  children: ReactNode;
  badge?: ReactNode;
  isLast?: boolean;
}

export function WorkflowStep({
  stepNumber,
  title,
  description,
  isComplete,
  isActive,
  isDisabled,
  isExpanded,
  onToggle,
  children,
  badge,
  isLast = false,
}: WorkflowStepProps) {
  return (
    <div className="relative flex gap-2 sm:gap-4">
      <div className="flex flex-col items-center">
        <button
          onClick={onToggle}
          disabled={isDisabled}
          className={cn(
            "relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold transition-all",
            isComplete && "border-emerald-600 bg-emerald-600 text-primary-foreground",
            isActive && !isComplete && "border-slate-900 bg-primary text-primary-foreground",
            !isActive && !isComplete && !isDisabled && "border-border bg-card text-card-foreground text-muted-foreground",
            isDisabled && "border-border bg-card text-card-foreground text-slate-300 cursor-not-allowed"
          )}
        >
          {isComplete ? <Check className="h-4 w-4" /> : stepNumber}
        </button>
        {!isLast && (
          <div
            className={cn(
              "w-0.5 flex-1 min-h-[24px]",
              isComplete ? "bg-emerald-600" : "bg-slate-300"
            )}
          />
        )}
      </div>

      <div className={cn("flex-1 min-w-0 pb-8", isLast && "pb-0")}>
        <button
          onClick={onToggle}
          disabled={isDisabled}
          className={cn(
            "flex w-full items-start justify-between gap-2 text-left group",
            isDisabled && "cursor-not-allowed opacity-50"
          )}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h3
                className={cn(
                  "text-base font-semibold tracking-tight break-words",
                  isActive ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {title}
              </h3>
              {badge}
            </div>
            {description && (
              <p className="mt-0.5 text-sm text-muted-foreground break-words">{description}</p>
            )}
          </div>
          {!isDisabled && (
            <span className="text-muted-foreground">
              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </span>
          )}
        </button>

        {isExpanded && (
          <div className="mt-4">
            <div className="rounded-lg border border-border bg-card text-card-foreground p-3 sm:p-5 shadow-sm">
              {children}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
