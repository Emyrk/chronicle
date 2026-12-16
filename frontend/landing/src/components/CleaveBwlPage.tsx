import { StudySection } from "./StudySection";
import { ClassComp, Compare, Consumables, History, RouteMap, SavedTable, StudyShell, asOf, min, whole, type ConsumableChoices, type Mark, type RaidMap } from "./SpeedrunStudy";
import { cleave as study } from "../data/cleaveBwl";
import { clock, split, stateColor } from "../data/speedrunStudy";

const GUILD = "Cleave";
const { seconds: SECONDS, best, board, bosses, typical, normal, fastest, others, consumed, consumers, minutes, moving, stops } = study;

const contents = [
  ["overview", "Overview"],
  ["route", "Route"],
  ["time", "Where time goes"],
  ["movement", "Between pulls"],
  ["consumables", "Consumables"],
  ["push", "The push"],
  ["conclusion", "Conclusion"],
];

const map: RaidMap = {
  name: "Blackwing Lair",
  src: "/case-studies/blackwing-lair-floor-3.webp", width: 1600, height: 1357, positions: "/case-studies/cleave-bwl-positions.json",
  // Blackwing Lair climbs over itself. Heights are world yards from the log.
  floors: [
    { name: "Lower floor", src: "/case-studies/blackwing-lair-floor-1.webp", below: 430 },
    { name: "Middle floor", src: "/case-studies/blackwing-lair-floor-2.webp", below: 470 },
    { name: "Upper floor", src: "/case-studies/blackwing-lair-floor-3.webp", below: Infinity },
  ],
};

// The two moments the raid drinks invisibility potions together, read from the log's consumable events.
const skips: Mark[] = [
  // Each runs from the first potion until the last one drunk wears off, or the next pull.
  { t: 386, until: 418, label: "Invisibility skip", note: "27 players invisible, walking past trash" },
  { t: 1344, until: 1383, label: "Invisibility skip", note: "26 players invisible, climbing to Ebonroc" },
];
const SKIPPERS = [27, 26];

const top10 = split(board.slice(0, 10));
const movingIdle = (best.idle * (moving.idle ?? 0)) / (minutes.idle ?? 1);
const standing = best.idle - movingIdle;
// The boss pulled within 25 seconds of a moment of the run, if any.
const nextBoss = (t: number) => bosses.find((boss) => boss.start >= t - 2 && boss.start <= t + 25)?.name;
const waits = stops.filter(([from, to]) => to - from >= 25).map(([from, to]) => ({ from, seconds: to - from, before: nextBoss(to) }));
const players = (name: string) => consumed.find((item) => item.name === name)?.players ?? 0;
// Other guilds whose best run beats this guild's normal night.
const fasterGuilds = board.filter((r) => r.total < normal.total && r.slug !== best.slug).length;

const consumables: ConsumableChoices = {
  byClass: ["Invisibility Potion", "Swiftness of Zanza", "Elixir of the Mongoose", "Dreamshard Elixir"],
  notable: [
    ["Invisibility Potion", "24 players drink one inside 2 seconds at 22:24, and the raid walks from Ezzel Darkbrewer to Ebonroc without a trash fight."],
    ["Lesser Invisibility Potion", "The cheaper potion covers most of the first skip, after Vaelastrasz: 21 of the 27 players use it."],
    ["Swiftness of Zanza", "13 players have the run-speed Zanza on before the first pull. 14 players use the stamina one."],
  ],
};

const findings = [
  { href: "#route", title: "Two invisibility skips", text: `${SKIPPERS[0]} and ${SKIPPERS[1]} players drink an invisibility potion together and walk past trash.` },
  { href: "#time", title: "Boss fights are the floor", text: `Cleave spends ${min(best.boss)} minutes on bosses. The ten fastest guilds spend ${min(top10.boss)}. The record comes from everything else.` },
  { href: "#consumables", title: "The whole raid buys in", text: `${players("Invisibility Potion")} of ${consumers.length} players carried invisibility potions, and ${players("Swiftness of Zanza")} took the run-speed Zanza.` },
  { href: "#push", title: "It was a push", text: `The guild's normal Blackwing Lair is about ${whole(normal.total)} minutes. The record is ${whole(normal.total - fastest.total)} minutes faster.` },
];

