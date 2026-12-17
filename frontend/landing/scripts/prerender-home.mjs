import { readFile, rm, writeFile } from "node:fs/promises";
import { prerenderDirectory, prerenderPage } from "../.prerender/prerender.js";

const canonicalBase = "https://chronicleclassic.com";
const sitemapPaths = [
  "/",
  "/servers/",
  "/support/",
  "/self-hosting/",
  "/ads/",
  "/privacy/",
  "/case-studies/",
  "/case-studies/zug-zug-ulduar/",
  "/case-studies/welf/",
  "/case-studies/zug-zug-blackwing-lair/",
  "/case-studies/skull-emoji-molten-core/",
  "/case-studies/cleave-blackwing-lair/",
  "/about/",
  "/contact/",
  "/warcraft-logs/",
];

function safeJSON(value) {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
}

const result = await prerenderDirectory();
const indexPath = new URL("../dist/servers/index.html", import.meta.url);
let html = await readFile(indexPath, "utf8");

const rootMarker = '<div id="root"></div>';
if (!html.includes(rootMarker)) {
  throw new Error("Unable to find the landing root marker in dist/servers/index.html");
}

html = html.replace(
  rootMarker,
  `<div id="root">${result.html}</div>\n    <script id="chronicle-prerender-state" type="application/json">${safeJSON(result.state)}</script>`,
);
html = html.replace(
  "</head>",
  `    <script type="application/ld+json">${safeJSON(result.structuredData)}</script>\n  </head>`,
);
await writeFile(indexPath, html);

for (const pathname of sitemapPaths.filter((path) => path !== "/servers/")) {
  const pagePath = new URL(`../dist${pathname}index.html`, import.meta.url);
  const template = await readFile(pagePath, "utf8");
  if (!template.includes(rootMarker)) {
    throw new Error(`Unable to find the landing root marker in ${pathname}`);
  }
  const pageHTML = prerenderPage(pathname, result.state.copyrightYear);
  const state = { copyrightYear: result.state.copyrightYear };
  await writeFile(pagePath, template.replace(
    rootMarker,
    `<div id="root">${pageHTML}</div>\n    <script id="chronicle-prerender-state" type="application/json">${safeJSON(state)}</script>`,
  ));
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPaths
  .map((path) => `  <url><loc>${canonicalBase}${path}</loc></url>`)
  .join("\n")}\n</urlset>\n`;
await writeFile(new URL("../dist/sitemap.xml", import.meta.url), sitemap);

// The SSR bundle is an intermediate build artifact, not part of the deployed site.
await rm(new URL("../.prerender", import.meta.url), { recursive: true, force: true });
