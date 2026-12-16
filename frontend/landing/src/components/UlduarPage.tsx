import { lockoutWeeks } from "../data/ulduarWeeks";
import { StudyShell } from "./SpeedrunStudy";
import { StudySection } from "./StudySection";
import { useState } from "react";
import snapshot from "../../case-studies/zug-zug-ulduar/snapshot.json";
import { trackedTenantUrl } from "../trackedLinks";
import "./ulduar.css";

const files = import.meta.glob<string>(
  "../../case-studies/zug-zug-ulduar/data/*",
  { eager: true, query: "?url", import: "default" },
);
type Member = {
  name: string;
  job: string;
  role: string;
  prior: Partial<Record<string, number>>;
};
const runs: { slug: string; start: string; size: string; roster: Member[] }[] =
  snapshot.runs;
const pulls = snapshot.pulls;
type Pull = (typeof pulls)[number];
const bossNames = [
  "Flame Leviathan",
  "XT-002 Deconstructor",
  "Assembly of Iron",
  "Hodir",
  "Thorim",
  "Freya",
  "Mimiron",
  "General Vezax",
  "Yogg-Saron",
  "Algalon the Observer",
];
const report = (slug: string) =>
  trackedTenantUrl(
    `https://chromie.chronicleclassic.com/instances/${slug}`,
    "featured_raid_report",
  );
const date = (s: string) =>
  new Date(s).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
function clock(ms: number) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const sum = (list: Pull[]) => list.reduce((n, p) => n + p.ms, 0);
const pct = (x: number, total: number) => `${(100 * x) / total}%`;
const symbols: Record<string, string> = {
  normal: "N",
  hard: "H",
  intermediate: "I",
  unknown: "?",
  standalone: "A",
};
const weeks = lockoutWeeks(runs);
const bySize = (size: string) =>
  weeks.flatMap((w) => w.entries.filter((r) => r.size === size));
function WeekHeaders({ raids }: { raids: typeof runs }) {
  return (
    <tr className="lockout">
      <th>Reset</th>
      {lockoutWeeks(raids).map(({ start, entries }) => (
        <th key={start} colSpan={entries.length} scope="colgroup">
          {date(start)}
        </th>
      ))}
    </tr>
  );
}
const forBoss = (size: string, boss: string) =>
  pulls.filter(
    (p) =>
      p.boss === boss && runs.some((r) => r.size === size && r.slug === p.slug),
  );
