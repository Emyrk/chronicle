import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    (process.argv[2] ?? "http://localhost:5173/golf-experiment") + "?course=mc&practice=1",
    { waitUntil: "commit" },
  );
  const picker = page.getByLabel("Practice hole");
  await picker.waitFor({ timeout: 60000 });
  assert.equal(await picker.locator("option").count(), 9);
  for (const [i, d] of [
    118.8, 186.7, 186.7, 121.7, 195.1, 172.6, 74.5, 169.1, 99.5,
  ].entries()) {
    await picker.selectOption(String(i));
    const pin = await page.locator(".score div").first().textContent();
    console.log(i + 1, pin);
    assert.ok(Math.abs(parseFloat(pin.slice(3)) - d) < 0.3);
  }
  await picker.selectOption("6");
  await page.mouse.move(550, 360);
  await page.mouse.down();
  await page.mouse.move(570, 312);
  await page.mouse.up();
  const before = await page.locator(".finder").innerText();
  await page.keyboard.press("g");
  await page.locator(".return-ball").waitFor();
  const flag = page.locator(".pin-label");
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => document.querySelector(".pin-label").style.top !== "",
  );
  const top = await flag.evaluate((el) => el.style.top);
  await page.waitForFunction(
    (old) => document.querySelector(".pin-label").style.top !== old,
    top,
  );
  await page.keyboard.up("w");
  await page.mouse.down();
  await page.mouse.move(610, 380);
  await page.mouse.up();
  await page.keyboard.press("g");
  assert.equal(await page.locator(".finder").innerText(), before);
  assert.equal(await picker.inputValue(), "6");
  await page.getByText("Reset hole", { exact: true }).click();
  assert.equal(await picker.inputValue(), "6");
  await page.getByText("Reset course", { exact: true }).click();
  assert.equal(await picker.inputValue(), "0");
  // The long RFC approaches cross several overhangs. An overhead triangle
  // used to turn back low shots even with a clear stretch of floor.
  await page.clock.install();
  await page.goto(
    (process.argv[2] ?? "http://localhost:5173/golf-experiment") + "?practice=1",
    { waitUntil: "commit" },
  );
  await picker.waitFor({ timeout: 60000 });
  assert.equal(await picker.locator("option").count(), 8);
  for (const [index, powers] of [
    [1, [98, 62, 43]],
    [2, [100, 100, 100, 52]],
  ]) {
    await picker.selectOption(String(index));
    if (index === 2)
      assert.match(await page.locator(".score").innerText(), /PAR\s*5/);
    for (const power of powers) {
      await page.locator(".swing").waitFor();
      await page.clock.pauseAt(
        new Date((await page.evaluate(() => Date.now())) + 2000),
      );
      await page.keyboard.press("Space");
      await page.clock.fastForward(power * 20);
      await page.keyboard.press("Space");
      await page.clock.resume();
    }
    await page.getByText("Play again", { exact: true }).waitFor();
    assert.equal(
      await page.locator("tfoot td").last().innerText(),
      String(powers.length),
    );
    console.log("RFC hole", index + 1, "sunk");
    await page.getByText("Play again", { exact: true }).click();
  }
  assert.deepEqual(errors, []);
  console.log("Practice passed");
} finally {
  await browser.close();
}
