import { Dices } from "lucide-react";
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

/**
 * Every Molten Core night from September 20, captured December 16, 2026 (data/molten_core_nights.csv).
 * A parse scores one boss kill from 0 to 100 against the Fury Warrior kills of that boss. median and
 * top are over the night's twelve bosses, high is how many of them scored 95 or more, and best is
 * the night's best-ranked kill.
 */
const nights = [
  { date: "Sep 20", median: 94.5, top: 100, high: 6, slug: "LxIaQ0uURqovWVtH", best: "Baron Geddon", rank: 2, pool: 1035 },
  { date: "Sep 26", median: 88, top: 99, high: 3, slug: "ABFZfzqfahJmFzdQ", best: "Incindis", rank: 22, pool: 1504 },
  { date: "Oct 4", median: 94, top: 100, high: 5, slug: "aXpcjlSVS7znn52Q", best: "Sulfuron Harbinger", rank: 4, pool: 1197 },
  { date: "Oct 11", median: 99, top: 100, high: 10, slug: "pV6W_OvOAzEzUhd6", best: "Sulfuron Harbinger", rank: 1, pool: 1223 },
  { date: "Oct 18", median: 93.5, top: 100, high: 5, slug: "G3jzLomYx0P108V1", best: "Sulfuron Harbinger", rank: 6, pool: 1278 },
  { date: "Oct 25", median: 93, top: 100, high: 5, slug: "WXYrsx3zq0rkiKmp", best: "Baron Geddon", rank: 7, pool: 1371 },
  { date: "Nov 1", median: 97, top: 100, high: 9, slug: "dJgzm08Pvp-A1a0O", best: "Golemagg", rank: 1, pool: 1439 },
  { date: "Nov 10", median: 80.5, top: 94, high: 0, slug: "hqyLhavZbWyll_1i", best: "Magmadar", rank: 99, pool: 1553 },
  { date: "Nov 12", median: 83.5, top: 98, high: 3, slug: "lyKD_9h0oKG24boK", best: "Golemagg", rank: 28, pool: 1527 },
  { date: "Dec 6", median: 87.5, top: 97, high: 3, slug: "Phm9fCPdMoYO8-J4", best: "Magmadar", rank: 48, pool: 1727 },
  { date: "Dec 13", median: 95.5, top: 100, high: 7, slug: "FI3utp7SxqlT1OGE", best: "Garr", rank: 3, pool: 1777 },
];
const BASELINE = nights[0];
const PEAK = nights.reduce((a, b) => (b.median > a.median ? b : a));
const whole = (value: number) => value.toLocaleString("en-US");
// Chronicle's parse colours.
const parseColor = (score: number) => (score >= 100 ? "#e5cc80" : score >= 99 ? "#e268a8" : score >= 95 ? "#ff8000" : score >= 75 ? "#a335ee" : score >= 50 ? "#0070ff" : "#1eff00");
// The chart starts here, so the differences between strong nights are visible.
const FLOOR = 60;
const along = (parse: number) => `${(100 * (parse - FLOOR)) / (100 - FLOOR)}%`;

