import { StudySection } from "./StudySection";
import { ClassComp, Compare, Consumables, History, RouteMap, SavedTable, StudyShell, asOf, min, whole, type ConsumableChoices, type RaidMap } from "./SpeedrunStudy";
import { skullEmoji as study } from "../data/skullEmojiMc";
import { clock, stateColor } from "../data/speedrunStudy";

const GUILD = "Skull Emoji";
const { seconds: SECONDS, best, board, bosses, typical, normal, fastest, others, minutes, moving, stops } = study;

const contents = [
  ["overview", "Overview"],
  ["route", "Route"],
  ["time", "Where time goes"],
  ["movement", "Between pulls"],
  ["consumables", "Consumables"],
  ["push", "The push"],
  ["conclusion", "Conclusion"],
];

const map: RaidMap = { name: "Molten Core", src: "/case-studies/molten-core-map.webp", width: 1600, height: 1320, positions: "/case-studies/skull-emoji-mc-positions.json" };

const saved = { idle: typical.idle - best.idle, trash: typical.trash - best.trash, boss: typical.boss - best.boss };
const southFirst = board.filter((r) => r.southFirst);
const southTop = board.slice(0, 10).filter((r) => r.southFirst).length;

// Movement is sampled every two seconds, so apply its shares to the run's exact minutes.
const movingIdle = (best.idle * (moving.idle ?? 0)) / (minutes.idle ?? 1);
const standing = best.idle - movingIdle;
const movingTrash = (best.trash * (moving.trash ?? 0)) / (minutes.trash ?? 1);
const [longest] = stops;
const nextBoss = (seconds: number) => bosses.find((boss) => boss.start >= seconds)?.name;

// Other guilds whose best run beats this guild's normal night.
const fasterGuilds = board.filter((r) => r.total < normal.total && r.slug !== best.slug).length;

const consumables: ConsumableChoices = {
  byClass: ["Elixir of the Mongoose", "Dreamshard Elixir", "Greater Arcane Elixir"],
  notable: [
    ["Swiftness of Zanza", "Ten players take the run-speed Zanza, in a raid that spends most of its time out of combat running."],
    ["Goblin Sapper Charge", "23 thrown, 19 of them in boss fights with adds: Majordomo, Garr and Sulfuron."],
    ["Potion of Quickness", "30 drunk, 29 of them on bosses."],
  ],
};

const findings = [
  { href: "#route", title: "The route is south first", text: `${southTop} of the 10 fastest guilds kill Garr before Lucifron. Most guilds do the opposite.` },
  { href: "#time", title: "The gap is between the fights", text: `Of ${whole(saved.idle + saved.trash + saved.boss)} minutes saved on a typical guild, ${whole(saved.idle)} are out of combat.` },
  { href: "#movement", title: "The raid does not stop", text: `It stood still out of combat for ${min(standing)} minutes of the whole run.` },
  { href: "#push", title: "It was a push", text: `The guild's normal Molten Core is about ${whole(normal.total)} minutes. The record is ${whole(normal.total - fastest.total)} minutes faster.` },
];


