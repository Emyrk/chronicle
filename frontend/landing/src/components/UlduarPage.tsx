import { useEffect, useState } from "react";
import { ALGALON, HARD, algalon, algalonKill, characters, clock, day, firsts, groups, hardBosses, hardKills, mean, namesOf, pulls, pullsOf, runs, shortBoss, tuggin10, tuggin25, weeks, zeug10, zeug25, type Run } from "../data/ulduar";
import { StudyShell } from "./SpeedrunStudy";
import { StudySection } from "./StudySection";
import { UlduarAlgalon, UlduarWipes } from "./UlduarAlgalon";
import { UlduarModes } from "./UlduarModes";
import { UlduarProgress } from "./UlduarProgress";
import { UlduarRoster } from "./UlduarRoster";
import { UlduarTimeline } from "./UlduarTimeline";

const href = "/case-studies/zug-zug-ulduar/";
const contents = [
  ["overview", "Overview"],
  ["teams", "The two teams"],
  ["modes", "Hard modes"],
  ["wipes", "Wipes"],
  ["algalon", "Algalon"],
  ["roster", "Roster"],
  ["conclusion", "Conclusion"],
];

// The raid a team ran on a given UTC date.
const on = (items: Run[], date: string) => items.find((run) => run.start.startsWith(date))!;
const algalonPulls = (run: Run) => pullsOf(run).filter((p) => p.boss === ALGALON);
const most = (items: Run[], until: string) => Math.max(...items.filter((run) => run.start < until).map(hardKills));
const hardTotal = pulls.filter((p) => p.win && p.mode === "hard").length;
const killPull = tuggin10.flatMap(algalonPulls).filter((p) => p.start <= algalonKill.start).length;
const bigNights = tuggin25.map(algalonPulls).filter((rows) => rows.length > 0);
const average = (rows: { ms: number }[]) => mean(rows.map((p) => p.ms));
const longest = (rows: { ms: number }[]) => Math.max(...rows.map((p) => p.ms));
// Hard modes a raid had killed at least once before a date.
const learned = (group: number, until: string) => [...firsts[group].values()].filter((pull) => pull.start < until).length;
const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const zeugBig = words[firsts[2].size];
const missing = hardBosses.filter((boss) => !firsts[2].has(boss)).map(shortBoss);

// A before-and-after figure. The arrow is the direction, the colour is whether that is good.
const tick = (label: string, from: number, to: number, better: "lower" | "higher", show: (n: number) => string | number = (n) => n) => ({
  label,
  from: show(from),
  to: show(to),
  up: to > from,
  good: better === "lower" ? to < from : to > from,
});

