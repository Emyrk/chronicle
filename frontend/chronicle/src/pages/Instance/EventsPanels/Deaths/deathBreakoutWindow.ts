import type { IncomingEventsWindow } from "../IncomingEvents/IncomingEventsBreakout";

/** Longest recap window, in seconds. The deaths processor keeps exactly this much history. */
export const MAX_DEATH_WINDOW_SECONDS = 60;

/** Clamps to 5–60 seconds. "all" (from older shared links) becomes the maximum. */
export function normalizeDeathWindow(window: IncomingEventsWindow): number {
  if (window === "all") return MAX_DEATH_WINDOW_SECONDS;
  return Math.max(5, Math.min(MAX_DEATH_WINDOW_SECONDS, Math.round(window)));
}

export function extractDeathWindow(panelOption: string | null | undefined): number {
  const token = panelOption?.split(",").map((value) => value.trim()).find((value) => value.startsWith("w:"));
  const value = token?.slice(2);
  if (value === "all") return MAX_DEATH_WINDOW_SECONDS;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? normalizeDeathWindow(parsed) : 30;
}

export function updateDeathWindow(
  panelOption: string | null | undefined,
  window: IncomingEventsWindow,
): string {
  const existing = (panelOption ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token && !token.startsWith("w:"));
  existing.push(`w:${normalizeDeathWindow(window)}`);
  return existing.join(",");
}
