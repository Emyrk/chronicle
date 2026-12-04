import type { ClassTalentData } from "@/components/ui/TalentTreeViewer/talentLogic";
import { specializationIconUrl } from "@/config/specializationIcon";
import { subspecRulesForFlavor } from "@/pages/Subspecs/subspecs";

export interface PlayerTalentSnapshot {
  heroClass: string;
  summary: readonly number[];
  trees: readonly string[];
  inferredSpecialization?: { spec: string; spellId: number } | null;
  hasTalents?: boolean;
}

export interface PlayerSpecialization {
  name: string;
  iconUrl: string;
  subSpec?: string;
  inferred?: boolean;
}

const CLASS_NAME_TO_ID: Record<string, number> = {
  warrior: 1,
  paladin: 2,
  hunter: 3,
  rogue: 4,
  priest: 5,
  deathknight: 6,
  shaman: 7,
  mage: 8,
  warlock: 9,
  druid: 11,
};

function normalizedClassName(heroClass: string): string {
  return heroClass.toLowerCase().replace(/[^a-z]/g, "");
}

export function dominantTalentTreeIndex(summary: readonly number[]): number | null {
  if (summary.length === 0) return null;

  const maximum = Math.max(...summary);
  if (maximum <= 0) return null;

  const dominantTrees = summary
    .map((points, index) => ({ points, index }))
    .filter(({ points }) => points === maximum);

  return dominantTrees.length === 1 ? dominantTrees[0].index : null;
}

export function resolvePlayerSpecialization(
  snapshot: PlayerTalentSnapshot,
  classes: Record<string, ClassTalentData>,
  flavor: readonly string[] = [],
): PlayerSpecialization | null {
  if (snapshot.hasTalents === false && snapshot.inferredSpecialization?.spec) {
    const name = snapshot.inferredSpecialization.spec;
    return { name, iconUrl: specializationIconUrl(snapshot.heroClass, name), inferred: true };
  }
  const classID = CLASS_NAME_TO_ID[normalizedClassName(snapshot.heroClass)];
  const classTalents = classID === undefined ? undefined : classes[String(classID)];
  const treeIndex = dominantTalentTreeIndex(snapshot.summary);
  if (!classTalents || treeIndex === null) return null;

  const orderedTabs = [...classTalents.tabs].sort(
    (left, right) => left.orderIndex - right.orderIndex,
  );
  const tab = orderedTabs[treeIndex];
  if (!tab?.name) return null;

  const rule = subspecRulesForFlavor(flavor).find(
    (candidate) => normalizedClassName(candidate.className) === normalizedClassName(snapshot.heroClass)
      && tab.name.toLowerCase().includes(candidate.spec.toLowerCase()),
  );
  const hasAllMarkers = rule?.detection.every((marker) => orderedTabs.some((candidate, treeIndex) => {
    const talent = candidate.talents.find(
      (entry) => entry.name.toLowerCase() === marker.toLowerCase(),
    );
    const ranks = snapshot.trees[treeIndex] ?? "";
    return talent !== undefined && Number(ranks[talent.tabIndex] ?? "0") > 0;
  }));

  const subSpec = rule ? (hasAllMarkers ? rule.detectedSubspec : rule.fallback) : "";

  return {
    name: tab.name,
    iconUrl: specializationIconUrl(snapshot.heroClass, tab.name),
    ...(subSpec ? { subSpec } : {}),
  };
}

/** Every event is a replacement, including corrections which remove talent data. */
export function playerTalentSnapshot(event: {
  heroClass: string;
  talents: { summary: readonly number[]; trees: readonly string[] } | null;
  inferredSpecialization: { spec: string; spellId: number } | null;
}): PlayerTalentSnapshot {
  return {
    heroClass: event.heroClass,
    summary: [...(event.talents?.summary ?? [])],
    trees: [...(event.talents?.trees ?? [])],
    hasTalents: event.talents !== null,
    inferredSpecialization: event.inferredSpecialization ? { ...event.inferredSpecialization } : null,
  };
}
