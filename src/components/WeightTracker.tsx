import { cn } from "@/lib/utils";

interface WeightTrackerProps {
  currentWeight?: number;
  maxWeight?: number;
  current?: number;
  target?: number;
  className?: string;
}

export function WeightTracker({ currentWeight, maxWeight, current, target, className }: WeightTrackerProps) {
  const safeCurrent = Number.isFinite(Number(currentWeight)) ? Number(currentWeight) : Number(current ?? 0);
  const safeMax = Number.isFinite(Number(maxWeight)) ? Number(maxWeight) : Number(target ?? 100);
  const denominator = safeMax > 0 ? safeMax : 100;
  const percentage = Math.min(Math.max((safeCurrent / denominator) * 100, 0), 100);
  const isComplete = Math.abs(safeCurrent - safeMax) <= 0.01;
  const isOver = safeCurrent > safeMax;

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="text-sm text-muted-foreground whitespace-nowrap">Weight:</span>
      <div className="flex-1 h-2.5 rounded-full bg-accent overflow-hidden">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            isOver ? "bg-rose-600" : isComplete ? "bg-emerald-600" : "bg-blue-500"
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className={cn(
        "font-mono text-sm font-semibold min-w-[90px] text-right",
        isOver ? "text-rose-700" : isComplete ? "text-emerald-700" : "text-foreground"
      )}>
        {safeCurrent.toFixed(1)}% / {safeMax.toFixed(1)}%
      </span>
    </div>
  );
}
