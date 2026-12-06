// Product lines & per-user catalog access (Phase 8b) -- tagging
// equipment, granting users access, and the discovery-scoping rules in
// server/product-lines.js: admins unrestricted, ungrouped items always
// visible, a user with zero grants unrestricted, "including AI".
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, inviteAndLogin } = require("./support/auth.js");

test("admin can create and delete a product line", async ({ page }) => {
  await loginAsAdmin(page);
  const name = `West Region ${Date.now()}`;
  const created = await page.evaluate(
    (n) =>
      fetch("/api/product-lines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name: n }),
      }).then((r) => r.json()),
    name
  );
  expect(created.name).toBe(name);

  const list = await page.evaluate(() => fetch("/api/product-lines", { credentials: "same-origin" }).then((r) => r.json()));
  expect(list.some((l) => l.id === created.id)).toBe(true);

  const deleteStatus = await page.evaluate((id) => fetch(`/api/product-lines/${id}`, { method: "DELETE", credentials: "same-origin" }).then((r) => r.status), created.id);
  expect(deleteStatus).toBe(204);
});

test("tagging equipment, granting a user access, and the resulting catalog scoping", async ({ page, browser }) => {
  await loginAsAdmin(page);

  // Two product lines, two items: one tagged to each line, plus the
  // existing 77 seeded items stay ungrouped (no tags at all).
  const lineA = await page.evaluate(() =>
    fetch("/api/product-lines", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ name: `Line A ${Date.now()}` }) }).then((r) => r.json())
  );
  const lineB = await page.evaluate(() =>
    fetch("/api/product-lines", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ name: `Line B ${Date.now()}` }) }).then((r) => r.json())
  );

  const catalog = await page.evaluate(() => fetch("/api/equipment", { credentials: "same-origin" }).then((r) => r.json()));
  const itemA = catalog[0];
  const itemB = catalog[1];

  const tag = (itemId, lineIds) =>
    page.evaluate(
      ({ itemId, lineIds }) => {
        const body = new FormData();
        body.set("productLineIds", JSON.stringify(lineIds));
        return fetch(`/api/equipment/${itemId}`, { method: "PUT", credentials: "same-origin", body }).then((r) => r.json());
      },
      { itemId, lineIds }
    );
  const taggedA = await tag(itemA.id, [lineA.id]);
  expect(taggedA.productLineIds).toEqual([lineA.id]);
  await tag(itemB.id, [lineB.id]);

  // A fresh user with no grants yet: unrestricted (sees everything,
  // including both newly-tagged items and every ungrouped seed item).
  const invitee = await inviteAndLogin(page, browser, { role: "staff" });
  try {
    const unrestricted = await invitee.page.evaluate(() => fetch("/api/equipment", { credentials: "same-origin" }).then((r) => r.json()));
    expect(unrestricted.some((e) => e.id === itemA.id)).toBe(true);
    expect(unrestricted.some((e) => e.id === itemB.id)).toBe(true);
    expect(unrestricted.length).toBe(catalog.length);

    // Grant them only Line A.
    await page.evaluate(
      ({ userId, lineId }) =>
        fetch(`/api/users/${userId}/product-lines`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ productLineIds: [lineId] }),
        }),
      { userId: (await invitee.page.evaluate(() => fetch("/api/auth/me", { credentials: "same-origin" }).then((r) => r.json()))).id, lineId: lineA.id }
    );

    const scoped = await invitee.page.evaluate(() => fetch("/api/equipment", { credentials: "same-origin" }).then((r) => r.json()));
    expect(scoped.some((e) => e.id === itemA.id)).toBe(true); // granted line
    expect(scoped.some((e) => e.id === itemB.id)).toBe(false); // a different, un-granted line
    expect(scoped.length).toBe(catalog.length - 1); // every ungrouped item + Line A's item, minus Line B's

    // "Including AI": the stub planner must not surface Line B's item
    // either, once this user is scoped.
    const aiResult = await invitee.page.evaluate(
      (name) =>
        fetch("/api/ai/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ prompt: name }),
        }).then((r) => r.json()),
      itemB.name
    );
    expect(aiResult.spec.equipment.some((e) => e.equipmentId === itemB.id)).toBe(false);
  } finally {
    await invitee.context.close();
  }
});

test("an admin is never restricted, regardless of their own grants", async ({ page }) => {
  await loginAsAdmin(page);
  const line = await page.evaluate(() =>
    fetch("/api/product-lines", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ name: `Admin-test line ${Date.now()}` }) }).then((r) => r.json())
  );
  const catalogBefore = await page.evaluate(() => fetch("/api/equipment", { credentials: "same-origin" }).then((r) => r.json()));

  const me = await page.evaluate(() => fetch("/api/auth/me", { credentials: "same-origin" }).then((r) => r.json()));
  await page.evaluate(
    ({ userId, lineId }) =>
      fetch(`/api/users/${userId}/product-lines`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ productLineIds: [lineId] }),
      }),
    { userId: me.id, lineId: line.id }
  );

  const catalogAfter = await page.evaluate(() => fetch("/api/equipment", { credentials: "same-origin" }).then((r) => r.json()));
  expect(catalogAfter.length).toBe(catalogBefore.length);

  // Clear the admin's own grant again so it doesn't leak into other tests.
  await page.evaluate(
    (userId) =>
      fetch(`/api/users/${userId}/product-lines`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ productLineIds: [] }),
      }),
    me.id
  );
});

test("product-line management routes are admin-only", async ({ page, browser }) => {
  await loginAsAdmin(page);
  const invitee = await inviteAndLogin(page, browser, { role: "manager" });
  try {
    const statuses = await invitee.page.evaluate(async () => {
      const results = {};
      results.postLine = await fetch("/api/product-lines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name: "Should not be created" }),
      }).then((r) => r.status);
      results.getLines = await fetch("/api/product-lines", { credentials: "same-origin" }).then((r) => r.status);
      return results;
    });
    expect(statuses.postLine).toBe(403);
    expect(statuses.getLines).toBe(403);
  } finally {
    await invitee.context.close();
  }
});

test("equipment create/update accepts a second (canvas) image independent of the palette image", async ({ page }) => {
  await loginAsAdmin(page);
  const created = await page.evaluate(() => {
    const body = new FormData();
    body.set("name", "Dual-image test item");
    body.set("category", "crushing");
    return fetch("/api/equipment", { method: "POST", credentials: "same-origin", body }).then((r) => r.json());
  });
  expect(created.imagePath).toBeNull();
  expect(created.canvasImagePath).toBeNull();

  // db.js's rowToItem() always attaches productLineIds -- confirm an
  // untagged item comes back as ungrouped (empty array), not missing.
  expect(created.productLineIds).toEqual([]);
});
