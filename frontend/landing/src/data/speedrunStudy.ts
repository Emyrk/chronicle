/** A speedrun case study's data, as written by scripts/casestudy-speedrun. */
export const STATES = ["idle", "trash", "boss"] as const;
export type State = (typeof STATES)[number];
export const stateColor: Record<State, string> = { idle: "#a8a29e", trash: "#5eb5a6", boss: "#e2b25a" };
export const stateLabel: Record<State, string> = { idle: "Out of combat", trash: "Trash", boss: "Boss fights" };

export interface Encounter {
  start: number;
  end: number;
  name: string;
  boss: boolean;
}

/** The raid's median position every two seconds. x and y are thousandths of the map image. */
export interface Step {
  t: number;
  x: number;
  y: number;
  state: State;
  /** The raid teleported here, so no line is drawn from the step before. */
  jump: boolean;
  /** The raid's height in world yards, 0 when the data has none. */
  z: number;
}

export interface Run {
  date: string;
  slug: string;
  players: number;
  total: number;
  boss: number;
  trash: number;
  idle: number;
  pulls: number;
  /** The run kills the first boss named to the tool before the second. Molten Core: Garr before Lucifron. */
  southFirst: boolean;
  /** Enemies across every trash fight. */
  mobs: number;
}

export interface Consumed {
  name: string;
  flask: boolean;
  players: number;
  classes: Record<string, number>;
}

export interface Consumer {
  class: string;
  flask: string;
  distinct: number;
}

interface Raw {
  slug: string;
  fetched: string;
  seconds: number;
  encounters: unknown[][];
  path: number[][];
  minutes: Partial<Record<State, number>>;
  moving: Partial<Record<State, number>>;
  stops: number[][];
  guildRuns: unknown[][];
  board: unknown[][];
  consumed: { items: unknown[]; players: Consumer[] };
  moves?: boolean;
}

export const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** 754 seconds reads as 12:34. */
export const clock = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** The middle run of a set, by each part of its time. */
export const split = (runs: Run[]) => ({
  total: median(runs.map((r) => r.total)),
  boss: median(runs.map((r) => r.boss)),
  trash: median(runs.map((r) => r.trash)),
  idle: median(runs.map((r) => r.idle)),
  pulls: median(runs.map((r) => r.pulls)),
  mobs: median(runs.map((r) => r.mobs)),
});

const run = ([date, slug, players, total, boss, trash, idle, pulls, southFirst, mobs]: unknown[]) => ({ date, slug, players, total, boss, trash, idle, pulls, southFirst, mobs }) as Run;

export function makeStudy(data: Raw, tenant: string) {
  const encounters = (data.encounters as [number, number, string, boolean][]).map(([start, end, name, boss]) => ({ start, end, name, boss }));
  const path: Step[] = data.path.map(([t, x, y, state, jump, z]) => ({ t, x, y, state: STATES[state], jump: jump === 1, z: z ?? 0 }));
  const stepAt = (t: number) => path[Math.min(path.length - 1, Math.max(0, Math.round(t / 2)))];
  const bosses = encounters.filter((e) => e.boss);
  const guildRuns = data.guildRuns.map(run);
  const board = data.board.map(run);
  const consumers = data.consumed.players;
  const fastest = guildRuns.reduce((a, b) => (b.total < a.total ? b : a));
  // A normal night for this guild: the middle of every other run it logged.
  const others = guildRuns.filter((r) => r !== fastest);
  const classes = Object.entries(consumers.reduce<Record<string, number>>((counts, player) => ({ ...counts, [player.class]: (counts[player.class] ?? 0) + 1 }), {})).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  return {
    seconds: data.seconds,
    /** The day the leaderboard was read. Rankings on the page are true as of this date. */
    fetched: data.fetched,
    report: `https://${tenant}.chronicleclassic.com/instances/${data.slug}`,
    encounters,
    bosses,
    path,
    stepAt,
    /** Each boss with the raid's position in the middle of its fight. */
    pins: bosses.map((boss) => ({ boss, step: stepAt((boss.start + boss.end) / 2) })),
    /** False when the route between fights is a straight line, so movement cannot be measured. */
    moves: data.moves ?? true,
    minutes: data.minutes,
    moving: data.moving,
    /** Stretches out of combat where the raid stood still, longest first, in seconds from the first pull. */
    stops: data.stops as [number, number][],
    /** Every run of this raid the guild has logged, oldest first. */
    guildRuns,
    /** Each guild's fastest run, fastest first. */
    board,
    best: board[0],
    typical: split(board),
    fastest,
    others,
    normal: split(others),
    /** How many players used each consumable, most used first. */
    consumed: data.consumed.items as Consumed[],
    /** Each player's class, flask and count of different consumables, most first. No names. */
    consumers,
    /** The raid's classes with their player counts, largest first. */
    classes,
  };
}
export type Study = ReturnType<typeof makeStudy>;
