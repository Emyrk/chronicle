import { trackedTenantUrl } from "../trackedLinks";

const INSTANCE_ID = "fea15eb4-3261-4738-8962-5f21d8a7da8e";

/**
 * The real run whose live 3D replay plays behind the home hero: a short
 * dungeon, so the replay has few events to load. Written out rather than
 * fetched at build time: tenant APIs can refuse GitHub's build runners (403),
 * and the hero needs only these few facts.
 */
export const FEATURED_RAID = {
  instanceName: "Ruins of Lordaeron",
  serverName: "WoW Forever",
  /** The app's /embed/replay page on the run's own Chronicle; it plays each boss kill in turn, and autoplay=1 starts the 3D on phones too. */
  embedUrl: `https://forever.chronicleclassic.com/embed/replay?instance=${INSTANCE_ID}&autoplay=1`,
  /** The main Chronicle site, which shows every listed community run. */
  reportUrl: trackedTenantUrl(`https://legacy.chronicleclassic.com/instances/${INSTANCE_ID}`, "featured_raid_report"),
};
