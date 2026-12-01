import type { ServerEntry } from "../types";

/**
 * Static registry of Chronicle-enabled WoW private servers.
 * This is the baseline data — always shown even if discovery fails.
 *
 * To add a server, append an entry here. Logos go in public/servers/<id>/logo.png.
 * Banners (optional) go in public/servers/<id>/banner.webp.
 */
export const SERVERS: ServerEntry[] = [
  // {
  //   id: "alterac",
  //   name: "Alterac",
  //   tagline: "Phased WotLK+ with custom content",
  //   description:
  //     "A phased WotLK 3.3.5a server with new questlines, level-up raids, heroic dungeons, cross-faction play, and optional free-for-all War Mode.",
  //   logo: "https://icons.chronicleclassic.com/servers/alterac/logo.webp",
  //   banner: "https://icons.chronicleclassic.com/servers/alterac/background.webp",
  //   accentColor: "#ef4444",
  //   expansion: "wotlk",
  //   client: "3.3.5a",
  //   logging: "server",
  //   engine: "custom",
  //   chronicleUrl: "https://logs.alterac.gg",
  //   homepageUrl: "https://alterac.gg",
  //   status: ["progression", "custom-content"],
  // },
  {
    id: "oldmanwarcraft",
    name: "Old Man Warcraft",
    tagline: "WotLK with PlayerBots",
    description:
      "Laid-back WotLK 3.3.5a community server built around AzerothCore and PlayerBots. Designed to support small-group progression with bot-assisted dungeon and raid play.",
    logo: "servers/oldmanwarcraft/logo.png",
    banner: "servers/oldmanwarcraft/banner.webp",
    accentColor: "#d97706",
    expansion: "wotlk",
    client: "3.3.5a",
    logging: "server",
    engine: "azerothcore",
    chronicleUrl: "https://logs.oldmanwarcraft.com",
    homepageUrl: "https://oldmanwarcraft.com",
  },
];

/**
 * Additional Chronicle deployment URLs to auto-discover via /api/v1/discovery.
 * The legacy endpoint includes its subtenants, such as Forever, in its response.
 * Discovered servers are merged on top of SERVERS by chronicleUrl match
 * (enriching with instances24h, live branding, etc). New URLs not in SERVERS
 * are appended to the list.
 */
export const DISCOVERY_URLS: string[] = [
  "https://legacy.chronicleclassic.com",
];


/** The featured server, always the grid's first card regardless of activity. */
export const FEATURED_SERVER = {
  id: "forever",
  name: "WoW Forever",
  chronicleUrl: "https://forever.chronicleclassic.com",
};