/** Median and top parse for a run of Molten Core nights, against the September 20 baseline. */
function Nights({ from, to, caption }: { from: number; to: number; caption: string }) {
  return (
    <figure className="my-7 border-y border-[#745137] py-5 text-sm tabular-nums">
      <figcaption className={label}>{caption}</figcaption>
      <div className="relative">
        <div aria-hidden="true" className="grid grid-cols-[3.5rem_1fr_2.5rem] gap-x-3 pb-1 text-xs text-muted-foreground sm:grid-cols-[3.5rem_1fr_2.5rem_14rem]">
          <span>Night</span>
          <span className="col-span-2 text-right">Median parse</span>
          <span className="hidden sm:block">Top parse</span>
        </div>
        {nights.slice(from, to).map(({ date, median, top, slug, best, rank, pool }) => (
          <a key={date} href={report(slug)} className="grid min-h-10 grid-cols-[3.5rem_1fr_2.5rem] items-center gap-x-3 hover:bg-white/5 sm:grid-cols-[3.5rem_1fr_2.5rem_14rem]">
            <span className={link}>{date}</span>
            <span aria-hidden="true" className="relative bg-black/25">
              <span className="block h-4" style={{ width: along(median), background: parseColor(median) }} />
              {/* The night's top parse, as a diamond past the end of the bar. */}
              <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ring-2 ring-[#2b2b2b]" style={{ left: along(top), background: parseColor(top) }} />
              {/* The baseline, as a line every bar is read against. */}
              <span className="absolute -inset-y-1 w-px border-l border-dashed border-white/60 sm:-inset-y-3" style={{ left: along(BASELINE.median) }} />
            </span>
            <strong className="text-right" style={{ color: parseColor(median) }}>
              {median}
            </strong>
            <span className={`col-span-3 pb-2 pl-[4.25rem] text-xs sm:col-span-1 sm:m-0 sm:p-0 ${rank === 1 ? "font-semibold text-[#ffc46b]" : "text-muted-foreground"}`}>
              <span className="sm:hidden">Top parse </span>
              {top}: {rank === 1 ? "★ " : ""}#{rank} of {whole(pool)} on {best}
            </span>
          </a>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Bar: median parse over the night’s twelve bosses. Diamond: the top parse. The dashed line is September 20: {BASELINE.median}. Ranks are among Fury Warrior kills of that
        boss. Each bar opens that night’s report.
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
        insight="Parses"
        takeaway="A parse scores one boss kill from 0 to 100 against other Fury Warrior kills of that boss. A Molten Core night has twelve. We show the median and the top."
      >
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">
          <span className="inline-flex -rotate-2 items-center gap-1.5 rounded-full border border-dashed border-[#e2b25a]/70 px-2.5 py-1 normal-case tracking-normal" title="A story from Welf’s raid logs, not a formal case study.">
            <Dices aria-hidden="true" className="size-3.5" />
            Just for fun
          </span>
          Character story · OctoWoW / N'Zoth · Autumn 2026
        </p>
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
          Welf carried the same sword into Molten Core for sixteen weeks. This follows twelve of them: how strong Welf already was, how high it went, and the Sunday Bonereaver’s Edge finally dropped.
        </p>
        <a href={armory} className="mt-5 inline-flex items-center gap-2.5 rounded-lg border border-[#e2b25a]/70 bg-[#e2b25a]/10 py-2 pl-2.5 pr-4 text-sm font-semibold hover:bg-[#e2b25a]/20">
          <img src="/chronicle-logo.png" alt="" width={28} height={28} className="size-7 object-contain" />
          View Welf in the Armory
        </a>
      </StudySection>

      <StudySection
        id="baseline"
        title="The baseline"
        insight={`Median ${BASELINE.median}, top ${BASELINE.top}`}
        takeaway="Welf’s parses on September 20 in Molten Core, with the Obsidian Edged Blade. Everything after is measured against that night."
      >
        <p className="leading-7">
          <a href={armory} className={link}>
            Welf
          </a>{" "}
          is an Orc Fury Warrior in Cleave, and he does not need a new sword to be dangerous. When this story starts he is already better than almost every warrior who walks into Molten Core, and he
          does it on boss after boss, not once in a while. Then the upgrades start to arrive.
        </p>
        <ul className="mt-5 flex flex-wrap gap-2">
          {upgrades.map(([name, image, date]) => (
            <li key={name} title={`${name}, ${date}`} className="relative">
              <img src={icon(image)} alt={name} width={44} height={44} loading="lazy" className="size-11 rounded border border-[#a335ee]" />
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/85 px-1 text-[10px] leading-4">{date}</span>
            </li>
          ))}
        </ul>
        <Nights from={0} to={5} caption="Molten Core parses · Sep 20 to Oct 18" />
        <p id="first-rank" className="scroll-mt-28 leading-7">
          October 11 is the best night in the whole story: a median of {PEAK.median}, with {PEAK.high} of the twelve bosses at 95 or higher. It also brought the first rank 1. On Sulfuron Harbinger, Welf did 1,964
          DPS, first of 1,223 Fury Warrior kills.
        </p>
        <p className="mt-4 leading-7">A week later the median was {nights[4].median}, back on the line.</p>
      </StudySection>

      <StudySection id="peak" title="What the old sword could do" insight="Rank 1, twice" takeaway="Sulfuron Harbinger on October 11 and Golemagg on November 1. Both with the Obsidian Edged Blade.">
        <p className="leading-7">On November 1 it happened again. Golemagg, 2,102 DPS, first of 1,439 Fury Warrior kills.</p>
        <Nights from={5} to={10} caption="Molten Core parses · Oct 25 to Dec 6" />
        <p className="leading-7">
          Then November went the other way. Medians of {nights[7].median} and {nights[8].median}, the two lowest nights here, nine and eleven days after a rank 1. Same sword in the gear log every time.
        </p>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          A parse moves with the raid, too. On October 11 the twelve bosses took seven and a half minutes of fighting. On November 10 they took eighteen.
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
          Eleven of that night’s twelve bosses were already dead. The night’s median was {nights[10].median}, one point over the baseline, almost all of it the old sword’s work.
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

      <StudySection id="conclusion" title="The story has just begun">
        <p className="leading-7">Three days in, the new sword has one Molten Core boss, a fourth place on Onyxia and a night in Zul’Gurub. No rank 1 yet.</p>
        <dl className="mt-6 grid max-w-xl grid-cols-2 gap-4">
          <div className="rounded-lg border border-border bg-black/20 p-4">
            <dt className="flex items-center gap-2.5 text-sm font-semibold text-[#c77dff]">
              <img src={icon("INV_Sword_28")} alt="" width={32} height={32} loading="lazy" className="size-8 rounded border border-[#a335ee]" />
              Obsidian Edged Blade
            </dt>
            <dd className="mt-3 font-wow text-xl">2 rank 1s</dd>
            <dd className="text-sm text-muted-foreground">Best night: median {PEAK.median}</dd>
          </div>
          {/* The new sword's card is left open: its numbers have not been written yet. */}
          <div className="rounded-lg border border-dashed border-[#ffc46b]/70 bg-gradient-to-br from-[#ffc46b]/15 to-[#a335ee]/15 p-4 shadow-[0_0_24px_-6px_#ffc46b88]">
            <dt className="flex items-center gap-2.5 text-sm font-semibold text-[#c77dff]">
              <img src={icon("INV_Sword_12")} alt="" width={32} height={32} loading="lazy" className="size-8 rounded border border-[#a335ee]" />
              Bonereaver’s Edge
            </dt>
            <dd className="mt-3 font-wow text-xl text-[#ffc46b]">? rank 1s</dd>
            <dd className="text-sm italic text-foreground">Fear the damage to come.</dd>
          </div>
        </dl>
        <p className="mt-6 leading-7">
          The old sword set the bar: a median of {PEAK.median} on its best night and two rank 1s. The first full Molten Core with Bonereaver’s Edge hasn’t happened yet.
        </p>
      </StudySection>
    </StudyShell>
  );
}
