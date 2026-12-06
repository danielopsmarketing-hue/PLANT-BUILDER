// Plant templates (Phase 8b): an admin marks one of their saved plants
// as a "standard layout"; every manager/admin can see it under
// /api/plants/templates and duplicate their own independent copy from
// it. Pull model, not push -- see server/plants.js's "Plant templates"
// section for why.
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, inviteAndLogin } = require("./support/auth.js");

async function saveAPlant(page, name) {
  return page.evaluate(
    (name) =>
      fetch("/api/plants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name, data: { nodes: [], connectors: [], shapes: [], lines: [], junctions: [] } }),
      }).then((r) => r.json()),
    name
  );
}

test("marking a plant as a template, then unmarking it", async ({ page }) => {
  await loginAsAdmin(page);
  const plant = await saveAPlant(page, `Template source ${Date.now()}`);

  const marked = await page.evaluate(
    (id) =>
      fetch(`/api/plants/${id}/template`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ isTemplate: true }),
      }).then((r) => r.json()),
    plant.id
  );
  expect(marked.isTemplate).toBe(true);

  const templates = await page.evaluate(() => fetch("/api/plants/templates", { credentials: "same-origin" }).then((r) => r.json()));
  expect(templates.some((t) => t.id === plant.id)).toBe(true);

  const unmarked = await page.evaluate(
    (id) =>
      fetch(`/api/plants/${id}/template`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ isTemplate: false }),
      }).then((r) => r.json()),
    plant.id
  );
  expect(unmarked.isTemplate).toBe(false);
  const templatesAfter = await page.evaluate(() => fetch("/api/plants/templates", { credentials: "same-origin" }).then((r) => r.json()));
  expect(templatesAfter.some((t) => t.id === plant.id)).toBe(false);
});

test("a manager can duplicate a template into their own My Plants; a staff user cannot even see it", async ({ page, browser }) => {
  await loginAsAdmin(page);
  const plant = await saveAPlant(page, `Deployed template ${Date.now()}`);
  await page.evaluate(
    (id) =>
      fetch(`/api/plants/${id}/template`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ isTemplate: true }),
      }),
    plant.id
  );

  const manager = await inviteAndLogin(page, browser, { role: "manager" });
  const staff = await inviteAndLogin(page, browser, { role: "staff" });
  try {
    const managerTemplates = await manager.page.evaluate(() => fetch("/api/plants/templates", { credentials: "same-origin" }).then((r) => r.json()));
    expect(managerTemplates.some((t) => t.id === plant.id)).toBe(true);

    const duplicated = await manager.page.evaluate(
      (id) => fetch(`/api/plants/${id}/duplicate-template`, { method: "POST", credentials: "same-origin" }).then((r) => r.json()),
      plant.id
    );
    expect(duplicated.ownerId).not.toBe(plant.ownerId); // the manager's own copy, not the admin's

    const managerOwnPlants = await manager.page.evaluate(() => fetch("/api/plants", { credentials: "same-origin" }).then((r) => r.json()));
    expect(managerOwnPlants.some((p) => p.id === duplicated.id)).toBe(true);

    const staffStatus = await staff.page.evaluate(() => fetch("/api/plants/templates", { credentials: "same-origin" }).then((r) => r.status));
    expect(staffStatus).toBe(403);
  } finally {
    await manager.context.close();
    await staff.context.close();
  }
});

test("setTemplate is admin-only, and duplicate-template 404s on a plant that isn't a template", async ({ page, browser }) => {
  await loginAsAdmin(page);
  const plant = await saveAPlant(page, `Not a template ${Date.now()}`);
  const manager = await inviteAndLogin(page, browser, { role: "manager" });
  try {
    const patchStatus = await manager.page.evaluate(
      (id) =>
        fetch(`/api/plants/${id}/template`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ isTemplate: true }),
        }).then((r) => r.status),
      plant.id
    );
    expect(patchStatus).toBe(403);

    const dupStatus = await manager.page.evaluate(
      (id) => fetch(`/api/plants/${id}/duplicate-template`, { method: "POST", credentials: "same-origin" }).then((r) => r.status),
      plant.id
    );
    expect(dupStatus).toBe(404);
  } finally {
    await manager.context.close();
  }
});
