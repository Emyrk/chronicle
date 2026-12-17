import { raceName } from "../Census/censusRace"

// Values are game_players.race tokens, not localized display names.
export function raceFilter(params: URLSearchParams, flavor: readonly string[] = []) {
  const races = ["Dwarf", "Gnome", "Human", "NightElf", "Orc", "Scourge", "Tauren", "Troll"]
  const turtle = flavor.includes("nightmare-of-ursol") || flavor.includes("turtle")
  const forever = flavor.includes("wow-forever")
  const expansion = flavor.some(tag => ["tbc", "tbc_anniversary", "wrath"].includes(tag))
  if (turtle || expansion || forever) races.push("BloodElf")
  if (turtle || forever) races.push("Goblin")
  if (expansion || forever) races.push("Draenei")
  if (forever) races.push("Skyborne")
  const options = races.map(value => ({ value, label: raceName(value, flavor) }))
    .sort((a, b) => a.label.localeCompare(b.label))
  const chosen = params.getAll("race")
  const selected = options.filter(option => chosen.includes(option.value))
  return {
    options,
    selected,
    values: selected.length ? selected.map(option => option.value) : undefined,
    label: selected.map(option => option.label).join(", ") || undefined,
  }
}

export type RaceFilter = ReturnType<typeof raceFilter>
