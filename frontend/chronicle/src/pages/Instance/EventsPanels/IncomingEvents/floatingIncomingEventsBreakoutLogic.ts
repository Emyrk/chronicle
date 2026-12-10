export const DEFAULT_BREAKOUT_BODY_HEIGHT = 208;
export const MIN_BREAKOUT_BODY_HEIGHT = 120;

/** How much of the window must stay on screen horizontally, and the header height kept visible. */
const MIN_VISIBLE_WIDTH = 120;
const HEADER_HEIGHT = 36;

/**
 * Keeps the drag header reachable: the top edge stays inside the viewport and
 * at least MIN_VISIBLE_WIDTH of the window stays on screen horizontally.
 */
export function clampBreakoutPosition(
  position: { x: number; y: number },
  panelWidth: number,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number } {
  return {
    x: Math.max(MIN_VISIBLE_WIDTH - panelWidth, Math.min(viewportWidth - MIN_VISIBLE_WIDTH, position.x)),
    y: Math.max(0, Math.min(viewportHeight - HEADER_HEIGHT, position.y)),
  };
}

export function clampBreakoutBodyHeight(height: number, viewportHeight: number): number {
  const maximum = Math.max(MIN_BREAKOUT_BODY_HEIGHT, viewportHeight - 220);
  return Math.max(MIN_BREAKOUT_BODY_HEIGHT, Math.min(maximum, Math.round(height)));
}
