// Browses the club and plays separate ranked rounds on two courses.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const courses = {
  "rfc-v1": { remaining: 3, attempts: [], best: 30 },
  "deadmines-v1": { remaining: 3, attempts: [], best: null },
};
const leader = (username, rank, score) => ({
  username,
  rank,
  score,
  mine: username === "Golfer",
});
// Every tile shares one request for its top three.
let boards = 0;
let finished;
const replayID = "12345678-1234-4123-8123-123456789012";
await page.route("**/api/v1/golf/**", async (route) => {
  const url = new URL(route.request().url());
  const path = url.pathname.split("/golf/")[1];
  const course = url.searchParams.get("course");
  if (path === "status")
    return route.fulfill({
      json: {
        course: "rfc-v1",
        reset_at: new Date(Date.now() + 3600000).toISOString(),
        ...courses["rfc-v1"],
        courses,
      },
    });
  if (path === "rounds") {
    const today = courses[course];
    let active = today.attempts.find((a) => a.state === "active");
    if (!active) {
      active = { id: course, course, attempt: 1, state: "active" };
      today.attempts.push(active);
      today.remaining--;
    }
    return route.fulfill({ json: active });
  }
  if (path === "rounds/deadmines-v1/finish") {
    finished = route.request().postDataJSON();
    courses["deadmines-v1"].attempts[0].state = "finished";
    courses["deadmines-v1"].best = 90;
    return route.fulfill({ json: { score: 90 } });
  }
  if (path === "rounds/" + replayID)
    return route.fulfill({ json: { replay: finished, username: "Golfer" } });
  if (path === "leaderboard/top")
    return route.fulfill({
      json: {
        overall: [
          leader("Eagle", 1, 63),
          leader("Birdie", 2, 70),
          leader("Bogey", 2, 70),
        ],
        courses: {
          "rfc-v1": [
            leader("Eagle", 1, 28),
            leader("Birdie", 2, 29),
            leader("Golfer", 3, 30),
          ],
          "deadmines-v1": [leader("Digger", 1, 35)],
        },
      },
    });
  if (path === "leaderboard/total")
    return route.fulfill({
      json: [
        ["Eagle", 1, 28, 35],
        ["Birdie", 2, 29, 41],
        ["Bogey", 2, 33, 37],
        ...(courses["deadmines-v1"].best ? [["Golfer", 4, 30, 90]] : []),
      ].map(([username, rank, rfc, mines]) => ({
        rank,
        username,
        score: rfc + mines,
        scores: { "rfc-v1": rfc, "deadmines-v1": mines },
        mine: username === "Golfer",
      })),
    });
  if (path === "leaderboard") {
    boards++;
    return route.fulfill({
      json:
        course === "rfc-v1"
          ? [{ id: "r", username: "Eagle", score: 28 }]
          : [{ id: "d", username: "Digger", score: 35 }],
    });
  }
  return route.abort();
});
const base = process.argv[2] ?? "http://localhost:5173";
const shot = async (name) => {
  if (!process.env.GOLF_SHOTS) return;
  await page.screenshot({
    path: `${process.env.GOLF_SHOTS}/${name}.png`,
    fullPage: true,
  });
};
const fits = async () =>
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
    "page scrolls sideways",
  );
const button = (name) => page.getByRole("button", { name, exact: true });
const link = (name) =>
  page.locator("main").getByRole("link", { name, exact: true });
