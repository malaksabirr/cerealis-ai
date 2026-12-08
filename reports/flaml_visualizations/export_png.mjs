// Exporte chaque figure du rapport index.html en PNG (2x) avec le Chromium de Playwright
// déjà installé pour le frontend. Usage, depuis la racine du dépôt :
//   node reports/flaml_visualizations/export_png.mjs
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../frontend/package.json"));
const { chromium } = require("playwright");

const ids = JSON.parse(readFileSync(join(here, "figures.json"), "utf8"));
mkdirSync(join(here, "png"), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(pathToFileURL(join(here, "index.html")).href, { waitUntil: "load" });
for (const id of ids) {
  const el = page.locator(`#${id}`);
  await el.waitFor();
  await page.waitForTimeout(300);
  await el.screenshot({ path: join(here, "png", `${id.replace(/^fig-/, "")}.png`) });
  console.log("png/" + id.replace(/^fig-/, "") + ".png");
}
await browser.close();
if (errors.length) { console.error("Erreurs JS :", errors); process.exit(1); }
