import { AttendanceGrid } from "./AttendanceGrid";
import snapshot from "../data/zug-zug-weekly.csv?raw";
import { StudySection } from "./StudySection";
import { TeamTabs } from "./TeamTabs";

const weeks = snapshot
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => line.split(","));
const columns = ["Week", "Total", "BWL core", "BWL", "MC", "ZG", "Kara", "AQ40", "AQ20", "Other only"];

const tabs = [
  { name: "Early team", color: "#94c9e3" },
  { name: "Friday group", color: "#e2b25a" },
  { name: "Wednesday group", color: "#c7893a" },
];
export function WeeklyAttendance() {
  return (
    <StudySection
      id="attendance"
      title="Roster"
      insight="A few regulars carry a wide roster"
      takeaway="The early team used 91 characters over 19 raids, but only 31 of them came to at least half. Every team was a steady group with a much larger rotation around it."
    >
      <TeamTabs tabs={tabs}>{(i) => <AttendanceGrid index={i} />}</TeamTabs>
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
                      {n || "–"}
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
        estimates may be incomplete.
      </p>
    </StudySection>
  );
}
