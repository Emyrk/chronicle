import { WelfJourney } from "./WelfJourney";
import { StudyShell } from "./SpeedrunStudy";
import { StudySection } from "./StudySection";
import { trackedTenantUrl } from "../trackedLinks";

const octo = "https://octo.chronicleclassic.com";
const armory = trackedTenantUrl(`${octo}/armory/N'Zoth/0x000000003B9C3D06?tab=activity`, "case_study_welf");
const report = (slug: string) => trackedTenantUrl(`${octo}/instances/${slug}`, "case_study_welf");
const link = "text-[#a7d6ec] underline underline-offset-4 hover:text-white";
const contents = [
  ["overview", "Overview"],
  ["golemagg", "Golemagg"],
  ["sunday", "Four raids"],
  ["rematch", "Molten Core"],
  ["conclusion", "Conclusion"],
];
const label = "mb-5 text-sm font-semibold tracking-wide text-[#eed2a7]";

// Public DPS parses, captured 16 December 2026. The last Golemagg kill precedes the loot event.
const moltenCore = [
  { date: "Oct 18", golemagg: 1264, thaurissan: 1086, slug: "G3jzLomYx0P108V1" },
  { date: "Oct 25", golemagg: 1253, thaurissan: 1387, slug: "WXYrsx3zq0rkiKmp" },
  { date: "Nov 1", golemagg: 2102, thaurissan: 1053, slug: "COukvjiCprXs9wPe" },
  { date: "Nov 10", golemagg: 990, thaurissan: 1000, slug: "hqyLhavZbWyll_1i" },
  { date: "Nov 12", golemagg: 1527, thaurissan: 886, slug: "lyKD_9h0oKG24boK" },
  { date: "Dec 6", golemagg: 1202, thaurissan: 477, slug: "Phm9fCPdMoYO8-J4" },
  { date: "Dec 13", golemagg: 1627, thaurissan: 1105, slug: "FI3utp7SxqlT1OGE" },
];

function MoltenCoreChart({ boss }: { boss: "golemagg" | "thaurissan" }) {
  const peak = Math.max(...moltenCore.map(kill => kill[boss]));
  const name = boss === "golemagg" ? "Golemagg the Incinerator" : "Sorcerer-Thane Thaurissan";
  return (
    <figure className="my-8 border-y border-[#745137] py-6 text-sm tabular-nums">
      <figcaption className={label}>{name} · Damage per second</figcaption>
      {moltenCore.map(({ date, [boss]: dps, slug }) => (
        <a key={date} href={report(slug)} className="grid min-h-10 grid-cols-[4rem_1fr_3rem] items-center gap-3 hover:bg-white/5">
          <span className={link}>{date}</span>
          <span aria-hidden="true" className="bg-black/25">
            <span className={`block h-4 ${date === (boss === "golemagg" ? "Nov 1" : "Dec 13") ? "bg-[#ffc46b]" : "bg-[#99b7c4]"}`} style={{ width: `${100 * dps / peak}%` }} />
          </span>
          <strong className="text-right">{dps.toLocaleString("en-US")}</strong>
        </a>
      ))}
    </figure>
  );
}

const sunday = [
  ["08:58", "Jeklik", "Fourth out of 1,092 in Zul’Gurub.", "Cp7fu3iupzrmb6KV"],
  ["14:09", "Vaelastrasz", "2,389 DPS in Blackwing Lair. Welf’s highest damage per second in any of the 159 kills we looked at.", "DdkOoqnEnlb8VbhE"],
  ["16:02", "Molten Core", "Bonereaver’s Edge goes to Welf. Fourteen minutes later it shows up in his hands in the gear log.", "u52sHd3n4pUDcJdB"],
  ["16:37", "Onyxia", "Fourth again, this time out of 1,585. His best Onyxia kill at 935 DPS.", "dmx3c7XaGhX8vj15"],
];

