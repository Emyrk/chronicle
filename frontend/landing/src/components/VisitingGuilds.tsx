import { useState } from "react";
import guilds from "../data/zugZugGuilds.json";
import { StudySection } from "./StudySection";

// One row per guild tag other than Zug Zug seen on a raider, across every raid Zug Zug logged:
// [guild, raid spots filled, distinct characters, raids joined, Blackwing Lair spots].
const rows = guilds as [string, number, number, number, number][];
const most = rows[0][1];
const collapsed = 6;

/** The other guilds whose members raided with Zug Zug, biggest contributor first. */
export function VisitingGuilds() {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? rows : rows.slice(0, collapsed);
  return (
    <StudySection
      id="friends"
      title="Friends from other guilds"
      insight="Zug Zug has consistent friends"
      takeaway="Friends from other guilds help fill out a roster. That they keep coming back is also a sign of a guild that others respect."
    >
      <p className="text-sm leading-6 text-foreground">
        Raiders wearing {rows.length} other guild tags joined Zug Zug's raids, filling {rows.reduce((sum, row) => sum + row[1], 0)} raid spots across all six raids.
      </p>
      <div className="styled-scrollbar mt-3 overflow-x-auto">
        <table className="w-full min-w-[26rem] text-left text-sm tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-2 pr-3 font-normal">Guild</th>
              <th className="px-3 py-2 font-normal">Raid spots filled</th>
              <th className="px-3 py-2 text-right font-normal">Characters</th>
              <th className="px-3 py-2 text-right font-normal">Raids joined</th>
              <th className="py-2 pl-3 text-right font-normal">In Blackwing Lair</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(([guild, spots, characters, raids, lair]) => (
              <tr key={guild} className="border-b border-border">
                <th className="py-2 pr-3 font-semibold text-[#e2b25a]">{guild}</th>
                <td className="px-3 py-2">
                  <span className="flex items-center gap-2">
                    <span className="w-6 shrink-0 text-right">{spots}</span>
                    <span className="h-2 min-w-12 flex-1 rounded-full bg-white/10">
                      <span className="block h-full rounded-full bg-[#e2b25a]" style={{ width: `${(100 * spots) / most}%` }} />
                    </span>
                  </span>
                </td>
                <td className="px-3 py-2 text-right">{characters}</td>
                <td className="px-3 py-2 text-right">{raids}</td>
                <td className="py-2 pl-3 text-right">{lair || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>A raid spot is one character in one raid. Guild tags are the ones worn in that raid.</span>
        {rows.length > collapsed && (
          <button type="button" onClick={() => setExpanded(!expanded)} className="cursor-pointer rounded border border-border px-3 py-1.5 text-sm text-[#94c9e3]">
            {expanded ? `Show top ${collapsed}` : `Show all ${rows.length} guilds`}
          </button>
        )}
      </div>
    </StudySection>
  );
}
