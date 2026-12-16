import { useState } from "react";
import { ALGALON, HARD, algalon, algalonKill, characters, clock, day, groups, hardKills, mean, midweek10, midweek25, namesOf, pulls, pullsOf, runs, sunday10, sunday25, weeks, type Run } from "../data/ulduar";
import { Tally } from "./BwlTally";
import { StudyShell } from "./SpeedrunStudy";
import { StudySection } from "./StudySection";
import { UlduarAlgalon, UlduarWipes } from "./UlduarAlgalon";
import { UlduarModes } from "./UlduarModes";
import { UlduarRoster } from "./UlduarRoster";
import { UlduarTimeline } from "./UlduarTimeline";

const href = "/case-studies/zug-zug-ulduar/";
const contents = [
  ["overview", "Overview"],
  ["teams", "Teams"],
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
const killPull = midweek10.flatMap(algalonPulls).filter((p) => p.start <= algalonKill.start).length;
const bigNights = midweek25.map(algalonPulls).filter((rows) => rows.length > 0);
const average = (rows: { ms: number }[]) => mean(rows.map((p) => p.ms));
const longest = (rows: { ms: number }[]) => Math.max(...rows.map((p) => p.ms));

// A before-and-after figure. The arrow is the direction, the colour is whether that is good.
const tick = (label: string, from: number, to: number, better: "lower" | "higher", show: (n: number) => string | number = (n) => n) => ({
  label,
  from: show(from),
  to: show(to),
  up: to > from,
  good: better === "lower" ? to < from : to > from,
});

// Each step shades its stretch of the chart, and the four stretches cover every raid once.
const story = [
  {
    when: "September 10 to October 8",
    from: "2026-09-07",
    to: "2026-10-15",
    title: "Two teams learn the raid",
    text: "Both 25-player raids start on normal and add bosses each week. The 10-player groups try hard modes from the first night.",
    ticks: [
      tick("Midweek 25 bosses", midweek25[0].kills, on(midweek25, "2026-10-08").kills, "higher"),
      tick("Sunday 25 bosses", sunday25[0].kills, on(sunday25, "2026-10-04").kills, "higher"),
      tick("Midweek 10 hard kills", hardKills(midweek10[0]), most(midweek10, "2026-10-15"), "higher"),
    ],
  },
  {
    when: "October 22 and 29",
    from: "2026-10-15",
    to: "2026-11-02",
    title: "The midweek team switches to hard modes",
    text: `Seven hard-mode kills in 25-player on October 22 and all nine a week later, with ${on(midweek25, "2026-10-29").wipes} wipes each night. Its 10-player group gets eight.`,
    ticks: [
      tick("Midweek 25 hard kills", hardKills(on(midweek25, "2026-10-01")), hardKills(on(midweek25, "2026-10-29")), "higher"),
      tick("Midweek 25 wipes", on(midweek25, "2026-10-01").wipes, on(midweek25, "2026-10-29").wipes, "lower"),
      tick("Midweek 10 hard kills", most(midweek10, "2026-10-15"), hardKills(on(midweek10, "2026-10-26")), "higher"),
    ],
  },
  {
    when: "November",
    from: "2026-11-02",
    to: "2026-11-30T12:00Z",
    title: "The Sunday team follows, and Algalon falls",
    text: `The Sunday 10 gets all nine hard modes on November 12 and pulls Algalon the same night. The midweek 10 kills him on November 23, on pull ${killPull}. Six days later the Sunday 25 has seven hard kills.`,
    ticks: [
      tick("Sunday 10 hard kills", hardKills(on(sunday10, "2026-10-29")), hardKills(on(sunday10, "2026-11-12")), "higher"),
      tick("Sunday 25 hard kills", hardKills(on(sunday25, "2026-11-08")), hardKills(on(sunday25, "2026-11-29")), "higher"),
      tick("Midweek 10 hard kills", hardKills(on(midweek10, "2026-10-26")), hardKills(on(midweek10, "2026-11-23")), "higher"),
    ],
  },
  {
    when: "December",
    from: "2026-11-30T12:00Z",
    to: "2026-12-13",
    title: "The 25 goes after Algalon",
    text: `${bigNights.flat().length} wipes over three nights and no kill yet. The pulls last about a minute longer than on the first night.`,
    ticks: [
      tick("Average pull", average(bigNights[0]), average(bigNights[2]), "higher", clock),
      tick("Longest pull", longest(bigNights[0]), longest(bigNights.slice(1).flat()), "higher", clock),
    ],
  },
];

const teams = [
  { name: "Midweek team", when: "Thursdays, about 01:00 UTC", big: midweek25, small: midweek10 },
  { name: "Sunday team", when: "Sundays, about 17:30 UTC", big: sunday25, small: sunday10 },
].map((team) => {
  const bigNames = namesOf(team.big);
  const smallNames = namesOf(team.small);
  return { ...team, bigNames, smallNames, shared: [...smallNames].filter((name) => bigNames.has(name)).length };
});
const crossers = [...namesOf([...midweek25, ...midweek10])].filter((name) => namesOf([...sunday25, ...sunday10]).has(name)).length;
const players = (items: Run[]) => Math.round(mean(items.map((run) => run.roster.length)));

function Teams() {
  return (
    <StudySection
      id="teams"
      title="Two teams, four raids a week"
      insight="The 10-player raids are the same people"
      takeaway={`${teams[0].shared} of the ${teams[0].smallNames.size} characters in the midweek 10s also raid its 25. Each team gets extra pulls on the same bosses every week. Only ${crossers} characters raided with both teams.`}
    >
      <ul className="divide-y divide-border border-y border-border sm:grid sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {teams.map(({ name, when, big, small, bigNames, smallNames }, i) => (
          <li key={name} className="py-4 sm:px-5 sm:first:pl-0 sm:last:pr-0">
            <p className="font-wow text-xl" style={{ color: groups[i * 2].color }}>{name}</p>
            <p className="text-xs text-muted-foreground">{when}</p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              {[
                { label: "25-player", items: big, names: bigNames, color: groups[i * 2].color },
                { label: "10-player", items: small, names: smallNames, color: groups[i * 2 + 1].color },
              ].map(({ label, items, names, color }) => (
                <div key={label}>
                  <p className="text-sm font-semibold">{label}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="text-sm font-semibold tabular-nums" style={{ color }}>{items.length} raids</span> · {names.size} characters
                  </p>
                  <div className="mt-2">
                    <Tally unit="players a night" groups={[{ name: "", color, count: players(items) }]} />
                  </div>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        A 10-player raid belongs to the team most of its characters raid 25-player with. Team names describe schedules in public reports. They are not official guild designations.
      </p>
    </StudySection>
  );
}

// Each finding points back at the section that shows it.
const findings = [
  { href: "#teams", title: "Two teams, one plan", text: `Two rosters with ${crossers} characters in common ran the same raid on different nights, each with a 25 and its own 10-player groups.` },
  { href: "#modes", title: "Small raids first", text: "Both teams had their hard modes in 10-player weeks before they took them into 25-player." },
  { href: "#wipes", title: "Mimiron was the wall", text: "More time went into failed Mimiron pulls than into Algalon." },
  { href: "#algalon", title: `Algalon took ${killPull} pulls`, text: `The midweek 10 killed him on its third night. The 25 is ${bigNights.flat().length} pulls in, and they run about a minute longer than at the start.` },
];

function Conclusion() {
  return (
    <StudySection
      id="conclusion"
      title="Conclusion"
      insight="Practice small, then scale up"
      takeaway="Zug Zug used its 10-player raids to learn each hard mode, then brought the same players into 25-player. Algalon is following the same path."
    >
      <div className="flex items-center gap-4 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/5 p-4 sm:gap-5">
        <img src="/case-studies/zug-zug-logo.webp" alt="Zug Zug guild logo" width={80} height={80} loading="lazy" className="size-16 shrink-0 sm:size-20" />
        <div>
          <p className="font-wow text-xl leading-tight text-[#e2b25a] sm:text-2xl">Normal mode to Algalon in eleven weeks.</p>
          <p className="mt-1 text-sm leading-6 text-foreground">
            {runs.length} raids, {hardTotal} hard-mode kills and {algalon.length} pulls on Algalon, across two teams.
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
  // The story step under the pointer. The chart shades its stretch of the season.
  const [step, setStep] = useState<(typeof story)[number] | null>(null);
  return (
    <StudyShell href={href} contents={contents} dataHref="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/zug-zug-ulduar/data">
      <StudySection
        id="overview"
        kind="info"
        insight="Two teams, named by raid night"
        takeaway="One roster raids 25-player on Thursdays around 01:00 UTC, the other on Sundays around 17:30 UTC. Each also runs 10-player groups. All dates are UTC."
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">Guild case study · ChromieCraft · 2026</p>
        <div className="mt-4 flex items-center gap-4 sm:gap-6">
          <img src="/case-studies/zug-zug-logo.webp" alt="Zug Zug guild logo" width={96} height={96} className="size-16 shrink-0 sm:size-24" />
          <h1 id="overview-title" className="font-wow text-3xl font-bold sm:text-5xl">
            How Zug Zug took two Ulduar teams from normal mode to Algalon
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
          From {day(runs[0].start)} through {day(runs[runs.length - 1].start)} we followed Zug Zug through {runs.length} Ulduar raids on ChromieCraft. This is what the logs show.
        </p>
        <h2 className="mt-8 font-wow text-xl">All {runs.length} Ulduar raids, by team</h2>
        <UlduarTimeline highlight={step} />
        <ol className="ml-1.5 mt-6 space-y-2 border-l border-white/15 pl-5" onMouseLeave={() => setStep(null)}>
          {story.map((item) => (
            <li key={item.title} className={`relative -mr-2 cursor-default rounded py-1.5 pr-2 ${item === step ? "bg-[#e2b25a]/[0.06]" : ""}`} onMouseEnter={() => setStep(item)} onClick={() => setStep(item)}>
              <span aria-hidden="true" className="absolute -left-[1.6rem] top-3 size-2.5 rounded-full bg-[#e2b25a]" />
              <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">{item.when}</p>
              <p className="font-wow text-xl">{item.title}</p>
              <p className="mt-1 text-sm leading-6 text-stone-300">{item.text}</p>
              <dl className="mt-2 grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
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
