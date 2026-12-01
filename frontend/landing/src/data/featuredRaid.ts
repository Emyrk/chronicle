import { trackedTenantUrl } from "../trackedLinks";

/**
 * The real raid featured on the home page. Numbers are fetched from the
 * public external API when the site is built; the notes are written by hand
 * for this specific raid, so change both together when picking a new raid.
 */
export const FEATURED_RAID_SOURCE = {
  tenantUrl: "https://octo.chronicleclassic.com",
  /** Where "Open the report" links go: the main Chronicle site, which shows every listed community raid. */
  reportSiteUrl: "https://legacy.chronicleclassic.com",
  instanceId: "a179a4ac-7fad-46f9-936b-b1f23b32b4f0",
  /** The boss kill the hero replay opens on (Ebonroc). */
  encounterId: "23f8ec8d-9c5f-4081-86b1-5fede19501ff",
};

/** The raid's live 3D replay, framed behind the home hero (the app's /embed/replay page). */
export const FEATURED_RAID_EMBED_URL = `${FEATURED_RAID_SOURCE.tenantUrl}/embed/replay?instance=${FEATURED_RAID_SOURCE.instanceId}&encounter=${FEATURED_RAID_SOURCE.encounterId}`;

/** Hand-written commentary, keyed by encounter name. Bosses without a note show only their numbers. */
export const FEATURED_RAID_NOTES: Record<string, string> = {
  "Razorgore the Untamed":
    "Most of this timer is the egg phase, where one player controls Razorgore through the orb while the raid holds off the adds. Damage on Razorgore himself only starts once every egg is gone, so his DPS ranking comes down to a short burst at the end.",
  "Vaelastrasz the Corrupt":
    "Expect the biggest numbers of the night here. Essence of the Red gives everyone near-unlimited mana, rage and energy, so Vaelastrasz DPS is not comparable to any other boss. Chronicle's parse percentiles compare each player against other Vaelastrasz kills for exactly this reason.",
  Chromaggus:
    "Chromaggus picks two breaths per reset and stacks Brood Affliction debuffs on the raid as the fight goes on. The aura view shows who carried which affliction and how long it stayed on them, which is usually where deaths on this boss start.",
};

export interface FeaturedRaidPerformer {
  name: string;
  spec: string;
  className: string;
  value: number;
}

export interface FeaturedRaidBoss {
  name: string;
  durationSec: number;
  deaths: number;
  topDps?: FeaturedRaidPerformer;
  topHps?: FeaturedRaidPerformer;
}

export interface FeaturedRaid {
  instanceName: string;
  serverName: string;
  playerCount: number;
  startedAt: string;
  clearSec: number;
  reportUrl: string;
  bosses: FeaturedRaidBoss[];
}

interface ExternalEncounter {
  name: string;
  boss: boolean;
  kill_type: string;
  start_time: string;
  end_time: string;
}

interface ExternalInstance {
  name: string;
  server_name: string;
  /** Keyed by player GUID. */
  players?: Record<string, unknown>;
  encounters: ExternalEncounter[];
}

interface ExternalRankingRecord {
  encounter_name: string;
  player_name: string;
  player_class: string;
  player_spec: string;
  player_deaths: number;
  dps: number;
  hps: number;
}

function titleCase(value: string): string {
  return value.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function top(records: ExternalRankingRecord[], metric: "dps" | "hps"): FeaturedRaidPerformer | undefined {
  const best = records.reduce<ExternalRankingRecord | undefined>(
    (current, record) => (!current || record[metric] > current[metric] ? record : current),
    undefined,
  );
  if (!best || best[metric] <= 0) return undefined;
  return {
    name: best.player_name,
    spec: best.player_spec,
    className: titleCase(best.player_class),
    value: Math.round(best[metric]),
  };
}

const seconds = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 1000;

/** Builds the featured raid from the API responses. Exported for tests. */
export function summarizeFeaturedRaid(
  instance: ExternalInstance,
  records: ExternalRankingRecord[],
  reportUrl: string,
): FeaturedRaid | null {
  const kills = instance.encounters
    .filter((encounter) => encounter.boss && (encounter.kill_type === "clean" || encounter.kill_type === "partial"))
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
  if (kills.length === 0) return null;

  const bosses = kills.map((kill) => {
    const bossRecords = records.filter((record) => record.encounter_name === kill.name);
    return {
      name: kill.name,
      durationSec: Math.round(seconds(kill.start_time, kill.end_time)),
      deaths: bossRecords.reduce((sum, record) => sum + record.player_deaths, 0),
      topDps: top(bossRecords, "dps"),
      topHps: top(bossRecords, "hps"),
    };
  });

  return {
    instanceName: instance.name,
    serverName: instance.server_name,
    playerCount: Object.keys(instance.players ?? {}).length,
    startedAt: kills[0].start_time,
    clearSec: Math.round(seconds(kills[0].start_time, kills[kills.length - 1].end_time)),
    reportUrl,
    bosses,
  };
}

/**
 * Fetches the featured raid at build time (or in the browser when the page was
 * not prerendered, e.g. `pnpm dev`). Returns null instead of failing the build, so the section disappears if the raid is deleted or the API is down.
 */
export async function fetchFeaturedRaid(): Promise<FeaturedRaid | null> {
  const reportUrl = trackedTenantUrl(
    `${FEATURED_RAID_SOURCE.reportSiteUrl}/instances/${FEATURED_RAID_SOURCE.instanceId}`,
    "featured_raid_report",
  );
  const base = `${FEATURED_RAID_SOURCE.tenantUrl}/api/external/v1/raidlogs/instances/${FEATURED_RAID_SOURCE.instanceId}`;
  try {
    const [instanceResponse, recordsResponse] = await Promise.all([
      fetch(base, { signal: AbortSignal.timeout(15_000) }),
      fetch(`${base}/ranking-records`, { signal: AbortSignal.timeout(15_000) }),
    ]);
    if (!instanceResponse.ok || !recordsResponse.ok) {
      console.warn(`featured raid unavailable: ${instanceResponse.status}/${recordsResponse.status}`);
      return null;
    }
    return summarizeFeaturedRaid(
      (await instanceResponse.json()) as ExternalInstance,
      (await recordsResponse.json()) as ExternalRankingRecord[],
      reportUrl,
    );
  } catch (error) {
    console.warn("featured raid unavailable:", error);
    return null;
  }
}
