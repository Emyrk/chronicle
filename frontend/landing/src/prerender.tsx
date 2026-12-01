import { renderToString } from "react-dom/server";
import { App } from "./App";
import { DISCOVERY_URLS, SERVERS } from "./data/servers";
import { fetchFeaturedRaid, type FeaturedRaid } from "./data/featuredRaid";
import { discoverServers } from "./hooks/useDiscovery";
import { listedServers } from "./listedServers";
import type { ServerEntry } from "./types";

export interface PrerenderResult {
  html: string;
  state: {
    initialServers: ServerEntry[];
    copyrightYear: number;
    featuredRaid: FeaturedRaid | null;
  };
  structuredData: Record<string, unknown>;
}

export async function prerenderHome(): Promise<PrerenderResult> {
  const [initialServers, featuredRaid] = await Promise.all([
    discoverServers(SERVERS, DISCOVERY_URLS),
    fetchFeaturedRaid(),
  ]);
  const copyrightYear = new Date().getUTCFullYear();
  const listed = listedServers(initialServers);

  return {
    html: renderToString(
      <App
        pathname="/"
        initialServers={initialServers}
        copyrightYear={copyrightYear}
        featuredRaid={featuredRaid}
      />,
    ),
    state: { initialServers, copyrightYear, featuredRaid },
    structuredData: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          name: "Chronicle",
          url: "https://chronicleclassic.com/",
          description:
            "Find Chronicle combat logs for supported Classic WoW private servers. Upload raids and analyze damage, healing, deaths, rankings, and performance.",
        },
        {
          "@type": "ItemList",
          name: "Classic WoW servers supported by Chronicle",
          numberOfItems: listed.length,
          itemListElement: listed.map((server, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: server.name,
            url: server.url,
          })),
        },
      ],
    },
  };
}

/** Standalone pages need no live discovery data. */
export function prerenderPage(pathname: string, copyrightYear: number): string {
  return renderToString(<App pathname={pathname} copyrightYear={copyrightYear} />);
}
