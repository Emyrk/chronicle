import { WelfJourney } from "./WelfJourney";
import { StudyShell } from "./SpeedrunStudy";
import { StudySection } from "./StudySection";
import { trackedTenantUrl } from "../trackedLinks";

const octo = "https://octo.chronicleclassic.com";
const armory = trackedTenantUrl(`${octo}/armory/N'Zoth/0x000000003B9C3D06?tab=activity`, "case_study_welf");
const report = (slug: string) => trackedTenantUrl(`${octo}/instances/${slug}`, "case_study_welf");
const icon = (name: string) => `https://icons.chronicleclassic.com/turtle/${name.toLowerCase()}.webp`;
const link = "text-[#a7d6ec] underline underline-offset-4 hover:text-white";
const contents = [
  ["overview", "Overview"],
  ["baseline", "Baseline"],
  ["peak", "The old sword"],
  ["sword", "New sword"],
  ["conclusion", "What's next"],
];
const label = "mb-4 text-sm font-semibold tracking-wide text-[#eed2a7]";
const GOLD = "#ffc46b";
const BLUE = "#99b7c4";

/**
 * Every Molten Core night from September 20, captured December 16, 2026 (data/molten_core_nights.csv).
 * dps is Welf's damage on the twelve bosses over the time those fights lasted. best is the night's
 * best-ranked boss kill, among the Fury Warrior kills of that boss in Chronicle's window at the time.
 */
const nights = [
  { date: "Sep 20", dps: 994, slug: "LxIaQ0uURqovWVtH", best: "Baron Geddon", rank: 2, pool: 1035 },
  { date: "Sep 26", dps: 764, slug: "ABFZfzqfahJmFzdQ", best: "Incindis", rank: 22, pool: 1504 },
  { date: "Oct 4", dps: 908, slug: "aXpcjlSVS7znn52Q", best: "Sulfuron Harbinger", rank: 4, pool: 1197 },
  { date: "Oct 11", dps: 1190, slug: "pV6W_OvOAzEzUhd6", best: "Sulfuron Harbinger", rank: 1, pool: 1223 },
  { date: "Oct 18", dps: 987, slug: "G3jzLomYx0P108V1", best: "Sulfuron Harbinger", rank: 6, pool: 1278 },
  { date: "Oct 25", dps: 932, slug: "WXYrsx3zq0rkiKmp", best: "Baron Geddon", rank: 7, pool: 1371 },
  { date: "Nov 1", dps: 1109, slug: "dJgzm08Pvp-A1a0O", best: "Golemagg", rank: 1, pool: 1439 },
  { date: "Nov 10", dps: 713, slug: "hqyLhavZbWyll_1i", best: "Magmadar", rank: 99, pool: 1553 },
  { date: "Nov 12", dps: 731, slug: "lyKD_9h0oKG24boK", best: "Golemagg", rank: 28, pool: 1527 },
  { date: "Dec 6", dps: 833, slug: "Phm9fCPdMoYO8-J4", best: "Magmadar", rank: 48, pool: 1727 },
  { date: "Dec 13", dps: 982, slug: "FI3utp7SxqlT1OGE", best: "Garr", rank: 3, pool: 1777 },
];
const BASELINE = nights[0].dps;
const PEAK = Math.max(...nights.map((night) => night.dps));
const whole = (value: number) => value.toLocaleString("en-US");

