import { FastForward, Pause, Play, Rewind } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { classColor } from "./BwlCoreDialog";
import consumableInfo from "../data/consumableInfo.json";
import { STATES, clock, split, stateColor, stateLabel, type Encounter, type Run, type State, type Step, type Study } from "../data/speedrunStudy";

/** The pieces a speedrun case study is built from. Each page supplies its own study data and words. */

export const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const asOf = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
export const min = (value: number) => (Math.round(value * 10) / 10).toFixed(1);
export const whole = (value: number) => Math.round(value);
const titleCase = (word: string) => word[0] + word.slice(1).toLowerCase();

const info: Record<string, { icon: string; text: string } | undefined> = consumableInfo;
const icon = (name: string) => `https://icons.chronicleclassic.com/turtle/${info[name]?.icon ?? "inv_misc_questionmark"}.webp`;
const basics = ["Food", "Dissolvent Poison II", "Instant Poison VI"];

/** The page frame every study shares: breadcrumb, contents list, and the closing links. */
export function StudyShell({ contents, dataHref, children }: { contents: string[][]; dataHref: string; children: ReactNode }) {
  return (
    <article aria-labelledby="overview-title" className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="py-6 text-sm">
        <a href="/" className="underline">
          Chronicle
        </a>{" "}
        /{" "}
        <a href="/case-studies/" className="underline">
          Guild case studies
        </a>
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Table of contents" className="lg:sticky lg:top-8">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">In this study</p>
          <ol className="grid grid-cols-2 text-sm sm:grid-cols-3 lg:block">
            {contents.map(([id, title], index) => (
              <li key={id}>
                <a href={`#${id}`} className="flex gap-2 border-l border-border px-2 py-2 hover:border-[#e2b25a] hover:text-[#e2b25a] lg:py-3">
                  <span aria-hidden="true" className="text-muted-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="min-w-0">
          {children}
          <p className="mt-8 text-sm leading-6 text-stone-300">
            The data behind this study is public.{" "}
            <a className="text-[#94c9e3] underline underline-offset-4" href={dataHref}>
              Browse the CSVs on GitHub
            </a>
          </p>
          <a className="mt-4 inline-block underline underline-offset-4" href="/servers/">
            Find your server and review your own raids
          </a>
        </div>
      </div>
    </article>
  );
}

// One polyline per stretch of the same state, so each can take its colour.
interface Stretch {
  from: number;
  to: number;
  state: State;
  jump: boolean;
  floor: number;
}
function stretchesOf(path: Step[], floorOf: (z: number) => number) {
  const stretches: Stretch[] = [];
  path.forEach((step, i) => {
    const open = stretches[stretches.length - 1];
    const floor = floorOf(step.z);
    if (i > 0 && !step.jump && open.state === step.state && !open.jump && open.floor === floor) {
      open.to = i;
    } else {
      // Start at the step before, so stretches join up.
      stretches.push({ from: Math.max(0, i - 1), to: i, state: step.jump ? "idle" : step.state, jump: step.jump, floor });
    }
  });
  return stretches;
}

// Two bosses killed on the same spot would hide one number under the other: move the later one aside.
function spread<T extends { step: Step }>(pins: T[]): T[] {
  const placed: T[] = [];
  for (const pin of pins) {
    const taken = placed.some((other) => Math.hypot(other.step.x - pin.step.x, other.step.y - pin.step.y) < 20);
    placed.push(taken ? { ...pin, step: { ...pin.step, x: pin.step.x + 26 } } : pin);
  }
  return placed;
}

// Playback speeds, in seconds of the run per second watched.
const SPEEDS = [5, 10, 30, 60, 120];

interface Positions {
  stepSeconds: number;
  classes: string[];
  frames: number[][];
}

function dots(positions: Positions, t: number, y: (permille: number) => number) {
  const lastFrame = positions.frames.length - 1;
  const at = Math.min(lastFrame, Math.max(0, t / positions.stepSeconds || 0));
  const a = positions.frames[Math.floor(at)];
  const b = positions.frames[Math.min(lastFrame, Math.floor(at) + 1)];
  // No frame to draw: the file is empty or not the one this page expects.
  if (!a || !b) return [];
  const f = at - Math.floor(at);
  return positions.classes.flatMap((playerClass, i) => {
    const [ax, ay, bx, by] = [a[i * 2], a[i * 2 + 1], b[i * 2], b[i * 2 + 1]];
    if (ax < 0) return [];
    // A teleport is not a run: hold the dot until it lands.
    const glide = bx >= 0 && Math.hypot(bx - ax, by - ay) < 120;
    return [{ i, playerClass, x: glide ? ax + (bx - ax) * f : ax, y: y(glide ? ay + (by - ay) * f : ay) }];
  });
}

function nowPlaying(encounters: Encounter[], t: number) {
  const live = encounters.filter((e) => e.start <= t && t <= e.end);
  const boss = live.find((e) => e.boss);
  if (boss) return { state: "boss" as State, text: boss.name };
  if (live.length) return { state: "trash" as State, text: `Trash: ${live[0].name}` };
  return { state: "idle" as State, text: "Out of combat" };
}

export interface RaidMap {
  src: string;
  width: number;
  height: number;
  /** Where the per-player positions file is served. */
  positions: string;
  name: string;
  /** A raid stacked on itself: one image per floor, lowest first. The map shows the floor the raid is on. */
  floors?: Floor[];
}

export interface Floor {
  name: string;
  src: string;
  /** The raid is on this floor while its height is under this many world yards. */
  below: number;
}

/** A moment worth pointing at, in seconds from the first pull. */
export interface Mark {
  t: number;
  /** When it ends. While the run is inside a mark the map hazes over, the players fade and playback slows. */
  until: number;
  label: string;
  /** Shown on the map while the mark is playing. */
  note: string;
}
// The fastest a mark plays, in seconds of the run per second watched, so it is not gone in a blink.
const MARK_SPEED = 5;
const MARK = "#c9a0ff";

/** The run on its raid map: the raid's route by what it was doing, and every player as a dot. */
export function RouteMap({ study, map, marks = [] }: { study: Study; map: RaidMap; marks?: Mark[] }) {
  const { seconds: SECONDS, path, bosses, encounters, pins } = study;
  // The path's y is thousandths of the image height. The drawing is 1000 wide.
  const HEIGHT = (1000 * map.height) / map.width;
  const y = (permille: number) => (permille * HEIGHT) / 1000;
  const floors = map.floors ?? [];
  const floorOf = (z: number) => Math.max(0, floors.findIndex((floor) => z < floor.below));
  const stretches = stretchesOf(path, floorOf);
  const points = (from: number, to: number) =>
    path
      .slice(from, to + 1)
      .map((s) => `${s.x},${y(s.y).toFixed(1)}`)
      .join(" ");
  const [t, setT] = useState(SECONDS);
  const [playing, setPlaying] = useState(false);
  const [positions, setPositions] = useState<Positions | null>(null);
  const [speed, setSpeed] = useState(2);
  const frame = useRef(0);
  const marksRef = useRef(marks);
  useEffect(() => {
    marksRef.current = marks;
  }, [marks]);
  // Read by the running animation, so a speed change applies on the next frame.
  const rate = useRef(SPEEDS[2]);
  const shift = (by: number) => {
    const next = Math.min(SPEEDS.length - 1, Math.max(0, speed + by));
    rate.current = SPEEDS[next];
    setSpeed(next);
  };
  // The animation reads the time from here, so each frame has one state update and no stale value.
  const time = useRef(SECONDS);
  const seek = (seconds: number) => {
    time.current = seconds;
    setT(seconds);
  };

  useEffect(() => {
    fetch(map.positions)
      .then((response) => response.json())
      .then((loaded: Positions) => {
        if (Array.isArray(loaded.frames) && Array.isArray(loaded.classes) && loaded.stepSeconds > 0) setPositions(loaded);
      })
      .catch(() => undefined);
  }, [map.positions]);

  useEffect(() => {
    if (!playing) return;
    // The first frame only sets the clock. A frame's timestamp can be earlier than performance.now(),
    // which would run the time backwards past zero.
    let last: number | null = null;
    const tick = (now: number) => {
      const elapsed = last === null ? 0 : Math.max(0, now - last) / 1000;
      last = now;
      const marked = marksRef.current.some((mark) => time.current >= mark.t && time.current <= mark.until);
      time.current = Math.min(SECONDS, Math.max(0, time.current + elapsed * (marked ? Math.min(MARK_SPEED, rate.current) : rate.current)));
      setT(time.current);
      if (time.current >= SECONDS) setPlaying(false);
      else frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, SECONDS]);

  const toggle = () => {
    if (!playing && t >= SECONDS) seek(0);
    setPlaying(!playing);
  };
  const jump = (seconds: number) => {
    setPlaying(false);
    seek(seconds);
  };

  const index = Math.min(path.length - 1, Math.max(0, Math.floor(t / 2)));
  const raid = path[index];
  const now = nowPlaying(encounters, t);
  const floor = floorOf(raid.z);
  const mark = marks.find((m) => t >= m.t && t <= m.until);

  return (
    <div>
      <div className="relative overflow-hidden rounded-lg border border-border bg-black">
        {/* The single image holds the layout. With floors, the one the raid is on fades in over it. */}
        <img src={map.src} alt="" width={map.width} height={map.height} loading="lazy" className={`block w-full ${floors.length > 0 ? "opacity-0" : "opacity-70"}`} />
        {floors.map((level, i) => (
          <img
            key={level.src}
            src={level.src}
            alt=""
            width={map.width}
            height={map.height}
            loading="lazy"
            className={`absolute inset-0 size-full transition-opacity duration-700 ${i === floor ? "opacity-75" : "opacity-0"}`}
          />
        ))}
        <svg viewBox={`0 0 1000 ${HEIGHT}`} className="absolute inset-0 size-full" role="img" aria-label={`The raid's route through ${map.name}, coloured by boss fights, trash and time out of combat`}>
          {/* The whole route, faint, then the part already run on top. */}
          {[false, true].map((done) =>
            stretches
              .filter((s) => !done || s.from < index)
              .map((s) => (
                <polyline
                  key={`${done}-${s.from}`}
                  points={points(s.from, done ? Math.min(s.to, index) : s.to)}
                  fill="none"
                  stroke={stateColor[s.state]}
                  strokeWidth={s.jump ? 1.5 : done ? 4 : 2.5}
                  strokeDasharray={s.jump ? "6 6" : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={(done ? 1 : 0.35) * (s.floor === floor ? 1 : 0.2)}
                  className="transition-opacity duration-700"
                />
              )),
          )}
          {positions &&
            dots(positions, t, y).map((dot) => (
              <circle
                key={dot.i}
                cx={dot.x}
                cy={dot.y}
                r={4}
                fill={mark ? "#b9b4c6" : (classColor[dot.playerClass] ?? "#fff")}
                fillOpacity={mark ? 0.45 : 1}
                stroke={mark ? MARK : "#000"}
                strokeOpacity={mark ? 0.7 : 1}
                strokeWidth={1}
              />
            ))}
          <circle cx={raid.x} cy={y(raid.y)} r={14} fill="none" stroke="#fff" strokeWidth={2} />
          {spread(pins).map(({ boss, step }, i) => (
            <g key={boss.name} opacity={(boss.start <= t ? 1 : 0.55) * (floorOf(step.z) === floor ? 1 : 0.25)} className="transition-opacity duration-700">
              <circle cx={step.x} cy={y(step.y)} r={12} fill="#141312" stroke={stateColor.boss} strokeWidth={2} />
              <text x={step.x} y={y(step.y) + 4.5} textAnchor="middle" fontSize={13} fontWeight={700} fill={stateColor.boss}>
                {i + 1}
              </text>
            </g>
          ))}
        </svg>
        {/* A mark hazes the map over, under a label saying what is happening. */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${mark ? "opacity-100" : "opacity-0"}`}
          style={{ background: `radial-gradient(circle at ${raid.x / 10}% ${raid.y / 10}%, ${MARK}14 0%, ${MARK}40 28%, #1a1326b8 75%)` }}
        />
        {mark && (
          <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[90%] rounded border bg-black/80 px-3 py-1.5 text-center text-sm font-semibold" style={{ borderColor: MARK, color: MARK }}>
            {mark.label} <span className="font-normal text-foreground">· {mark.note}</span>
          </p>
        )}
        {floors.length > 0 && (
          <div className="absolute left-2 top-2 flex flex-col-reverse overflow-hidden rounded border border-border bg-black/70 text-xs font-semibold">
            {floors.map((level, i) => (
              <button
                key={level.name}
                type="button"
                onClick={() => jump(path.find((step) => floorOf(step.z) === i)?.t ?? 0)}
                aria-pressed={i === floor}
                className={`px-2.5 py-1.5 text-left ${i === floor ? "bg-[#e2b25a] text-[#141312]" : "text-muted-foreground hover:bg-white/10"}`}
              >
                {level.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          className="inline-flex shrink-0 items-center gap-2 rounded border border-[#e2b25a]/70 px-3 py-1.5 text-sm font-semibold text-[#e2b25a] hover:bg-[#e2b25a]/10"
        >
          {playing ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4" />}
          {playing ? "Pause" : t >= SECONDS ? "Replay the run" : "Play"}
        </button>
        <div className="flex shrink-0 items-center rounded border border-border text-sm">
          <button type="button" onClick={() => shift(-1)} disabled={speed === 0} aria-label="Slow down" className="px-2 py-2 hover:bg-white/10 disabled:opacity-30">
            <Rewind aria-hidden="true" className="size-4" />
          </button>
          <span className="w-10 text-center font-semibold tabular-nums" aria-live="polite">
            {SPEEDS[speed]}×
          </span>
          <button type="button" onClick={() => shift(1)} disabled={speed === SPEEDS.length - 1} aria-label="Speed up" className="px-2 py-2 hover:bg-white/10 disabled:opacity-30">
            <FastForward aria-hidden="true" className="size-4" />
          </button>
        </div>
        <p className="min-w-0 truncate text-sm tabular-nums">
          <span className="font-semibold">{clock(t)}</span> <span style={{ color: stateColor[now.state] }}>{now.text}</span>
        </p>
      </div>

      {/* The run as one strip. The slider on top of it scrubs the map. */}
      <div className="relative mt-3 h-9 overflow-hidden rounded" style={{ background: `${stateColor.idle}55` }}>
        {encounters.map((e, i) => (
          <div
            key={`${e.name}-${e.start}-${i}`}
            className="absolute inset-y-0"
            style={{ left: `${(100 * e.start) / SECONDS}%`, width: `${(100 * (e.end - e.start)) / SECONDS}%`, background: stateColor[e.boss ? "boss" : "trash"] }}
          />
        ))}
        {bosses.map((boss, i) => (
          <span
            key={boss.name}
            aria-hidden="true"
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[11px] font-bold text-[#141312]"
            style={{ left: `${(100 * (boss.start + boss.end)) / 2 / SECONDS}%` }}
          >
            {i + 1}
          </span>
        ))}
        {marks.map((mark) => (
          <div key={mark.t} className="absolute inset-y-0 min-w-1" style={{ left: `${(100 * mark.t) / SECONDS}%`, width: `${(100 * (mark.until - mark.t)) / SECONDS}%`, background: MARK }} />
        ))}
        <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${(100 * t) / SECONDS}%` }} />
        <input
          type="range"
          min={0}
          max={SECONDS}
          value={Math.round(t)}
          onChange={(event) => jump(Number(event.target.value))}
          aria-label="Time in the run"
          aria-valuetext={`${clock(t)}, ${now.text}`}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      <div className="mt-1 flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>0:00</span>
        <span>{clock(SECONDS)}</span>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {[...STATES].reverse().map((state) => (
          <li key={state} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: state === "idle" ? `${stateColor.idle}88` : stateColor[state] }} />
            {stateLabel[state]}
          </li>
        ))}
        <li className="flex items-center gap-2 text-muted-foreground">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-[#f58cba] ring-1 ring-black" />A player, in class colour
        </li>
        {!study.moves && <li className="text-muted-foreground">Positions are logged during fights. Between fights the route is a straight line.</li>}
      </ul>

      <ol className="mt-5 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {bosses.map((boss, i) => (
          <li key={boss.name}>
            <button type="button" onClick={() => jump(boss.start)} className="flex w-full items-baseline gap-2 rounded px-1 py-1 text-left hover:bg-white/5">
              <span className="w-5 shrink-0 text-right font-bold text-[#e2b25a]">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{boss.name}</span>
              <span className="tabular-nums text-muted-foreground">
                at {clock(boss.start)} · {boss.end - boss.start}s
              </span>
            </button>
          </li>
        ))}
      </ol>
      {marks.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2 text-sm">
          {marks.map((mark) => (
            <li key={mark.t}>
              <button type="button" onClick={() => jump(mark.t)} className="flex items-center gap-2 rounded border px-2.5 py-1 hover:bg-white/5" style={{ borderColor: MARK }}>
                <span aria-hidden="true" className="h-3.5 w-1 rounded-sm" style={{ background: MARK }} />
                {mark.label} <span className="tabular-nums text-muted-foreground">at {clock(mark.t)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The raid's class composition as one bar, a segment per class sized by its players, like the share cards.
export function ClassComp({ study }: { study: Study }) {
  const raidClasses = study.classes;
  return (
    <div className="mt-6 max-w-3xl">
      <div className="flex gap-[3px]" role="img" aria-label={`Class composition: ${raidClasses.map(([playerClass, size]) => `${size} ${playerClass.toLowerCase()}${size === 1 ? "" : "s"}`).join(", ")}`}>
        {raidClasses.map(([playerClass, size]) => (
          <div key={playerClass} className="min-w-0 basis-0" style={{ flexGrow: size }} title={`${titleCase(playerClass)}: ${size}`}>
            <div className="h-3 rounded-[3px]" style={{ background: classColor[playerClass] }} />
            <p className="mt-1 truncate text-xs" style={{ color: classColor[playerClass] }}>
              <span className="font-semibold tabular-nums">{size}</span> <span className="hidden sm:inline">{titleCase(playerClass)}</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ClassPips({ study, names }: { study: Study; names: string[] }) {
  const { consumed, consumers, classes: raidClasses } = study;
  const flaskClasses = consumers.reduce<Record<string, number>>((counts, player) => (player.flask ? { ...counts, [player.class]: (counts[player.class] ?? 0) + 1 } : counts), {});
  const firstFlask = consumed.find((item) => item.flask)?.name ?? "";
  const byClass = [
    { name: "Any flask", icon: firstFlask, players: consumers.filter((player) => player.flask).length, classes: flaskClasses },
    ...names.flatMap((name) => consumed.filter((item) => item.name === name).map((item) => ({ name, icon: name, players: item.players, classes: item.classes }))),
  ];
  return (
    <div>
      <ul className="space-y-3">
        {byClass.map((row) => (
          <li key={row.name} className="grid items-center gap-x-4 gap-y-1.5 sm:grid-cols-[13rem_minmax(0,1fr)]">
            <p className="flex items-center gap-2.5 text-sm">
              <img src={icon(row.icon)} alt="" width={32} height={32} loading="lazy" className="size-8 shrink-0 rounded border border-black/60" />
              <span className="min-w-0">
                <span className="block font-semibold leading-4">{row.name}</span>
                <span className="block text-xs tabular-nums text-muted-foreground">
                  {row.players} of {consumers.length} players
                </span>
              </span>
            </p>
            <div className="flex flex-wrap gap-x-2 gap-y-1.5" role="img" aria-label={raidClasses.map(([playerClass, size]) => `${row.classes[playerClass] ?? 0} of ${size} ${playerClass.toLowerCase()}s`).join(", ")}>
              {raidClasses.map(([playerClass, size]) => (
                <span key={playerClass} className="flex gap-0.5" title={`${titleCase(playerClass)}: ${row.classes[playerClass] ?? 0} of ${size}`}>
                  {Array.from({ length: size }, (_, n) => {
                    const used = n < (row.classes[playerClass] ?? 0);
                    return (
                      <span
                        key={n}
                        className="size-3 rounded-sm border sm:size-3.5"
                        style={{ borderColor: classColor[playerClass], background: used ? classColor[playerClass] : "transparent", opacity: used ? 1 : 0.35 }}
                      />
                    );
                  })}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface ConsumableChoices {
  /** Shown as rows of who used them, by class. */
  byClass: string[];
  /** Hand-picked, each with a note checked against the log. */
  notable: [name: string, note: string][];
}

/** What the raid consumed: flasks, who used the key elixirs by class, and everything else as icons. */
export function Consumables({ study, choices }: { study: Study; choices: ConsumableChoices }) {
  const { consumed, consumers } = study;
  const flasks = consumed.filter((item) => item.flask);
  const flasked = consumers.filter((player) => player.flask).length;
  // Everything two or more players used. Flasks have their own row, and the basics are left out.
  const gallery = consumed.filter((item) => !item.flask && !basics.includes(item.name) && item.players >= 2 && info[item.name]);
  const notable = choices.notable.flatMap(([name, note]) => consumed.filter((item) => item.name === name).map((item) => ({ ...item, note })));
  const most = Math.max(...consumers.map((player) => player.distinct));
  const [open, setOpen] = useState(gallery[0].name);
  const shown = consumed.find((item) => item.name === open) ?? gallery[0];
  return (
    <div>
      <p className="text-sm font-semibold">
        Flasks · {flasked} of {consumers.length} players
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {flasks.map((flask) => (
          <div key={flask.name} className="flex items-center gap-3 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/5 px-3 py-2" title={info[flask.name]?.text}>
            <img src={icon(flask.name)} alt="" width={40} height={40} loading="lazy" className="size-10 shrink-0 rounded border border-black/60" />
            <div className="min-w-0">
              <dd className="font-wow text-2xl leading-7 text-[#e2b25a]">{flask.players}</dd>
              <dt className="text-xs leading-4">{flask.name.replace("Flask of ", "").replace("the ", "")}</dt>
            </div>
          </div>
        ))}
      </dl>

      <p className="mt-6 text-sm font-semibold">Who used what, by class</p>
      <div className="mt-3">
        <ClassPips study={study} names={choices.byClass} />
      </div>

      <p className="mt-6 text-sm font-semibold">Everything else, by players using it</p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {gallery.map((item) => (
          <li key={item.name}>
            <button
              type="button"
              aria-label={`${item.name}, ${item.players} players`}
              aria-pressed={item.name === shown.name}
              onMouseEnter={() => setOpen(item.name)}
              onFocus={() => setOpen(item.name)}
              onClick={() => setOpen(item.name)}
              className={`relative block rounded border-2 ${item.name === shown.name ? "border-[#e2b25a]" : "border-black/60 hover:border-white/50"}`}
            >
              <img src={icon(item.name)} alt="" width={44} height={44} loading="lazy" className="size-11 rounded-sm" />
              <span className="absolute -bottom-1 -right-1 min-w-5 rounded bg-[#141312] px-1 text-center text-xs font-bold tabular-nums text-white ring-1 ring-white/20">{item.players}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex min-h-16 items-center gap-3 rounded-lg border border-border bg-[#141312] px-3 py-2">
        <img src={icon(shown.name)} alt="" width={40} height={40} className="size-10 shrink-0 rounded border border-black/60" />
        <p className="min-w-0 text-sm leading-5">
          <span className="font-semibold text-[#e2b25a]">{shown.name}</span>{" "}
          <span className="tabular-nums text-muted-foreground">
            · {shown.players} of {consumers.length} players
          </span>
          <span className="block text-stone-300">{info[shown.name]?.text}</span>
        </p>
      </div>

      {notable.length > 0 && <p className="mt-6 text-sm font-semibold">Worth a closer look</p>}
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {notable.map((item) => (
          <li key={item.name} className="flex gap-3">
            <img src={icon(item.name)} alt="" width={40} height={40} loading="lazy" className="size-10 shrink-0 rounded border border-black/60" />
            <p className="min-w-0 text-sm leading-5">
              <span className="font-semibold">{item.name}</span>{" "}
              <span className="tabular-nums text-muted-foreground">
                · {item.players} {item.players === 1 ? "player" : "players"}
              </span>
              <span className="block text-stone-300">{info[item.name]?.text}</span>
              <span className="block text-foreground">{item.note}</span>
            </p>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-sm font-semibold">Different consumables per player</p>
      <div className="mt-2 flex h-28 items-end gap-0.5">
        {consumers.map((player, i) => (
          <div
            key={i}
            className="flex min-w-0 flex-1 items-start justify-center rounded-t-sm text-[10px] font-bold text-[#141312]"
            style={{ height: `${(100 * player.distinct) / most}%`, background: classColor[player.class] ?? "#a8a29e" }}
            title={`${titleCase(player.class)}: ${player.distinct} consumables${player.flask ? `, ${player.flask}` : ", no flask"}`}
          >
            <span className="hidden sm:block">{player.distinct}</span>
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">One bar per player, in class colour.</p>
    </div>
  );
}

/** The run's minutes against the ten fastest guilds and the typical guild. */
export function Compare({ study, guild }: { study: Study; guild: string }) {
  const rows = [
    { label: guild, ...study.best },
    { label: "Top 10 guilds", ...split(study.board.slice(0, 10)) },
    { label: "Typical guild", ...study.typical },
  ];
  const widest = Math.max(...rows.map((r) => r.boss + r.trash + r.idle));
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.label} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
          <p className="text-sm font-semibold">{row.label}</p>
          <div className="flex h-8 items-stretch">
            {[...STATES].reverse().map((state) => (
              <div
                key={state}
                className="flex items-center justify-center overflow-hidden text-xs font-bold tabular-nums text-[#141312]"
                style={{ width: `${(88 * row[state]) / widest}%`, background: stateColor[state] }}
                title={`${stateLabel[state]}: ${min(row[state])} minutes`}
              >
                {whole(row[state])}m
              </div>
            ))}
            <span className="ml-2 self-center whitespace-nowrap text-sm tabular-nums text-muted-foreground">{whole(row.boss + row.trash + row.idle)} min</span>
          </div>
        </div>
      ))}
      <Legend />
    </div>
  );
}

/** Where the minutes saved against a typical guild come from. */
export function SavedTable({ study, guild }: { study: Study; guild: string }) {
  const { best, typical } = study;
  return (
    <table className="mt-6 w-full max-w-xl text-sm tabular-nums">
      <caption className="pb-2 text-left text-sm font-semibold">Minutes saved against a typical guild's best run</caption>
      <thead className="text-left text-xs text-muted-foreground">
        <tr>
          <th className="py-1 font-normal">Where</th>
          <th className="py-1 text-right font-normal">{guild}</th>
          <th className="py-1 text-right font-normal">Typical guild</th>
          <th className="py-1 text-right font-normal">Saved</th>
        </tr>
      </thead>
      <tbody>
        {(["idle", "trash", "boss"] as const).map((state) => (
          <tr key={state} className="border-t border-white/10">
            <th className="py-1.5 text-left font-normal" style={{ color: stateColor[state] }}>
              {stateLabel[state]}
            </th>
            <td className="py-1.5 text-right">{min(best[state])} min</td>
            <td className="py-1.5 text-right">{min(typical[state])} min</td>
            <td className="py-1.5 text-right font-semibold text-foreground">{min(typical[state] - best[state])} min</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Legend({ hidden, toggle }: { hidden?: ReadonlySet<State>; toggle?: (state: State) => void }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-sm">
      {[...STATES].reverse().map((state) => {
        const swatch = (
          <>
            <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: stateColor[state] }} />
            {stateLabel[state]}
          </>
        );
        return (
          <li key={state}>
            {toggle ? (
              <button type="button" aria-pressed={!hidden?.has(state)} onClick={() => toggle(state)} className={`flex items-center gap-2 ${hidden?.has(state) ? "opacity-40" : ""}`}>
                {swatch}
              </button>
            ) : (
              <span className="flex items-center gap-2">{swatch}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// The guild's runs as stacked lines, so each layer's trend is visible.
export function History({ study, raid }: { study: Study; raid: string }) {
  const { guildRuns, fastest } = study;
  const first = guildRuns[0];
  const [hidden, setHidden] = useState<ReadonlySet<State>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  const shown = [...STATES].reverse().filter((state) => !hidden.has(state));
  const top = Math.max(10, ...guildRuns.map((r) => shown.reduce((sum, state) => sum + r[state], 0)));
  const from = Date.parse(first.date);
  const span = Date.parse(guildRuns[guildRuns.length - 1].date) - from;
  const x = (r: Run) => (100 * (Date.parse(r.date) - from)) / span;
  const y = (value: number) => 100 - (100 * value) / top;
  const toggle = (state: State) => {
    const next = new Set(hidden);
    if (!next.delete(state)) next.add(state);
    setHidden(next);
  };
  // Each layer sits on the ones before it.
  const layers = shown.map((state, i) => {
    const base = (r: Run) => shown.slice(0, i).reduce((sum, s) => sum + r[s], 0);
    const upper = guildRuns.map((r) => `${x(r)},${y(base(r) + r[state])}`);
    const lower = [...guildRuns].reverse().map((r) => `${x(r)},${y(base(r))}`);
    return { state, area: [...upper, ...lower].join(" "), line: upper.join(" ") };
  });
  const run = hover === null ? null : guildRuns[hover];
  const ticks = [0, 1, 2, 3].map((i) => Math.round(((top / 3) * i) / 5) * 5).filter((v, i, all) => all.indexOf(v) === i);

  return (
    <div>
      <p className="text-sm font-semibold">Minutes per {raid}, {guildRuns.length} runs</p>
      <div className="relative ml-8 mt-2 h-56" onMouseLeave={() => setHover(null)}>
        {ticks.map((tick) => (
          <div key={tick} className="absolute inset-x-0 border-t border-white/10" style={{ top: `${y(tick)}%` }}>
            <span className="absolute -left-8 -top-2 w-6 text-right text-xs tabular-nums text-muted-foreground">{tick}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          {layers.map((layer) => (
            <g key={layer.state}>
              <polygon points={layer.area} fill={stateColor[layer.state]} opacity={0.3} />
              <polyline points={layer.line} fill="none" stroke={stateColor[layer.state]} strokeWidth={2} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
        {guildRuns.map((r, i) => (
          <button
            key={r.slug}
            type="button"
            aria-label={`${day.format(Date.parse(r.date))}: ${min(r.total)} minutes`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            className="absolute inset-y-0 w-4 -translate-x-1/2 outline-none"
            style={{ left: `${x(r)}%` }}
          >
            <span className={`mx-auto block h-full w-px ${hover === i ? "bg-white/60" : r === fastest ? "bg-[#e2b25a]/60" : ""}`} />
            {r === fastest && <span className="absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap rounded bg-[#e2b25a] px-1.5 text-xs font-semibold text-[#141312]">{clock(r.total * 60)}</span>}
          </button>
        ))}
        {run && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-52 overflow-hidden rounded-lg border border-[#e2b25a] bg-[#141312] text-sm shadow-2xl shadow-black/80"
            style={{ left: `${x(run)}%`, translate: `-${Math.round(x(run))}% 0` }}
          >
            <p className="bg-[#e2b25a] px-3 py-1 font-semibold text-[#141312]">
              {day.format(Date.parse(run.date))} · {clock(run.total * 60)}
            </p>
            <dl className="px-3 py-2 tabular-nums">
              {[...STATES].reverse().map((state) => (
                <div key={state} className="flex justify-between gap-3">
                  <dt style={{ color: stateColor[state] }}>{stateLabel[state]}</dt>
                  <dd>{min(run[state])} min</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 text-muted-foreground">
                <dt>Trash pulls</dt>
                <dd>{run.pulls}</dd>
              </div>
            </dl>
          </div>
        )}
      </div>
      <div className="ml-8 mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{day.format(from)}</span>
        <span>{day.format(from + span)}</span>
      </div>
      <div className="ml-8 mt-2">
        <Legend hidden={hidden} toggle={toggle} />
      </div>
    </div>
  );
}

