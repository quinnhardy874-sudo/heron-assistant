// Render flyer.html to print PDFs (trim + 0.125in bleed) with Playwright/Chromium.
// Usage: node flyer/scripts/build.js
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src", "flyer.html");
const OUT = path.join(ROOT, "out");
fs.mkdirSync(OUT, { recursive: true });

const JOBS = [
  { size: "letter", file: "flyer-letter.pdf", W: 8.5, H: 11 },
  { size: "half",   file: "flyer-half.pdf",   W: 5.5, H: 8.5 },
];
const B = 0.125;

(async () => {
  const browser = await chromium.launch();
  const reports = {};
  for (const j of JOBS) {
    const page = await browser.newPage();
    await page.goto("file://" + SRC + "?size=" + j.size);
    await page.waitForSelector('body[data-ready="1"]', { timeout: 20000 });
    reports[j.size] = await page.evaluate(() => window.__REPORT__);
    await page.pdf({
      path: path.join(OUT, j.file),
      width: (j.W + 2 * B) + "in",
      height: (j.H + 2 * B) + "in",
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      printBackground: true,
      pageRanges: "1",
    });
    await page.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "layout-report.json"), JSON.stringify(reports, null, 2));
  for (const [k, r] of Object.entries(reports)) {
    console.log(`${k}: headline ${r.headlinePt}pt, phone ${r.phonePt}pt (cap ~${r.phoneCapHeightIn}in), tab phone ${r.tabPhonePt}pt, phones=${r.phoneCount} allMatch=${r.phoneAllMatch}`);
    console.log(`  issues: ${r.issues.length ? "\n   - " + r.issues.join("\n   - ") : "none"}`);
  }
})();
