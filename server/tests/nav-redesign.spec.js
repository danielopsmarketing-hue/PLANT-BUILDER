// Phase 8a: the new Home page, role-aware nav, My Plants, the Settings
// hub, the AI-panel feature flag, and the Builder's extensible right-
// hand panel dock. See NAV-REDESIGN-SPEC.md for the design.
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, inviteAndLogin } = require("./support/auth.js");

test("Home shows role-appropriate blocks: admin sees all three, staff sees two", async ({ page, browser }) => {
  await loginAsAdmin(page);
  await page.goto("/home.html");
  await expect(page.locator(".home-block")).toHaveCount(3);
  await expect(page.locator('.home-block[href="settings.html"]')).toBeVisible();

  const invitee = await inviteAndLogin(page, browser, { role: "staff" });
  try {
    await invitee.page.goto("/home.html");
    await expect(invitee.page.locator(".home-block")).toHaveCount(2);
    await expect(invitee.page.locator('.home-block[href="settings.html"]')).toHaveCount(0);
  } finally {
    await invitee.context.close();
  }
});

test("the top nav is role-aware: staff doesn't see All Plants or Settings links", async ({ page, browser }) => {
  await loginAsAdmin(page);
  await page.goto("/home.html");
  const adminLinks = await page.locator("#main-nav a").allTextContents();
  expect(adminLinks).toEqual(["Home", "Builder", "My Plants", "All Plants", "Settings"]);

  const invitee = await inviteAndLogin(page, browser, { role: "staff" });
  try {
    await invitee.page.goto("/home.html");
    const staffLinks = await invitee.page.locator("#main-nav a").allTextContents();
    expect(staffLinks).toEqual(["Home", "Builder", "My Plants"]);
  } finally {
    await invitee.context.close();
  }
});

test("My Plants lists, duplicates, renames, and deletes a saved plant", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
  const plantName = `Nav redesign test ${Date.now()}`;
  await page.evaluate(async (name) => {
    const app = window.plantBuilder;
    app.addNode(app.equipment[0].id, 100, 100);
    const { saveLayout } = await import("/js/storage.js");
    await saveLayout(name, { id: null, nodes: Array.from(app.nodes.values()), connectors: [], shapes: [], lines: [], junctions: [] });
  }, plantName);

  await page.goto("/my-plants.html");
  // Exact-text match: a plain substring match would also catch the
  // "(copy)" card created below, since it contains this name too.
  const card = page.locator(".plant-card").filter({ has: page.getByText(plantName, { exact: true }) });
  await expect(card).toBeVisible();

  await card.locator('[data-action="duplicate"]').click();
  await expect(page.locator(".plant-card", { hasText: `${plantName} (copy)` })).toBeVisible();

  page.once("dialog", (d) => d.accept("Renamed via test"));
  await card.locator('[data-action="rename"]').click();
  await expect(page.locator(".plant-card", { hasText: "Renamed via test" })).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.locator(".plant-card", { hasText: "Renamed via test" }).locator('[data-action="delete"]').click();
  await expect(page.locator(".plant-card", { hasText: "Renamed via test" })).toHaveCount(0);
});

test("Settings is admin-only", async ({ page, browser }) => {
  await loginAsAdmin(page);
  await page.goto("/settings.html");
  await expect(page.locator(".settings-tabs")).toBeVisible();

  const invitee = await inviteAndLogin(page, browser, { role: "manager" });
  try {
    await invitee.page.goto("/settings.html");
    await expect(invitee.page.locator("text=Access denied")).toBeVisible();
  } finally {
    await invitee.context.close();
  }
});

test("turning off the AI panel flag hides it in the Builder, and re-enabling restores it", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/settings.html");
  await page.click('.settings-tab[data-tab="flags"]');
  await page.uncheck("#field-ai-enabled");
  await expect.poll(() => page.evaluate(() => fetch("/api/settings/public").then((r) => r.json()).then((s) => s["builder.aiPanelEnabled"]))).toBe(false);

  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
  await expect(page.locator("#btn-ai")).toBeHidden();

  await page.goto("/settings.html");
  await page.click('.settings-tab[data-tab="flags"]');
  await page.check("#field-ai-enabled");
  await expect.poll(() => page.evaluate(() => fetch("/api/settings/public").then((r) => r.json()).then((s) => s["builder.aiPanelEnabled"]))).toBe(true);

  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
  await expect(page.locator("#btn-ai")).toBeVisible();
});

test("an admin can add a Builder panel from Settings; it shows in the dock and disabling removes it", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/settings.html");
  await page.click('.settings-tab[data-tab="panels"]');
  const panelTitle = `Site Notes ${Date.now()}`;
  await page.fill("#field-panel-title", panelTitle);
  await page.fill("#field-panel-body", "Call the site manager before delivery.");
  await page.click('#panel-form button[type="submit"]');
  await expect(page.locator(".panel-row", { hasText: panelTitle })).toBeVisible();

  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
  await expect(page.locator(".panel-card", { hasText: panelTitle })).toBeVisible();

  await page.goto("/settings.html");
  await page.click('.settings-tab[data-tab="panels"]');
  await page.locator(".panel-row", { hasText: panelTitle }).locator('[data-action="toggle"]').click();

  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
  await expect(page.locator(".panel-card", { hasText: panelTitle })).toHaveCount(0);
});

test("/api/settings and /api/panels write routes are admin-only", async ({ page, browser }) => {
  await loginAsAdmin(page);
  const invitee = await inviteAndLogin(page, browser, { role: "staff" });
  try {
    const statuses = await invitee.page.evaluate(async () => {
      const results = {};
      results.getSettings = await fetch("/api/settings", { credentials: "same-origin" }).then((r) => r.status);
      results.putSettings = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ "builder.aiPanelEnabled": false }),
      }).then((r) => r.status);
      results.postPanel = await fetch("/api/panels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ title: "Should not be created" }),
      }).then((r) => r.status);
      results.getPublicSettings = await fetch("/api/settings/public", { credentials: "same-origin" }).then((r) => r.status);
      results.getPanels = await fetch("/api/panels", { credentials: "same-origin" }).then((r) => r.status);
      return results;
    });
    expect(statuses.getSettings).toBe(403);
    expect(statuses.putSettings).toBe(403);
    expect(statuses.postPanel).toBe(403);
    expect(statuses.getPublicSettings).toBe(200);
    expect(statuses.getPanels).toBe(200);
  } finally {
    await invitee.context.close();
  }
});
