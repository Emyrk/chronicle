/** Scoped reviewed support must not turn an unknown track step into a roof,
 * lower chamber, cached last height, or zero. Ordinary maps retain their fallback. */
export function unitFloorPlacement(
  tracked: number | null,
  strictSupport: boolean,
  fallback: () => number,
): number | null {
  if (tracked !== null && Number.isFinite(tracked)) return tracked;
  return strictSupport ? null : fallback();
}
