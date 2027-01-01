import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({
  hasTouch: true,
  permissions: ["clipboard-read", "clipboard-write"],
});
// Tap the actual output graph, keeping the browser's audio rendering intact.
await page.addInitScript(() => {
  window.outputs = [];
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (destination, ...args) {
    if (destination === this.context.destination) {
      const meter = this.context.createAnalyser();
      meter.fftSize = 32768;
      connect.call(this, meter);
      window.outputs.push(meter);
    }
    return connect.call(this, destination, ...args);
  };
});
const signal = () =>
  page.waitForFunction(() =>
    window.outputs.some((meter) => {
      const data = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(data);
      return data.some((sample) => Math.abs(sample) > 0.01);
    }),
  );
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const round = {
  id: "00000000-0000-4000-8000-000000000001",
  course: "rfc-v1",
  attempt: 1,
  state: "active",
};
let active = false,
  attempts = 0;
let aborts = 0;
let releaseAbort;
const pendingAbort = new Promise((resolve) => {
  releaseAbort = resolve;
});
let replay;
let guest = true;
await page.route("**/api/v1/golf/**", async (route) => {
  const path = route.request().url().split("/golf/")[1];
  if (guest && path === "leaderboard")
    return route.fulfill({ json: [{ username: "Eagle", score: 24 }] });
  if (guest) return route.fulfill({ status: 401 });
  if (path.endsWith("/abort")) {
    assert.equal(route.request().method(), "POST");
    aborts++;
    if (aborts === 1) return route.fulfill({ status: 503 });
    if (aborts === 2) await pendingAbort;
    active = false;
    return route.fulfill({ status: 204 });
  }
  if (path === "status")
    return route.fulfill({
      json: {
        remaining: 3 - attempts,
        slippery_unlocked: !!replay,
        reset_at: new Date(Date.now() + 3600000).toISOString(),
        attempts: active ? [round] : [],
        course: round.course,
      },
    });
  if (path === "results?page=1" || path === "results?page=2")
    return route.fulfill({
      json: {
        rounds: [
          {
            id: round.id,
            score: 80,
            username: "Birdie",
            play_day: path.endsWith("1") ? "2026-12-29" : "2026-12-18",
            attempt: 2,
          },
        ],
        more: path.endsWith("1"),
      },
    });
  if (path === "leaderboard")
    return route.fulfill({
      json: replay ? [{ id: round.id, score: 80, username: "Birdie" }] : [],
    });
  if (path === "rounds" || path === "rounds?ball=slippery") {
    round.ball = path === "rounds" ? "standard" : "slippery";
    if (!active) attempts++;
    active = true;
    return route.fulfill({ json: round });
  }
  if (path.endsWith("/finish")) {
    replay = route.request().postDataJSON();
    active = false;
    return route.fulfill({ json: { score: 80 } });
  }
  if (path === "rounds/" + round.id)
    return route.fulfill({ json: { replay, username: "Birdie" } });
  return route.abort();
});
const click = (name) => page.getByRole("button", { name, exact: true }).click();
async function checkLayout(selector) {
  const header = page.locator("nav.h-16").first();
  const footer = page
    .locator("footer")
    .filter({ hasText: "Navigation" })
    .first();
  await header.waitFor();
  await footer.waitFor();
  const [top, content, bottom] = await Promise.all(
    [header, page.locator(selector), footer].map((element) =>
      element.boundingBox(),
    ),
  );
  assert.ok(top.y + top.height <= content.y + 1, "game covers site navigation");
  assert.ok(
    content.y + content.height <= bottom.y + 1,
    "game covers site footer",
  );
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  );
}
try {
  await page.goto(
    (process.argv[2] ?? "http://localhost:5173/golf") + "?edit=1&course=mc",
    { waitUntil: "commit" },
  );
  await page.getByText("Sign in to play ranked").waitFor();
  const slippery = page.getByRole("button", { name: "Slippery" });
  assert.ok(await slippery.isDisabled());
  await page.getByText("Eagle", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Watch" }).count(), 0);
  assert.equal(await page.getByRole("tab", { name: "My results" }).count(), 0);
  await checkLayout("main h1");
  await page.setViewportSize({ width: 390, height: 844 });
  await checkLayout("main h1");
  const map = page.getByRole("button", { name: "Expand course map" });
  const render = map.locator("svg image");
  await render.waitFor();
  const url = await render.getAttribute("href");
  assert.match(url, /renders\/389-/);
  await render.evaluate(async (el) => {
    const image = new Image();
    image.src = el.href.baseVal;
    await image.decode();
  });
  await map.click();
  const enlarged = page.getByRole("dialog", { name: "Ragefire Chasm" });
  await enlarged.waitFor();
  assert.equal(await enlarged.locator("svg text").count(), 8);
  await page.keyboard.press("Escape");
  await enlarged.waitFor({ state: "hidden" });
  await click("Practice · Unlimited");
  await page.getByLabel("Practice hole").waitFor({ timeout: 60000 });
  assert.equal(await page.locator(".plot img").getAttribute("src"), url);
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      ([w, h]) => {
        const rect = document
          .querySelector(".golf-player canvas")
          .getBoundingClientRect();
        return !rect.x && !rect.y && rect.width === w && rect.height === h;
      },
      [width, height],
    );

    for (const control of await page
      .locator(
        ".bag button,.fine-aim button,.swing,.golf-exit button,.course-tools",
      )
      .all()) {
      assert.ok(
        await control.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.left >= 0 &&
            b.right <= innerWidth &&
            b.bottom <= innerHeight &&
            b.height >= 44 &&
            el.contains(
              document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
            )
          );
        }),
        await control.evaluate((el) => el.outerHTML),
      );
    }
    await page.getByRole("button", { name: "Course tools" }).tap();
    await page.getByTitle("Course map").tap();
    const back = page.getByRole("button", { name: "Back to hole 1" });
    await back.waitFor();
    assert.ok(
      await back.evaluate(
        (el) => el.getBoundingClientRect().right <= innerWidth,
      ),
    );
    await back.tap();
  }
  const cdp = await page.context().newCDPSession(page);
  const pinch = (type, xs) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: xs.map((x, id) => ({ x, y: 170, id })),
    });
  const pin = page.locator(".pin-label");
  const before = await pin.evaluate((el) => el.style.top);
  await pinch("touchStart", [370, 470]);
  await pinch("touchMove", [310, 530]);
  await pinch("touchEnd", []);
  await page.waitForFunction(
    (top) => document.querySelector(".pin-label").style.top !== top,
    before,
  );
  assert.equal(await page.getByText("Back to pin").count(), 0);
  await page.getByRole("button", { name: "Putter" }).tap();
  await page.getByRole("button", { name: "Swing", exact: true }).tap();
  await page
    .locator(".swing-track b")
    .filter({ hasText: /^[1-9][0-9]%$/ })
    .waitFor();
  assert.equal(await page.evaluate(() => window.outputs.length), 0);
  await page.getByRole("button", { name: "Hit", exact: true }).tap();
  await signal();
  await page
    .getByText(/Putter · .*% power/)
    .first()
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Course tools" }).tap();
  const sound = page.getByRole("button", { name: "Sound effects" });
  await sound.tap();
  await page.waitForFunction(() =>
    window.outputs.every((meter) => meter.context.state === "closed"),
  );
  await page.getByRole("button", { name: "Clubhouse" }).tap();
  await checkLayout("main h1");
  await click("Practice · Unlimited");
  await page.getByLabel("Practice hole").waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  await checkLayout(".golf-player");
  assert.equal(
    await page.getByLabel("Practice hole").locator("option").count(),
    8,
  );
  assert.equal(await page.getByTitle("Course editor").count(), 0);
  assert.equal(attempts, 0);
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  await sound.press("Space");
  assert.equal(await sound.getAttribute("aria-pressed"), "true");
  await page.locator("canvas").evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Space");
  await page
    .locator(".swing-track b")
    .filter({ hasText: /^[1-9][0-9]%$/ })
    .waitFor();
  await page.evaluate(() => (window.outputs = []));
  await page.keyboard.press("Space");
  await signal();
  guest = false;
  await click("Clubhouse");
  await page.waitForFunction(() =>
    window.outputs.every((meter) => meter.context.state === "closed"),
  );
  assert.ok(await slippery.isDisabled());
  await click("Play ranked");
  await click("Putter");
  await click("Swing");
  await page
    .getByText(/^[1-9][0-9]%$/)
    .first()
    .waitFor();
  await click("Hit");
  const key = "golf.ranked." + round.id;
  const stored = () => page.evaluate((key) => localStorage.getItem(key), key);
  await page.waitForFunction((key) => localStorage.getItem(key), key);
  const shots = JSON.parse(await stored()).holes[0];
  assert.equal(shots[0].club, "Putter");
  await page.reload({ waitUntil: "commit" });
  await click("Resume round 1");
  await page.locator(".swing").waitFor();
  assert.equal(attempts, 1);
  assert.match(await page.locator(".score").innerText(), /STROKES\s*1/);
  const dialog = page.getByRole("alertdialog");
  const confirmAbort = dialog.getByRole("button", { name: "Abort round" });
  await click("Abort round");
  await dialog.waitFor();
  await page.waitForFunction(
    () => document.activeElement?.textContent === "Cancel",
  );
  await page.keyboard.press("g");
  await page.keyboard.press("Space");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(aborts, 0);
  assert.equal(await page.locator(".swing").innerText(), "Swing");
  await click("Putter");
  await click("Swing");
  await page
    .getByText(/^[1-9][0-9]%$/)
    .first()
    .waitFor();
  await click("Hit");
  await page.locator(".swing").waitFor();
  shots.push(JSON.parse(await stored()).holes[0][1]);
  await click("Save & leave");
  const penalty = { ...shots[0], result: "lost" };
  const holes = Array.from({ length: 8 }, () => Array(5).fill(penalty));
  holes[0] = [...shots, ...holes[0].slice(1)];
  await page.evaluate(
    ({ holes, key }) =>
      localStorage.setItem(key, JSON.stringify({ course: "rfc-v1", holes })),
    { holes, key },
  );
  await click("Resume round 1");
  await page.getByText("Ranked · 80 strokes recorded").waitFor();
  await page.getByText(/Slippery unlocked/).waitFor();
  assert.deepEqual(replay.holes, holes);
  await click("Leaderboard");
  await page.getByText("Birdie", { exact: true }).waitFor();
  assert.equal(await page.getByTitle("Report suspicious round").count(), 0);
  await page.getByRole("tab", { name: "My results" }).click();
  await page.getByText("2026-12-29").waitFor();
  assert.equal(await page.getByTitle("Report suspicious round").count(), 0);
  await click("Older");
  await page.getByText("2026-12-18").waitFor();
  await click("Newer");
  await page.getByText("2026-12-29").waitFor();
  await page.getByRole("tab", { name: "All time" }).click();
  await page.getByText("Birdie", { exact: true }).waitFor();
  const view = new URL("/golf/view/" + round.id, page.url()).href;
  await click("Watch");
  await page.waitForURL(view + "?hole=1");
  await page.getByText(/Putter · .*% · 0°/).waitFor();
  assert.equal(await page.locator(".swing").count(), 0);
  await signal();
  await sound.tap();
  await page.waitForFunction(() =>
    window.outputs.every((meter) => meter.context.state === "closed"),
  );
  await page.evaluate(() => (window.outputs = []));
  await page.getByLabel("Replay hole").selectOption("1");
  await page.waitForURL(view + "?hole=2");
  await page.getByText(/Replay differs/).waitFor();
  assert.equal(await page.evaluate(() => window.outputs.length), 0);
  await click("Exit replay");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Watch" }).tap();
  await page.getByText(/Putter · .*% · 0°/).waitFor();
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  assert.equal(await page.evaluate(() => window.outputs.length), 0);
  await sound.tap();
  await page.getByRole("button", { name: /Share · Shot/ }).tap();
  const shotLink = view + "?hole=1&stroke=2";
  for (const [name, url] of [
    ["Round", view],
    ["Hole", view + "?hole=1"],
    ["Shot", shotLink],
  ]) {
    if (name === "Shot") await page.getByLabel("Choose shot").selectOption("1");
    await click("Copy " + (name === "Shot" ? "shot 2" : name.toLowerCase()));
    await page.getByText(name + " link copied").waitFor();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      url,
    );
  }
  await click("Play shot 2");
  await page.waitForURL(shotLink);
  await page.getByLabel("Replay hole").selectOption("1");
  await signal();
  await click("Exit replay");
  await page.waitForFunction(() =>
    window.outputs.every((meter) => meter.context.state === "closed"),
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await slippery.click();
  assert.equal(await slippery.getAttribute("aria-pressed"), "true");
  await click("Practice · Unlimited");
  const putter = page.getByRole("button", { name: "Putter" });
  await putter.waitFor();
  assert.match(await putter.textContent(), /28.0 m/);
  await click("Clubhouse");
  await click("Play ranked");
  await page.locator(".swing").waitFor();
  assert.equal(round.ball, "slippery");
  assert.match(await putter.textContent(), /28.0 m/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Course tools" }).tap();
  await page.getByRole("button", { name: "Abort round" }).tap();
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(aborts, 0);
  await page.getByRole("button", { name: "Putter" }).tap();
  await click("Swing");
  await page
    .locator(".swing-track b")
    .filter({ hasText: /^[1-9][0-9]%$/ })
    .waitFor();
  await click("Hit");
  await page.locator(".swing").waitFor();
  const saved = await stored();
  assert.ok(saved);
  assert.equal(JSON.parse(saved).ball, "slippery");
  await page.getByRole("button", { name: "Course tools" }).tap();
  await page.getByRole("button", { name: "Abort round" }).tap();
  await confirmAbort.tap();
  await dialog.getByRole("alert").waitFor();
  assert.equal(await stored(), saved);
  await confirmAbort.tap();
  const submitting = dialog.getByRole("button", { name: "Aborting…" });
  await submitting.waitFor();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  assert.ok(await submitting.isVisible());
  releaseAbort();
  await page.getByRole("button", { name: "Play ranked" }).waitFor();
  assert.equal(await stored(), null);
  assert.equal(active, false);
  assert.equal(attempts, 2);
  assert.equal(aborts, 2);
  await click("Play ranked");
  await click("Save & leave");
  await click("Abort round");
  await confirmAbort.click();
  await page.getByText("All rounds played").waitFor();
  assert.equal(active, false);
  assert.equal(attempts, 3);
  assert.equal(aborts, 3);
  guest = true;
  await page.goto(shotLink);
  const login = page.getByRole("link", {
    name: "Sign in to watch this replay",
  });
  assert.equal(
    new URL(await login.getAttribute("href"), page.url()).searchParams.get(
      "from",
    ),
    new URL(shotLink).pathname + "?hole=1&stroke=2",
  );
  guest = false;
  await page.reload();
  await click("Play replay");
  await page
    .getByText("Putter · " + shots[1].power + "% · 0°", { exact: false })
    .first()
    .waitFor();
  assert.match(await page.locator(".score").innerText(), /STROKES\s*[12]/);
  assert.equal(await page.getByText(/Replay differs/).count(), 0);
  await click("Exit replay");
  await page.waitForURL(new URL("/golf", view).href);
  await page.goto(view + "?hole=9");
  await page.getByText(/doesn’t exist/).waitFor();
  await page.goBack();
  await page.getByText("All rounds played").waitFor();
  assert.equal(attempts, 3);
  // Feed the real Slippery putt back through the replay engine. It checks
  // the simulated endpoint against the saved shot before showing playback.
  replay = JSON.parse(saved);
  await page.goto(view);
  await click("Play replay");
  await page.getByText(/Putter · .*% · 0°/).waitFor();
  assert.match(await page.locator(".course-name").textContent(), /SLIPPERY/);
  assert.equal(await page.getByText(/Replay differs/).count(), 0);
  assert.deepEqual(errors, []);
  console.log("Practice, ranked shot, resume, finish and replay passed");
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(0, 500), errors);
  throw e;
} finally {
  await browser.close();
}
