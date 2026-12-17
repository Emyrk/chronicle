import type { MouseEvent } from "react";

/**
 * Put this on a case study's <article> as onClickCapture. A link that leaves the landing site
 * (a report or the Armory on a server's Chronicle, the CSVs on GitHub) opens in a new tab, so the
 * reader keeps their place in the study. Links within the site are left alone.
 */
export function openOutsideLinksInNewTab(event: MouseEvent<HTMLElement>) {
  const anchor = (event.target as Element).closest?.("a[href]");
  if (!(anchor instanceof HTMLAnchorElement) || anchor.origin === window.location.origin) return;
  anchor.target = "_blank";
  anchor.rel = "noopener";
}