// Each step shades its weeks of the team's chart.
const journeys = [
  {
    id: "tuggin",
    name: "Tuggin n Zuggin",
    kind: "NA raid team · 25-player on Thursdays, about 01:00 UTC",
    big: tuggin25,
    small: tuggin10,
    insight: "All nine hard modes in both sizes by October 29",
    takeaway: `The 10-player groups had every hard mode by October 26. The 25 went from two hard kills a night to nine in four weeks, then moved on to Algalon.`,
    steps: [
      {
        when: "September 10 to October 17",
        from: "2026-09-07",
        to: "2026-10-21",
        title: "Learning the raid",
        text: "The 25 starts on normal, then adds one hard mode a week from September 24. The 10-player groups take hard modes from the first night.",
        ticks: [
          tick("25-player bosses", tuggin25[0].kills, on(tuggin25, "2026-10-08").kills, "higher"),
          tick("10-player hard kills", hardKills(tuggin10[0]), most(tuggin10, "2026-10-15"), "higher"),
          tick("10-player hard modes learned", learned(1, "2026-09-15"), learned(1, "2026-10-21"), "higher"),
        ],
      },
      {
        when: "October 22 to 29",
        from: "2026-10-21",
        to: "2026-11-04",
        title: "The 25 switches to hard modes",
        text: `Seven hard kills on October 22 and all nine a week later, with ${on(tuggin25, "2026-10-29").wipes} wipes each night. The 10 finishes its own set on October 26.`,
        ticks: [
          tick("25-player hard kills", hardKills(on(tuggin25, "2026-10-01")), hardKills(on(tuggin25, "2026-10-29")), "higher"),
          tick("25-player wipes", on(tuggin25, "2026-10-01").wipes, on(tuggin25, "2026-10-29").wipes, "lower"),
          tick("10-player hard kills", most(tuggin10, "2026-10-15"), hardKills(on(tuggin10, "2026-10-26")), "higher"),
        ],
      },
      {
        when: "November 19 to December 10",
        from: "2026-11-18",
        to: "2026-12-31",
        title: "On to Algalon",
        text: `A 10-player group kills him on November 23, on pull ${killPull}. The 25 has ${bigNights.flat().length} wipes over three nights, and its pulls last about a minute longer than on the first.`,
        ticks: [
          tick("25-player average pull", average(bigNights[0]), average(bigNights[2]), "higher", clock),
          tick("25-player longest pull", longest(bigNights[0]), longest(bigNights.slice(1).flat()), "higher", clock),
        ],
      },
    ],
  },
  {
    id: "zeug",
    name: "zEUg zEUg",
    kind: "EU raid team · 25-player on Sundays, about 17:30 UTC",
    big: zeug25,
    small: zeug10,
    insight: `Nine of nine in 10-player, ${zeugBig} of nine in 25`,
    takeaway: `The 10 finished its hard modes on November 12. The 25 raided ${words[zeug25.length]} times in ${weeks} weeks and got ${zeugBig} on November 29. ${missing.join(" and ")} are left.`,
    steps: [
      {
        when: "September 13 to October 29",
        from: "2026-09-07",
        to: "2026-11-04",
        title: "Normal clears",
        text: "Most of these logs do not name a mode. The two that do are normal clears: three hard kills for the 10 on September 29, XT-002 alone for the 25 on October 4.",
        ticks: [
          tick("25-player bosses", zeug25[0].kills, on(zeug25, "2026-10-04").kills, "higher"),
          tick("10-player hard modes learned", learned(3, "2026-09-23"), learned(3, "2026-11-04"), "higher"),
        ],
      },
      {
        when: "November 5 to 12",
        from: "2026-11-04",
        to: "2026-11-18",
        title: "The 10 finishes its hard modes",
        text: `Eight hard kills on November 5 and all nine on November 12, with ${algalonPulls(on(zeug10, "2026-11-12")).length} pulls on Algalon the same night.`,
        ticks: [
          tick("10-player hard kills", hardKills(on(zeug10, "2026-09-29")), hardKills(on(zeug10, "2026-11-12")), "higher"),
          tick("10-player hard modes learned", learned(3, "2026-11-04"), learned(3, "2026-11-18"), "higher"),
        ],
      },
      {
        when: "November 29",
        from: "2026-11-25",
        to: "2026-12-02",
        title: "The 25 follows",
        text: `Seven hard kills in one night. ${missing.join(" and ")} are the two left.`,
        ticks: [
          tick("25-player hard kills", hardKills(on(zeug25, "2026-11-08")), hardKills(on(zeug25, "2026-11-29")), "higher"),
          tick("25-player hard modes learned", learned(2, "2026-11-25"), learned(2, "2026-12-02"), "higher"),
        ],
      },
    ],
  },
];
type Journey = (typeof journeys)[number];
const crossers = [...namesOf([...tuggin25, ...tuggin10])].filter((name) => namesOf([...zeug25, ...zeug10]).has(name)).length;
const days = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400e3);

