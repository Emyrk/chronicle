import type { ReactNode } from "react";
import { caseStudies } from "../data/caseStudies";
import { cleave } from "../data/cleaveBwl";
import { median, stateColor, stateLabel } from "../data/speedrunStudy";
import { min } from "./SpeedrunStudy";
import { firsts, groups, hardBosses, shortBoss } from "../data/ulduar";

const caption = "text-sm font-semibold text-foreground";
const note = "mt-4 text-xs leading-5 text-muted-foreground";

const topTen = cleave.board.slice(0, 10);
const times = (["boss", "trash", "idle"] as const).map((state) => ({
  state,
  cleave: cleave.best[state],
  topTen: median(topTen.map((run) => run[state])),
}));
const longest = Math.max(...times.flatMap((time) => [time.cleave, time.topTen]));

/** Cleave's minutes in each part of the raid, against the middle of the ten fastest guilds. */
function CleaveTimes() {
  return (
    <figure>
      <figcaption className={caption}>Minutes in each part of the raid</figcaption>
      <div className="mt-4 space-y-4 text-sm">
        {times.map((time) => (
          <div key={time.state}>
            <p>{stateLabel[time.state]}</p>
            {[
              { who: "Cleave", minutes: time.cleave, color: stateColor[time.state] },
              { who: "Top ten", minutes: time.topTen, color: "#78716c" },
            ].map(({ who, minutes, color }) => (
              <div key={who} className="mt-1 grid grid-cols-[3.75rem_1fr_2.25rem] items-center gap-2">
                <span className="text-xs text-muted-foreground">{who}</span>
                <span aria-hidden="true" className="h-3 rounded-sm" style={{ width: `${(100 * minutes) / longest}%`, background: color }} />
                <span className="text-right tabular-nums">{min(minutes)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className={note}>Top ten is the median of the ten fastest guilds, Cleave included, on December 16, 2026.</p>
    </figure>
  );
}

const DAY = 86_400_000;
// Dates and ranks come from case-studies/welf/data (loot.csv and molten_core_kills.csv).
const swordEvents = [
  { iso: "2026-08-23", date: "Aug 23", text: "Obsidian Edged Blade", rank: false },
  { iso: "2026-10-11", date: "Oct 11", text: "Rank 1 of 1,223 on Sulfuron Harbinger", rank: true },
  { iso: "2026-11-01", date: "Nov 1", text: "Rank 1 of 1,439 on Golemagg", rank: true },
  { iso: "2026-12-13", date: "Dec 13", text: "Bonereaver’s Edge", rank: false },
];
const swordStart = Date.parse(swordEvents[0].iso);
const swordSpan = Date.parse(swordEvents[swordEvents.length - 1].iso) - swordStart;
const dot = (rank: boolean) => `size-3 shrink-0 rounded-full ${rank ? "bg-[#e5cc80]" : "border-2 border-[#94c9e3] bg-card"}`;

/** Welf's sixteen weeks between swords, to scale, with the two rank 1 kills. */
function WelfTimeline() {
  return (
    <figure>
      <figcaption className={caption}>Sixteen weeks between swords</figcaption>
      <div aria-hidden="true" className="relative mx-1.5 mt-6 h-3">
        <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-stone-500" />
        {swordEvents.map((event) => (
          <span
            key={event.iso}
            className={`absolute top-0 -translate-x-1/2 ${dot(event.rank)}`}
            style={{ left: `${(100 * (Date.parse(event.iso) - swordStart)) / swordSpan}%` }}
          />
        ))}
      </div>
      <ol className="mt-5 space-y-2 text-sm">
        {swordEvents.map((event) => (
          <li key={event.iso} className="grid grid-cols-[0.75rem_3.25rem_1fr] gap-x-2">
            <span aria-hidden="true" className={`mt-1 ${dot(event.rank)}`} />
            <time dateTime={event.iso} className="tabular-nums text-muted-foreground">{event.date}</time>
            <span>{event.text}</span>
          </li>
        ))}
      </ol>
      <p className={note}>Ranks are among Fury Warrior kills of that boss on OctoWoW, read December 16, 2026.</p>
    </figure>
  );
}

const utcDay = (iso: string) => Date.parse(iso.slice(0, 10));
/** Days from a team's first 10-player hard-mode kill of each boss to its first in 25-player. */
const ulduarTeams = (["tuggin", "zeug"] as const).map((team) => {
  const first = (size: string) => firsts[groups.findIndex((group) => group.team === team && group.size === size)];
  const [ten, twentyFive] = [first("10"), first("25")];
  return {
    name: team === "tuggin" ? "Tuggin n Zuggin" : "zEUg zEUg",
    color: groups.find((group) => group.team === team)!.color,
    leads: hardBosses.map((boss) => {
      const [small, large] = [ten.get(boss), twentyFive.get(boss)];
      return small && large ? (utcDay(large.start) - utcDay(small.start)) / DAY : null;
    }),
  };
});
const longestLead = Math.max(...ulduarTeams.flatMap((team) => team.leads.map((lead) => Math.abs(lead ?? 0))));

function UlduarLeads() {
  return (
    <figure>
      <figcaption className={caption}>Days the 10-player hard mode came first</figcaption>
      <table className="mt-3 w-full table-fixed text-left text-xs sm:text-sm">
        <thead className="align-bottom text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-[36%] pb-2 font-normal">Boss</th>
            {ulduarTeams.map((team) => <th key={team.name} scope="col" className="pb-2 pl-2 font-normal">{team.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {hardBosses.map((boss, i) => (
            <tr key={boss} className="border-t border-border">
              <th scope="row" className="py-1.5 font-normal">{shortBoss(boss)}</th>
              {ulduarTeams.map(({ name, color, leads }) => {
                const lead = leads[i];
                return (
                  <td key={name} className="py-1.5 pl-2">
                    {lead === null ? <span className="text-muted-foreground">10 only</span> : (
                      <span className="flex items-center gap-2">
                        <span className="w-5 shrink-0 text-right tabular-nums">{lead < 0 ? `−${-lead}` : lead}</span>
                        <span aria-hidden="true" className="min-w-0 flex-1">
                          <span
                            className="block h-2.5 rounded-sm border"
                            style={{ width: `${(100 * Math.abs(lead)) / longestLead}%`, borderColor: color, background: lead < 0 ? "transparent" : color }}
                          />
                        </span>
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className={note}>
        −4 means the 25-player kill came four days earlier. “10 only” means no 25-player hard-mode kill was recorded by December 17, 2026.
      </p>
    </figure>
  );
}

const insights: { href: string; title: string; body: string; link: string; visual: ReactNode }[] = [
  {
    href: "/case-studies/cleave-blackwing-lair/",
    title: "Where do you save time in a 35-minute Blackwing Lair?",
    body: "When we looked at the fastest Blackwing Lair clear on OctoWoW, we expected to see some outrageously fast boss kills. What stood out instead was how much less time Cleave spent out of combat. They were constantly on the move, making their way through the raid with very little downtime.",
    link: "Follow the run on the map",
    visual: <CleaveTimes />,
  },
  {
    href: "/case-studies/welf/",
    title: "What happens when your weapon refuses to drop?",
    body: "For sixteen weeks, Welf went into Molten Core with an Obsidian Edged Blade and came out without a Bonereaver’s Edge. Somewhere along the way, he managed to put up the highest recorded Fury Warrior damage on two different bosses. By the time the sword finally dropped, six weeks had passed since his second rank one. We went back through his logs to see how his performance changed along the way.",
    link: "Read Welf’s story",
    visual: <WelfTimeline />,
  },
  {
    href: "/case-studies/zug-zug-ulduar/",
    title: "Learning Ulduar, ten players at a time",
    body: "Zug Zug runs two raid teams on ChromieCraft, each taking on Ulduar in both 10-player and 25-player groups. Across 15 weeks of raiding, the smaller groups almost always got there first. It must be easier to organize 10 players than 25. The larger groups eventually caught up on most fights, but how long that took varied quite a bit. Could the time it takes to bring the other 15 players up to speed tell us something about the difficulty of each fight?",
    link: "See both teams’ progress",
    visual: <UlduarLeads />,
  },
];

/** The home page's case study section: one finding from each hand-picked study, and a link to the rest. */
export function HomeCaseStudies() {
  return (
    <section aria-labelledby="insights-title" className="mt-12 border-t border-border pt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="insights-title" className="font-wow text-2xl font-bold sm:text-3xl">Insights from the logs</h2>
        <a href="/case-studies/" className="text-sm font-semibold text-[#94c9e3] underline-offset-4 hover:underline">
          All case studies →
        </a>
      </div>
      <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">What we found when we followed real guilds and players through their combat logs.</p>
      <div className="mt-6 space-y-4">
        {insights.map(({ href, title, body, link, visual }) => {
          const study = caseStudies.find((entry) => entry.href === href)!;
          return (
            <article key={href} className="grid gap-8 rounded-lg border border-border bg-card p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-12">
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <img src={study.logo} alt="" width={48} height={48} loading="lazy" className="size-12 shrink-0 rounded-lg object-cover" />
                  <p className="text-sm text-[#e2b25a]">{study.eyebrow}</p>
                </div>
                <h3 className="mt-4 font-wow text-2xl leading-tight">{title}</h3>
                <p className="mt-3 max-w-2xl leading-7 text-stone-300">{body}</p>
                <a href={href} className="mt-4 inline-block font-semibold text-[#94c9e3] underline underline-offset-4 hover:text-white">
                  {link} →
                </a>
              </div>
              {visual}
            </article>
          );
        })}
      </div>
    </section>
  );
}
