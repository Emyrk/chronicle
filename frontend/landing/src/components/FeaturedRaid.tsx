import { ArrowUpRight, Skull } from "lucide-react";
import { FEATURED_RAID_NOTES, type FeaturedRaid as FeaturedRaidData, type FeaturedRaidPerformer } from "../data/featuredRaid";

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function Performer({ label, performer, unit }: { label: string; performer?: FeaturedRaidPerformer; unit: string }) {
  if (!performer) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">
        <span className="font-semibold text-foreground">{performer.name}</span>{" "}
        <span className="text-muted-foreground">
          {performer.spec} {performer.className} · {performer.value.toLocaleString("en-US")} {unit}
        </span>
      </dd>
    </div>
  );
}

/** A real, pinned raid clear with build-time numbers and hand-written notes. */
export function FeaturedRaid({ raid }: { raid: FeaturedRaidData }) {
  const totalDeaths = raid.bosses.reduce((sum, boss) => sum + boss.deaths, 0);
  const date = new Date(raid.startedAt).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <section
      id="featured-raid"
      aria-labelledby="featured-raid-heading"
      className="mx-auto w-full max-w-6xl scroll-mt-8 px-4 pb-14 sm:px-6 lg:px-8"
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:gap-12">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">A real raid, read with Chronicle</p>
          <h2 id="featured-raid-heading" className="mt-3 font-wow text-3xl font-bold sm:text-4xl">
            {raid.instanceName}, cleared on {raid.serverName}
          </h2>
          <p className="mt-4 leading-7 text-muted-foreground">
            On {date}, a {raid.playerCount}-player raid on {raid.serverName} killed all {raid.bosses.length} bosses
            in {formatDuration(raid.clearSec)} and uploaded the log to Chronicle. Every number below comes
            from that log. The notes are ours: what we'd look at first as a raid leader reviewing the night.
          </p>
          <dl className="mt-6 grid grid-cols-3 gap-4 border-y border-border py-5 text-center">
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">Clear time</dt>
              <dd className="mt-1 font-wow text-2xl text-foreground">{formatDuration(raid.clearSec)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">Bosses</dt>
              <dd className="mt-1 font-wow text-2xl text-foreground">{raid.bosses.length}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">Deaths on bosses</dt>
              <dd className="mt-1 font-wow text-2xl text-foreground">{totalDeaths}</dd>
            </div>
          </dl>
          <p className="mt-5 text-sm leading-7 text-muted-foreground">
            The full report goes much further than this summary: a timeline of every pull, a death recap
            showing the hits before each death, cast and buff breakdowns per player, and a replay of where
            everyone stood. Each player's result is also ranked against every other kill of the same boss.
          </p>
          <a
            href={raid.reportUrl}
            className="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
          >
            Open the full report
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </a>
        </div>

        <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {raid.bosses.map((boss) => {
            const note = FEATURED_RAID_NOTES[boss.name];
            return (
              <li key={boss.name} className="px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="font-semibold text-foreground">{boss.name}</h3>
                  <p className="flex items-center gap-3 text-sm tabular-nums text-muted-foreground">
                    <span>{formatDuration(boss.durationSec)}</span>
                    <span className="inline-flex items-center gap-1" title="Player deaths">
                      <Skull aria-hidden="true" className="h-3.5 w-3.5" />
                      {boss.deaths} {boss.deaths === 1 ? "death" : "deaths"}
                    </span>
                  </p>
                </div>
                <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Performer label="Top DPS" performer={boss.topDps} unit="DPS" />
                  <Performer label="Top HPS" performer={boss.topHps} unit="HPS" />
                </dl>
                {note && <p className="mt-3 text-sm leading-6 text-muted-foreground">{note}</p>}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
