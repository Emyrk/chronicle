const powerMs = 2000;

export function meterPower(elapsed: number) {
  const phase = elapsed % (2 * powerMs);
  return ((powerMs - Math.abs(phase - powerMs)) * 100) / powerMs;
}

export function lockPower(elapsed: number) {
  // Ranked replays require at least 5% power.
  return Math.max(5, Math.round(meterPower(elapsed)));
}
