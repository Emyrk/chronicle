import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const encounter = (name, start, end, killType = "clean") => ({
  name,
  boss: true,
  kill_type: killType,
  start_time: `2026-11-30T${start}Z`,
  end_time: `2026-11-30T${end}Z`,
});

const record = (encounterName, playerName, dps, hps, deaths = 0) => ({
  encounter_name: encounterName,
  player_name: playerName,
  player_class: "WARRIOR",
  player_spec: "Fury",
  player_deaths: deaths,
  dps,
  hps,
});

// Render the real component tree without a browser or network requests.
// This exercises the same server-renderable content used by the production build.
test("home page renders the featured raid, server directory, and about section", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false,
    server: { middlewareMode: true, watch: null },
    appType: "custom",
  });
  t.after(() => server.close());
  const { App } = await server.ssrLoadModule("/src/App.tsx");
  const { summarizeFeaturedRaid } = await server.ssrLoadModule("/src/data/featuredRaid.ts");

  const featuredRaid = summarizeFeaturedRaid(
    {
      name: "Blackwing Lair",
      server_name: "OctoWoW",
      players: Object.fromEntries(Array.from({ length: 38 }, (_, i) => [`0x${i}`, {}])),
      encounters: [
        encounter("Vaelastrasz the Corrupt", "19:31:54", "19:32:36"),
        encounter("Razorgore the Untamed", "19:24:20", "19:29:18"),
        encounter("Nefarian", "20:10:00", "20:12:00", "wipe"),
        encounter("Nefarian", "20:16:22", "20:20:40"),
        { ...encounter("Trash", "19:00:00", "19:01:00"), boss: false },
      ],
    },
    [
      record("Vaelastrasz the Corrupt", "Scorp", 2559.4, 0, 1),
      record("Vaelastrasz the Corrupt", "Honkmonk", 10, 882),
      record("Nefarian", "Frajirek", 831, 0, 2),
    ],
    "https://octo.chronicleclassic.com/instances/x?chr_src=main&chr_pos=featured_raid_report",
  );

  await t.test("summarizes kills in order and ignores wipes and trash", () => {
    assert.deepEqual(featuredRaid.bosses.map((boss) => boss.name), [
      "Razorgore the Untamed",
      "Vaelastrasz the Corrupt",
      "Nefarian",
    ]);
    assert.equal(featuredRaid.playerCount, 38);
    assert.equal(featuredRaid.clearSec, 56 * 60 + 20);
    const vael = featuredRaid.bosses[1];
    assert.equal(vael.durationSec, 42);
    assert.equal(vael.deaths, 1);
    assert.deepEqual(vael.topDps, { name: "Scorp", spec: "Fury", className: "Warrior", value: 2559 });
    assert.equal(vael.topHps.name, "Honkmonk");
    assert.equal(featuredRaid.bosses[2].topHps, undefined, "zero healing is not a top healer");
  });

  const html = renderToStaticMarkup(createElement(App, {
    pathname: "/",
    initialServers: [],
    copyrightYear: 2026,
    featuredRaid,
  }));

  for (const text of [
    "Blackwing Lair",
    "Blackwing Lair on OctoWoW",
    "Essence of the Red",
    "Open the full report",
    "All supported servers",
    "What makes Chronicle different",
  ]) {
    assert.ok(html.includes(text), `missing server-rendered content: ${text}`);
  }
  assert.ok(html.includes("chr_pos=featured_raid_report"));
  assert.ok(html.includes('src="https://octo.chronicleclassic.com/embed/replay?instance=a179a4ac-7fad-46f9-936b-b1f23b32b4f0&amp;encounter=23f8ec8d-9c5f-4081-86b1-5fede19501ff'), "hero frames the raid's 3D replay");
  assert.ok(html.includes('sandbox="allow-scripts allow-same-origin allow-popups"'));
  assert.ok(html.indexOf('id="featured-raid"') < html.indexOf('id="supported-servers"'), "raid sits above the directory");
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
  assert.ok(!withoutRaid.includes('id="featured-raid"'), "section hides when the raid is unavailable");
  assert.ok(!withoutRaid.includes("<iframe"), "no replay without the raid");
  assert.ok(withoutRaid.includes('id="supported-servers"'));

  const supportHtml = renderToStaticMarkup(createElement(App, { pathname: "/support/", copyrightYear: 2026 }));
  assert.ok(!supportHtml.includes('id="featured-raid"'), "home content must not appear on other pages");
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
