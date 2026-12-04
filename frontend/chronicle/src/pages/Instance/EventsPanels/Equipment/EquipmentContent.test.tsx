import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PlayerSnapshot } from "./equipment.processor";
import { PlayerTalentsView } from "./EquipmentContent";

vi.mock("@/components/ui/TalentTreeViewer/TalentTreeViewer", () => ({
  TalentTreeViewerLegacy: () => <div>Recorded talent tree</div>,
}));

vi.mock("@/components/ui/SpellIdTooltip", () => ({
  SpellIdTooltip: ({ spellId, name }: { spellId: number; name: string }) => (
    <span data-spell-tooltip={spellId}>{name}</span>
  ),
}));

function renderTalents(overrides: Partial<PlayerSnapshot> = {}) {
  const player: PlayerSnapshot = {
    guid: "player", name: "Dubanevicz", heroClass: "PALADIN", offsetMilli: 0,
    race: "BloodElf", gender: 0, guildName: null, gear: [], gearCount: 0,
    talents: null, ...overrides,
  };
  return renderToStaticMarkup(<MemoryRouter><PlayerTalentsView player={player} /></MemoryRouter>);
}

describe("Equipment talent inference", () => {
  it("shows the inferred spec and cast provenance instead of the generic empty state", () => {
    const html = renderTalents({ inferredSpecialization: { spec: "Holy", spellId: 53563 } });
    expect(html).toContain("Holy");
    expect(html).toContain("inferred by spell cast");
    expect(html).toContain('href="/wowdb/spell/53563"');
    expect(html).toContain('data-spell-tooltip="53563"');
    expect(html).toContain("Talent allocation is unavailable");
    expect(html).not.toContain("No talent data available for this player");
    expect(html).not.toContain("Open in talent builder");
  });

  it("distinguishes conflicting evidence from a known inferred spec", () => {
    const html = renderTalents({ inferredSpecialization: { spec: "Unknown", spellId: 35395 } });
    expect(html).toContain("Unknown");
    expect(html).toContain("Conflicting spell casts");
    expect(html).not.toContain("Open in talent builder");
  });

  it("keeps the empty state when no inference is present", () => {
    expect(renderTalents()).toContain("No talent data available for this player");
  });

  it("keeps recorded talents authoritative", () => {
    const html = renderTalents({
      talents: { summary: [51, 0, 20], trees: ["5", "0", "2"] },
      inferredSpecialization: { spec: "Holy", spellId: 53563 },
    });
    expect(html).toContain("Recorded talent tree");
    expect(html).toContain("Open in talent builder");
    expect(html).not.toContain("inferred by spell cast");
  });
});
