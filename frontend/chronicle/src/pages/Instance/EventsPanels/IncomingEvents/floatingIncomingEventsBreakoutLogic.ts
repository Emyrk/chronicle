export const DEFAULT_BREAKOUT_BODY_HEIGHT = 208;
export const MIN_BREAKOUT_BODY_HEIGHT = 120;

/** Header height kept visible when a window is dragged toward the bottom. */
const HEADER_HEIGHT = 36;

/**
 * Keeps the whole drag header reachable: the window stays fully on screen
 * horizontally (pinned left when wider than the viewport), its top edge stays
 * inside the viewport, and at least the header stays above the bottom edge.
 */
export function clampBreakoutPosition(
  position: { x: number; y: number },
  panelWidth: number,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(viewportWidth - panelWidth, position.x)),
    y: Math.max(0, Math.min(viewportHeight - HEADER_HEIGHT, position.y)),
  };
}

export function clampBreakoutBodyHeight(height: number, viewportHeight: number): number {
  const maximum = Math.max(MIN_BREAKOUT_BODY_HEIGHT, viewportHeight - 220);
  return Math.max(MIN_BREAKOUT_BODY_HEIGHT, Math.min(maximum, Math.round(height)));
}
