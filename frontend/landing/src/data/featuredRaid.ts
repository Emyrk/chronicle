import { trackedTenantUrl } from "../trackedLinks";

/** The real raid whose 3D replay plays behind the home hero. Its name and server are fetched from the public external API when the site is built. */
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

export interface FeaturedRaid {
  instanceName: string;
  serverName: string;
  reportUrl: string;
}

interface ExternalInstance {
  name: string;
  server_name: string;
}

/**
 * Fetches the featured raid at build time (or in the browser when the page was
 * not prerendered, e.g. `pnpm dev`). Returns null instead of failing the build,
 * so the hero falls back to a plain banner if the raid is deleted or the API is down.
 */
export async function fetchFeaturedRaid(): Promise<FeaturedRaid | null> {
  const url = `${FEATURED_RAID_SOURCE.tenantUrl}/api/external/v1/raidlogs/instances/${FEATURED_RAID_SOURCE.instanceId}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) {
      console.warn(`featured raid unavailable: ${response.status}`);
      return null;
    }
    const instance = (await response.json()) as ExternalInstance;
    return {
      instanceName: instance.name,
      serverName: instance.server_name,
      reportUrl: trackedTenantUrl(
        `${FEATURED_RAID_SOURCE.reportSiteUrl}/instances/${FEATURED_RAID_SOURCE.instanceId}`,
        "featured_raid_report",
      ),
    };
  } catch (error) {
    console.warn("featured raid unavailable:", error);
    return null;
  }
}
