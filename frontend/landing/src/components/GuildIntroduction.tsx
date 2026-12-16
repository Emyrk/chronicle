import { WeeklyAttendance } from "./WeeklyAttendance";
import rosters from "../data/zugZugRosters.json";
import { trackedTenantUrl } from "../trackedLinks";
import { StudySection } from "./StudySection";

const origins = [
  ["Friday group only", 13, "bg-[#72aac6]"],
  ["Wednesday group only", 19, "bg-[#e2b25a]"],
  ["Both groups", 3, "bg-emerald-300"],
  ["Neither sample", 5, "bg-stone-400"],
] as const;

export function GuildIntroduction() {
  return (
    <>
      <StudySection
        id="overview"
        insight="What counts as a raider?"
        takeaway="These are characters in raids attributed to Zug Zug. One person can play several characters, and guests can appear on the roster."
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">
          Guild case study · Capy / Eversong Wilds · 2026
        </p>
        <h1 id="overview-title" className="mt-4 font-wow text-3xl font-bold sm:text-5xl">
          Zug Zug’s raid roster, week by week
        </h1>
        <p className="mt-5 leading-7">
          From July 27 through December 13, we followed Zug Zug across six raids on Capy. We start with attendance
          across the guild, then follow the teams running Blackwing Lair.
        </p>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Weeks", 20],
            ["Public reports", 203],
            ["Distinct characters", 311],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-wow text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
      </StudySection>
      <WeeklyAttendance />
      <StudySection
        id="rosters"
        title="November 9: the evening rosters regroup"
        insight="33 returned the next week"
        takeaway="Of the 40 characters in the November 9 clear, 33 joined the 36-character raid on November 16."
      >
        <p className="mt-5 leading-7">
          On September 25, Zug Zug sent two groups into Blackwing Lair just four minutes apart. One logged 24
          characters, the other 23. They didn’t share a single character.
        </p>
        <p className="mt-3 leading-7">
          One group kept raiding on Fridays. The other appeared on Wednesdays. On Monday, November 9, familiar
          names from both groups cleared all nine bosses together in <strong>1:01:01</strong>.
        </p>
        <p className="mt-3 leading-7">
          The schedule changed again in December. Thirteen characters from all three Monday evening runs returned
          on Wednesday, December 9. None of that Wednesday roster appeared in the separate Monday, December 7 run
          at 02:02 UTC. We use start times and roster overlap rather than weekdays or presumed raid leaders to
          label the groups.
        </p>
        <figure className="my-6">
          <figcaption className="font-wow text-xl">Who joined the 40-character clear?</figcaption>
          <div aria-hidden="true" className="my-4 flex h-5 gap-0.5">
            {origins.map(([label, count, color]) => (
              <span key={label} style={{ flex: count }} className={color} />
            ))}
          </div>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {origins.map(([label, count, color]) => (
              <li key={label} className="flex items-center gap-2">
                <span className={`size-3 ${color}`} />
                <strong>{count}</strong> {label}
              </li>
            ))}
          </ul>
        </figure>
        <p className="text-sm leading-6 text-muted-foreground">
          We matched characters against 13 evening reports from September 25 through November 6. The group names
          describe schedules, not official teams. Characters absent from those reports may still be longtime guild
          members.
        </p>
        <details className="mt-5">
          <summary className="w-fit cursor-pointer rounded border border-[#72aac6] px-4 py-2 font-semibold text-[#94c9e3] hover:bg-card">
            View raid rosters
          </summary>
          <p className="my-3 text-sm text-muted-foreground">
            Five public snapshots · UTC · alphabetical character names
          </p>
          {rosters.map(({ date, label, names, slug }) => (
            <details key={slug} className="border-t border-border py-3 text-sm">
              <summary className="cursor-pointer">
                <time dateTime={`${date}Z`}>{date.slice(5).replace("T", " ")}</time> · {label} ({names.length})
              </summary>
              <ul className="my-4 grid grid-cols-2 gap-2 break-words sm:grid-cols-4">
                {names.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
              <a
                className="text-[#94c9e3] underline"
                href={trackedTenantUrl(
                  `https://capy.chronicleclassic.com/instances/${slug}`,
                  "featured_raid_report",
                )}
              >
                Open raid report ↗
              </a>
            </details>
          ))}
        </details>
        <p className="mt-6 leading-7">
          Zug Zug also raided between midnight and 03:00 UTC. That group cleared nearly an hour faster in December
          than in August. We follow its 19 clears separately below.
        </p>
      </StudySection>
    </>
  );
}
