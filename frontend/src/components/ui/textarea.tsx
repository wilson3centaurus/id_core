import * as React from "react";

import { cn } from "@/lib/utils";


export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          "min-h-[120px] w-full rounded-3xl border border-border bg-white/70 px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-slate-950/45",
          className,
        )}
        {...props}
      />
    );
  },
);

Textarea.displayName = "Textarea";
