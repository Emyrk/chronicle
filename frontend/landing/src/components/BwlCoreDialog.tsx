import { useId, useRef, useState } from "react";
import { ROLES, type CoreTeam } from "../data/bwlCore";
import type { Run } from "../data/bwlRuns";
import classes from "../data/zugZugBwlClasses.json";
import names from "../data/zugZugBwlNames.json";

// The class and name behind each dataset alias, from player_classes.csv.
const classOf: Record<string, string | undefined> = classes;
const nameOf: Record<string, string | undefined> = names;
export const classColor: Record<string, string> = {
  DRUID: "#ff7d0a",
  HUNTER: "#abd473",
  MAGE: "#69ccf0",
  PALADIN: "#f58cba",
  PRIEST: "#ffffff",
  ROGUE: "#fff569",
  SHAMAN: "#0070de",
  WARLOCK: "#9482c9",
  WARRIOR: "#c79c6e",
};
const title = (word: string) => word[0].toUpperCase() + word.slice(1).toLowerCase();
const plural = (playerClass: string, count: number) => (playerClass ? title(playerClass) : "Unknown") + (count === 1 ? "" : "s");
const one = { tank: "tank", heal: "healer", dps: "damage" };
const roleName = { tank: "Tanks", heal: "Healers", dps: "Damage dealers" };
const roleTint = { tank: "#4a9eff", heal: "#7bd88f", dps: "#e5565b" };

/** A "See core" button that opens the characters a team's core is made of. */
export function CoreButton({ name, color, core, nights }: { name: string; color: string; core: CoreTeam; nights: readonly Run[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const members = [...core.members]
    .map(([alias, role]) => {
      const seen = nights.filter((run) => run.roster.has(alias));
      return { alias, role, seen: seen.length, playerClass: classOf[alias] ?? "" };
    })
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || b.seen - a.seen || a.alias.localeCompare(b.alias));
  // The core by class, biggest first. One class at a time opens to show its characters.
  const [open, setOpen] = useState<string | null>(null);
  const byClass = [...new Set(members.map((member) => member.playerClass))]
    .map((playerClass) => [playerClass, members.filter((member) => member.playerClass === playerClass)] as const)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const shown = byClass.find(([playerClass]) => playerClass === open)?.[1];
  return (
    <>
      <button type="button" className="shrink-0 cursor-pointer rounded border px-3 py-1 text-sm font-semibold hover:bg-white/10" style={{ borderColor: color, color }} onClick={() => dialog.current?.showModal()}>
        See core
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(null)}
        aria-labelledby={heading}
        onClick={(event) => event.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(94vw,38rem)] rounded-lg border border-border bg-background text-foreground shadow-xl backdrop:bg-black/75"
      >
        <div className="flex max-h-[85dvh] flex-col gap-3 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 id={heading} className="font-wow text-2xl" style={{ color }}>
              {name} core
            </h3>
            <button type="button" className="rounded border border-border px-3 py-1" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
          <p className="text-sm leading-6 text-stone-300">
            The {members.length} characters in at least 70% of {core.basis}: {ROLES.map((role) => `${core.size(role)} ${core.size(role) === 1 ? one[role] : roleName[role].toLowerCase()}`).join(", ")}. Pick a class to see each character.
          </p>
          <div className="styled-scrollbar min-h-0 space-y-4 overflow-y-auto pr-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {byClass.map(([playerClass, group]) => (
                <button
                  key={playerClass}
                  type="button"
                  aria-expanded={playerClass === open}
                  onClick={() => setOpen(playerClass === open ? null : playerClass)}
                  className={`cursor-pointer rounded border px-3 py-2 text-left hover:bg-white/10 ${playerClass === open ? "bg-white/10" : "border-border bg-white/[0.03]"}`}
                  style={playerClass === open ? { borderColor: classColor[playerClass] } : undefined}
                >
                  <span className="block text-2xl font-semibold tabular-nums" style={{ color: classColor[playerClass] }}>
                    {Math.round((100 * group.length) / members.length)}%
                  </span>
                  <span className="block text-sm">
                    <span className="font-semibold" style={{ color: classColor[playerClass] }}>{plural(playerClass, group.length)}</span>
                    <span className="ml-1.5 text-muted-foreground">{group.length}</span>
                  </span>
                </button>
              ))}
            </div>
            {shown && (
              <section className="rounded border p-3" style={{ borderColor: classColor[open ?? ""] }}>
                <h4 className="text-sm font-semibold" style={{ color: classColor[open ?? ""] }}>
                  {shown.length} {plural(open ?? "", shown.length).toLowerCase()} · nights raided, of {nights.length}
                </h4>
                <ul className="mt-2 space-y-1.5 text-sm tabular-nums">
                  {shown.map(({ alias, role, seen }) => (
                    <li key={alias} className="flex items-center gap-3">
                      <span className="w-28 shrink-0 truncate font-semibold" style={{ color: classColor[open ?? ""] }}>{nameOf[alias] ?? alias}</span>
                      <span className="w-14 shrink-0 text-xs" style={{ color: roleTint[role] }}>{title(one[role])}</span>
                      <span className="h-2 min-w-0 flex-1 rounded-full bg-white/10">
                        <span className="block h-full rounded-full" style={{ width: `${(100 * seen) / nights.length}%`, background: roleTint[role] }} />
                      </span>
                      <span className="w-12 shrink-0 text-right text-stone-300">
                        {seen}
                        <span className="text-muted-foreground">/{nights.length}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Each night a tank is anyone who tanked more than two boss kills, and a healer is anyone else who healed on most of them. A core character's role is the one it had on the most nights.
          </p>
        </div>
      </dialog>
    </>
  );
}
