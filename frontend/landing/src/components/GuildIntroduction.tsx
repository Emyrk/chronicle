import { useEffect, useRef, useState } from "react";
import { BwlConclusion } from "./BwlConclusion";
import { BwlCore } from "./BwlCore";
import { BwlLoot } from "./BwlLoot";
import { LootButton } from "./BwlLootDialog";
import { BwlPerformance } from "./BwlPerformance";
import { BwlTeams, BwlTimeline } from "./BwlTeams";
import { VisitingGuilds } from "./VisitingGuilds";
import { WeeklyAttendance } from "./WeeklyAttendance";
import { StudySection } from "./StudySection";
import { cores } from "../data/bwlCore";
import { MERGE, SPLIT, colors, early, mean, phase, regrouped, runs, type Run } from "../data/bwlRuns";
import { eraOf, eras, guildWeeks, raids } from "../data/guildWeeks";

function clock(ms: number) {
  const minutes = Math.round(ms / 60000);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}
// To the second, for a team's best: rounding to the minute turns a 59:55 clear into 1:00.
function exact(ms: number) {
  const seconds = Math.round(ms / 1000);
  const rest = `${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${rest}` : rest.replace(/^0/, "");
}
const first = (items: readonly Run[]) => items[0];
const last = (items: readonly Run[]) => items[items.length - 1];
const best = (items: readonly Run[]) => items.reduce((a, b) => (b.clearMs < a.clearMs ? b : a));
const inEra = (items: readonly Run[], name: string) => items.filter((r) => eraOf(r.date).name === name);
const guild = (name: string, key: "raids" | "characters") => mean(guildWeeks.filter((w) => !w.partial && eraOf(w.week).name === name).map((w) => w[key]));
const epics = (items: readonly Run[]) => mean(items.filter((r) => r.epics !== undefined).map((r) => r.epics ?? 0));
const totalEpics = runs.reduce((sum, r) => sum + (r.epics ?? 0), 0).toLocaleString("en-US");
const corePresent = (name: string) => mean(inEra(early, name).map((r) => cores.early.present(r)));

