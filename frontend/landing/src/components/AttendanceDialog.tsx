import { useState, type RefObject } from "react";
import { attendanceAt, teams } from "../data/teamAttendance";

export function AttendanceDialog({
  team,
  dialog,
  dates,
  week,
  onWeek,
}: {
  team: number;
  dialog: RefObject<HTMLDialogElement | null>;
  dates: string[];
  week: number;
  onWeek: (week: number) => void;
}) {
  const [onlyCore, setOnlyCore] = useState(false);
  const [search, setSearch] = useState("");
  const selected = attendanceAt(dates[week], team);
  const names = [...(onlyCore ? selected.core : selected.present)]
    .sort()
    .filter((n) => n.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <dialog
      ref={dialog}
      aria-labelledby="attendance-dialog-title"
      onClose={() => {
        setSearch("");
        setOnlyCore(false);
      }}
      className="m-auto w-[min(94vw,42rem)] rounded-lg border border-border bg-background text-foreground shadow-xl backdrop:bg-black/75"
    >
      <div className="flex max-h-[85dvh] flex-col gap-3 p-4 sm:p-6">
        <div className="flex items-center justify-between">
          <h3 id="attendance-dialog-title" className="font-wow text-2xl">
            {teams[team]} attendance
          </h3>
          <button className="rounded border border-border px-3 py-1" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        <label>
          Week of{" "}
          <select
            className="bg-card p-2"
            value={week}
            onChange={(e) => {
              onWeek(Number(e.target.value));
              setOnlyCore(false);
            }}
          >
            {dates.map((date, i) => (
              <option key={date} value={i}>
                {date}
              </option>
            ))}
          </select>{" "}
          UTC
        </label>
        <div className="flex flex-wrap gap-2 text-sm">
          {[false, true].map((core) => (
            <button
              key={String(core)}
              disabled={core && !selected.core.size}
              aria-pressed={onlyCore === core}
              className="rounded border border-border px-3 py-2 aria-pressed:border-[#e2b25a] aria-pressed:text-[#e2b25a]"
              onClick={() => setOnlyCore(core)}
            >
              {core ? `Core (${selected.core.size || "N/A"})` : `Attended (${selected.present.size})`}
            </button>
          ))}
          <input
            aria-label="Search characters"
            type="search"
            placeholder="Search characters"
            className="min-w-0 flex-1 basis-36 rounded bg-card px-2 py-1"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="styled-scrollbar min-h-0 overflow-auto">
          <p className="mb-2 text-sm text-muted-foreground">
            Attended lists this week’s raiders. Core includes regulars who missed this week. Each column shows
            appearances in that roster’s latest four reports.
          </p>
          <table className="w-full text-center text-xs sm:text-sm">
            <thead className="sticky top-0 bg-card">
              <tr>
                <th className="p-2 text-left">Character</th>
                {selected.windows.map((w) => (
                  <th key={w.label} className="p-2">
                    {w.label}
                    <span className="block text-xs font-normal">
                      {w.raids.map((r) => r.date.slice(5)).join(" · ")}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {names.map((name) => (
                <tr key={name} className="border-b border-border">
                  <th className="p-2 text-left font-normal">{name}</th>
                  {selected.windows.map((w) => (
                    <td
                      key={w.label}
                      className={w.core.has(name) ? (w.team === 1 ? "text-[#94c9e3]" : "text-[#e2b25a]") : ""}
                    >
                      {w.raids.filter((r) => r.names.has(name)).length}/{w.raids.length}
                      {w.core.has(name) ? " Core" : ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!names.length && (
            <p className="py-6 text-center">
              {search ? "No matching characters." : "No raid recorded this week."}
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
