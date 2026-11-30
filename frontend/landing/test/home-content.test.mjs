import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

// Render the real component tree without a browser or discovery requests.
// This exercises the same server-renderable content used by the production build.
test("home renders report guidance and working section links without live discovery", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false,
    server: { middlewareMode: true, watch: null },
    appType: "custom",
  });
  t.after(() => server.close());
  const { App } = await server.ssrLoadModule("/src/App.tsx");
  const html = renderToStaticMarkup(createElement(App, {
    pathname: "/",
    initialServers: [],
    copyrightYear: 2026,
  }));

  for (const heading of [
    "What can a combat log tell you?",
    "Where did our damage go?",
    "Why did a player die?",
    "What changed between pulls?",
    "A bigger number is not always a better pull.",
    "Your first Chronicle report",
    "About Chronicle",
    "Contact and help",
  ]) {
    assert.ok(html.includes(heading), `missing server-rendered content: ${heading}`);
  }
  for (const id of ["supported-servers", "read-a-report", "getting-started"]) {
    assert.ok(html.includes(`id="${id}"`), `missing section: ${id}`);
    assert.ok(html.includes(`href="#${id}"`), `missing navigation link: ${id}`);
  }
  assert.ok(html.includes('href="/about/"'));
  assert.ok(html.includes('href="/contact/"'));
  assert.match(html, /Missing events or incomplete/);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);

  const supportHtml = renderToStaticMarkup(createElement(App, {
    pathname: "/support/",
    copyrightYear: 2026,
  }));
  assert.ok(!supportHtml.includes('id="read-a-report"'), "home guide must not appear on other pages");
  assert.ok(supportHtml.includes('href="/contact/"'), "footer contact link must work from sub-pages");

  for (const [pathname, heading, expectedLink] of [
    ["/about/", "About Chronicle", "https://github.com/Emyrk/chronicle"],
    ["/contact/", "Contact Chronicle", "https://discord.gg/gz97ABFVAj"],
  ]) {
    await t.test(`${pathname} renders a dedicated information page`, () => {
      for (const route of [pathname, pathname.slice(0, -1)]) {
        const pageHTML = renderToStaticMarkup(createElement(App, {
          pathname: route,
          copyrightYear: 2026,
        }));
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