const winSlug = "TLO38I0jtWffgxLC";
const switchSlug = "2Z1UHGyIL3GcuCL7";
function Size({
  value,
  onChange,
}: {
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <div className="flex gap-2">
      {["10", "25"].map((n) => (
        <button key={n} aria-pressed={value === n} onClick={() => onChange(n)}>
          {n} players
        </button>
      ))}
    </div>
  );
}
function Boss({
  value,
  onChange,
}: {
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <select
      aria-label="Boss"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {bossNames.slice(0, -1).map((n) => (
        <option key={n}>{n}</option>
      ))}
    </select>
  );
}
function Sequence({ rows }: { rows: Pull[] }) {
  const max = Math.max(...rows.map((p) => p.ms));
  return (
    <div className="sequence">
      {rows.map((p, i) => {
        const gap =
          i && rows[i - 1].slug === p.slug
            ? Date.parse(p.start) -
              Date.parse(rows[i - 1].start) -
              rows[i - 1].ms
            : 0;
        return (
          <div key={p.start}>
            {gap > 0 && <small>{clock(gap)} between pulls</small>}
            <div className="flex justify-between gap-2 text-sm">
              <span>
                {p.start.slice(11, 19)} · {p.mode} {p.win ? "kill" : "wipe"}
              </span>
              <b>{clock(p.ms)}</b>
            </div>
            <div className="track">
              <div
                className={p.win ? "gold" : "ice"}
                style={{ width: pct(p.ms, max) }}
              >
                {p.deaths.map((t, j) => (
                  <i key={j} style={{ left: pct(t, p.ms) }} />
                ))}
              </div>
            </div>
            <small>
              {p.signal} · {p.deaths.length} deaths
              {p.deaths.length > 0 && ` · first at ${clock(p.deaths[0])}`}
            </small>
          </div>
        );
      })}
    </div>
  );
}
function Atlas() {
  const [size, setSize] = useState("25"),
    [slug, setSlug] = useState(switchSlug),
    [boss, setBoss] = useState("Mimiron");
  const raids = bySize(size),
    current = raids.find((r) => r.slug === slug)!;
  const selected = pulls.filter((p) => p.slug === slug && p.boss === boss);
  function change(n: string) {
    setSize(n);
    setSlug(n === "10" ? winSlug : switchSlug);
    setBoss(n === "10" ? bossNames[9] : "Mimiron");
  }
  return (
    <>
      <StudySection
        id="calendar"
        title="Two raid sizes, one guild"
        insight="54 characters in both sizes"
        takeaway="The 10-player and 25-player rosters overlap. The lists include substitutes."
      >
        <div className="ulduar">
          <p>
            Chronicle recorded 98 characters across 41 Zug Zug reports on
            ChromieCraft. The 10-player reports list 67 characters, the
            25-player reports list 85, and 54 appear in both. Report attendance
            includes substitutes and can exceed raid capacity.
          </p>
          <p>
            Each row starts Wednesday at 08:00 UTC. Eight weeks had multiple
            10-player reports and five had two 25-player reports. No character
            appeared twice in the same size during a single lockout.
          </p>
          <div className="scroll styled-scrollbar">
            <table aria-label="Raids by weekly lockout">
              <thead>
                <tr>
                  <th>Reset</th>
                  <th>10 players</th>
                  <th>25 players</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map(({ start, entries }) => (
                  <tr key={start}>
                    <th scope="row">{date(start)}</th>
                    {["10", "25"].map((n) => {
                      const group = entries.filter((r) => r.size === n);
                      return (
                        <td key={n}>
                          <div className="flex flex-wrap justify-center gap-1 p-1">
                            {group.length
                              ? group.map((r) => (
                                  <button
                                    key={r.slug}
                                    aria-pressed={slug === r.slug}
                                    aria-label={`${n} players, ${date(r.start)} ${r.start.slice(11, 16)} UTC`}
                                    onClick={() => {
                                      setSize(n);
                                      setSlug(r.slug);
                                    }}
                                  >
                                    {date(r.start)} · {r.start.slice(11, 16)}
                                  </button>
                                ))
                              : "No report"}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            Select a report to update the progression map. Start times are UTC.
            The last week only includes reports through December 10.
          </small>
          <p>
            <a href={report(slug)}>
              {date(current.start)} · {current.start.slice(11, 16)} UTC
            </a>{" "}
            · {current.roster.length} listed ·{" "}
            {pulls.filter((p) => p.slug === slug && p.win).length} kills on the
            map, including{" "}
            {
              pulls.filter((p) => p.slug === slug && p.win && p.mode === "hard")
                .length
            }{" "}
            hard
          </p>
        </div>
      </StudySection>
      <StudySection
        id="map"
        title="The progression map"
        insight="One report per column"
        takeaway="Select any recorded result to see the order of pulls and deaths."
        kind="info"
      >
        <div className="ulduar">
          <p>
            Each column is a {size}-player report, grouped by Wednesday reset.
            Select a result for every recorded kill and wipe on that boss. Dates
            are UTC, month over day.
          </p>
          <Size value={size} onChange={change} />
          <small>
            H hard · N normal · I intermediate · A Algalon · ? unclassified kill
            · × wipes only · dot no result. An underline marks wipes before a
            kill.
          </small>
          <div className="scroll styled-scrollbar">
            <table>
              <thead className="weekly-head">
                <WeekHeaders raids={raids} />
                <tr>
                  <th>Boss</th>
                  {raids.map((r) => (
                    <th
                      key={r.slug}
                      className={slug === r.slug ? "selected" : ""}
                    >
                      {r.start.slice(5, 7)}
                      <br />
                      {r.start.slice(8, 10)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bossNames.map((name) => (
                  <tr key={name}>
                    <th>
                      {name
                        .split(" Deconstructor")[0]
                        .replace(" the Observer", "")}
                    </th>
                    {raids.map((r) => {
                      const rows = pulls.filter(
                          (p) => p.slug === r.slug && p.boss === name,
                        ),
                        kill = rows.find((p) => p.win);
                      const label = `${name}, ${date(r.start)} ${r.start.slice(11, 16)}, ${rows.length} pulls, ${kill ? kill.mode + " kill" : "wipes only"}`;
                      return (
                        <td key={r.slug}>
                          {rows.length ? (
                            <button
                              title={label}
                              aria-label={label}
                              aria-pressed={boss === name && slug === r.slug}
                              className={`${kill?.mode ?? "wipe"} ${kill && rows[0] !== kill ? "underline underline-offset-4" : ""}`}
                              onClick={() => {
                                setSlug(r.slug);
                                setBoss(name);
                              }}
                            >
                              {kill ? symbols[kill.mode] : "×"}
                            </button>
                          ) : (
                            "·"
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="inset">
            <a href={report(slug)}>
              {date(current.start)} · {boss} · Open report ↗
            </a>
            {selected.length ? (
              <Sequence rows={selected} />
            ) : (
              <p>No kill or wipe for this boss in this report.</p>
            )}
          </div>
        </div>
      </StudySection>
      <StudySection
        id="milestones"
        title="When the kills changed"
        insight="Twelve in a row"
        takeaway="Every recorded 25-player XT-002 kill from October 1 onward was hard."
      >
        <div className="ulduar">
          <p>
            In the 25-player series, XT-002 fell on normal on September 10 and
            17. Starting October 1, all twelve recorded kills were hard. The
            table follows the selected size above. First means first observed,
            not necessarily a guild first.
          </p>
          <div className="scroll styled-scrollbar">
            <table>
              <thead>
                <tr>
                  {[
                    "Boss",
                    "First normal kill",
                    "First hard pull",
                    "First hard kill",
                    "Hard wipes before kill",
                    "Later hard / classified kills",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bossNames.slice(0, -1).map((name) => {
                  const list = forBoss(size, name),
                    hard = list.filter((p) => p.mode === "hard"),
                    win = hard.find((p) => p.win),
                    later = win
                      ? list
                          .slice(list.indexOf(win) + 1)
                          .filter((p) => p.win && p.mode !== "unknown")
                      : [];
                  return (
                    <tr key={name}>
                      <th>{name.replace(" Deconstructor", "")}</th>
                      {[
                        list.find((p) => p.win && p.mode === "normal"),
                        hard[0],
                        win,
                      ].map((p, i) => (
                        <td key={i}>
                          {p ? (
                            <a href={report(p.slug)}>{date(p.start)}</a>
                          ) : (
                            "?"
                          )}
                        </td>
                      ))}
                      <td>{win ? hard.indexOf(win) : "?"}</td>
                      <td>
                        {later.length
                          ? `${later.filter((p) => p.mode === "hard").length} / ${later.length}`
                          : "?"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <small>
            Only identifiable hard wipes count. Zero does not prove a first-pull
            kill. Later kills exclude the first hard kill and unknown modes.
          </small>
        </div>
      </StudySection>
    </>
  );
}
function People() {
  const [size, setSize] = useState("25"),
    [boss, setBoss] = useState("Mimiron"),
    [job, setJob] = useState(""),
    [role, setRole] = useState("");
  const raids = bySize(size),
    people = raids.flatMap((r) => r.roster),
    names = [
      ...new Set(
        people
          .filter((x) => (!job || job === x.job) && (!role || role === x.role))
          .map((x) => x.name),
      ),
    ].sort();
  return (
    <>
      <StudySection
        id="people"
        title="Who had done it before?"
        insight="Experience across sizes"
        takeaway="A ranked hard kill in either format counts toward previous experience."
        kind="info"
      >
        <div className="ulduar">
          <p>
            Read across a character’s row. Each number counts earlier hard kills
            for the selected boss with a ranking record for that character,
            across both sizes. Zero means no earlier credit in this sample. A
            dot means absent or filtered out.
          </p>
          <div className="flex flex-wrap gap-2">
            <Size value={size} onChange={setSize} />
            <Boss value={boss} onChange={setBoss} />
            <select
              aria-label="Class"
              value={job}
              onChange={(e) => setJob(e.target.value)}
            >
              <option value="">All classes</option>
              {[...new Set(runs.flatMap((r) => r.roster.map((x) => x.job)))]
                .sort()
                .map((j) => (
                  <option key={j}>{j}</option>
                ))}
            </select>
            <select
              aria-label="Role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="">All roles</option>
              {["tank", "heal", "dps", "mixed", "unknown"].map((j) => (
                <option key={j}>{j}</option>
              ))}
            </select>
          </div>
          <small>
            {names.length} characters · Role is the most frequent ranked role in
            each report. Ties are mixed.
          </small>
          <div className="scroll styled-scrollbar max-h-96">
            <table>
              <thead className="weekly-head">
                <WeekHeaders raids={raids} />
                <tr>
                  <th>Character</th>
                  {raids.map((r) => (
                    <th key={r.slug}>
                      {r.start.slice(5, 7)}
                      <br />
                      {r.start.slice(8, 10)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {names.map((name) => (
                  <tr key={name}>
                    <th>{name}</th>
                    {raids.map((r) => {
                      const x = r.roster.find(
                        (y) =>
                          y.name === name &&
                          (!role || y.role === role) &&
                          (!job || job === y.job),
                      );
                      const n = x ? (x.prior[boss] ?? 0) : 0;
                      return (
                        <td
                          key={r.slug}
                          className={x ? (n ? "experienced" : "new") : ""}
                          title={
                            x ? `${x.job} · ${x.role} · ${date(r.start)}` : ""
                          }
                        >
                          {x ? n : "·"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </StudySection>
    </>
  );
}
function Attempts() {
  const [size, setSize] = useState("25"),
    [boss, setBoss] = useState("Mimiron");
  const list = forBoss(size, boss),
    wipes = list.filter((p) => !p.win),
    hard = wipes.filter((p) => p.mode === "hard");
  return (
    <>
      <StudySection
        id="cost"
        title="The cost of a kill"
        insight="45 confirmed hard wipes"
        takeaway="Emergency Mode appeared in 45 of 49 Mimiron wipes."
      >
        <div className="ulduar">
          <p>
            Mimiron accounts for 49 wipes across both sizes. Emergency Mode
            appeared on a boss unit during 45 of them. The remaining four have
            no confirmed mode.
          </p>
          <div className="flex flex-wrap gap-3">
            <Boss value={boss} onChange={setBoss} />
            <Size value={size} onChange={setSize} />
          </div>
          <p>
            {wipes.length} wipes · {clock(sum(wipes))} in failed pulls ·{" "}
            {hard.length} confirmed hard wipes ({clock(sum(hard))}) ·{" "}
            {wipes.reduce((n, p) => n + p.deaths.length, 0)} deaths on wipes
          </p>
          <small>
            Expand a report to compare pulls. Gold bars mark kills, blue bars
            mark wipes. Red ticks mark deaths. Bars scale to the longest pull in
            each report. Times are minutes:seconds. Gaps include all intervening
            activity.
          </small>
          <div key={boss + size}>
            {[...new Set(list.map((p) => p.slug))].map((slug) => {
              const rows = list.filter((p) => p.slug === slug);
              return (
                <details key={slug}>
                  <summary>
                    {date(rows[0].start)} · {rows.length} pulls ·{" "}
                    {clock(sum(rows))} total
                  </summary>
                  <Sequence rows={rows} />
                  <a href={report(slug)}>Open report ↗</a>
                </details>
              );
            })}
          </div>
        </div>
      </StudySection>
    </>
  );
}
function Algalon() {
  const [size, setSize] = useState("10"),
    [index, setIndex] = useState(24);
  const list = forBoss(size, bossNames[9]),
    p = list[index];
  const events = p.people
    .flatMap((person) => [
      ...person.deaths.map((t) => ({ t, name: person.name, dead: true })),
      ...person.revives.map((t) => ({ t, name: person.name, dead: false })),
    ])
    .sort((a, b) => a.t - b.t);
  const dead = new Set<string>();
  let path = "M0 0";
  for (const e of events) {
    if (e.dead) dead.add(e.name);
    else dead.delete(e.name);
    path += ` H${(1000 * e.t) / p.ms} V${(100 * dead.size) / p.people.length}`;
  }
  path += " H1000";
  return (
    <>
      <StudySection
        id="algalon"
        title="The eighth pull of the night"
        insight="The second death"
        takeaway="On the winning pull, the second death came 68 seconds later than on the last wipe."
      >
        <div className="ulduar">
          <p>
            Across 24 wipes, Zug Zug spent 70 minutes and 28 seconds in recorded
            10-player Algalon pulls. Seven wipes came on November 23. The eighth
            pull that night lasted 5:13 and ended in a kill.
          </p>
          <p>
            Compare pulls 24 and 25. The first death came earlier on the kill
            (1:48 versus 1:51), but the second came more than a minute later
            (4:04 versus 2:56).
          </p>
          <Size
            value={size}
            onChange={(n) => {
              setSize(n);
              setIndex(n === "10" ? 24 : 0);
            }}
          />
          <div className="inset">
            <small>
              Choose a pull · numbered across all {size}-player reports
            </small>
            {[...new Set(list.map((x) => x.slug))].map((slug) => (
              <div
                key={slug}
                className="my-2 flex flex-wrap items-center gap-1"
              >
                <a className="w-20" href={report(slug)}>
                  {date(list.find((x) => x.slug === slug)!.start)}
                </a>
                {list.map(
                  (x, i) =>
                    x.slug === slug && (
                      <button
                        key={i}
                        className={x.win ? "hard" : ""}
                        aria-pressed={i === index}
                        onClick={() => setIndex(i)}
                      >
                        {i + 1}
                      </button>
                    ),
                )}
              </div>
            ))}
            <h3>
              Pull {index + 1} · {p.win ? "Kill" : "Wipe"} · {clock(p.ms)}
            </h3>
            <small>
              {p.people.length} observed characters · {p.deaths.length} deaths ·{" "}
              {p.start.slice(11, 19)} UTC
            </small>
            <svg
              viewBox="0 -3 1000 106"
              preserveAspectRatio="none"
              className="my-3 h-32 w-full bg-black/30"
              role="img"
              aria-label="Estimated surviving share from recorded deaths and revivals"
            >
              <path d="M0 50H1000" stroke="#52606d" strokeDasharray="5 5" />
              <path
                d={path}
                stroke="#e2b25a"
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
                fill="none"
              />
            </svg>
            <div className="flex justify-between text-sm">
              <span>0:00</span>
              <span>Estimated alive · midpoint 50%</span>
              <span>{clock(p.ms)}</span>
            </div>
            <details>
              <summary>Characters and life events</summary>
              <p>{p.people.map((a) => a.name).join(", ")}</p>
              {events.map((e, i) => (
                <div key={i}>
                  {clock(e.t)} · {e.name} · {e.dead ? "death" : "revival"}
                </div>
              ))}
            </details>
          </div>
        </div>
      </StudySection>
      <StudySection
        id="after"
        title="After the first kill"
        insight="Nine players returned"
        takeaway="Nine of ten characters on the kill appeared in all ten December 8 attempts."
      >
        <div className="ulduar">
          <p>
            Nine of the ten characters observed on the{" "}
            <a href={report(winSlug)}>November 23 kill</a> also appear in every
            one of the ten{" "}
            <a href={report("fmWMZhIXut6LiE_4")}>December 8 pulls</a>. All ten
            ended in wipes. The 25-player reports contain another 29 Algalon
            wipes and no recorded kill.
          </p>
        </div>
      </StudySection>
    </>
  );
}
const contents = [
  ["overview", "Overview"],
  ["calendar", "Raid calendar"],
  ["map", "Progression map"],
  ["milestones", "First hard kills"],
  ["switches", "Back to normal"],
  ["people", "Prior experience"],
  ["cost", "Time on wipes"],
  ["algalon", "Algalon"],
  ["after", "After the kill"],
  ["sources", "Sources and limits"],
];
export function UlduarPage() {
  return (
    <StudyShell
      contents={contents}
      dataHref="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/zug-zug-ulduar/data"
    >
      <StudySection
        id="overview"
        kind="info"
        insight="Reading the reports"
        takeaway="Dates are UTC. We group reports by raid capacity, not by fixed teams. A missing hard-mode signal is not proof of a normal pull."
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">
          Guild case study · ChromieCraft · Sep 10 to Dec 10, 2026
        </p>
        <div className="mt-4 flex items-center gap-4 sm:gap-6">
          <img
            src="/case-studies/zug-zug-logo.webp"
            alt="Zug Zug guild logo"
            width={96}
            height={96}
            className="size-16 shrink-0 rounded-lg object-cover sm:size-24"
          />
          <h1
            id="overview-title"
            className="font-wow text-3xl font-bold sm:text-5xl"
          >
            Zug Zug’s road to Algalon
          </h1>
        </div>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
          {[
            ["Reports", runs.length],
            ["Characters", 98],
            ["Raid sizes", "10 / 25"],
            ["Algalon pulls", 64],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-wow text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-3xl leading-7 text-foreground">
          Zug Zug defeated Algalon on their 25th recorded attempt in 10-player
          Ulduar. Their next ten attempts in that format ended in wipes.
        </p>
      </StudySection>
      <Atlas />
      <StudySection
        id="switches"
        title="Back to normal"
        insight="Two modes in one raid"
        takeaway="A normal kill can follow a hard-mode wipe. The result alone misses that attempt."
      >
        <div className="ulduar">
          <p>
            After 25-player hard kills on October 22 and 29, Zug Zug wiped on
            Mimiron with Emergency Mode active on November 5. The next pull
            began 3:15 later and ended in a normal kill. They killed Vezax on
            hard in the same report.
          </p>
          {["4Y6FmO3hwCrFb1-n", "vFaXWNLoIiclEYxn", switchSlug].map((slug) => {
            const rows = pulls.filter(
              (p) =>
                p.slug === slug &&
                p.boss === (slug === switchSlug ? "Mimiron" : "General Vezax"),
            );
            return (
              <div className="inset" key={slug}>
                <a href={report(slug)}>
                  {date(rows[0].start)} ·{" "}
                  {runs.find((r) => r.slug === slug)!.size} players ·{" "}
                  {rows[0].boss} ↗
                </a>
                <Sequence rows={rows} />
              </div>
            );
          })}
        </div>
      </StudySection>
      <People />
      <Attempts />
      <Algalon />
      <StudySection
        id="sources"
        title="Sources and limits"
        insight="Observed, not inferred"
        takeaway="Unknown modes stay unclassified. The downloadable tables include the underlying evidence."
        kind="info"
      >
        <div className="ulduar">
          <p>
            September 10 to December 10, 2026, UTC. We group reports by
            capacity, not by fixed team. Charts exclude resets and partial
            results. Hard includes four towers, three elders and at most one
            light. Algalon stands alone. Intermediate settings are separate.
          </p>
          <p>
            We use Chronicle’s labels plus Emergency Mode on Mimiron, Heartbreak
            on XT-002 and the Saronite Animus on Vezax. A missing signal stays
            unknown. The original run and progression summaries predate the aura
            pass. Use modes.csv for the charts.
          </p>
          <p>
            Algalon participants appear in damage, healing, death or revival
            events within the pull. Survival starts with all observed characters
            alive and changes only at recorded deaths and revivals. The logs do
            not establish why the raid changed modes.
          </p>
          <div className="flex flex-wrap gap-4">
            {Object.entries(files).map(([path, url]) => (
              <a key={path} download={path.split("/").pop()} href={url}>
                {path.split("/").pop()}
              </a>
            ))}
          </div>
          <details>
            <summary>All 41 source reports</summary>
            {runs.map((r) => (
              <div key={r.slug}>
                <a href={report(r.slug)}>
                  {date(r.start)} · {r.start.slice(11, 16)} UTC · {r.size}{" "}
                  players
                </a>
              </div>
            ))}
          </details>
        </div>
      </StudySection>
    </StudyShell>
  );
}
