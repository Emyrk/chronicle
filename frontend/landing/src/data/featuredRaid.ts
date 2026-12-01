import { trackedTenantUrl } from "../trackedLinks";

const INSTANCE_ID = "a179a4ac-7fad-46f9-936b-b1f23b32b4f0";
/** The boss kill the replay opens on (Ebonroc). */
const ENCOUNTER_ID = "23f8ec8d-9c5f-4081-86b1-5fede19501ff";

/**
 * The real raid whose live 3D replay plays behind the home hero. Written out
 * rather than fetched at build time: Octo's API refuses GitHub's build runners
 * (403), and the hero needs only these few facts.
 */
export const FEATURED_RAID = {
  instanceName: "Blackwing Lair",
  serverName: "OctoWoW",
  /** The app's /embed/replay page on the raid's own Chronicle. */
  embedUrl: `https://octo.chronicleclassic.com/embed/replay?instance=${INSTANCE_ID}&encounter=${ENCOUNTER_ID}`,
  /** The main Chronicle site, which shows every listed community raid. */
  reportUrl: trackedTenantUrl(`https://legacy.chronicleclassic.com/instances/${INSTANCE_ID}`, "featured_raid_report"),
};