try {
  await page.goto(base + "/golf", { waitUntil: "commit" });
  const top = page.getByRole("list", { name: "Top players on Ragefire Chasm" });
  await top.getByText("Golfer · You").waitFor({ timeout: 40000 });
  await page.waitForFunction(
    () => document.querySelectorAll("main svg image").length === 2,
  );
  await page.waitForLoadState("networkidle");
  assert.equal(boards, 0);
  await fits();
  await shot("clubhouse");
  // The scores must be in reach without scrolling.
  for (const name of ["Leaderboards", "Overall leaderboard"]) {
    const box = await link(name).boundingBox();
    assert.ok(box.y + box.height <= 900, name + " is below the fold");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await shot("clubhouse-phone");
  const nav = await link("Leaderboards").boundingBox();
  assert.ok(nav.y + nav.height <= 400, "leaderboards are hard to reach");

  // A tile's board button wins over the link that covers the tile.
  await link("Full leaderboard").last().click();
  await page.waitForURL("**/golf/leaderboards/deadmines");
  await page.getByRole("cell", { name: "Digger" }).waitFor();
  await fits();
  await shot("board-phone");
  await link("Overall").click();
  await page.waitForURL("**/golf/leaderboards");
  await page.getByRole("cell", { name: "Birdie" }).waitFor();
  await page.getByText("Still to play: Deadmines.").waitFor();
  await fits();
  await shot("overall-phone");
  await page.setViewportSize({ width: 1280, height: 900 });
  await shot("overall");
  await link("Deadmines").click();
  await link("Play Deadmines").click();
  await page.waitForURL("**/golf/courses/deadmines");
  await page.getByText("Digger").waitFor();
  await fits();
  await shot("deadmines");
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await shot("deadmines-phone");
  await page.setViewportSize({ width: 1280, height: 900 });
  await button("Play ranked").click();
  await page.locator(".swing").waitFor({ timeout: 40000 });
  assert.match(await page.locator("header .course-name").innerText(), /1 \/ 9/);
  await shot("playing");
  await button("Save & leave").click();
  await button("Resume round 1").waitFor();

  // An unfinished round leaves the other course's rounds alone.
  await link("Ragefire Chasm").click();
  await button("Play ranked").click();
  await page.locator(".swing").waitFor({ timeout: 40000 });
  assert.match(await page.locator("header .course-name").innerText(), /1 \/ 8/);
  await button("Save & leave").click();
  await button("Resume round 1").waitFor();
  assert.deepEqual(
    Object.values(courses).map((c) => c.remaining),
    [2, 2],
  );
  await link("Clubhouse").click();
  await page.getByText("2 of 3 rounds left today").first().waitFor();
  assert.equal(await button("Resume round 1").count(), 2);
  await shot("clubhouse-resume");
  const lost = {
    club: "Putter",
    power: 50,
    aim: 0,
    loft: 0,
    result: "lost",
    end: [1, 0, 2],
  };
  const holes = Array.from({ length: 9 }, () => Array(5).fill(lost));
  await page.evaluate(
    (log) =>
      localStorage.setItem("golf.ranked.deadmines-v1", JSON.stringify(log)),
    { course: "deadmines-v1", holes },
  );
  await button("Resume round 1").last().click();
  await page
    .getByText("Ranked · 90 strokes recorded")
    .waitFor({ timeout: 40000 });
  assert.deepEqual(finished, { course: "deadmines-v1", holes });
  await shot("finished");
  await button("Leaderboard").click();
  await page.waitForURL("**/golf/leaderboards/deadmines");
  await link("Overall").click();
  await page.getByText("Golfer · You").waitFor();
  assert.equal(await page.getByText("Still to play").count(), 0);
  await link("Clubhouse").click();
  await page.getByText("Your best 90").waitFor();
  assert.equal(await button("Resume round 1").count(), 1);
  await page.goto(base + "/golf/view/" + replayID + "?hole=9&stroke=2");
  await page.getByText("Deadmines", { exact: true }).first().waitFor();
  await button("Play replay").click();
  await page
    .getByText(/9 \/ 9/)
    .first()
    .waitFor({ timeout: 40000 });
  assert.deepEqual(errors, []);
  console.log(
    "Course browsing, separate rounds, previews and leaderboards passed",
  );
} catch (e) {
  await shot("error");
  console.error((await page.locator("body").innerText()).slice(0, 600), errors);
  throw e;
} finally {
  await browser.close();
}