// Every raid the guild logged, by raid, most run first.
const raidCounts = [...raids.reduce((counts, r) => counts.set(r.raid, (counts.get(r.raid) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);

const one = phase("one");
const friday = phase("friday");
// The Wednesday run without a roster still has a clear time.
const wednesday = phase("wednesday");
const lastEra = eras[eras.length - 1].name;
const coreSize = cores.early.members.size;

// A before-and-after figure, drawn like a stock ticker: the arrow is the direction, the colour is whether that is good.
const tick = (label: string, from: number, to: number, better: "lower" | "higher", show: (n: number) => string | number = (n) => n) => ({
  label,
  from: show(from),
  to: show(to),
  change: Math.round((100 * (to - from)) / from),
  good: better === "lower" ? to < from : to > from,
});
const avgClear = (items: readonly Run[]) => items.reduce((sum, r) => sum + r.clearMs, 0) / items.length;
const fullStrengthClear = avgClear(inEra(early, "Full strength"));
const lastClear = avgClear(inEra(early, lastEra));

const players = (items: readonly Run[]) => mean(items.map((r) => r.players));
// Everyone the guild put into Blackwing Lair in a week, all teams together: three runs during the split, two after.
const lairPlayers = {
  split: players(early.filter((r) => r.date >= SPLIT && r.date < MERGE)) + players(friday) + players(wednesday),
  merged: players(early.filter((r) => r.date >= MERGE)) + players(regrouped),
};

// Each step shades its stretch of the chart. The edges sit between runs, never on one, and the four stretches
// cover every run exactly once.
const story = [
  {
    when: "August",
    from: "2026-07-27",
    to: "2026-09-21",
    title: "Two teams learn the raid",
    text: `The early team needs two weeks. The evening team needs eight, and grows as it goes.`,
    ticks: [
      tick("Early clear", first(early).clearMs, early[2].clearMs, "lower", clock),
      tick("Evening clear", first(one).clearMs, last(one).clearMs, "lower", clock),
      tick("Evening boss wipes", first(one).wipes, last(one).wipes, "lower"),
      tick("Evening players", first(one).players, last(one).players, "higher"),
    ],
  },
  {
    when: "September 25",
    from: "2026-09-21",
    to: "2026-11-02",
    title: "The roster grows, and the guild adapts to three teams",
    text: `With ${last(one).players} players in one raid, the evening team splits in two. The Friday group is the old roster and clears in ${exact(best(friday).clearMs)}, the guild's fastest. The Wednesday group is mostly new characters and learns the raid in seven weeks. The early team holds at ${clock(fullStrengthClear)}.`,
    ticks: [
      tick("Guild raiders", guild("Building", "characters"), guild("Full strength", "characters"), "higher"),
      tick("Weekly clears", 2, 3, "higher"),
      tick("Wednesday clear", first(wednesday).clearMs, last(wednesday).clearMs, "lower", clock),
      tick("Wednesday boss wipes", first(wednesday).wipes, last(wednesday).wipes, "lower"),
    ],
  },
  {
    when: "November 4 to 9",
    from: "2026-11-02",
    to: "2026-11-24T12:00Z",
    title: "WoW Forever launches and the evening groups merge",
    text: `The Friday group can't fill its raid: only ${last(friday).players} players show up for its last night, the smallest roster of the season, and it stops at ${last(friday).kills} bosses after three wipes on Ebonroc. Three days later the two groups raid as one, ${first(regrouped).players} players, and clear in ${clock(first(regrouped).clearMs)}. The early team keeps its core and posts its best.`,
    ticks: [
      tick("Guild raiders", guild("Full strength", "characters"), guild("After Forever", "characters"), "higher"),
      tick("Lair players a week", lairPlayers.split, lairPlayers.merged, "higher"),
      tick("Friday players", Math.max(...friday.map((r) => r.players)), last(friday).players, "higher"),
      tick("Early clear", fullStrengthClear, best(early).clearMs, "lower", clock),
    ],
  },
  {
    when: "Thanksgiving to December 2",
    from: "2026-11-24T12:00Z",
    to: "2026-12-13",
    title: "Transition to the next raid tier",
    text: `Both teams start Temple of Ahn’Qiraj on December 2 and give it their main night. Blackwing Lair moves to an off night with a thinner roster, which is what you'd expect when a tier ends: the best players and the best night go to the new raid. Wipes return for the early team, and the evening team's last run has neither group's main tank.`,
    ticks: [
      tick("Early core present", corePresent("Full strength"), corePresent(lastEra), "higher"),
      tick("Early clear", best(early).clearMs, lastClear, "lower", clock),
      tick("Evening players", first(regrouped).players, last(regrouped).players, "higher"),
      tick("Evening clear", first(regrouped).clearMs, last(regrouped).clearMs, "lower", clock),
    ],
  },
];
type Point = [label: string, text: string, stats?: { label: string; value: string; color: string }[]];
const gains: Point[] = [
  [
    "Managing the growth",
    `Raiders went from ${guild("Building", "characters")} a week to ${guild("Full strength", "characters")}, and the guild turned that into three effective teams. For six straight weeks all three cleared all nine bosses.`,
    [
      { label: "Early team best", value: exact(best(early).clearMs), color: colors.early },
      { label: "Friday group best", value: exact(best(friday).clearMs), color: colors.friday },
      { label: "Wednesday group best", value: exact(best(wednesday).clearMs), color: colors.wednesday },
    ],
  ],
  ["Core", `On average ${corePresent("Full strength")} of the early team's ${coreSize} core showed up across nine weeks at full strength. Its main tank played all ${early.length} runs. The Wednesday group's core of ${cores.wednesday.members.size} barely missed a night.`],
  ["Loot", `${totalEpics} epics. Splitting took the evening team from about ${epics(one)} a week to about ${epics(friday) + epics(wednesday)}.`],
  ["Learning", "Every team that started slow got its clear under 1:30."],
];
// What changed for the worse, each told with what the guild did about it.
const adapted: Point[] = [
  [
    "Three teams back to two",
    `When the Friday group could only field ${last(friday).players} players, the guild merged the evening groups within three days. The merged raid's first night: ${first(regrouped).players} players and a ${clock(first(regrouped).clearMs)} clear.`,
  ],
  [
    "A smaller roster",
    `Raiders fell from ${guild("Full strength", "characters")} a week to ${guild("After Forever", "characters")} after WoW Forever launched, then to ${guild(lastEra, "characters")} over the holidays. Both remaining teams kept clearing all nine bosses.`,
  ],
  [
    "The core held where it matters most",
    `From the split through November, every team had its main tank at every run. The early team's losses were damage dealers, the easiest role to replace, and one of its three healers.`,
  ],
  [
    "Slower, still clearing",
    `Once Ahn’Qiraj took the main night, Blackwing Lair became the off night. The early team's clear drifted from ${clock(best(early).clearMs)} at its best to ${clock(lastClear)}, the evening team's from ${clock(first(regrouped).clearMs)} to ${clock(last(regrouped).clearMs)}.`,
  ],
];

export function GuildIntroduction() {
  // The story step under the pointer; the chart shades its stretch of the season.
  const [step, setStep] = useState<(typeof story)[number] | null>(null);
  // The chart pins to the top while the steps scroll under it. A marker just above it leaves the screen at the
  // moment it pins, which is when the chart needs an edge of its own.
  const marker = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (!marker.current) return;
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <StudySection
        id="overview"
        kind="info"
        insight="What counts as a raider?"
        takeaway="A raider is an in-game character that joined any Zug Zug guild raid, Blackwing Lair or otherwise. One player can have several characters, and each counts separately."
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">
          Guild case study · Capy / Eversong Wilds · 2026
        </p>
        <div className="mt-4 flex items-center gap-4 sm:gap-6">
          <img src="/case-studies/zug-zug-logo.webp" alt="Zug Zug guild logo" width={96} height={96} className="size-16 shrink-0 sm:size-24" />
          <h1 id="overview-title" className="font-wow text-3xl font-bold sm:text-5xl">
            How Zug Zug managed a fluctuating Blackwing Lair roster over 20 weeks
          </h1>
        </div>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Weeks", 20],
            ["Raids logged", raids.length],
            ["Blackwing Lairs", runs.length],
            ["Distinct characters", 311],
          ].map(([label, value]) => (
            <div key={label} className={label === "Raids logged" ? "group relative cursor-help outline-none" : undefined} tabIndex={label === "Raids logged" ? 0 : undefined}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-wow text-3xl">
                <span className={label === "Raids logged" ? "border-b border-dashed border-white/40" : undefined}>{value}</span>
              </dd>
              {label === "Raids logged" && (
                <dd className="absolute left-0 top-full z-10 mt-2 hidden w-60 overflow-hidden rounded-lg border border-[#e2b25a] bg-[#141312] text-sm shadow-2xl shadow-black/80 group-hover:block group-focus:block">
                  <p className="bg-[#e2b25a] px-3 py-1 font-semibold text-[#141312]">{raids.length} raids logged</p>
                  <ul className="px-3 py-2 tabular-nums">
                    {raidCounts.map(([raid, count]) => (
                      <li key={raid} className="flex justify-between gap-3 py-0.5">
                        <span className="text-stone-300">{raid}</span>
                        <span className="font-semibold">{count}</span>
                      </li>
                    ))}
                  </ul>
                </dd>
              )}
            </div>
          ))}
        </dl>
        <p className="mt-5 leading-7">
          From July 27 through December 13 we followed Zug Zug through {runs.length} Blackwing Lair runs on Capy. This
          is what the logs show.
        </p>
        <h2 className="mt-8 font-wow text-xl">All {runs.length} Blackwing Lair runs, by team</h2>
        <div>
        <div ref={marker} />
        <div className={`sticky top-0 z-10 -mx-3 px-3 pb-2 pt-1 transition-colors ${pinned ? "rounded-b-lg border-b border-[#e2b25a]/50 bg-[#1b1a19] shadow-xl shadow-black/60" : "border-b border-transparent bg-background"}`}>
          <BwlTimeline highlight={step} />
        </div>
        <ol className="ml-1.5 mt-4 space-y-2 border-l border-white/15 pl-5" onMouseLeave={() => setStep(null)}>
          {story.map((item) => {
            const { when, title, text, ticks } = item;
            return (
            <li key={title} className={`relative -mr-2 cursor-default rounded py-1.5 pr-2 ${item === step ? "bg-[#e2b25a]/[0.06]" : ""}`} onMouseEnter={() => setStep(item)} onClick={() => setStep(item)}>
              <span aria-hidden="true" className="absolute -left-[1.6rem] top-3 size-2.5 rounded-full bg-[#e2b25a]" />
              <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">{when}</p>
              <p className="font-wow text-xl">{title}</p>
              <p className="mt-1 text-sm leading-6 text-stone-300">{text}</p>
              <dl className="mt-2 grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
                {ticks.map(({ label, from, to, change, good }) => (
                  <div key={label} className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                    <dt className="truncate text-xs text-muted-foreground">{label}</dt>
                    <dd className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm">
                        <span className="text-muted-foreground">{from} → </span>
                        <span className="font-semibold">{to}</span>
                      </span>
                      <span className="text-sm font-semibold" style={{ color: good ? "#7bd88f" : "#e07a5f" }}>
                        {change < 0 ? "▼" : "▲"} {Math.abs(change)}%
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
            );
          })}
        </ol>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {[
            { title: "What went well", color: "#7bd88f", items: gains },
            { title: "How the guild adapted", color: "#e2b25a", items: adapted },
          ].map(({ title, color, items }) => (
            <div key={title} className="border-t-2 pt-3" style={{ borderColor: color }}>
              <h2 className="font-wow text-xl" style={{ color }}>{title}</h2>
              <dl className="mt-2 space-y-3 text-sm leading-6">
                {items.map(([label, text, stats]) => (
                  <div key={label}>
                    <dt className="font-semibold">{label}</dt>
                    <dd className="text-stone-300">{text}</dd>
                    {label === "Loot" && (
                      <dd>
                        <LootButton />
                      </dd>
                    )}
                    {stats && (
                      <dd className="mt-2 grid grid-cols-3 gap-2 tabular-nums">
                        {stats.map((stat) => (
                          <span key={stat.label} className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                            <span className="block font-wow text-2xl leading-7" style={{ color: stat.color }}>{stat.value}</span>
                            <span className="block text-xs leading-4 text-muted-foreground">{stat.label}</span>
                          </span>
                        ))}
                      </dd>
                    )}
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </StudySection>
      <BwlTeams />
      <BwlPerformance />
      <BwlCore />
      <WeeklyAttendance />
      <VisitingGuilds />
      <BwlLoot />
      <BwlConclusion />
    </>
  );
}
