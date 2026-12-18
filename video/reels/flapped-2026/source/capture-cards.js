const R = "/Users/pierrebruyninckx/repos/Pierrebuilds/FlappyTone/video/reels/flapped-2026";
const page = await browser.getPage("comp");
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
const out = [];
for (const [name, dur, alpha] of [["hook", 2.5, true], ["cta", 4.5, false]]) {
  await page.goto("file://" + R + "/source/" + name + ".html", { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const n = Math.round(dur * 30);
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.setT(t), i / 30);
    await page.screenshot({ path: R + "/assets/" + name + "/f" + String(i).padStart(5, "0") + ".png", omitBackground: alpha });
  }
  out.push(name + " " + n);
}
out.join(", ");
