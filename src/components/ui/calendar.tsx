import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-4 bg-card text-card-foreground rounded-2xl shadow-2xl border border-blue-100", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-4",
        caption: "flex justify-center pt-1 relative items-center mb-4",
        caption_label: "text-sm font-bold text-blue-900 tracking-tight",
        nav: "space-x-1 flex items-center",
        nav_button: cn(
          buttonVariants({ variant: "outline" }),
          "h-8 w-8 bg-card text-card-foreground border-blue-100 p-0 text-blue-600 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors shadow-sm"
        ),
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex mb-2",
        head_cell: "text-blue-400 rounded-md w-9 font-bold text-[0.75rem] uppercase tracking-wider",
        row: "flex w-full mt-1",
        cell: cn(
          "h-9 w-9 text-center text-sm p-0 relative focus-within:relative focus-within:z-20",
          "[&:has([aria-selected].day-outside)]:bg-blue-50/50",
          "[&:has([aria-selected])]:bg-blue-50/50 first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md"
        ),
        day: cn(
          buttonVariants({ variant: "ghost" }),
          "h-9 w-9 p-0 font-medium text-muted-foreground hover:bg-blue-50 hover:text-blue-600 rounded-lg transition-all"
        ),
        day_range_end: "day-range-end",
        day_selected:
          "bg-blue-600 text-primary-foreground font-bold hover:bg-blue-700 hover:text-primary-foreground focus:bg-blue-600 focus:text-primary-foreground rounded-lg shadow-md scale-105",
        day_today: "bg-blue-50 text-blue-700 font-bold ring-1 ring-blue-200",
        day_outside:
          "day-outside text-gray-300 opacity-50 aria-selected:bg-blue-50/30 aria-selected:text-gray-400 aria-selected:opacity-30",
        day_disabled: "text-gray-200 opacity-50",
        day_range_middle: "aria-selected:bg-blue-50 aria-selected:text-blue-700",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        IconLeft: ({ ..._props }) => <ChevronLeft className="h-4 w-4" />,
        IconRight: ({ ..._props }) => <ChevronRight className="h-4 w-4" />,
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