export function SkullEmojiPage() {
  return (
    <StudyShell href="/case-studies/skull-emoji-molten-core/" contents={contents} dataHref="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/skull-emoji-molten-core/data">
          <StudySection
            id="overview"
            kind="info"
            insight="How the time is split"
            takeaway="A boss fight runs from the pull to the kill. Trash is every other fight. Out of combat is the time between fights: running, drinking, buffing and waiting."
          >
            <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">Guild case study · OctoWoW / N'Zoth · Nov 22, 2026</p>
            <div className="mt-4 flex items-center gap-4 sm:gap-6">
              <img src="/case-studies/skull-emoji-logo.webp" alt="Skull Emoji guild logo" width={96} height={96} className="size-16 shrink-0 sm:size-24" />
              <h1 id="overview-title" className="font-wow text-3xl font-bold sm:text-5xl">
                How Skull Emoji clears Molten Core in {whole(SECONDS / 60)} minutes
              </h1>
            </div>
            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
              {[
                ["Clear time", clock(SECONDS)],
                ["Leaderboard", `#1 of ${board.length}`],
                ["Players", best.players],
                ["Bosses", bosses.length],
                ["Wipes", 0],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="font-wow text-3xl">{value}</dd>
                </div>
              ))}
            </dl>
            <ClassComp study={study} />
            <p className="mt-6 max-w-3xl leading-7 text-foreground">
              The fastest Molten Core on OctoWoW took {clock(SECONDS)} from the first pull to Ragnaros. A typical guild's best is {whole(typical.total)} minutes. This study follows
              the run on the map and finds where the other {whole(typical.total - best.total)} minutes went.
            </p>
            <a
              href={study.report}
              className="mt-5 inline-flex items-center gap-2.5 rounded-lg border border-[#e2b25a]/70 bg-[#e2b25a]/10 py-2 pl-2.5 pr-4 text-sm font-semibold hover:bg-[#e2b25a]/20"
            >
              <img src="/chronicle-logo.png" alt="" width={28} height={28} className="size-7 object-contain" />
              View the run on Chronicle
            </a>
          </StudySection>

          <StudySection
            id="route"
            title="The route"
            insight="Fast guilds go south first"
            takeaway={`${southTop} of the 10 fastest guilds kill Garr before Lucifron. Across all ${board.length} guilds, ${board.length - southFirst.length} go north first.`}
          >
            <RouteMap study={study} map={map} />
            <p className="mt-5 leading-7 text-foreground">
              The first boss sets the tone. Incindis is pulled out of his room and killed on the path south, so the raid never leaves the faster route to reach him.
            </p>
          </StudySection>

          <StudySection
            id="time"
            title="Where the time goes"
            insight="The gap is between the fights"
            takeaway="Killing bosses faster explains the smallest part of the gap. Most of it is time out of combat, and the rest is trash that a fast raid skips or pulls together."
          >
            <Compare study={study} guild={GUILD} />
            <SavedTable study={study} guild={GUILD} />
            <p className="mt-5 leading-7 text-foreground">
              The trash saving comes from two things. Skull Emoji skips trash: it killed {best.mobs} trash mobs, where a typical guild kills {whole(typical.mobs)}. It also combines packs: those mobs
              died in {best.pulls} fights, about {min(best.mobs / best.pulls)} mobs a fight, against {whole(typical.pulls)} fights of {min(typical.mobs / typical.pulls)} for a typical guild.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">A typical guild is the middle of the {board.length} guilds on the leaderboard, each counted by its fastest run.</p>
          </StudySection>

          <StudySection
            id="movement"
            title="Between pulls"
            insight="Out of combat means running"
            takeaway="The raid does not gather, buff and count down. It is already moving to the next pack when the last one dies, and the pull happens when it arrives."
          >
            <div className="flex h-9 overflow-hidden rounded text-xs font-bold text-[#141312]">
              <div className="flex items-center justify-center" style={{ width: `${(100 * movingIdle) / best.idle}%`, background: stateColor.idle }}>
                Moving · {min(movingIdle)} min
              </div>
              <div className="flex flex-1 items-center justify-center bg-[#e07a5f]">Still · {min(standing)} min</div>
            </div>
            <p className="mt-5 leading-7 text-foreground">
              Of {min(best.idle)} minutes out of combat, the raid was moving for {min(movingIdle)} and standing still for {min(standing)}. The longest stop was{" "}
              {longest[1] - longest[0]} seconds, before {nextBoss(longest[0])}, and most of it is not a choice: the raid has to wait while his scene plays before the fight can start.
            </p>
            <p className="mt-3 leading-7 text-foreground">
              It also fights on the move: the raid was travelling for {min(movingTrash)} of its {min(best.trash)} minutes of trash.
            </p>
          </StudySection>

          <StudySection
            id="consumables"
            title="Consumables"
            insight="Everyone comes prepared"
            takeaway="Consumables are not left to the top damage dealers. Every player in the raid used several, and most used a flask for a raid that lasts half an hour."
          >
            <Consumables study={study} choices={consumables} />
          </StudySection>

          <StudySection
            id="push"
            title="How much of a push it was"
            insight="A speedrun is an event"
            takeaway="This is not the guild's weekly clear. The record was a push, and the nights around it look different. Its normal night is still faster than most guilds' best."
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
            <History study={study} raid="Molten Core" />
            <p className="mt-5 leading-7 text-foreground">
              Across its other {others.length} logged runs, Skull Emoji's normal Molten Core takes {clock(normal.total * 60)}. On a normal night it spends{" "}
              {min(normal.idle)} minutes out of combat, {min(normal.trash)} on trash and {min(normal.boss)} on bosses. In the push those were {min(fastest.idle)}, {min(fastest.trash)} and{" "}
              {min(fastest.boss)}.
            </p>
            <p className="mt-3 leading-7 text-foreground">
              Only {fasterGuilds} other guilds have a best run faster than that normal night.
            </p>
          </StudySection>

          <StudySection
            id="conclusion"
            title="Conclusion"
            insight="Coordination, dedication and preparation"
            takeaway="A speedrun is a display of all three: a raid that agrees on a route, shows up prepared and moves together."
          >
            <div className="flex items-center gap-4 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/5 p-4 sm:gap-5">
              <img src="/case-studies/skull-emoji-logo.webp" alt="Skull Emoji guild logo" width={80} height={80} loading="lazy" className="size-16 shrink-0 sm:size-20" />
              <div>
                <p className="font-wow text-xl leading-tight text-[#e2b25a] sm:text-2xl">Skull Emoji holds the fastest Molten Core on OctoWoW.</p>
                <p className="mt-1 text-sm leading-6 text-foreground">
                  {clock(SECONDS)}, with {best.players} players and no wipes. Leaderboard as of {asOf.format(Date.parse(study.fetched))}.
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
