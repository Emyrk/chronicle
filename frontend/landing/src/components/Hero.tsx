import { ArrowUpRight } from "lucide-react";
import { FEATURED_RAID as raid } from "../data/featuredRaid";

/**
 * The home hero, after WoW Forever's: a live 3D replay of the featured raid
 * fills the background (framed from the raid's Chronicle, which renders the
 * scrubber, meter and boss rail), with this page's own headline over it so the
 * text stays in the prerendered HTML.
 */
export function Hero() {
  return (
    <section className="relative h-[800px] overflow-hidden border-b border-border bg-card lg:h-[680px]">
      <iframe
        src={raid.embedUrl}
        title={`3D replay of a ${raid.instanceName} run on ${raid.serverName}`}
        sandbox="allow-scripts allow-same-origin allow-popups"
        className="absolute inset-0 block h-full w-full border-0"
      />
      {/*
        On phones the text sits low over the playing scene, as on WoW Forever's landing: above the
        replay's controls, and below the "Play the 3D replay" button it shows 38% down when it is
        waiting for a tap (reduced motion, data saver). Only the links take taps.
      */}
      <div className="pointer-events-none relative mx-auto flex h-full w-full max-w-[1180px] flex-col justify-end px-4 pb-[188px] sm:px-6 lg:justify-start lg:px-8 lg:pb-0 lg:pt-[52px]">
        <div className="flex max-w-[640px] flex-col gap-3 lg:pointer-events-auto lg:gap-[18px]">
          <img src="/chronicle-logo.svg" alt="Chronicle" className="hidden h-14 w-auto self-start drop-shadow-[0_4px_12px_rgba(0,0,0,0.55)] lg:block" />
          <p className="m-0 hidden items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary lg:inline-flex">
            <span className="inline-block h-2 w-2 rounded-full bg-primary" />
            Replaying now · {raid.instanceName} · {raid.serverName}
          </p>
          <h1 className="m-0 text-[32px] font-bold leading-[1.08] tracking-tight text-foreground lg:text-[52px] lg:leading-[1.04]">
            Combat Log Analysis
            <br />
            <span className="text-primary">for Classic WoW.</span>
          </h1>
          <p className="m-0 max-w-[540px] text-[15px] leading-normal text-foreground/85 lg:text-lg">
            Upload your raid's combat log and replay every pull.
            This one is a real Ruins of Lordaeron run from WoW Forever.
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 lg:gap-3">
            <a
              href="/servers/"
              className="pointer-events-auto inline-flex h-10 items-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 lg:h-12 lg:px-5 lg:text-base"
            >
              Find your server
            </a>
            <a
              href={raid.reportUrl}
              className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background/70 px-3 text-sm font-semibold text-foreground transition hover:border-foreground/30 lg:h-12 lg:px-5 lg:text-base"
            >
              Open this run's report
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
