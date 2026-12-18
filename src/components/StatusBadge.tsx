import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const statusBadgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide uppercase",
  {
    variants: {
      variant: {
        draft: "bg-muted text-muted-foreground",
        active: "bg-emerald-100 text-emerald-700",
        locked: "bg-accent text-muted-foreground",
        warning: "bg-amber-100 text-amber-700",
        incomplete: "bg-rose-100 text-rose-700",
        info: "bg-blue-100 text-blue-700",
      },
    },
    defaultVariants: {
      variant: "draft",
    },
  }
);

interface StatusBadgeProps extends VariantProps<typeof statusBadgeVariants> {
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}

export function StatusBadge({ variant, children, className, dot = true }: StatusBadgeProps) {
  return (
    <span className={cn(statusBadgeVariants({ variant }), className)}>
      {dot && (
        <span
          className={cn("h-1.5 w-1.5 rounded-full", {
            "bg-slate-500": variant === "draft",
            "bg-emerald-600": variant === "active",
            "bg-slate-700": variant === "locked",
            "bg-amber-600": variant === "warning",
            "bg-rose-600": variant === "incomplete",
            "bg-blue-600": variant === "info",
          })}
        />
      )}
      {children}
    </span>
  );
}
