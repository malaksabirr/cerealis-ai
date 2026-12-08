import { expect, test } from "@playwright/test";

test("Overview : KPI, carte réelle et tendance issues de l'API", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Prévision du Rendement Céréalier par Province" })).toBeVisible();
  await expect(page.getByText("Rendement moyen prévisionnel")).toBeVisible();
  await expect(page.getByText("Indice pluviométrique de campagne")).toBeVisible();
  await expect(page.locator("path.leaflet-interactive").first()).toBeVisible({ timeout: 15_000 });
  expect(await page.locator("path.leaflet-interactive").count()).toBeGreaterThanOrEqual(36);
  await expect(page.getByText("Évolution des prévisions")).toBeVisible();
  await expect(page.getByText("Aucune donnée synthétique sur cet écran")).toBeVisible();
});

test("Navigation : toutes les pages de la sidebar", async ({ page }) => {
  await page.goto("/");
  const pages: [string, string][] = [
    ["Agricultural Map", "Agricultural Map"], ["Yield Forecast", "Yield Forecast"], ["Climate Intelligence", "Climate Intelligence"],
    ["Scenario Simulator", "Scenario Simulator"], ["Model Performance", "Model Performance"], ["MLOps Center", "MLOps Center"],
    ["Data Explorer", "Data Explorer"], ["Settings", "Settings"],
  ];
  for (const [link, heading] of pages) {
    await page.getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
});

test("Yield Forecast : génération d'une prévision", async ({ page }) => {
  await page.goto("/forecast?unit=settat_berrechid");
  await page.getByLabel("Campagne", { exact: true }).selectOption("2026");
  await page.getByRole("button", { name: /Generate Forecast/ }).click();
  await expect(page.getByText("Settat – Berrechid — Céréales")).toBeVisible();
  await expect(page.getByText("Prévision progressive")).toBeVisible();
  await expect(page.getByText("Campagnes jumelles")).toBeVisible();
});

test("Responsive : menu mobile", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Prévision du Rendement Céréalier par Province" })).toBeVisible();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page.getByRole("link", { name: "Climate Intelligence" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Climate Intelligence" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await ctx.close();
});

test("PWA hors ligne : dernières prévisions en cache + bandeau explicite", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // le service worker contrôle maintenant la page et met les réponses API en cache
  await expect(page.locator("path.leaflet-interactive").first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await ctx.setOffline(true);
  await page.reload();
  await expect(page.getByText(/Hors ligne — données en cache/)).toBeVisible();
  await expect(page.getByText("Rendement moyen prévisionnel")).toBeVisible();
  await expect(page.getByText(/qx\/ha/).first()).toBeVisible();
  await ctx.close();
});