function TeamJourney({ journey, index }: { journey: Journey; index: number }) {
  // The step under the pointer. The chart shades its weeks.
  const [step, setStep] = useState<Journey["steps"][number] | null>(null);
  const [big, small] = [groups[index * 2], groups[index * 2 + 1]];
  const [bigFirst, smallFirst] = [firsts[index * 2], firsts[index * 2 + 1]];
  return (
    <>
      <p className="text-sm text-muted-foreground">{journey.kind}</p>
      <div className="mt-4 grid grid-cols-2 gap-4 border-y border-border py-4 sm:max-w-md">
        {[
          { group: big, items: journey.big },
          { group: small, items: journey.small },
        ].map(({ group, items }) => (
          <div key={group.key}>
            <p className="text-sm font-semibold">{group.size}-player</p>
            <p className="text-xs text-muted-foreground">
              <span className="text-sm font-semibold tabular-nums" style={{ color: group.color }}>{items.length} raids</span> · {namesOf(items).size} characters
            </p>
          </div>
        ))}
      </div>
      <h3 className="mt-6 font-semibold">Every raid, by week</h3>
      <UlduarTimeline team={index} highlight={step} />
      <ol className="ml-1.5 mt-5 space-y-2 border-l border-white/15 pl-5" onMouseLeave={() => setStep(null)}>
        {journey.steps.map((item) => (
          <li key={item.title} className={`relative -mr-2 cursor-default rounded py-1.5 pr-2 ${item === step ? "bg-[#e2b25a]/[0.06]" : ""}`} onMouseEnter={() => setStep(item)} onClick={() => setStep(item)}>
            <span aria-hidden="true" className="absolute -left-[1.6rem] top-3 size-2.5 rounded-full bg-[#e2b25a]" />
            <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">{item.when}</p>
            <p className="font-wow text-xl">{item.title}</p>
            <p className="mt-1 text-sm leading-6 text-stone-300">{item.text}</p>
            <dl className="mt-2 grid grid-cols-1 gap-2 tabular-nums sm:grid-cols-3">
              {item.ticks.map(({ label, from, to, up, good }) => (
                <div key={label} className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                  <dt className="truncate text-xs text-muted-foreground">{label}</dt>
                  <dd className="flex items-baseline gap-x-2 text-sm">
                    <span>
                      <span className="text-muted-foreground">{from} → </span>
                      <span className="font-semibold">{to}</span>
                    </span>
                    <span className="font-semibold" style={{ color: good ? "#7bd88f" : "#e07a5f" }}>{up ? "▲" : "▼"}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
      <h3 className="mt-7 font-semibold">First hard-mode kill of each boss</h3>
      <div className="styled-scrollbar mt-2 overflow-x-auto">
        <table className="w-full min-w-[26rem] text-left text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-1.5 pr-3 font-normal">Boss</th>
              <th className="px-3 py-1.5 font-normal" style={{ color: small.color }}>10-player</th>
              <th className="px-3 py-1.5 font-normal" style={{ color: big.color }}>25-player</th>
              <th className="py-1.5 pl-3 font-normal">25 after 10</th>
            </tr>
          </thead>
          <tbody>
            {hardBosses.map((boss) => {
              const [ten, large] = [smallFirst.get(boss), bigFirst.get(boss)];
              const gap = ten && large ? days(ten.start, large.start) : undefined;
              return (
                <tr key={boss} className="border-t border-white/10">
                  <th scope="row" className="py-1.5 pr-3 font-normal text-stone-300">{shortBoss(boss)}</th>
                  <td className="px-3 py-1.5">{ten ? day(ten.start) : "–"}</td>
                  <td className="px-3 py-1.5">{large ? day(large.start) : <span className="text-muted-foreground">not yet</span>}</td>
                  <td className="py-1.5 pl-3">
                    {gap === undefined ? "" : gap >= 0 ? `${gap} days` : <span className="text-muted-foreground">25 first, by {-gap}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Both teams' journeys in one section, one tab each. The takeaway beside it follows the open tab. */
function Teams() {
  const [open, setOpen] = useState(0);
  // The conclusion links to #tuggin and #zeug: open that team's tab.
  useEffect(() => {
    const follow = () => {
      const index = journeys.findIndex((journey) => `#${journey.id}` === window.location.hash);
      if (index >= 0) setOpen(index);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  return (
    <StudySection id="teams" title="The two teams" insight={journeys[open].insight} takeaway={journeys[open].takeaway}>
      {journeys.map((journey) => (
        <span key={journey.id} id={journey.id} className="block scroll-mt-24" />
      ))}
      <div className="rounded-lg border border-white/15 bg-background">
        <div role="tablist" aria-label="Team" className="flex border-b border-white/15">
          {journeys.map((journey, i) => (
            <button
              key={journey.id}
              type="button"
              role="tab"
              aria-selected={i === open}
              className={`cursor-pointer whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold ${i === open ? "bg-white/[0.04]" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              style={i === open ? { borderColor: groups[i * 2].color, color: groups[i * 2].color } : undefined}
              onClick={() => setOpen(i)}
            >
              {journey.name}
            </button>
          ))}
        </div>
        <div className="grid">
          {journeys.map((journey, i) => (
            <div key={journey.id} role="tabpanel" inert={i !== open} className={`col-start-1 row-start-1 min-w-0 p-3 sm:p-5 ${i === open ? "" : "invisible"}`}>
              <TeamJourney journey={journey} index={i} />
            </div>
          ))}
        </div>
      </div>
    </StudySection>
  );
}

// Each finding points back at the section that shows it.
const findings = [
  { href: "#tuggin", title: "Tuggin n Zuggin finished the set", text: "All nine hard modes in 10-player by October 26 and in 25-player by October 29." },
  { href: "#zeug", title: "zEUg zEUg is two bosses behind", text: `Nine of nine in 10-player, ${zeugBig} of nine in 25-player, on half as many 25-player raids.` },
  { href: "#modes", title: "Small raids first", text: "On both teams, almost every hard mode fell in 10-player before 25-player." },
  { href: "#wipes", title: "Mimiron was the wall", text: "More time went into failed Mimiron pulls than into Algalon." },
  { href: "#algalon", title: "One Algalon kill so far", text: `A Tuggin n Zuggin 10 got him on pull ${killPull}. Its 25 is ${bigNights.flat().length} pulls in.` },
];

function Conclusion() {
  return (
    <StudySection
      id="conclusion"
      title="Conclusion"
      insight="Practice small, then scale up"
      takeaway="Both teams used their 10-player raids to learn each hard mode, then brought the same players into 25-player."
    >
      <div className="flex items-center gap-4 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/5 p-4 sm:gap-5">
        <img src="/case-studies/zug-zug-logo.webp" alt="Zug Zug guild logo" width={80} height={80} loading="lazy" className="size-16 shrink-0 sm:size-20" />
        <div>
          <p className="font-wow text-xl leading-tight text-[#e2b25a] sm:text-2xl">Two teams, {hardTotal} hard-mode kills.</p>
          <p className="mt-1 text-sm leading-6 text-foreground">
            {runs.length} raids in {weeks} weeks. Three of the four raids have every hard mode down.
          </p>
        </div>
      </div>
      <ol className="mt-5 space-y-4">
        {findings.map(({ href, title, text }, i) => (
          <li key={href} className="flex gap-4">
            <span aria-hidden="true" className="font-wow text-2xl leading-7 text-[#e2b25a]">{i + 1}</span>
            <p className="text-sm leading-6 text-foreground">
              <a href={href} className="font-semibold text-[#e2b25a] hover:underline">{title}.</a> {text}
            </p>
          </li>
        ))}
      </ol>
    </StudySection>
  );
}

export function UlduarPage() {
  return (
    <StudyShell href={href} contents={contents} dataHref="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/zug-zug-ulduar/data">
      <StudySection
        id="overview"
        kind="info"
        insight="Two raid teams"
        takeaway={`Tuggin n Zuggin is the guild’s NA team and zEUg zEUg its EU team. Each runs a 25-player raid and its own 10-player groups. Only ${crossers} characters raided with both. All dates are UTC.`}
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">Guild case study · ChromieCraft · 2026</p>
        <div className="mt-4 flex items-center gap-4 sm:gap-6">
          <img src="/case-studies/zug-zug-logo.webp" alt="Zug Zug guild logo" width={96} height={96} className="size-16 shrink-0 sm:size-24" />
          <h1 id="overview-title" className="font-wow text-3xl font-bold sm:text-5xl">
            How Zug Zug’s two raid teams worked through Ulduar’s hard modes
          </h1>
        </div>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Weeks", weeks, undefined],
            ["Raids", runs.length, undefined],
            ["Characters", characters.size, undefined],
            ["Hard-mode kills", hardTotal, HARD],
            ["Algalon pulls", algalon.length, undefined],
          ].map(([label, value, color]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-wow text-3xl" style={{ color: color as string | undefined }}>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 leading-7">
          From {day(runs[0].start)} through {day(runs[runs.length - 1].start)} we followed Zug Zug’s two raid teams through {runs.length} Ulduar raids on ChromieCraft. This is what the logs show.
        </p>
        <UlduarProgress />
      </StudySection>
      <Teams />
      <UlduarModes />
      <UlduarWipes />
      <UlduarAlgalon />
      <UlduarRoster />
      <Conclusion />
    </StudyShell>
  );
}
