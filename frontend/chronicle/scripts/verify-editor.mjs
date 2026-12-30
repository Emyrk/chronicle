import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 760 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install();
  await page.goto(
    (process.argv[2] ?? "http://localhost:5173/golf-experiment") + "?course=original&edit=1",
    { waitUntil: "commit" },
  );
  const map = page.getByLabel("Draw on Ragefire Chasm");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
  await map.waitFor({ timeout: 60000 });
  await page.locator(".plot img").evaluate((img) => img.decode());
  if (process.env.GOLF_SHOTS)
    await page.screenshot({ path: process.env.GOLF_SHOTS + "/editor.png" });

  const bounds = await map.boundingBox();
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.4,
  );
  await page.mouse.wheel(0, -400);
  await page.waitForFunction(
    () => document.querySelector(".drawing svg").viewBox.baseVal.width < 2400,
  );
  const anchor = await map.evaluate(
    (el) => el.viewBox.baseVal.x + el.viewBox.baseVal.width * 0.25,
  );
  assert.ok(Math.abs(anchor - 600) < 2400 / bounds.width);
  await click("1×");
  // Move the first tee to the second hole's platform across the instance.
  const second = await map
    .locator("text")
    .filter({ hasText: "2" })
    .boundingBox();
  await page.mouse.click(
    second.x + second.width / 2,
    second.y + second.height / 2,
  );
  await click("Test hole");
  await page.locator(".swing").waitFor();
  assert.ok(
    parseFloat(
      await page
        .locator(".score div")
        .first()
        .innerText()
        .then((t) => t.replace("PIN", "")),
    ) > 35,
  );
  assert.equal(await page.getByRole("slider").count(), 0);
  const carry = async () =>
    parseFloat((await page.locator(".loft div").innerText()).split("·")[1]);
  await click("Driver");
  const low = await carry();
  const drag = async (dx, dy) => {
    await page.mouse.move(600, 360);
    await page.mouse.down();
    await page.mouse.move(600 + dx, 360 + dy, { steps: 4 });
    const dial = page.locator(".carry-dial");
    if (dy) {
      await dial.waitFor({ timeout: 3000 });
      assert.equal(await dial.locator("tspan").count(), 7);
      assert.match(await dial.getAttribute("aria-label"), /Maximum at/);
    } else assert.equal(await dial.count(), 0);
    await page.mouse.up();
    await dial.waitFor({ state: "hidden", timeout: 3000 });
  };
  await drag(0, -48);
  assert.equal(await page.locator(".loft strong").innerText(), "25°");
  assert.ok((await carry()) > low);
  await drag(48, 0);
  assert.equal(await page.locator(".loft strong").innerText(), "25°");
  await drag(0, 48);
  assert.equal(await carry(), low);
  await drag(0, -100);
  await page.getByTitle("Reset aim").click();
  assert.equal(await carry(), low);
  await click("Reset hole");
  assert.match(
    await page.locator("header small").first().innerText(),
    /1 \/ 9/,
  );
  await click("Reset course");
  assert.match(
    await page.locator("header small").first().innerText(),
    /1 \/ 9/,
  );
  await page.getByTitle("Course editor").click();
  await click("Reset draft");
  await click("New course");
  await page.getByLabel("Hole name").fill("Practice green");
  await page.getByLabel("Starting club").selectOption("Putter");
  await click("16×");
  const box = await map.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.mouse.click(x + box.width * 0.14, y);

  await click("Test hole");
  await page.locator(".swing").waitFor();
  assert.equal(await page.locator("header h1").innerText(), "Practice green");
  assert.match(await page.locator(".score").innerText(), /3\.\dm/);
  await page.getByTitle("Course editor").click();
  await click("Add");
  await click("Undo");
  assert.equal(
    await page.getByLabel("Select hole").locator("option").count(),
    1,
  );
  const download = page.waitForEvent("download");
  await click("Export JSON");
  const path = await (await download).path();
  await click("Reset draft");
  await page.locator("input[type=file]").setInputFiles(path);
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="Hole name"]').value ===
      "Practice green",
  );
  await page.reload({ waitUntil: "commit" });
  await map.waitFor();
  assert.equal(
    await page.getByLabel("Hole name").inputValue(),
    "Practice green",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("8×", { exact: true }).tap();
  if (process.env.GOLF_SHOTS)
    await page.screenshot({
      path: process.env.GOLF_SHOTS + "/editor-mobile.png",
    });
  await page.getByText("Place tee", { exact: true }).tap();
  const mobile = await map.boundingBox();
  await page.touchscreen.tap(
    mobile.x + mobile.width / 2,
    mobile.y + mobile.height / 2,
  );
  assert.equal(
    await page
      .getByText("Place cup", { exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await click("Play course");
  await page.locator(".swing").waitFor();
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 2000),
  );
  await page.keyboard.press("Space");
  await page.clock.fastForward(400);
  await page.keyboard.press("Space");
  await page.clock.resume();
  await page.locator(".swing").waitFor();
  assert.match(await page.locator(".score").innerText(), /STROKES\s*1/);
  await click("Reset hole");
  assert.match(await page.locator(".score").innerText(), /STROKES\s*0/);
  await page.getByTitle("Course editor").tap();
  await click("Play original");
  await page.locator(".swing").waitFor();
  assert.equal(await page.locator("header h1").innerText(), "Basalt Gate");
  // A low shot from 39 m out on The Narrows must roll under the rock arch.
  await page.getByTitle("Course editor").click();
  const approach = {
    name: "Under the arch",
    par: 3,
    club: "Putter",
    wind: { x: 0, y: 0 },
    tee: { x: 123.034, y: -81.53 },
    cup: { x: 117, y: -43 },
  };
  await page.locator("input[type=file]").setInputFiles({
    name: "approach.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, holes: [approach] })),
  });
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="Hole name"]').value ===
      "Under the arch",
  );
  await click("Test hole");
  await page.locator(".swing").waitFor();
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 2000),
  );
  await page.keyboard.press("Space");
  await page.clock.fastForward(1800);
  await page.keyboard.press("Space");
  await page.clock.resume();
  await page.locator(".swing").waitFor();
  const remaining = await page.locator(".score div").first().innerText();
  assert.ok(parseFloat(remaining.replace("PIN", "")) < 20, remaining);
  assert.deepEqual(errors, []);
  console.log("Editor passed");
} finally {
  await browser.close();
}
