// A report belongs to the lockout in which it starts, including the reset instant.
export function lockoutStart(start: string) {
  const reset = new Date(start);
  reset.setUTCHours(8, 0, 0, 0);
  reset.setUTCDate(reset.getUTCDate() - ((reset.getUTCDay() + 4) % 7));
  if (reset.getTime() > Date.parse(start))
    reset.setUTCDate(reset.getUTCDate() - 7);
  return reset.toISOString();
}

export function lockoutWeeks<T extends { start: string }>(reports: T[]) {
  const weeks = new Map<string, T[]>();
  for (const report of [...reports].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start),
  )) {
    const start = lockoutStart(report.start);
    const entries = weeks.get(start) ?? [];
    entries.push(report);
    weeks.set(start, entries);
  }
  return [...weeks].map(([start, entries]) => ({ start, entries }));
}
