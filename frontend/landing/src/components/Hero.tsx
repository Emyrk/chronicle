import { ArrowUpRight } from "lucide-react";
import { FEATURED_RAID_EMBED_URL, type FeaturedRaid } from "../data/featuredRaid";

/**
 * The home hero, after WoW Forever's: a live 3D replay of the featured raid
 * fills the background (framed from the raid's Chronicle, which renders the
 * scrubber, meter and boss rail), with this page's own headline over it so the
 * text stays in the prerendered HTML. Without the raid it is a plain banner.
 */
export function Hero({ raid }: { raid?: FeaturedRaid | null }) {
  return (
    <section className="relative flex flex-col overflow-hidden border-b border-border bg-card lg:block lg:h-[680px]">
      {raid ? (
        <iframe
          src={FEATURED_RAID_EMBED_URL}
          title={`3D replay of a ${raid.instanceName} clear on ${raid.serverName}`}
          sandbox="allow-scripts allow-same-origin allow-popups"
          className="order-2 block h-[440px] w-full border-0 border-t border-border lg:absolute lg:inset-0 lg:order-none lg:h-full lg:border-t-0"
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--primary-darker)_0%,_transparent_58%)] opacity-40" />
      )}

      <div className="pointer-events-none relative order-1 mx-auto w-full max-w-[1180px] px-4 pb-10 pt-12 sm:px-6 lg:px-8 lg:pb-0 lg:pt-[52px]">
        <div className="pointer-events-auto flex max-w-[640px] flex-col gap-4 lg:gap-[18px]">
          <img src="/chronicle-logo.svg" alt="Chronicle" className="h-12 w-auto self-start drop-shadow-[0_4px_12px_rgba(0,0,0,0.55)] lg:h-14" />
          {raid && (
            <p className="m-0 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary lg:text-xs">
              <span className="inline-block h-2 w-2 rounded-full bg-primary" />
              Replaying now · {raid.instanceName} · {raid.serverName}
            </p>
          )}
          <h1 className="m-0 text-[32px] font-bold leading-[1.08] tracking-tight text-foreground lg:text-[52px] lg:leading-[1.04]">
            Combat Log Analysis
            <br />
            <span className="text-primary">for Classic WoW.</span>
          </h1>
          <p className="m-0 max-w-[540px] text-[15px] leading-normal text-foreground/85 lg:text-lg">
            Upload your raid's combat log and replay every pull: who did the damage, who kept the
            raid alive, and what happened in the seconds before each death.
            {raid && ` The replay here is a real ${raid.instanceName} clear from ${raid.serverName}, rebuilt from its log.`}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <a
              href="#supported-servers"
              className="inline-flex h-11 items-center rounded-md bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition hover:bg-primary/90 lg:h-12 lg:text-base"
            >
              Find your server
            </a>
            {raid && (
              <a
                href={raid.reportUrl}
                className="inline-flex h-11 items-center gap-2 rounded-md border border-border bg-background/70 px-5 text-[15px] font-semibold text-foreground transition hover:border-foreground/30 lg:h-12 lg:text-base"
              >
                Open this raid's report
                <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
