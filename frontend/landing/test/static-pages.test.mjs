import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function read(relativePath) {
  return readFile(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

test("wires the ads explanation page into routing and the production build", async () => {
  const [app, viteConfig, adsHtml] = await Promise.all([
    read("src/App.tsx"),
    read("vite.config.ts"),
    read("ads/index.html"),
  ]);

  assert.match(app, /pathname\.endsWith\("\/ads"\)/);
  assert.match(app, /page = <AdsPage \/>/);
  assert.match(viteConfig, /ads: "ads\/index\.html"/);
  assert.match(adsHtml, /<title>Why Chronicle Runs Ads<\/title>/);
  assert.match(adsHtml, /https:\/\/chronicleclassic\.com\/ads\//);
});

test("links the ads explanation from the landing footer, not the support page", async () => {
  const [supportPage, footer] = await Promise.all([
    read("src/components/SupportPage.tsx"),
    read("src/components/Footer.tsx"),
  ]);

  assert.doesNotMatch(supportPage, /Chronicle runs limited advertising/);
  assert.doesNotMatch(supportPage, /href="\/ads\/"/);
  assert.match(footer, /Why Chronicle Runs Ads/);
});

test("does not load or render advertising on the landing site", async () => {
  const [serverGrid, footer, privacyPage, viteConfig, workflow] = await Promise.all([
    read("src/components/ServerGrid.tsx"),
    read("src/components/Footer.tsx"),
    read("src/components/PrivacyPage.tsx"),
    read("vite.config.ts"),
    read("../../.github/workflows/deploy-landing.yml"),
  ]);

  assert.doesNotMatch(serverGrid, /NitroAd|data-ad-placement/);
  assert.doesNotMatch(footer, /ncmp-consent-link|data-ccpa-link|NITROPAY_SITE_ID/);
  assert.doesNotMatch(privacyPage, /data-ccpa-link/);
  assert.doesNotMatch(viteConfig, /nitroAds|nitropay\.com|NITROPAY_SITE_ID/);
  assert.doesNotMatch(workflow, /name: Build\s+env:/);
  assert.match(workflow, /name: Prepare NitroPay ads\.txt/);
});

test("shows the Standing tier promotion on the support page", async () => {
  const supportPage = await read("src/components/SupportPage.tsx");

  assert.match(supportPage, /Earn Standing with Chronicle/);
  assert.match(supportPage, /View Standing Tiers/);
  assert.match(supportPage, /trackedTenantUrl\(STANDING_URL, "support_standing"\)/);
  assert.doesNotMatch(supportPage, /className="hidden">\s*<aside[^>]*>[\s\S]*?Earn Standing with Chronicle/);
});

test("unknown landing paths show a local not-found page instead of redirecting", async () => {
  const [notFoundPage, servers] = await Promise.all([
    read("public/404.html"),
    read("src/data/servers.ts"),
  ]);

  assert.match(notFoundPage, /Page not found/);
  assert.match(notFoundPage, /href="\/"/);
  assert.doesNotMatch(notFoundPage, /window\.location|http-equiv="refresh"|turtle\.chronicleclassic\.com/);
  assert.doesNotMatch(servers, /turtle\.chronicleclassic\.com/);
});

test("prerenders every sitemap page, including About and Contact", async () => {
  const [app, viteConfig, script] = await Promise.all([
    read("src/App.tsx"),
    read("vite.config.ts"),
    read("scripts/prerender-home.mjs"),
  ]);
  for (const page of ["about", "contact"]) {
    assert.ok(app.includes(`pathname.endsWith("/${page}")`));
    assert.ok(viteConfig.includes(`${page}: "${page}/index.html"`));
    assert.ok(script.includes(`"/${page}/"`));
  }
  assert.match(script, /sitemapPaths\.filter\(\(path\) => path !== "\/servers\/"\)/);
  assert.match(script, /prerenderPage\(pathname, result.state.copyrightYear\)/);
  assert.match(script, /template.replace\(\s*rootMarker,/);
});
