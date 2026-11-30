import { useEffect, useState } from "react";
import { ServerGrid } from "./components/ServerGrid";
import { FeaturedRaid } from "./components/FeaturedRaid";
import { Hero } from "./components/Hero";
import { HomeAbout } from "./components/HomeAbout";
import { AboutPage } from "./components/AboutPage";
import { ContactPage } from "./components/ContactPage";
import { Footer } from "./components/Footer";
import { SelfHostedRequirementsPage } from "./components/ForkRequirementsPage";
import { SupportPage } from "./components/SupportPage";
import { PrivacyPage } from "./components/PrivacyPage";
import { AdsPage } from "./components/AdsPage";
import { WarcraftLogsComparisonPage } from "./components/WarcraftLogsComparisonPage";
import { SupportRibbon } from "./components/SupportRibbon";
import { useDiscovery } from "./hooks/useDiscovery";
import { SERVERS, DISCOVERY_URLS } from "./data/servers";
import { fetchFeaturedRaid, type FeaturedRaid as FeaturedRaidData } from "./data/featuredRaid";
import type { ServerEntry } from "./types";

export interface AppProps {
  pathname: string;
  initialServers?: ServerEntry[];
  copyrightYear?: number;
  featuredRaid?: FeaturedRaidData | null;
}

function HomePage({ initialServers, featuredRaid: prerenderedRaid }: Pick<AppProps, "initialServers" | "featuredRaid">) {
  const { servers, loading } = useDiscovery(SERVERS, DISCOVERY_URLS, initialServers);
  const [featuredRaid, setFeaturedRaid] = useState(prerenderedRaid);

  // The production build embeds the raid; without it (e.g. `pnpm dev`), fetch it in the browser.
  useEffect(() => {
    if (prerenderedRaid !== undefined) return;
    let cancelled = false;
    fetchFeaturedRaid().then((raid) => {
      if (!cancelled) setFeaturedRaid(raid);
    });
    return () => {
      cancelled = true;
    };
  }, [prerenderedRaid]);

  return (
    <>
      <Hero raid={featuredRaid} />
      {featuredRaid && <FeaturedRaid raid={featuredRaid} />}
      <ServerGrid servers={servers} loading={loading} />
      <HomeAbout />
    </>
  );
}

export function App({ pathname, initialServers, copyrightYear, featuredRaid }: AppProps) {
  pathname = pathname.replace(/\/$/, "");
  const isAboutPage = pathname.endsWith("/about");
  const isContactPage = pathname.endsWith("/contact");
  const isSupportPage = pathname.endsWith("/support");
  const isSelfHostingPage = pathname.endsWith("/self-hosting");
  const isPrivacyPage = pathname.endsWith("/privacy");
  const isAdsPage = pathname.endsWith("/ads");
  const isWarcraftLogsPage = pathname.endsWith("/warcraft-logs");
  const isStandalonePage = isAboutPage || isContactPage || isSupportPage || isSelfHostingPage || isPrivacyPage || isAdsPage || isWarcraftLogsPage;

  let page = <HomePage initialServers={initialServers} featuredRaid={featuredRaid} />;
  if (isAboutPage) {
    page = <AboutPage />;
  } else if (isContactPage) {
    page = <ContactPage />;
  } else if (isSupportPage) {
    page = <SupportPage />;
  } else if (isSelfHostingPage) {
    page = <SelfHostedRequirementsPage />;
  } else if (isPrivacyPage) {
    page = <PrivacyPage />;
  } else if (isAdsPage) {
    page = <AdsPage />;
  } else if (isWarcraftLogsPage) {
    page = <WarcraftLogsComparisonPage />;
  }

  return (
    <div className="flex min-h-dvh flex-col">
      {!isStandalonePage && <SupportRibbon />}
      <main className="flex-1">{page}</main>
      <Footer year={copyrightYear} />
    </div>
  );
}
