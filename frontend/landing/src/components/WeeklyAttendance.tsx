import { useRef, useState } from "react";
import { AttendanceDialog } from "./AttendanceDialog";
import { AttendanceGrid } from "./AttendanceGrid";
import snapshot from "../data/zug-zug-weekly.csv?raw";
import download from "../data/zug-zug-weekly.csv?url";
import { StudySection } from "./StudySection";

const weeks = snapshot
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => line.split(","));
const columns = ["Week", "Total", "BWL core", "BWL", "MC", "ZG", "Kara", "AQ40", "AQ20", "Other only"];

const tabs = [
  [1, "Early UTC"],
  [2, "Evening UTC"],
  [0, "Crossed schedules"],
] as const;
export function WeeklyAttendance() {
  const [team, setTeam] = useState<number>(1);
  const dialog = useRef<HTMLDialogElement>(null);
  const [week, setWeek] = useState(weeks.length - 1);
  function open(index: number) {
    setWeek(index);
    dialog.current?.showModal();
  }
  return (
    <StudySection
      id="attendance"
      title="Roster and attendance"
      insight="18 characters crossed schedules"
      takeaway="Of 168 BWL characters, 18 appeared in both time slots. Two became evening regulars after qualifying for the early core. None qualified for both at the same week’s end."
    >
      <div className="mb-5 flex flex-wrap gap-2">
        {tabs.map(([t, label]) => (
          <button
            key={t}
            aria-pressed={team === t}
            onClick={() => setTeam(t)}
            className="rounded border border-border px-3 py-2 text-sm aria-pressed:border-[#94c9e3] aria-pressed:text-[#94c9e3]"
          >
            {label}
          </button>
        ))}
      </div>
      <AttendanceGrid
        team={team}
        onWeek={(monday) => open(Math.max(0, weeks.findIndex(([date]) => date === monday)))}
      />
      <button
        className="mb-4 rounded border border-[#72aac6] px-4 py-2 text-[#94c9e3]"
        aria-haspopup="dialog"
        onClick={() => open(week)}
      >
        View BWL attendance
      </button>
      <AttendanceDialog
        team={team}
        dialog={dialog}
        dates={weeks.map((row) => row[0])}
        week={week}
        onWeek={setWeek}
      />
      <p className="leading-7">
        Each row is a character and each column is one BWL raid, sorted by attendance. A filled square means the
        character was there. An outlined square marks a missed raid between their first and last appearance. Bars
        above show how many raiders had already raided with that team. Select a date to list that week’s raiders and
        their recent attendance.
      </p>
      <p className="mt-3 text-sm text-muted-foreground">
        The evening team ran separate Friday and Wednesday rosters until November 9, its first observed regrouping.
        Crossed schedules shows only the 18 characters seen with both teams, across all 44 raids.
      </p>
      <details className="my-4 text-sm">
        <summary className="cursor-pointer text-[#94c9e3]">Guild-wide counts by raid · 20 weeks</summary>
        <div className="styled-scrollbar overflow-x-auto">
          <table className="w-full whitespace-nowrap text-right tabular-nums">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th key={col} className="p-2">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map(([date, ...counts]) => (
                <tr key={date} className="border-t border-border">
                  <th scope="row">
                    {date.slice(5)}
                    {counts[counts.length - 1] !== "0" ? "*" : ""}
                  </th>
                  {counts.slice(0, -1).map((n, i) => (
                    <td key={columns[i + 1]} className="p-2">
                      {n || "N/A"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3">
          Raid columns overlap. Other only means no observed BWL appearance that week. Weeks start Monday UTC. Kara
          is Lower Tower of Karazhan. AQ40 and AQ20 are Temple and Ruins.
        </p>
      </details>
      <p className="text-sm leading-6 text-muted-foreground">
        * Missing one roster the week of September 7 and two the week of October 12. Counts and subsequent core
        estimates may be incomplete.{" "}
        <a className="underline" download="zug-zug-weekly.csv" href={download}>
          Download weekly CSV
        </a>
      </p>
    </StudySection>
  );
}