export function CleaveBwlPage() {
  return (
    <StudyShell href="/case-studies/cleave-blackwing-lair/" contents={contents} dataHref="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/cleave-blackwing-lair/data">
      <StudySection
        id="overview"
        kind="info"
        insight="How the time is split"
        takeaway="A boss fight runs from the pull to the kill. Trash is every other fight. Out of combat is the time between fights: running, drinking, buffing and waiting."
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">Guild case study · OctoWoW / N'Zoth · Dec 6, 2026</p>
        <div className="mt-4 flex items-center gap-4 sm:gap-6">
          <img src="/case-studies/cleave-logo.webp" alt="Cleave guild logo" width={96} height={96} className="size-16 shrink-0 rounded-lg object-cover sm:size-24" />
          <h1 id="overview-title" className="font-wow text-3xl font-bold sm:text-5xl">
            How Cleave clears Blackwing Lair in {whole(SECONDS / 60)} minutes
          </h1>
        </div>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Clear time", clock(SECONDS)],
            ["Leaderboard", `#1 of ${board.length}`],
            ["Players", best.players],
            ["Bosses", bosses.length],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-wow text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
        <ClassComp study={study} />
        <p className="mt-6 max-w-3xl leading-7 text-foreground">
          The fastest Blackwing Lair on OctoWoW took {clock(SECONDS)} from the first pull to Nefarian. A typical guild's best is {whole(typical.total)} minutes. This study follows the run on the map
          and finds where the other {whole(typical.total - best.total)} minutes went.
        </p>
        <a href={study.report} className="mt-5 inline-flex items-center gap-2.5 rounded-lg border border-[#e2b25a]/70 bg-[#e2b25a]/10 py-2 pl-2.5 pr-4 text-sm font-semibold hover:bg-[#e2b25a]/20">
          <img src="/chronicle-logo.png" alt="" width={28} height={28} className="size-7 object-contain" />
          View the run on Chronicle
        </a>
      </StudySection>

      <StudySection
        id="route"
        title="The route"
        insight="Two invisibility skips"
        takeaway="Blackwing Lair has one path, climbing three floors, so there is no route to choose. The choice is what to fight on it. Twice, nearly the whole raid goes invisible at the same moment and walks past the trash."
      >
        <RouteMap study={study} map={map} marks={skips} />
        <p className="mt-5 leading-7 text-foreground">
          The first skip comes {whole(skips[0].t - (bosses[1]?.end ?? 0))} seconds after Vaelastrasz dies: {SKIPPERS[0]} of {best.players} players drink an invisibility potion inside 35 seconds. The
          second is tighter. 24 players drink inside 2 seconds, {SKIPPERS[1]} in all, and the raid reaches Ebonroc from Ezzel Darkbrewer without a trash fight.
        </p>
      </StudySection>

      <StudySection
        id="time"
        title="Where the time goes"
        insight="Boss fights are the floor"
        takeaway="Razorgore and Nefarian run on a script, so boss time barely moves between fast guilds. The record is made on trash and between fights."
      >
        <Compare study={study} guild={GUILD} />
        <SavedTable study={study} guild={GUILD} />
        <p className="mt-5 leading-7 text-foreground">
          Cleave spends {min(best.boss)} minutes on bosses, the same as the middle of the ten fastest guilds ({min(top10.boss)}). Against that same group it spends {min(best.trash)} minutes on trash
          to their {min(top10.trash)}, and {min(best.idle)} out of combat to their {min(top10.idle)}.
        </p>
        <p className="mt-3 leading-7 text-foreground">
          It killed {best.mobs} trash mobs in {best.pulls} fights. A typical guild kills {whole(typical.mobs)} in {whole(typical.pulls)}.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          A typical guild is the middle of the {board.length} guilds on the leaderboard, each counted by its fastest run.
        </p>
      </StudySection>

      <StudySection
        id="movement"
        title="Between pulls"
        insight="Some of the standing is not a choice"
        takeaway={`Out of combat, the raid stands still for longer than it runs. ${waits.filter((wait) => wait.before).length} of its ${waits.length} longest stops come right before a boss pull, and some of that is a scripted event the raid has to wait out.`}
      >
        <div className="flex h-9 overflow-hidden rounded text-xs font-bold text-[#141312]">
          <div className="flex items-center justify-center" style={{ width: `${(100 * movingIdle) / best.idle}%`, background: stateColor.idle }}>
            Moving · {min(movingIdle)} min
          </div>
          <div className="flex flex-1 items-center justify-center bg-[#e07a5f]">Still · {min(standing)} min</div>
        </div>
        <h3 className="mt-6 text-sm font-semibold">Longest stops</h3>
        <ul className="mt-2 max-w-md divide-y divide-border text-sm">
          {waits.map((wait) => (
            <li key={wait.from} className="flex items-center gap-3 py-1.5">
              <span className="w-12 font-wow text-lg tabular-nums text-[#e07a5f]">{wait.seconds}s</span>
              <span className="text-foreground">{wait.before ? `before ${wait.before}` : "between trash packs"}</span>
              <span className="ml-auto tabular-nums text-muted-foreground">at {clock(wait.from)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 leading-7 text-foreground">Some bosses cannot be pulled until a scripted event finishes. No raid can save that time, so it is in every guild's run.</p>
        <p className="mt-2 text-sm text-muted-foreground">Still is the raid's middle position moving slower than 2.5 yards a second.</p>
      </StudySection>

      <StudySection
        id="consumables"
        title="Consumables"
        insight="A skip only works if everyone drinks"
        takeaway="One player without a potion pulls the pack the raid meant to walk past. The skips are in the log because almost the whole raid carried the potions and used them on the same call."
      >
        <Consumables study={study} choices={consumables} />
      </StudySection>

      <StudySection
        id="push"
        title="How much of a push it was"
        insight="A speedrun is an event"
        takeaway="This is not the guild's weekly clear. The record was a push, and the nights around it look different."
      >
        <dl className="mb-6 flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Normal night", clock(normal.total * 60)],
            ["The push", clock(SECONDS)],
            ["Faster by", `${whole((100 * (normal.total - fastest.total)) / normal.total)}%`],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-wow text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
        <History study={study} raid="Blackwing Lair" />
        <p className="mt-5 leading-7 text-foreground">
          Across its other {others.length} logged runs, Cleave's normal Blackwing Lair takes {clock(normal.total * 60)}. On a normal night it spends {min(normal.idle)} minutes out of combat,{" "}
          {min(normal.trash)} on trash and {min(normal.boss)} on bosses. In the push those were {min(fastest.idle)}, {min(fastest.trash)} and {min(fastest.boss)}.
        </p>
        <p className="mt-3 leading-7 text-foreground">
          {fasterGuilds} other guilds have a best run faster than that normal night.
        </p>
      </StudySection>

      <StudySection
        id="conclusion"
        title="Conclusion"
        insight="Coordination, dedication and preparation"
        takeaway="A speedrun is a display of all three: a raid that agrees on what to skip, shows up prepared and moves together."
      >
        <div className="flex items-center gap-4 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/5 p-4 sm:gap-5">
          <img src="/case-studies/cleave-logo.webp" alt="Cleave guild logo" width={80} height={80} loading="lazy" className="size-16 shrink-0 rounded-lg object-cover sm:size-20" />
          <div>
            <p className="font-wow text-xl leading-tight text-[#e2b25a] sm:text-2xl">Cleave holds the fastest Blackwing Lair on OctoWoW.</p>
            <p className="mt-1 text-sm leading-6 text-foreground">
              {clock(SECONDS)} with {best.players} players. Leaderboard as of {asOf.format(Date.parse(study.fetched))}.
            </p>
          </div>
        </div>
        <ol className="mt-5 space-y-4">
          {findings.map(({ href, title, text }, i) => (
            <li key={href} className="flex gap-4">
              <span aria-hidden="true" className="font-wow text-2xl leading-7 text-[#e2b25a]">
                {i + 1}
              </span>
              <p className="text-sm leading-6 text-foreground">
                <a href={href} className="font-semibold text-[#e2b25a] hover:underline">
                  {title}.
                </a>{" "}
                {text}
              </p>
            </li>
          ))}
        </ol>
      </StudySection>
    </StudyShell>
  );
}
