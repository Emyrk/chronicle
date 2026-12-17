import * as React from "react";

import { cn } from "@/lib/utils";

interface FloatingActionButtonProps extends React.ComponentProps<"button"> {
  /** Pulse a ring around the button to draw attention to it. */
  attention?: boolean;
}

/**
 * Round floating button used for the mobile corner toggles (encounter list, action bar, page list).
 * It is raised like a physical button, with a lit top edge, a darker rim and a press-down state,
 * so it reads as a control instead of blending into the content scrolling beneath it.
 * Callers position it with `className` (e.g. `fixed bottom-8 left-8 z-50`).
 */
export function FloatingActionButton({ className, style, attention = false, children, type = "button", ...props }: FloatingActionButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "flex h-14 w-14 items-center justify-center rounded-full border border-white/25 text-white outline-none",
        // Top highlight, inner bottom shade, solid rim for thickness, then the drop shadow.
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_4px_rgb(0_0_0/0.3),0_4px_0_color-mix(in_oklch,var(--primary)_45%,black),0_10px_16px_rgb(0_0_0/0.6)]",
        "transition-[transform,box-shadow] duration-100 hover:brightness-110 focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "active:translate-y-[3px] active:shadow-[inset_0_1px_0_rgb(255_255_255/0.3),inset_0_-2px_3px_rgb(0_0_0/0.35),0_1px_0_color-mix(in_oklch,var(--primary)_45%,black),0_4px_8px_rgb(0_0_0/0.6)]",
        "[&_svg]:pointer-events-none [&_svg]:size-6 [&_svg]:drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]",
        className,
      )}
      {...props}
      // Lit from above: lighter top, darker bottom, over the theme's primary colour.
      style={{ background: "linear-gradient(to bottom, rgb(255 255 255 / 0.25), transparent 50%, rgb(0 0 0 / 0.3)), var(--primary)", ...style }}
    >
      {attention && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full animate-pulse-ring" />}
      {children}
    </button>
  );
}