export function WelfPage() {
  return (
    <StudyShell href="/case-studies/welf/" contents={contents} dataHref="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/welf/data">
      <WelfJourney />
      <StudySection
        id="overview"
        kind="info"
        insight="Reading the gear log"
        takeaway="Each snapshot shows what Welf wore at one moment. We can see when a new sword first appears, but not which weapon he used for every swing."
      >
        <p role="note" className="mb-6 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/10 px-4 py-3 text-sm leading-6">
          <strong className="text-[#e2b25a]">Just for fun.</strong> We turned a few things we noticed in Welf’s raid logs into a story. It’s not a formal case study.
        </p>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">Character story · OctoWoW / N'Zoth · Autumn 2026</p>
        <div className="mt-4 flex items-center gap-4 sm:gap-6">
          <img src="/case-studies/welf.svg" alt="" width={96} height={96} className="size-16 shrink-0 rounded-lg object-cover sm:size-24" />
          <h1 id="overview-title" className="font-wow text-3xl font-bold sm:text-5xl">Welf and the old sword</h1>
        </div>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          {[["Spec", "Fury Warrior"], ["Guild", "Cleave"], ["Ranked kills", "159"], ["Bosses", "38"]].map(([name, value]) => (
            <div key={name}>
              <dt className="text-sm text-muted-foreground">{name}</dt>
              <dd className="font-wow text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-3xl leading-7 text-foreground">
          On the Sunday Welf finally got Bonereaver’s Edge, he’d already had a hell of a day. By breakfast he’d placed fourth on Jeklik. By midafternoon he’d done more damage per second than we’d ever seen him do. And he was still carrying the sword we first saw him with in September.
        </p>
        <a href={armory} className="mt-5 inline-flex items-center gap-2.5 rounded-lg border border-[#e2b25a]/70 bg-[#e2b25a]/10 py-2 pl-2.5 pr-4 text-sm font-semibold hover:bg-[#e2b25a]/20">
          <img src="/chronicle-logo.png" alt="" width={28} height={28} className="size-7 object-contain" />
          View Welf in the Armory
        </a>
      </StudySection>

      <StudySection
        id="golemagg"
        title="Two Sundays, eleven DPS apart"
        insight="First out of 1,444"
        takeaway="Welf’s best Golemagg kill came six weeks before he picked up Bonereaver’s Edge."
      >
        <p className="leading-7">
          In October, you could almost set your watch by <a href={armory} className={link}>Welf</a>, an Orc Fury Warrior in Cleave. On October 18 and again on October 25, he turned up in Molten Core with his Obsidian Edged Blade and put up almost exactly the same numbers on Golemagg.
        </p>
        <MoltenCoreChart boss="golemagg" />
        <p id="first-place" className="scroll-mt-28 leading-7">
          Then came November 1. Welf found another 849 damage per second. That put him first in a field of 1,444. Nine days later, against the same boss, he did less than half that much.
        </p>
        <p className="mt-5 leading-7">
          Look at the gear records for those two nights and you’ll find the same sword in both. If you’d only seen one of those kills, which Welf would you think you knew?
        </p>
      </StudySection>

      <StudySection
        id="sunday"
        title="The long way to Onyxia"
        insight="Two fourth places"
        takeaway="Welf finished fourth on Jeklik with the old sword and fourth on Onyxia after the upgrade."
      >
        <p className="leading-7">Six weeks after that first-place finish, Welf went to four raids in a single Sunday. You can follow the afternoon almost to the minute.</p>
        <figure className="my-9">
          <figcaption className={label}>Sunday, December 13 · UTC</figcaption>
          <ol>
            {sunday.map(([time, name, note, slug]) => (
              <li key={time} className="flex gap-5 text-base">
                <time className="font-mono text-[#ffc46b]">{time}</time>
                <div className="relative border-l border-[#745137] pb-6 pl-5 before:absolute before:top-2 before:-left-1 before:size-2 before:rotate-45 before:bg-[#ffc46b]">
                  <a className={link} href={report(slug)}>{name}</a>
                  <p className="mt-1">{note}</p>
                </div>
              </li>
            ))}
          </ol>
        </figure>
      </StudySection>

      <StudySection
        id="rematch"
        title="What’s Bonereaver’s Edge worth?"
        insight="An extra 628 DPS, obviously."
        takeaway="That’s the jump from December 6 to December 13. All we had to do was pick Welf’s worst Thaurissan kill as the starting point."
      >
        <p className="leading-7">
          Back up a few minutes. Before Welf left Molten Core for Onyxia, he had one more boss to try the sword on. At 16:20, Sorcerer-Thane Thaurissan went down. Welf did 1,105 DPS.
        </p>
        <p className="mt-5 leading-7">
          A week earlier he’d done 477. That’s a 131% increase. Someone tell the loot council.
        </p>
        <MoltenCoreChart boss="thaurissan" />
        <p className="leading-7">
          Unfortunately for the new sword, the loot council can scroll up to October 25. Welf did 1,387 DPS that day with the old one.
        </p>
      </StudySection>

      <StudySection
        id="conclusion"
        title="The old sword appeals"
        kind="info"
        insight="About the rankings"
        takeaway="Ranks reflect Chronicle’s comparison group for each kill on December 16, 2026. We used the loot report for the time Welf received the sword because clocks can differ between uploads."
      >
        <p className="leading-7">
          Take the median of all six earlier Thaurissan kills and the new sword’s lead shrinks to 8%. That’s the only ranked Molten Core kill we have after the swap. With one fight, we can’t tell how much credit belongs to the sword, the buffs or how quickly the raid killed the boss.
        </p>
        <p className="mt-5 leading-7">
          We can put a date on the best Golemagg kill of his autumn, though. It was November 1. The old sword still had six weeks to go.
        </p>
      </StudySection>
    </StudyShell>
  );
}
