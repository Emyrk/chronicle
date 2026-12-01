import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

// Render the real component tree without a browser or network requests.
// This exercises the same server-renderable content used by the production build.
test("home page renders the raid replay hero, server directory, and about section", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false,
    server: { middlewareMode: true, watch: null },
    appType: "custom",
  });
  t.after(() => server.close());
  const { App } = await server.ssrLoadModule("/src/App.tsx");
  const featuredRaid = {
    instanceName: "Blackwing Lair",
    serverName: "OctoWoW",
    reportUrl: "https://legacy.chronicleclassic.com/instances/x?chr_src=main&chr_pos=featured_raid_report",
  };

  const html = renderToStaticMarkup(createElement(App, {
    pathname: "/",
    initialServers: [],
    copyrightYear: 2026,
    featuredRaid,
  }));

  for (const text of [
    "Replaying now",
    "Blackwing Lair",
    "Open this raid&#x27;s report",
    "All supported servers",
    "What makes Chronicle different",
  ]) {
    assert.ok(html.includes(text), `missing server-rendered content: ${text}`);
  }
  assert.ok(html.includes("chr_pos=featured_raid_report"));
  assert.ok(html.includes('src="https://octo.chronicleclassic.com/embed/replay?instance=a179a4ac-7fad-46f9-936b-b1f23b32b4f0&amp;encounter=23f8ec8d-9c5f-4081-86b1-5fede19501ff'), "hero frames the raid's 3D replay");
  assert.ok(html.includes('sandbox="allow-scripts allow-same-origin allow-popups"'));
  assert.ok(html.includes('href="#supported-servers"'));
  assert.ok(html.includes('href="/about/"'));
  assert.ok(html.includes('href="/contact/"'));
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);

  // WoW Forever is the grid's first card even when it is the least active server.
  const { SERVERS } = await server.ssrLoadModule("/src/data/servers.ts");
  const busy = { ...SERVERS[0], id: "busy", name: "Busy Server", sponsored: true, uniquePlayers14d: 5000 };
  const forever = { ...SERVERS[0], id: "forever", name: "WoW Forever", chronicleUrl: "https://forever.chronicleclassic.com", uniquePlayers14d: 1 };
  const grid = renderToStaticMarkup(createElement(App, {
    pathname: "/",
    initialServers: [busy, forever],
    copyrightYear: 2026,
    featuredRaid: null,
  }));
  const directory = grid.slice(grid.indexOf('id="supported-servers"'));
  assert.ok(directory.includes("WoW Forever") && directory.includes("Busy Server"));
  assert.ok(directory.indexOf("WoW Forever") < directory.indexOf("Busy Server"), "WoW Forever is the first card");
  assert.ok(!grid.includes("Now supported"), "no separate WoW Forever banner");

  const withoutRaid = renderToStaticMarkup(createElement(App, { pathname: "/", initialServers: [], copyrightYear: 2026 }));
  assert.ok(!withoutRaid.includes("<iframe"), "no replay without the raid");
  assert.ok(withoutRaid.includes('id="supported-servers"'));

  const supportHtml = renderToStaticMarkup(createElement(App, { pathname: "/support/", copyrightYear: 2026 }));
  assert.ok(!supportHtml.includes("<iframe"), "home content must not appear on other pages");
  assert.ok(supportHtml.includes('href="/contact/"'), "footer contact link must work from sub-pages");

  for (const [pathname, heading, expectedLink] of [
    ["/about/", "About Chronicle", "https://github.com/Emyrk/chronicle"],
    ["/contact/", "Contact Chronicle", "https://discord.gg/gz97ABFVAj"],
  ]) {
    await t.test(`${pathname} renders a dedicated information page`, () => {
      for (const route of [pathname, pathname.slice(0, -1)]) {
        const pageHTML = renderToStaticMarkup(createElement(App, { pathname: route, copyrightYear: 2026 }));
        assert.ok(pageHTML.includes(heading));
        assert.ok(pageHTML.includes(`href="${expectedLink}"`));
        assert.ok(pageHTML.includes('href="/"'), "page must link home");
        assert.ok(!pageHTML.includes('id="supported-servers"'), "must not fall back to homepage");
        assert.equal((pageHTML.match(/<h1\b/g) ?? []).length, 1);
        if (pathname === "/contact/") {
          assert.ok(pageHTML.includes('href="https://github.com/Emyrk/chronicle/issues"'));
          assert.ok(pageHTML.includes("Do not post passwords"));
        }
      }
    });
  }
});
