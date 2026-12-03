// SPDX-License-Identifier: GPL-3.0-or-later

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

/**
 * A fold: details and summary, so the keyboard and screen readers keep their own behavior, with a chevron that turns
 * when it is open (the summary's own marker is hidden, since a flex summary does not show it in every browser).
 */
export function Fold({
  summary,
  children,
  className,
  summaryClassName,
  testId,
}: {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
  summaryClassName?: string;
  testId?: string;
}) {
  return (
    <details className={cn("group", className)} data-testid={testId}>
      <summary
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden",
          summaryClassName,
        )}
      >
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
        {summary}
      </summary>
      {children}
    </details>
  );
}
