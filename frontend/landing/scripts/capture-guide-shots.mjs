// Captures the real Chronicle UI crops used on the landing home page.
//
// The landing package has no browser dependency, so borrow the app's Playwright:
//   NODE_PATH=../chronicle/node_modules node scripts/capture-guide-shots.mjs
// Set CHROMIUM=/path/to/chromium when Playwright's bundled browser cannot run.
// Pass --from <dir> to skip capturing and only convert existing PNGs.
//
// Writes public/guide-shots/*.webp and src/data/guideShots.ts (CSS pixel sizes).
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const REPORT = "https://forever.chronicleclassic.com/instances/UbpwyW752CtifznX";
const SITE = new URL(REPORT).origin;
// The leaderboard and speed run crops come from a busier Chronicle.
const BOARDS = "https://octo.chronicleclassic.com";
const SCALE = 2;

const fromIndex = process.argv.indexOf("--from");
const pngDir = fromIndex > 0 ? process.argv[fromIndex + 1] : mkdtempSync(join(tmpdir(), "guide-shots-"));
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });

if (fromIndex < 0) {
  const p = await b.newPage({ viewport: { width: 1440, height: 1500 }, deviceScaleFactor: SCALE });
  // Bounding box of the nearest ancestor of `text` at least minW x minH.
  const boxOf = (text, minW, minH, nth = 0) => p.evaluate(([text, minW, minH, nth]) => {
    const hits = [...document.querySelectorAll('body *')].filter(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() === text);
    let e = hits[nth]; if (!e) return null;
    while (e && (e.getBoundingClientRect().width < minW || e.getBoundingClientRect().height < minH)) e = e.parentElement;
    const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height };
  }, [text, minW, minH, nth]);
  const shot = async (name, box, maxH) => {
    if (!box) { console.log('MISSING', name); return; }
    const h = Math.min(box.height, maxH ?? 1e9);
    await p.evaluate((y) => window.scrollTo(0, y), Math.max(0, box.y - 40));
    await p.waitForTimeout(700);
    const sy = await p.evaluate(() => scrollY);
    const clip = { x: Math.max(0, box.x), y: box.y - sy, width: box.width, height: h };
    await p.screenshot({ path: join(pngDir, name + '.png'), clip });
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
    console.log(name, Math.round(clip.width), Math.round(clip.height));
  };
  const tab = async (t) => { await p.getByText(t, { exact: true }).first().click(); await p.waitForTimeout(4000); };

  await p.goto(REPORT, { waitUntil: 'networkidle', timeout: 60000 }).catch(()=>{});
  await p.waitForTimeout(5000);
  await shot('encounters', await boxOf('Include wipes', 200, 250), 300);
  const dd = await boxOf('Damage Done', 400, 400, 1) ?? await boxOf('Damage Done', 400, 400);
  await shot('damage-done', dd);
  const lc = await boxOf('RollingAverages', 500, 300);
  await shot('line-chart', lc);
  const hd = await boxOf('Healing Done', 400, 400);
  await shot('summary-layout', { x: lc.x, y: lc.y, width: hd.x + hd.width - lc.x, height: hd.y + hd.height - lc.y });
  await p.getByText('Onyxia', { exact: true }).first().click(); await p.waitForTimeout(2500);
  await tab('Dmg Taken');
  await shot('damage-taken', await boxOf('Damage Taken', 400, 300, 1) ?? await boxOf('Damage Taken', 400, 300), 420);

  // A narrower window puts the boards in two columns, which reads better at the size they are shown.
  await p.setViewportSize({ width: 820, height: 1100 });
  await p.goto(BOARDS + '/leaderboards/speedruns', { waitUntil: 'networkidle', timeout: 60000 }).catch(()=>{});
  await p.waitForTimeout(4000);
  await shot('speedruns', { x: 16, y: 185, width: 773, height: 540 });
  await p.goto(BOARDS + '/leaderboards/Molten-Core/performances', { waitUntil: 'networkidle', timeout: 60000 }).catch(()=>{});
  await p.waitForTimeout(6000);
  await shot('leaderboards', { x: 16, y: 312, width: 773, height: 540 });
}

// Convert to WebP in the browser, so no image tooling is needed.
const outDir = join(root, "public/guide-shots");
mkdirSync(outDir, { recursive: true });
const page = await b.newPage();
const sizes = {};
for (const file of readdirSync(pngDir).filter((f) => f.endsWith(".png")).sort()) {
  const name = file.slice(0, -4);
  const png = readFileSync(join(pngDir, file)).toString("base64");
  const result = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return { width: image.width, height: image.height, webp: canvas.toDataURL("image/webp", 0.82).split(",")[1] };
  }, png);
  writeFileSync(join(outDir, `${name}.webp`), Buffer.from(result.webp, "base64"));
  sizes[name] = { width: Math.round(result.width / SCALE), height: Math.round(result.height / SCALE) };
}
await b.close();

writeFileSync(
  join(root, "src/data/guideShots.ts"),
  `// Generated by scripts/capture-guide-shots.mjs. Do not edit.\nexport const SHOT_SIZES = ${JSON.stringify(sizes, null, 2)} as const;\n`,
);
console.log(`wrote ${Object.keys(sizes).length} shots`);
