import { cn } from "@/lib/utils";

interface BudgetProgressProps {
  allocated: number;
  total: number;
  label?: string;
  className?: string;
}

export function BudgetProgress({ allocated, total, label, className }: BudgetProgressProps) {
  const percentage = total > 0 ? Math.min((allocated / total) * 100, 100) : 0;
  const isOver = allocated > total;
  const isComplete = percentage >= 100 && !isOver;

  const formatCurrency = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "decimal", minimumFractionDigits: 0 }).format(n);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label || "Allocated"}</span>
        <span className="font-mono font-medium">
          <span className={cn(isOver ? "text-rose-700" : isComplete ? "text-emerald-700" : "text-foreground")}>
            {formatCurrency(allocated)}
          </span>
          <span className="text-muted-foreground"> / {formatCurrency(total)}</span>
          <span className={cn("ml-2 text-xs", isOver ? "text-rose-700" : isComplete ? "text-emerald-700" : "text-muted-foreground")}>
            ({percentage.toFixed(0)}%)
          </span>
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-accent">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500 ease-out",
            isOver ? "bg-rose-600" : isComplete ? "bg-emerald-600" : "bg-primary/90"
          )}
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>
      {isOver && (
        <p className="text-xs text-rose-700 font-medium">
          Over budget by {formatCurrency(allocated - total)}
        </p>
      )}
    </div>
  );
}