/** Boss DPS for a run of Molten Core nights, against the September 20 baseline. */
function Nights({ from, to, caption }: { from: number; to: number; caption: string }) {
  return (
    <figure className="my-7 border-y border-[#745137] py-5 text-sm tabular-nums">
      <figcaption className={label}>{caption}</figcaption>
      <div className="relative">
        {nights.slice(from, to).map(({ date, dps, slug, best, rank, pool }) => (
          <a key={date} href={report(slug)} className="grid min-h-10 grid-cols-[3.5rem_1fr_3rem] items-center gap-x-3 hover:bg-white/5 sm:grid-cols-[3.5rem_1fr_3rem_13rem]">
            <span className={link}>{date}</span>
            <span aria-hidden="true" className="relative bg-black/25">
              <span className="block h-4" style={{ width: `${(100 * dps) / PEAK}%`, background: rank === 1 ? GOLD : BLUE }} />
              {/* The baseline, as a line every bar is read against. */}
              <span className="absolute -inset-y-1 w-px sm:-inset-y-3 border-l border-dashed border-white/60" style={{ left: `${(100 * BASELINE) / PEAK}%` }} />
            </span>
            <strong className="text-right">{whole(dps)}</strong>
            <span className={`col-span-3 -mt-1 pb-1.5 pl-[4.25rem] text-xs sm:col-span-1 sm:m-0 sm:p-0 ${rank === 1 ? "font-semibold text-[#ffc46b]" : "text-muted-foreground"}`}>
              {rank === 1 ? "★ " : ""}#{rank} of {whole(pool)} on {best}
            </span>
          </a>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Damage per second on the twelve bosses. The dashed line is September 20: {whole(BASELINE)}. Ranks are among Fury Warrior kills of that boss. Each bar opens that night’s report.
      </p>
    </figure>
  );
}

// Epics Welf received between the first and last baseline nights (data/loot.csv).
const upgrades = [
  ["Ash-Forged Greaves", "INV_Boots_Chain_01", "Sep 20"],
  ["Helm of Wrath", "INV_Helmet_71", "Sep 20"],
  ["Foror's Eyepatch", "INV_Helmet_46", "Oct 7"],
  ["Seal of the Gurubashi Berserker", "INV_Jewelry_Ring_20", "Oct 14"],
  ["Warblade of the Hakkari", "INV_Sword_55", "Oct 15"],
  ["Primal Hakkari Girdle", "INV_Belt_12", "Oct 15"],
];

// Where the new sword has been, from the loot event on.
const taken = [
  { when: "Dec 13 · 16:02", where: "Molten Core", note: "Bonereaver’s Edge goes to Welf.", slug: "u52sHd3n4pUDcJdB", sword: true },
  { when: "Dec 13 · 16:20", where: "Sorcerer-Thane Thaurissan", note: "The first boss with the new sword, 18 minutes later. 1,105 DPS, #130 of 1,799.", slug: "FI3utp7SxqlT1OGE" },
  { when: "Dec 13 · 16:37", where: "Onyxia", note: "#4 of 1,585 Fury Warrior kills.", slug: "dmx3c7XaGhX8vj15" },
  { when: "Dec 15", where: "Zul’Gurub", note: "Eight bosses. #37 of 1,066 on Mandokir, #41 of 1,040 on Jin’do, #45 of 1,073 on Thekal.", slug: "aYE_5c0jmV-of0nJ" },
];

function Item({ name, image, note }: { name: string; image: string; note: string }) {
  return (
    <div className="flex items-center gap-3">
      <img src={icon(image)} alt="" width={44} height={44} loading="lazy" className="size-11 shrink-0 rounded border border-[#a335ee]" />
      <div>
        <p className="font-semibold text-[#c77dff]">{name}</p>
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
    </div>
  );
}

export function WelfPage() {
  return (
    <StudyShell href="/case-studies/welf/" contents={contents} dataHref="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/welf/data">
      <WelfJourney />
      <StudySection
        id="overview"
        kind="info"
        insight="The one number"
        takeaway="Welf’s damage on Molten Core’s twelve bosses, divided by how long those fights lasted. One number per raid night."
      >
        <p role="note" className="mb-6 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/10 px-4 py-3 text-sm leading-6">
          <strong className="text-[#e2b25a]">Just for fun.</strong> We turned a few things we noticed in Welf’s raid logs into a story. It’s not a formal case study.
        </p>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">Character story · OctoWoW / N'Zoth · Autumn 2026</p>
        <div className="mt-4 flex items-center gap-4 sm:gap-6">
          <img src="/case-studies/welf.svg" alt="" width={96} height={96} className="size-16 shrink-0 rounded-lg object-cover sm:size-24" />
          <h1 id="overview-title" className="font-wow text-3xl font-bold sm:text-5xl">
            Welf and the new sword
          </h1>
        </div>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Spec", "Fury Warrior"],
            ["Guild", "Cleave"],
            ["Molten Core nights", nights.length],
            ["Rank 1s", nights.filter((night) => night.rank === 1).length],
          ].map(([name, value]) => (
            <div key={name}>
              <dt className="text-sm text-muted-foreground">{name}</dt>
              <dd className="font-wow text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-3xl leading-7 text-foreground">
          Welf carried the same sword into Molten Core for sixteen weeks. This follows twelve of them: where the damage started, how far it climbed, and the Sunday Bonereaver’s Edge finally dropped.
        </p>
        <a href={armory} className="mt-5 inline-flex items-center gap-2.5 rounded-lg border border-[#e2b25a]/70 bg-[#e2b25a]/10 py-2 pl-2.5 pr-4 text-sm font-semibold hover:bg-[#e2b25a]/20">
          <img src="/chronicle-logo.png" alt="" width={28} height={28} className="size-7 object-contain" />
          View Welf in the Armory
        </a>
      </StudySection>

      <StudySection id="baseline" title="The baseline" insight={`${whole(BASELINE)} DPS`} takeaway="September 20 in Molten Core, with the Obsidian Edged Blade. Everything after is measured against it.">
        <p className="leading-7">
          <a href={armory} className={link}>
            Welf
          </a>{" "}
          is an Orc Fury Warrior in Cleave. On September 20 the damage on Molten Core’s bosses came to {whole(BASELINE)} a second. Over the next four weeks, six epics arrived.
        </p>
        <ul className="mt-5 flex flex-wrap gap-2">
          {upgrades.map(([name, image, date]) => (
            <li key={name} title={`${name}, ${date}`} className="relative">
              <img src={icon(image)} alt={name} width={44} height={44} loading="lazy" className="size-11 rounded border border-[#a335ee]" />
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/85 px-1 text-[10px] leading-4">{date}</span>
            </li>
          ))}
        </ul>
        <Nights from={0} to={5} caption="Molten Core · Sep 20 to Oct 18" />
        <p id="first-rank" className="scroll-mt-28 leading-7">
          October 11 is the best night in the whole story: {whole(PEAK)} DPS, {Math.round((100 * (PEAK - BASELINE)) / BASELINE)}% over the baseline. It also brought the first rank 1. On Sulfuron Harbinger, Welf did 1,964 DPS,
          first of 1,223 Fury Warrior kills.
        </p>
        <p className="mt-4 leading-7">A week later the number was {whole(nights[4].dps)}, back on the line.</p>
      </StudySection>

      <StudySection id="peak" title="What the old sword could do" insight="Rank 1, twice" takeaway="Sulfuron Harbinger on October 11 and Golemagg on November 1. Both with the Obsidian Edged Blade.">
        <p className="leading-7">On November 1 it happened again. Golemagg, 2,102 DPS, first of 1,439 Fury Warrior kills.</p>
        <Nights from={5} to={10} caption="Molten Core · Oct 25 to Dec 6" />
        <p className="leading-7">
          Then November went the other way. {whole(nights[7].dps)} and {whole(nights[8].dps)}, the two lowest nights here, nine and eleven days after a rank 1. Same sword in the gear log every time.
        </p>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          The number moves with the raid, too. On October 11 the twelve bosses took seven and a half minutes of fighting. On November 10 they took eighteen.
        </p>
      </StudySection>

      <StudySection id="sword" title="The new sword" insight="December 13, 16:02" takeaway="Bonereaver’s Edge drops in Molten Core, sixteen weeks after the Obsidian Edged Blade did.">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-lg border border-[#a335ee]/50 bg-[#a335ee]/10 p-4">
          <Item name="Obsidian Edged Blade" image="INV_Sword_28" note="Aug 23 to Dec 13" />
          <span aria-hidden="true" className="font-wow text-2xl text-[#ffc46b]">
            →
          </span>
          <Item name="Bonereaver’s Edge" image="INV_Sword_12" note="From Dec 13" />
        </div>
        <p className="mt-5 leading-7">
          Eleven of that night’s twelve bosses were already dead. The night still came to {whole(nights[10].dps)} DPS, {BASELINE - nights[10].dps} under the baseline, almost all of it the old sword’s work.
        </p>
        <figure className="mt-7">
          <figcaption className={label}>Where Welf has taken it · UTC</figcaption>
          <ol>
            {taken.map(({ when, where, note, slug, sword }) => (
              <li key={when} className="grid grid-cols-[7.5rem_1fr] gap-4 text-base sm:grid-cols-[9rem_1fr]">
                <time className="font-mono text-sm leading-7 text-[#ffc46b]">{when}</time>
                <div className={`relative border-l border-[#745137] pb-6 pl-5 before:absolute before:-left-1 before:top-2 before:size-2 before:rotate-45 ${sword ? "before:bg-[#c77dff]" : "before:bg-[#ffc46b]"}`}>
                  <a className={link} href={report(slug)}>
                    {where}
                  </a>
                  <p className="mt-1">{note}</p>
                </div>
              </li>
            ))}
          </ol>
        </figure>
      </StudySection>

      <StudySection
        id="conclusion"
        title="The story has just begun"
        kind="info"
        insight="About the ranks"
        takeaway="A rank places one boss kill among the Fury Warrior kills of that boss Chronicle compared it with, as of December 16, 2026. Clocks differ between uploads, so the sword’s time is the loot event’s."
      >
        <p className="leading-7">Three days in, the new sword has one Molten Core boss, a fourth place on Onyxia and a night in Zul’Gurub. No rank 1 yet.</p>
        <dl className="mt-6 grid max-w-xl grid-cols-2 gap-4">
          {[
            ["Obsidian Edged Blade", "INV_Sword_28", `${whole(PEAK)} DPS best night`, "2 rank 1s"],
            ["Bonereaver’s Edge", "INV_Sword_12", "No full night yet", "0 rank 1s"],
          ].map(([name, image, night, ranks]) => (
            <div key={name} className="rounded-lg border border-border bg-black/20 p-4">
              <dt className="flex items-center gap-2.5 text-sm font-semibold text-[#c77dff]">
                <img src={icon(image)} alt="" width={32} height={32} loading="lazy" className="size-8 rounded border border-[#a335ee]" />
                {name}
              </dt>
              <dd className="mt-3 font-wow text-xl">{ranks}</dd>
              <dd className="text-sm text-muted-foreground">{night}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 leading-7">
          The old sword set the bar: {whole(PEAK)} DPS on its best night and two rank 1s. The first full Molten Core with Bonereaver’s Edge hasn’t happened yet.
        </p>
      </StudySection>
    </StudyShell>
  );
}
