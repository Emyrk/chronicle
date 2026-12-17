import { UlduarPage } from "./components/UlduarPage";
import { CaseStudiesPage } from "./components/CaseStudiesPage";
import { CleaveBwlPage } from "./components/CleaveBwlPage";
import { SkullEmojiPage } from "./components/SkullEmojiPage";
import { WelfPage } from "./components/WelfPage";
import { ZugZugPage } from "./components/ZugZugPage";
import { ServerGrid } from "./components/ServerGrid";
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
import type { ServerEntry } from "./types";

export interface AppProps {
  pathname: string;
  initialServers?: ServerEntry[];
  copyrightYear?: number;
}

function ServerDirectory({ initialServers }: Pick<AppProps, "initialServers">) {
  const { servers, loading } = useDiscovery(SERVERS, DISCOVERY_URLS, initialServers);
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8">
        <a href="/" className="text-sm text-muted-foreground hover:text-foreground">← Chronicle home</a>
      </div>
      <ServerGrid servers={servers} loading={loading} />
    </>
  );
}

export function App({ pathname, initialServers, copyrightYear }: AppProps) {
  pathname = pathname.replace(/\/$/, "");
  const isAboutPage = pathname.endsWith("/about");
  const isContactPage = pathname.endsWith("/contact");
  const isSupportPage = pathname.endsWith("/support");
  const isSelfHostingPage = pathname.endsWith("/self-hosting");
  const isPrivacyPage = pathname.endsWith("/privacy");
  const isAdsPage = pathname.endsWith("/ads");
  const isWarcraftLogsPage = pathname.endsWith("/warcraft-logs");
  const isDirectory = pathname.endsWith("/servers");
  const isUlduar = pathname === "/case-studies/zug-zug-ulduar";
  const isWelfPage = pathname === "/case-studies/welf";
  const isZugZugPage = pathname === "/case-studies/zug-zug-blackwing-lair";
  const isSkullEmojiPage = pathname === "/case-studies/skull-emoji-molten-core";
  const isCleavePage = pathname === "/case-studies/cleave-blackwing-lair";
  const isCaseStudiesPage = pathname === "/case-studies";
  const isStandalonePage = isUlduar || isWelfPage || isZugZugPage || isSkullEmojiPage || isCleavePage || isCaseStudiesPage || isDirectory || isAboutPage || isContactPage || isSupportPage || isSelfHostingPage || isPrivacyPage || isAdsPage || isWarcraftLogsPage;

  let page = <><Hero /><HomeAbout /></>;
  if (isDirectory) {
    page = <ServerDirectory initialServers={initialServers} />;
  } else if (isUlduar) {
    page = <UlduarPage />;
  } else if (isWelfPage) {
    page = <WelfPage />;
  } else if (isZugZugPage) {
    page = <ZugZugPage />;
  } else if (isSkullEmojiPage) {
    page = <SkullEmojiPage />;
  } else if (isCleavePage) {
    page = <CleaveBwlPage />;
  } else if (isCaseStudiesPage) {
    page = <CaseStudiesPage />;
  } else if (isAboutPage) {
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
