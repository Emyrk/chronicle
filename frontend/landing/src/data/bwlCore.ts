import { colors, early, phase, regrouped, type Run } from "./bwlRuns";
import { eraOf } from "./guildWeeks";

export const ROLES = ["tank", "heal", "dps"] as const;
export type CoreRole = (typeof ROLES)[number];

/**
 * How much each role counts toward a night's core attendance. A raid can replace a damage dealer far more
 * easily than a healer, and a healer more easily than a tank, so the roles are weighted, not the characters.
 */
export const WEIGHT: Record<CoreRole, number> = { tank: 0.5, heal: 0.3, dps: 0.2 };

/**
 * A team's core: the characters in at least 70% of the runs that define it. A core character's role is the
 * one they filled on the most of those nights.
 */
function coreOf(base: readonly Run[]) {
  const withRoster = base.filter((run) => run.roster.size > 0);
  const seen = new Map<string, number>();
  for (const run of withRoster) for (const alias of run.roster.keys()) seen.set(alias, (seen.get(alias) ?? 0) + 1);
  return new Map(
    [...seen]
      .filter(([, n]) => n >= 0.7 * withRoster.length)
      .map(([alias]) => {
        const nights = (role: CoreRole) => withRoster.filter((run) => run.roster.get(alias) === role).length;
        return [alias, ROLES.reduce((a, b) => (nights(b) > nights(a) ? b : a))] as const;
      }),
  );
}

function team(name: string, color: string, basis: string, base: readonly Run[], runs: readonly Run[]) {
  const members = coreOf(base);
  const size = (role?: CoreRole) => [...members.values()].filter((r) => !role || r === role).length;
  /** Core characters in a run: all of them, or one role. */
  const present = (run: Run, role?: CoreRole) => [...run.roster.keys()].filter((alias) => members.has(alias) && (!role || members.get(alias) === role)).length;
  /** Role-weighted share of the core in a run, 0 to 100. */
  const score = (run: Run) => Math.round(100 * ROLES.reduce((sum, role) => sum + (WEIGHT[role] * present(run, role)) / size(role), 0));
  return { name, color, basis, members, size, present, score, own: new Set(base), runs: runs.filter((run) => run.roster.size > 0) };
}
export type CoreTeam = ReturnType<typeof team>;

const eveningRuns = (group: string) => [...phase("one"), ...phase(group), ...regrouped];

/** The three teams the guild ran at its peak, each with its core traced through the whole season. */
export const cores = {
  early: team("Early team", colors.early, "its runs while the guild was at full strength", early.filter((r) => eraOf(r.date).name === "Full strength"), early),
  friday: team("Friday group", colors.friday, "its seven Friday runs", phase("friday"), eveningRuns("friday")),
  wednesday: team("Wednesday group", colors.wednesday, "its Wednesday runs", phase("wednesday"), eveningRuns("wednesday")),
};
