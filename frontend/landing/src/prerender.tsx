import { renderToString } from "react-dom/server";
import { App } from "./App";
import { DISCOVERY_URLS, SERVERS } from "./data/servers";
import { discoverServers } from "./hooks/useDiscovery";
import { listedServers } from "./listedServers";
import type { ServerEntry } from "./types";

export interface PrerenderResult {
  html: string;
  state: {
    initialServers: ServerEntry[];
    copyrightYear: number;
  };
  structuredData: Record<string, unknown>;
}

export async function prerenderDirectory(): Promise<PrerenderResult> {
  const initialServers = await discoverServers(SERVERS, DISCOVERY_URLS);
  const copyrightYear = new Date().getUTCFullYear();
  const listed = listedServers(initialServers);

  return {
    html: renderToString(
      <App
        pathname="/servers/"
        initialServers={initialServers}
        copyrightYear={copyrightYear}
      />,
    ),
    state: { initialServers, copyrightYear },
    structuredData: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          name: "Classic WoW server directory",
          url: "https://chronicleclassic.com/servers/",
          description:
            "Search Chronicle servers by name, expansion or feature to find your community’s combat logs, uploads and rankings.",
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
