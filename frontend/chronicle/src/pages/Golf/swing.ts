// Power climbs for two seconds. A short hold makes maximum power attainable.
export const powerMs = 2000;
export const timeoutMs = powerMs + 450;
export function lockPower(elapsed: number) {
  return Math.min(100, Math.max(5, Math.round((elapsed * 100) / powerMs)));
}
