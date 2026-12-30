import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 720 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await page.clock.install();
  await page.goto(
    (process.argv[2] ?? "http://localhost:5173/golf-experiment") +
      "?course=original",
    {
      waitUntil: "commit",
    },
  );
  const swing = page.locator(".swing");
  const snap = async (name) => {
    if (process.env.GOLF_SHOTS)
      await page.screenshot({
        path: process.env.GOLF_SHOTS + "/" + name + ".png",
      });
  };
  await swing.waitFor({ timeout: 60000 });

  // Each shot is played from the previous lie using the selected club.
  const routes = [
    [
      ["7-iron", 92],
      ["Wedge", 85],
    ],
    [
      ["7-iron", 87],
      ["7-iron", 48],
    ],
    [
      ["Driver", 55],
      ["Putter", 68],
    ],
    [
      ["7-iron", 88],
      ["Putter", 52],
      ["Putter", 32],
    ],
    [
      ["7-iron", 100],
      ["7-iron", 61],
      ["Putter", 39],
    ],
    [
      ["Driver", 94],
      ["Putter", 47],
    ],
    [
      ["Driver", 92],
      ["Putter", 36],
    ],
    [
      ["Driver", 92],
      ["Putter", 44],
    ],
    [
      ["7-iron", 100],
      ["Putter", 66],
    ],
  ];
  await page.locator(".plot img").evaluate((el) => el.decode());
  await page.context().setOffline(true);
  for (const touch of [false, true]) {
    let total = 0;
    if (touch) await page.setViewportSize({ width: 390, height: 844 });
    const press = (locator) => (touch ? locator.tap() : locator.click());
    for (const [i, shots] of routes.entries()) {
      const last = i === routes.length - 1;
      await swing.waitFor();
      const name = (touch ? "mobile" : "desktop") + i;
      console.log(name, await page.locator("header h1").innerText());
      await page.locator(".pin-label").waitFor({ timeout: 5000 });
      await page.waitForFunction(
        () =>
          document.querySelector(".pin-label").textContent.replace(" ", "") ===
          document.querySelector(".score div").textContent.replace("PIN", ""),
        null,
        { timeout: 5000 },
      );
      if (i === 0) {
        await press(page.getByTitle("Course map"));
        await snap(name + "map");
        await press(page.getByTitle("Cinder Bowl"));
        await press(page.getByText("Back to hole 1"));
        await press(page.getByTitle("Round rules"));
        await press(page.getByText("Back to golf"));
        if (touch) await page.touchscreen.tap(175, 549);
        else await page.mouse.click(495, 468);
        await page.getByText(/Then .* m to pin/).waitFor();
        await press(page.getByText("Back to pin"));
        assert.equal(await page.locator(".bag span").count(), 4);
      }
      if (i === 0 && !touch) {
        await press(page.getByTitle("Course view"));

        await press(page.getByTitle("Ball view"));
        await press(swing);
        await page.getByRole("button", { name: "Cancel", exact: true }).click();
        assert.equal(
          await page.locator(".fill").evaluate((el) => el.style.width),
          "0%",
        );
        await press(page.getByTitle("Restart round"));
      }
      await snap(name);
      const box = await swing.boundingBox();
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      const click = () =>
        touch
          ? page.touchscreen.tap(x, y)
          : i === 1
            ? page.keyboard.press("Space")
            : page.mouse.click(x, y);
      if (i === 6 && !touch) {
        // A putt on the direct line to the seventh flag crosses lava.
        await press(page.getByRole("button", { name: "Putter", exact: true }));
        await page.clock.pauseAt(
          new Date((await page.evaluate(() => Date.now())) + 2000),
        );
        await click();
        await page.clock.fastForward(1480);
        await click();
        await page.clock.resume();
        await page.getByText("Putter · 74% power").waitFor();
        await page.getByText(/Lava!/).waitFor();
        await swing.waitFor();
        await press(page.getByRole("button", { name: "Driver" }));
      }
      for (const [index, [club, power]] of shots.entries()) {
        await swing.waitFor({ timeout: 20000 });
        assert.equal(
          await page
            .locator('.bag [aria-pressed="true"]')
            .getAttribute("aria-label"),
          club,
        );
        if (!i && index === 0) {
          await press(page.getByLabel("Aim left"));
          await press(page.getByLabel("Aim right"));
        }
        // Advance the browser clock between real input events to isolate timing from GPU speed.
        await page.clock.pauseAt(
          new Date((await page.evaluate(() => Date.now())) + 2000),
        );
        await click();
        await click();
        assert.equal(await swing.innerText(), "Hit");
        // Exercise the descending pass and the next cycle on the first hole.
        const elapsed =
          i === 0
            ? index === 0
              ? 4000 - power * 20
              : 4000 + power * 20
            : power * 20;
        await page.clock.fastForward(elapsed);
        await click();
        assert.equal(await swing.count(), 0);
        assert.equal(
          await page.locator("footer p").innerText(),
          club + " · " + power + "% power",
        );
        await page.clock.resume();
      }
      const next = page.getByText(last ? "Play again" : "Next hole", {
        exact: true,
      });
      await next.waitFor({ timeout: 15000 }).catch(async (e) => {
        console.log(await page.locator("main").innerText());
        throw e;
      });
      total += shots.length + (!touch && i === 6 ? 2 : 0);
      assert.equal(
        await page.locator("tfoot td").last().innerText(),
        String(total),
      );
      if (last) await snap(name + "card");
      if (touch && last) {
        await press(page.getByText("Retry hole · Practice"));
        await page.getByText(/PRACTICE · 9/).waitFor();
        await press(page.getByTitle("Restart round"));
      } else await press(next);
    }
    assert.equal(await page.locator("header h1").innerText(), "Basalt Gate");
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("golf.best.ragefire-chasm.v3"),
      ),
      String(total),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Passed desktop, Space, touch, scorecard, personal best and replay",
  );
} finally {
  await browser.close();
}
