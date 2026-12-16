import { useState } from "react";
import survival from "../data/zug-zug-survival.csv?raw";
import { StudySection } from "./StudySection";
// Editorial snapshot. See README for sources, matching rules and redaction policy.
const splits = [
  ["Start to Vaelastrasz", "8:43", "8:11", "8:59"],
  ["Vaelastrasz to Broodlord", "21:50", "17:16", "13:39"],
  ["Broodlord to Firemaw", "10:21", "8:50", "9:21"],
  ["Firemaw to Flamegor", "29:44", "26:08", "19:54"],
  ["Flamegor to Chromaggus", "7:42", "6:41", "8:02"],
  ["Chromaggus to Nefarian", "20:17", "9:06", "9:03"],
];

function PeriodChart({ label, rows }: { label: string; rows: string[][] }) {
  const values = rows.map((row) =>
    row.slice(1).map((value) => value.split(":").reduce((total, part) => total * 60 + Number(part), 0)),
  );
  const scales = values.map((row) => Math.max(...row));
  return (
    <figure className="my-5 text-sm tabular-nums">
      <figcaption className="mb-3 font-semibold text-[#e2b25a]">{label}</figcaption>
      <div className="grid grid-cols-[1fr_1fr_1fr_1.3fr] gap-x-2 sm:grid-cols-[2.4fr_1fr_1fr_1fr_1.4fr]">
        <span className="hidden sm:block" />
        {["Early · 6", "Middle · 7", "Late · 6"].map((period) => (
          <span key={period} className="text-muted-foreground">
            {period}
          </span>
        ))}
        <span className="text-muted-foreground">Trend</span>
        {rows.map(([name, ...cells], i) => (
          <div
            key={name}
            className="col-span-full grid grid-cols-subgrid items-center border-b border-border py-3"
          >
            <span className="col-span-full mb-1 font-medium sm:col-span-1 sm:mb-0">{name}</span>
            {cells.map((cell, j) => (
              <div key={j}>
                {cell}
                <div className="mt-1 h-2 bg-black/25">
                  <div className="h-full bg-[#72aac6]" style={{ width: `${(100 * values[i][j]) / scales[i]}%` }} />
                </div>
              </div>
            ))}
            <svg viewBox="0 0 90 36" className="w-full" aria-hidden="true">
              <polyline
                points={values[i].map((v, k) => `${5 + 40 * k},${32 - (28 * v) / scales[i]}`).join(" ")}
                fill="none"
                stroke="#e2b25a"
                strokeWidth="2"
              />
              {values[i].map((v, k) => (
                <circle key={k} cx={5 + 40 * k} cy={32 - (28 * v) / scales[i]} r="3" fill="#e2b25a" />
              ))}
            </svg>
          </div>
        ))}
      </div>
    </figure>
  );
}

export function TeamProgress() {
  return (
    <>
      <StudySection
        id="splits"
        title="Where the team saved time"
        insight="The bottleneck shifted"
        takeaway="After the middle period, the last room improved by just three seconds. Firemaw to Flamegor got 6:14 faster. That’s where to look for the next lesson."
      >
        <p>Median clear: 1:32:04 early, 1:21:26 in the middle, 1:15:54 late.</p>
        <PeriodChart label="Median time between kills (m:ss) · 19 clears in order" rows={splits} />
        <p className="text-sm text-muted-foreground">
          Includes trash, wipes and breaks. Each row has its own median.
        </p>
      </StudySection>
      <StudySection
        id="players"
        title="Team output and size"
        insight="Smaller raids, faster clears"
        takeaway="The late group logged fewer characters and less total DPS than the middle group, yet its median clear was 5:32 faster. Lower HPS alone doesn’t tell us whether healing improved."
      >
        <PeriodChart
          label="Median per clear · all roles"
          rows={[
            ["Team DPS", "13664", "17212", "12977"],
            ["Team HPS", "2317", "1909", "1879"],
            ["Characters", "37.5", "37", "29"],
          ]}
        />
        <p className="text-sm text-muted-foreground">
          Each row uses its own scale. Divide total damage or healing plus absorbs by combined scored kill time.
          Excludes trash and wipes. Character counts cover the whole clear.
        </p>
      </StudySection>
      <Survival />
    </>
  );
}

// Static numeric snapshot. Boss names in this dataset contain no commas.
const fights = survival
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [date, boss, count, ...samples] = line.split(",");
    return { date, boss, count: Number(count), alive: samples[0] ? samples.map(Number) : [] };
  });
const bosses = [...new Set(fights.map((f) => f.boss))];
const dates = [...new Set(fights.map((f) => f.date))];

function Survival() {
  const [boss, setBoss] = useState("Nefarian");
  const [date, setDate] = useState("2026-12-07");
  const [pct, setPct] = useState(75);
  const fight = fights.find((f) => f.boss === boss && f.date === date)!;
  return (
    <StudySection
      id="survival"
      title="How many were alive?"
      insight="Watch the last quarter"
      takeaway="On Dec 7, Nefarian’s group went from 26 alive at 75% to 21 at 90%. Check the deaths in that interval before reviewing the whole fight."
    >
      <div className="flex flex-wrap gap-3">
        <select
          className="max-w-full bg-card p-2"
          aria-label="Boss"
          value={boss}
          onChange={(e) => setBoss(e.target.value)}
        >
          {bosses.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
        <select
          className="bg-card p-2"
          aria-label="Raid date UTC"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        >
          {dates.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </div>
      {fight.alive.length ? (
        <>
          <output className="my-4 block font-wow text-xl text-[#e2b25a]">
            {fight.alive[pct]} of {fight.count} alive at {pct}%
          </output>
          <svg
            className="h-32 w-full bg-black/20"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline
              points={fight.alive.map((v, i) => `${i},${98 - (96 * v) / fight.count}`).join(" ")}
              fill="none"
              stroke="#94c9e3"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={pct}
              x2={pct}
              y1="0"
              y2="100"
              stroke="#e2b25a"
              vectorEffect="non-scaling-stroke"
              strokeWidth="2"
            />
          </svg>
          <input
            type="range"
            aria-label="Elapsed fight percentage"
            className="w-full accent-[#e2b25a]"
            min={0}
            max={100}
            value={pct}
            onChange={(e) => setPct(Number(e.target.value))}
          />
          <div className="flex justify-between text-xs">
            <span>Pull</span>
            <span>50%</span>
            <span>Kill</span>
          </div>
        </>
      ) : (
        <p className="my-3">Survival unavailable: this partial fight’s timestamps didn’t match the rankings.</p>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        Elapsed scored kill time, not boss health. We assume ranked participants start alive and replay recorded
        deaths and revives.
      </p>
    </StudySection>
  );
}
