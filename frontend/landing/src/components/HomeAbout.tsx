import { Blocks, Box, Check, ChevronRight, Clock, Filter, FlaskConical, Link, Lock, Skull, TriangleAlert, Trophy } from "lucide-react";
import { useState } from "react";
import { GitHubIcon } from "./BrandIcons";
import { HomeCaseStudies } from "./HomeCaseStudies";
import { SHOT_SIZES } from "../data/guideShots";

const points = [
  {
    title: "One Chronicle per server",
    body: "Every server changes talents, items and even bosses. So each one gets its own Chronicle, with its own rules and leaderboards.",
    links: [{ href: "/servers/", label: "See the server list →" }],
  },
  {
    title: "More than your best parse",
    body: "One great kill says little. Career ratings (Mastery, Peak and Renown) look at every kill a character has logged.",
    links: [],
  },
  {
    title: "Built in the open",
    body: "The source is on GitHub. Report bugs, suggest features, or run your own copy.",
    links: [
      { href: "https://github.com/Emyrk/chronicle", label: "View on GitHub", github: true },
      { href: "/self-hosting/", label: "Self-hosting terms →" },
    ],
  },
];

type Role = "who" | "ability" | "target" | "amount" | "plain";
const roleColors: Record<Role, string> = {
  who: "text-[#94c9e3]",
  ability: "text-[#e2b25a]",
  target: "text-red-300",
  amount: "text-emerald-300",
  plain: "text-stone-400",
};
const roleLabels = { who: "Who", ability: "Ability", target: "Target", amount: "Amount" };

type Part = [string, Role];
type Example = { time: string; parts: Part[]; details: [string, string][] };
const PLAYER = "0x0000000000";
const MOB = "0xF130003E5C00A1B2";
const exampleLines: Example[] = [
  {
    time: "20:31:07.412",
    parts: [["Mage’s", "who"], ["Frostbolt", "ability"], ["crits", "plain"], ["Skeletal Guard", "target"], ["for", "plain"], ["1,275 Frost damage.", "amount"]],
    details: [["Event", "Spell damage"], ["Result", "Critical hit"], ["Spell ID", "25304"], ["School", "Frost"], ["Source GUID", `${PLAYER}012A4F`], ["Target GUID", MOB]],
  },
  {
    time: "20:31:07.530",
    parts: [["Skeletal Guard", "who"], ["hits", "plain"], ["Tank", "target"], ["for", "plain"], ["1,204.", "amount"], ["(312 blocked)", "plain"]],
    details: [["Event", "Melee swing"], ["Result", "Hit, partial block"], ["Blocked", "312"], ["School", "Physical"], ["Source GUID", MOB], ["Target GUID", `${PLAYER}00F3C1`]],
  },
  {
    time: "20:31:07.618",
    parts: [["Priest’s", "who"], ["Flash Heal", "ability"], ["heals", "plain"], ["Tank", "target"], ["for", "plain"], ["912.", "amount"]],
    details: [["Event", "Heal"], ["Result", "Hit"], ["Spell ID", "10917"], ["Source GUID", `${PLAYER}01B77E`], ["Target GUID", `${PLAYER}00F3C1`]],
  },
  {
    time: "20:31:07.890",
    parts: [["Rogue", "who"], ["hits", "plain"], ["Skeletal Guard", "target"], ["for", "plain"], ["318.", "amount"], ["(glancing)", "plain"]],
    details: [["Event", "Melee swing"], ["Result", "Glancing blow"], ["School", "Physical"], ["Source GUID", `${PLAYER}020D19`], ["Target GUID", MOB]],
  },
  {
    time: "20:31:07.944",
    parts: [["Skeletal Guard", "who"], ["attacks.", "plain"], ["Tank", "target"], ["parries.", "plain"]],
    details: [["Event", "Melee swing"], ["Result", "Parry"], ["Damage", "0"], ["Source GUID", MOB], ["Target GUID", `${PLAYER}00F3C1`]],
  },
  {
    time: "20:31:08.021",
    parts: [["Tank", "who"], ["gains", "plain"], ["Shield Block.", "ability"]],
    details: [["Event", "Aura gained"], ["Kind", "Buff"], ["Spell ID", "2565"], ["Target GUID", `${PLAYER}00F3C1`]],
  },
  {
    time: "20:31:08.377",
    parts: [["Skeletal Guard", "target"], ["dies.", "plain"]],
    details: [["Event", "Unit died"], ["Target GUID", MOB]],
  },
];

