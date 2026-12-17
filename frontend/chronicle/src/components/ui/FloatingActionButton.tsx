import * as React from "react";

import { cn } from "@/lib/utils";

interface FloatingActionButtonProps extends React.ComponentProps<"button"> {
  /** Pulse a ring around the button to draw attention to it. */
  attention?: boolean;
}

/**
 * Round floating button used for the mobile corner toggles (encounter list, action bar, page list).
 * It keeps the site's flat button face, but sits on a solid rim with a drop shadow and presses down,
 * so it reads as a control instead of blending into the content scrolling beneath it.
 * Callers position it with `className` (e.g. `fixed bottom-8 left-8 z-50`).
 */
export function FloatingActionButton({ className, attention = false, children, type = "button", ...props }: FloatingActionButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "flex h-14 w-14 items-center justify-center rounded-full border border-primary bg-primary-darker text-primary-foreground outline-none",
        // Flat face like the site's other buttons; a solid rim underneath and a drop shadow lift it off the page.
        "shadow-[0_3px_0_color-mix(in_oklch,var(--primary-darker)_55%,black),0_8px_14px_rgb(0_0_0/0.55)]",
        "transition-[transform,box-shadow] duration-100 focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "active:translate-y-[2px] active:shadow-[0_1px_0_color-mix(in_oklch,var(--primary-darker)_55%,black),0_3px_6px_rgb(0_0_0/0.55)]",
        "[&_svg]:pointer-events-none [&_svg]:size-5",
        className,
      )}
      {...props}
    >
      {attention && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full animate-pulse-ring" />}
      {children}
    </button>
  );
}
