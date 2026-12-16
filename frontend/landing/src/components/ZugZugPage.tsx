import { GuildIntroduction } from "./GuildIntroduction";
import survivalUrl from "../data/zug-zug-survival.csv?url";
import { StudySection } from "./StudySection";
import { TeamProgress } from "./TeamProgress";
import { trackedTenantUrl } from "../trackedLinks";

// Capy guild speedruns/history (duration_ms) and boss killed_at timestamps.
// Splits are kill to kill, including all intervening pulls and recovery.
const runs = [
  { date: "Nov 26", slug: "c0RLer4eh-y3YUEP", elapsed: 5047478, early: 1287976, late: 366673 },
  { date: "Dec 7", slug: "_QzrBivav8G08AI9", elapsed: 4813485, early: 270671, late: 909528 },
];

function clock(ms: number) {
  const seconds = Math.round(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

// Capy guild history snapshot. Wipes count Nefarian only, from each report.
const clears = [
  { date: "08-06", slug: "mR7yRdevPsFH4nL0", elapsed: 8397195, wipes: 1 },
  { date: "08-13", slug: "jj0EzHQ0IRpxUtV1", elapsed: 8461087, wipes: 2 },
  { date: "08-20", slug: "3wSWzyAf8N1KzuBq", elapsed: 5125018, wipes: 1 },
  { date: "08-27", slug: "IOkAGVsI676afzhf", elapsed: 5431049, wipes: 0 },
  { date: "09-03", slug: "gnQv5Wo48lFDF--R", elapsed: 5617221, wipes: 1 },
  { date: "09-10", slug: "CFPakZrXAolmMhej", elapsed: 4603809, wipes: 0 },
  { date: "09-17", slug: "VohX_5QYwNuCO3wk", elapsed: 5046160, wipes: 0 },
  { date: "09-24", slug: "mRcK24nGADsWJ83u", elapsed: 4530646, wipes: 0 },
  { date: "10-01", slug: "UCpzjtBxEsrewDpP", elapsed: 5007563, wipes: 0 },
  { date: "10-08", slug: "93nNvJKhavaxe4Y_", elapsed: 4876560, wipes: 0 },
  { date: "10-15", slug: "lgv5MJFPlZzt4t3m", elapsed: 4885567, wipes: 0 },
  { date: "10-22", slug: "3e6QevfYztLsDjQ_", elapsed: 4046914, wipes: 0 },
  { date: "10-29", slug: "6zghdbBNllKEeGq6", elapsed: 5173298, wipes: 0 },
  { date: "11-05", slug: "lqoc7uC60Rgk5b6D", elapsed: 4295464, wipes: 0 },
  { date: "11-12", slug: "aqecUNYhvPAKXAbZ", elapsed: 3990090, wipes: 0 },
  { date: "11-19", slug: "XLzIlkzNYsRLCkSo", elapsed: 4210226, wipes: 0 },
  { date: "11-26", slug: "c0RLer4eh-y3YUEP", elapsed: 5047478, wipes: 0 },
  { date: "11-30", slug: "RHinwLYwv2zbEuvy", elapsed: 4953318, wipes: 1 },
  { date: "12-07", slug: "_QzrBivav8G08AI9", elapsed: 4813485, wipes: 0 },
];
// Trailing, not centered: the value at a clear never includes a future run.
const trend = clears.slice(4).map((_, offset) => {
  const window = clears.slice(offset, offset + 5).map((clear) => clear.elapsed);
  return window.sort((a, b) => a - b)[2];
});
const x = (i: number) => (100 * i) / (clears.length - 1);
// Visible scale: 60 to 150 minutes. This is a line plot, not a zero-based bar chart.
const y = (ms: number) => (100 * (150 - ms / 60000)) / 90;

function Progression() {
  return (
    <figure className="tabular-nums">
      <figcaption className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <span className="text-[#94c9e3]">● Clear time</span>
        <span className="text-[#e2b25a]">◆ Nefarian wipe</span>
        <span className="flex items-center gap-2">
          <span className="w-6 border-t-2 border-dashed" />
          Last 5 clears · median
        </span>
      </figcaption>
      <div className="relative ml-11 mr-5 mt-7 h-48 sm:h-60">
        {[60, 75, 90, 105, 120, 135, 150].map((minutes) => (
          <div
            key={minutes}
            className="absolute w-full border-t border-white/10"
            style={{ top: `${y(minutes * 60000)}%` }}
          >
            <span className="absolute -left-11 -translate-y-1/2 text-xs text-muted-foreground">{minutes}m</span>
          </div>
        ))}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute size-full overflow-visible"
          fill="none"
          strokeWidth="2"
        >
          <polyline
            vectorEffect="non-scaling-stroke"
            stroke="#72aac6"
            points={clears.map((c, i) => `${x(i)},${y(c.elapsed)}`).join(" ")}
          />
          <polyline
            vectorEffect="non-scaling-stroke"
            stroke="white"
            strokeDasharray="6 4"
            points={trend.map((m, i) => `${x(i + 4)},${y(m)}`).join(" ")}
          />
        </svg>
        {clears.map(({ date, elapsed, wipes }, i) => (
          <div
            key={date}
            title={`${date}: ${clock(elapsed)}`}
            aria-hidden="true"
            className={`absolute size-2.5 -translate-x-1/2 -translate-y-1/2 border border-background ${wipes ? "rotate-45 bg-[#e2b25a]" : "rounded-full bg-[#94c9e3]"}`}
            style={{ left: `${x(i)}%`, top: `${y(elapsed)}%` }}
          />
        ))}
        {[
          [0, "Aug 6"],
          [5, "Sep 10"],
          [9, "Oct 8"],
          [13, "Nov 5"],
          [18, "Dec 7"],
        ].map(([index, label]) => (
          <span
            key={label}
            className="absolute top-full mt-2 -translate-x-1/2 whitespace-nowrap text-xs text-muted-foreground"
            style={{ left: `${x(Number(index))}%` }}
          >
            {label}
          </span>
        ))}
      </div>
      <p className="mt-11 text-sm text-muted-foreground">
        One point per clear. Four of the first five had a Nefarian wipe. The next 12 had none.
      </p>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-[#94c9e3]">All 19 reports and rolling medians</summary>
        <div className="mt-3 grid">
          <div className="grid grid-cols-4 text-xs text-muted-foreground">
            <span>UTC</span>
            <span>Clear</span>
            <span>Median</span>
            <span>Wipes</span>
          </div>
          {clears.map(({ date, elapsed, slug, wipes }, i) => (
            <a
              key={slug}
              className="grid grid-cols-4 border-t border-border py-2 text-xs hover:underline sm:text-sm"
              href={trackedTenantUrl(
                `https://capy.chronicleclassic.com/instances/${slug}`,
                "featured_raid_report",
              )}
            >
              <time dateTime={`2026-${date}`}>{date}</time>
              <span>{clock(elapsed)}</span>
              <span>{i < 4 ? "N/A" : clock(trend[i - 4])}</span>
              <span>
                {wipes} {wipes === 1 ? "wipe" : "wipes"}
              </span>
            </a>
          ))}
        </div>
      </details>
    </figure>
  );
}

function RaidChart() {
  return (
    <figure className="pb-4 text-sm tabular-nums">
      <figcaption className="font-wow text-xl">Blackwing Lair · Nine kills each</figcaption>
      <div className="my-5 flex flex-wrap gap-5">
        {runs.map(({ date, slug, elapsed }) => (
          <a
            key={slug}
            href={trackedTenantUrl(`https://capy.chronicleclassic.com/instances/${slug}`, "featured_raid_report")}
            className="underline underline-offset-4 hover:text-amber-200"
          >
            {date} · {clock(elapsed)} ↗
          </a>
        ))}
      </div>
      {(["early", "late"] as const).map((split) => (
        <div key={split} className="my-8">
          <h3 className="mb-4 font-semibold">
            {split === "early" ? "Razorgore to Vaelastrasz" : "Flamegor to Chromaggus"}
          </h3>
          {runs.map((run) => (
            <div key={run.slug} className="my-3 flex items-center gap-3">
              <span className="w-14">{run.date}</span>
              <div aria-hidden="true" className="flex-1 bg-black/20">
                <div
                  className={
                    run[split] === Math.min(...runs.map((item) => item[split]))
                      ? "h-3 bg-[#72aac6]"
                      : "h-3 bg-[#e2b25a]"
                  }
                  style={{ width: `${(100 * run[split]) / runs[0].early}%` }}
                />
              </div>
              <span>{clock(run[split]).slice(3)}</span>
            </div>
          ))}
        </div>
      ))}
      <p className="leading-6 text-muted-foreground">Kill to kill (m:ss). Blue marks the shorter interval.</p>
    </figure>
  );
}

const contents = [
  ["overview", "Overview"],
  ["attendance", "Attendance"],
  ["rosters", "Rosters"],
  ["clears", "Clear times"],
  ["splits", "Boss splits"],
  ["players", "Team output"],
  ["survival", "Survival"],
  ["comparison", "Two raids"],
  ["method", "Team selection"],
];

export function ZugZugPage() {
  return (
    <article
      id="raid-analysis"
      aria-labelledby="overview-title"
      className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-6 lg:px-8"
    >
      <nav aria-label="Breadcrumb" className="py-6 text-sm">
        <a href="/" className="underline">
          Chronicle
        </a>{" "}
        /{" "}
        <a href="/#case-studies" className="underline">
          Guild case studies
        </a>
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Table of contents" className="lg:sticky lg:top-8">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">In this study</p>
          <ol className="grid grid-cols-2 text-sm sm:grid-cols-3 lg:block">
            {contents.map(([id, title], index) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex gap-2 border-l border-border px-2 py-2 hover:border-[#e2b25a] hover:text-[#e2b25a] lg:py-3"
                >
                  <span aria-hidden="true" className="text-muted-foreground">
                    0{index + 1}
                  </span>
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="min-w-0">
          <GuildIntroduction />
          <StudySection
            id="clears"
            title="Early UTC team · 19 clears"
            insight="November was the peak"
            takeaway="The five-clear median fell from 1:33:37 to 1:10:10 by Nov 19. It ended at 1:20:13, still 13:24 faster than the first five."
          >
            <Progression />
          </StudySection>
          <TeamProgress />
          <StudySection
            id="comparison"
            title="An extra wipe, yet 3:54 faster"
            insight="The lead came early"
            takeaway="December saved nearly 17 minutes between the first two kills. A Chromaggus wipe gave much of it back. Compare the gaps before blaming boss damage."
          >
            <RaidChart />
            <p className="text-sm leading-6 text-muted-foreground">
              Both raids logged 29 characters, 21 in common.{" "}
            </p>
          </StudySection>
          <StudySection
            id="method"
            title="How we separated the teams"
            insight="Same guild, different rosters"
            takeaway="The guild’s 59:55 record shared at most one character with any of these 19 raids. Including it would credit the wrong team."
          >
            <p className="mt-3 leading-7 text-stone-300">
              Of 44 qualified{" "}
              <a
                className="underline"
                href={trackedTenantUrl(
                  "https://capy.chronicleclassic.com/g/6e6d906e-b362-41ab-8e60-4579523ce4f9",
                  "featured_raid_report",
                )}
              >
                Zug Zug
              </a>{" "}
              clears, 19 started between 00:00 and 03:00 UTC. Consecutive runs shared at least 76% of the smaller
              roster by character ID. No other available roster shared more than three characters with a selected
              run. One report was unavailable. This is an inferred team, not an official designation.
            </p>
          </StudySection>
          <h2 className="font-wow text-2xl">Download team data</h2>
          <div className="mt-4 flex flex-wrap gap-5 text-[#94c9e3] underline">
            <a download href="/data/zug-zug-clears.csv">
              19 clears (CSV)
            </a>
            <a download href="/data/zug-zug-bosses.csv">
              171 boss kills (CSV)
            </a>
            <a download="zug-zug-survival.csv" href={survivalUrl}>
              Survival by percent (CSV)
            </a>
          </div>
          <a className="mt-10 inline-block underline underline-offset-4" href="/#supported-servers">
            Find your server and review your own raids
          </a>
        </div>
      </div>
    </article>
  );
}