const rawEvents = [
  "Mage’s Frostbolt hits Skeletal Guard for 850 Frost damage.",
  "Skeletal Guard hits Tank for 1,204.",
  "Priest’s Flash Heal heals Tank for 912.",
  "Rogue’s Sinister Strike crits Skeletal Guard for 742.",
  "Tank gains Shield Block.",
  "Warlock’s Corruption ticks Skeletal Guard for 137 Shadow damage.",
  "Skeletal Guard attacks. Tank parries.",
  "Hunter’s Auto Shot hits Skeletal Guard for 391.",
  "Druid’s Rejuvenation heals Tank for 244.",
  "Warrior’s Bloodthirst hits Skeletal Guard for 688.",
  "Shield Block fades from Tank.",
  "Skeletal Guard dies.",
];
/** Enough lines to fill the panel; the fade at the bottom implies the rest. */
const rawLines = Array.from({ length: 30 }, (_, i) => {
  const ms = 7412 + i * 173;
  return `20:31:${String(Math.floor(ms / 1000)).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}  ${rawEvents[i % rawEvents.length]}`;
});

type ShotName = keyof typeof SHOT_SIZES;
const built: { name: ShotName; alt: string; title: string; body: string }[] = [
  { name: "damage-taken", alt: "The Damage Taken panel ranking players by damage received.", title: "Panels", body: "One question each: damage done, healing, deaths, buffs, casts." },
  { name: "line-chart", alt: "A line chart of damage done, damage taken and healing across a raid.", title: "Line charts", body: "See when it happened, not just how much." },
  { name: "summary-layout", alt: "A report layout with a line chart, map, Damage Done and Healing Done panels side by side.", title: "Layouts", body: "Put panels side by side and save the arrangement." },
  { name: "leaderboards", alt: "A leaderboard of the best damage per second in Molten Core, listing player, spec, duration and guild.", title: "Leaderboards", body: "The best damage and healing in every raid, by player and spec." },
  { name: "speedruns", alt: "Speed run boards for five raids, each listing the three fastest guilds and their clear times.", title: "Speed runs", body: "The fastest clears of each raid, guild against guild." },
];

/** A cropped screenshot of the real Chronicle UI; see scripts/capture-guide-shots.mjs. */
function Shot({ name, alt, className }: { name: ShotName; alt: string; className: string }) {
  return <img src={`/guide-shots/${name}.webp`} {...SHOT_SIZES[name]} alt={alt} loading="lazy" className={className} />;
}

const basics = [
  "Damage done", "Damage taken", "Healing and overhealing", "Absorbs",
  "Deaths", "Dispels", "Interrupts", "Buffs and debuffs",
  "Spell casts", "Consumables", "Resists and avoidance", "Loot",
];

const features = [
  { icon: Box, title: "3D replay", body: "Watch the pull play back on the raid’s own map." },
  { icon: Skull, title: "Death recap", body: "The last 30 seconds before every death: health, hits and heals." },
  { icon: Clock, title: "Timeline", body: "Every cast for each player, second by second." },
  { icon: Filter, title: "Filters", body: "AND, OR and NOT across abilities, players, targets and hit types." },
  { icon: FlaskConical, title: "Consumes and cooldowns", body: "Who used what, and when." },
  { icon: Trophy, title: "Career ratings", body: "Mastery, Peak and Renown across every logged kill, not just the best one." },
  { icon: Blocks, title: "Custom panels", body: "Build your own analysis and install it into the same report." },
  { icon: Link, title: "One link", body: "Panels, filters and time range travel together when you share." },
];

const steps = [
  ["Record", "Log your raid while you play."],
  ["Upload", "Chronicle reads it with your server’s rules and splits it into boss pulls."],
  ["Review", "Filter by player, target and ability. Replay the fight. Compare kills."],
];

export function HomeAbout() {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(0);
  const [locked, setLocked] = useState<number | null>(null);
  const shown = locked ?? hovered;
  const [tab, setTab] = useState(0);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
      <section>
        <h2 className="font-wow text-3xl font-bold text-foreground sm:text-4xl">What is a combat log?</h2>
        <p className="mt-3 max-w-2xl text-lg leading-8 text-stone-300">
          A <strong className="font-semibold text-foreground">built-in feature of the World of Warcraft client</strong>. Turn it on and the game itself writes a text file as you fight, one line for everything that happens.
        </p>

        <figure className="mt-8 overflow-hidden rounded-lg border border-border bg-card">
          <figcaption className="border-b border-border px-5 py-3 text-sm">
            <span className="font-semibold text-[#e2b25a]">Lines from a combat log</span>
            <span className="text-muted-foreground"> · the same text you see in the Combat Log tab of your chat window in game</span>
          </figcaption>
          <ul className="p-3 font-mono text-sm sm:text-base">
            {exampleLines.map(({ time, parts }, i) => (
              <li key={time}>
                <button
                  type="button"
                  aria-pressed={i === locked}
                  onMouseEnter={() => setHovered(i)}
                  onFocus={() => setHovered(i)}
                  onClick={() => { setLocked(i === locked ? null : i); setOpen(true); }}
                  className={`flex w-full cursor-pointer flex-wrap items-center gap-x-2 rounded px-2 py-1 text-left outline-none focus-visible:ring-1 focus-visible:ring-[#e2b25a] ${i === locked ? "bg-[#e2b25a]/15" : i === shown && open ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"}`}
                >
                  <span className="text-stone-500">{time}</span>
                  {parts.map(([text, role]) => (
                    <span key={text} className={roleColors[role]}>{text}</span>
                  ))}
                  {i === locked && <Lock aria-label="Locked" className="ml-auto h-3.5 w-3.5 text-[#e2b25a]" />}
                </button>
              </li>
            ))}
          </ul>
          <div className="hidden border-t border-border bg-black/20 sm:block">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="flex w-full items-center gap-2 px-5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            >
              <ChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
              Extra data on each line
              {open && <span className="hidden font-normal normal-case tracking-normal sm:inline">· hover a line, click to lock it</span>}
            </button>
            {open && (
              <dl aria-live="polite" className="flex flex-wrap gap-x-6 gap-y-1 px-5 pb-3 text-sm">
                {exampleLines[shown].details.map(([label, value]) => (
                  <div key={label} className="flex gap-2">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-mono text-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-5 py-3 text-xs uppercase tracking-wide">
            <li className="text-stone-500">When</li>
            {Object.entries(roleLabels).map(([role, label]) => (
              <li key={role} className={roleColors[role as Role]}>{label}</li>
            ))}
          </ul>
        </figure>
        <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#e2b25a]" />
          <span>Every version of WoW writes its log in a different format. <span className="font-semibold text-foreground">Chronicle handles them all.</span></span>
        </p>

        <h3 className="mt-12 text-xl font-semibold text-foreground">From a log to a Chronicle report</h3>
        <div className="mt-5 grid items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
          <figure className="flex min-w-0 flex-col">
            <figcaption className="mb-2 text-sm font-semibold text-muted-foreground">Raw log · hundreds of thousands of lines a night</figcaption>
            <div className="relative min-h-64 flex-1 overflow-hidden rounded-lg border border-border bg-card">
              <pre aria-hidden="true" className="absolute inset-0 overflow-hidden p-4 font-mono text-xs leading-6 text-stone-500 [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
                {rawLines.join("\n")}
              </pre>
            </div>
          </figure>
          <div aria-hidden="true" className="flex items-center justify-center text-3xl text-[#e2b25a]">
            <span className="hidden md:inline">→</span>
            <span className="md:hidden">↓</span>
          </div>
          <figure className="min-w-0">
            <figcaption className="mb-2 text-sm font-semibold text-muted-foreground">The same fight in Chronicle</figcaption>
            <div className="max-h-80 overflow-hidden rounded-lg border border-border [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
              <Shot name="damage-done" alt="The Damage Done panel of a Chronicle report, ranking players by damage." className="block h-auto w-full" />
            </div>
          </figure>
        </div>

        <ol className="mt-8 grid gap-6 sm:grid-cols-3">
          {steps.map(([title, body], i) => (
            <li key={title} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e2b25a] font-semibold text-[#e2b25a]">{i + 1}</span>
              <div>
                <p className="font-semibold text-foreground">{title}</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ol>

        <h3 className="mt-12 text-xl font-semibold text-foreground">What Chronicle builds from it</h3>
        {/* Phones swipe through the five as a gallery; wider screens pick from a list. */}
        <ul className="-mx-4 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:hidden">
          {built.map(({ name, alt, title, body }) => (
            <li key={title} className="w-[85%] max-w-md shrink-0 snap-center overflow-hidden rounded-lg border border-border bg-card">
              <div className="aspect-[730/420] overflow-hidden border-b border-border">
                <Shot name={name} alt={alt} className="h-full w-full object-cover object-left-top" />
              </div>
              <div className="px-4 py-3">
                <p className="font-semibold text-[#e2b25a]">{title}</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-5 hidden items-start gap-4 lg:grid lg:grid-cols-[18rem_1fr]">
          <div role="tablist" aria-label="What Chronicle builds" className="grid gap-1">
            {built.map(({ title, body }, i) => (
              <button
                key={title}
                type="button"
                role="tab"
                aria-selected={i === tab}
                onClick={() => setTab(i)}
                className={`cursor-pointer rounded-lg border-l-2 px-4 py-3 text-left outline-none focus-visible:ring-1 focus-visible:ring-[#e2b25a] ${i === tab ? "border-[#e2b25a] bg-card" : "border-transparent hover:bg-white/[0.04]"}`}
              >
                <span className={`block font-semibold ${i === tab ? "text-[#e2b25a]" : "text-foreground"}`}>{title}</span>
                <span className="mt-1 block text-sm leading-6 text-muted-foreground">{body}</span>
              </button>
            ))}
          </div>
          <div role="tabpanel" className="aspect-[730/420] min-w-0 overflow-hidden rounded-lg border border-border bg-card">
            <Shot key={built[tab].name} name={built[tab].name} alt={built[tab].alt} className="h-full w-full object-cover object-left-top" />
          </div>
        </div>


        <h3 className="mt-12 text-xl font-semibold text-foreground">Features</h3>
        <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-[#e2b25a]">The basics, for every player and every pull</p>
        <ul className="mt-3 grid grid-cols-2 gap-x-8 gap-y-2 text-stone-200 sm:grid-cols-3 lg:grid-cols-4">
          {basics.map((name) => (
            <li key={name} className="flex items-center gap-2">
              <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[#e2b25a]" />
              {name}
            </li>
          ))}
        </ul>
        <p className="mt-8 text-xs font-semibold uppercase tracking-wide text-[#e2b25a]">Beyond the meters</p>
        <ul className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex gap-3">
              <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[#e2b25a]" />
              <div>
                <p className="font-semibold text-foreground">{title}</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <HomeCaseStudies />
      <section className="mt-12 border-t border-border pt-12">
        <h2 className="font-wow text-2xl font-bold sm:text-3xl">What makes Chronicle different</h2>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          {points.map(({ title, body, links }) => (
            <div key={title}>
              <h3 className="font-semibold text-foreground">{title}</h3>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{body}</p>
              <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
                {links.map(({ href, label, github }: { href: string; label: string; github?: boolean }) => (
                  <a key={href} href={href} className="inline-flex items-center gap-1.5 text-[#94c9e3] underline-offset-4 hover:underline">
                    {github && <GitHubIcon className="h-4 w-4" />}
                    {label}
                  </a>
                ))}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-sm text-muted-foreground">
          <a href="/about/" className="text-primary underline underline-offset-4 hover:text-foreground">More about Chronicle</a>
          {" · "}
          <a href="/warcraft-logs/" className="text-primary underline underline-offset-4 hover:text-foreground">How it compares to Warcraft Logs</a>
        </p>
      </section>
    </div>
  );
}
