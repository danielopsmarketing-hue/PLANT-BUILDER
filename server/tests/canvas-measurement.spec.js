// Measurement tool (Phase 8b): a line variant with perpendicular tick
// marks and a user-typed label -- never a computed distance, since this
// canvas has no real-world scale (README's "Constraints").
const { test, expect } = require("@playwright/test");
const { loginAsAdmin } = require("./support/auth.js");

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
});

test("adding a measurement line gives it a default label and tick decorations, distinct from a plain line", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const measurementId = app.addLine(300, 200, "measurement");
    const plainId = app.addLine(500, 200);
    return {
      measurement: app.lines.get(measurementId),
      plain: app.lines.get(plainId),
    };
  });
  expect(result.measurement.kind).toBe("measurement");
  expect(result.measurement.label).toBe("0 ft");
  expect(result.plain.kind).toBe("line");
  expect(result.plain.label).toBeNull();

  await expect.poll(() => page.evaluate(() => document.querySelectorAll(".measurement-tick").length)).toBe(2);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll(".measurement-label").length)).toBe(1);
});

test("editing a measurement's label persists it and is a separate undo step from adding the line", async ({ page }) => {
  const id = await page.evaluate(() => window.plantBuilder.addLine(300, 200, "measurement"));
  const historyIndexAfterAdd = await page.evaluate(() => window.plantBuilder.historyIndex);

  await page.evaluate((id) => {
    const app = window.plantBuilder;
    const line = app.lines.get(id);
    app.editLineLabel(line);
  }, id);
  await page.fill("#modal-input", "42 ft");
  await page.click("#modal-confirm");

  await expect.poll(() => page.evaluate((id) => window.plantBuilder.lines.get(id).label, id)).toBe("42 ft");
  const historyIndexAfterEdit = await page.evaluate(() => window.plantBuilder.historyIndex);
  expect(historyIndexAfterEdit).toBe(historyIndexAfterAdd + 1);

  await page.evaluate(() => window.plantBuilder.undo());
  await expect.poll(() => page.evaluate((id) => window.plantBuilder.lines.get(id).label, id)).toBe("0 ft");
});

test("a measurement line survives save and load with its kind and label intact", async ({ page }) => {
  await page.evaluate(() => {
    const app = window.plantBuilder;
    const id = app.addLine(300, 200, "measurement");
    app.lines.get(id).label = "15 m";
  });

  const layoutId = await page.evaluate(async () => {
    const app = window.plantBuilder;
    const { saveLayout } = await import("/js/storage.js");
    return saveLayout("Measurement persistence test", {
      id: null,
      nodes: [],
      connectors: [],
      shapes: [],
      lines: Array.from(app.lines.values()),
      junctions: [],
    });
  });

  await page.reload();
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => window.plantBuilder.els.loadSelect.options.length)).toBeGreaterThan(1);
  await page.selectOption("#load-select", layoutId);
  await page.click("#btn-load");

  await expect.poll(() => page.evaluate(() => window.plantBuilder.lines.size)).toBe(1);
  const restored = await page.evaluate(() => Array.from(window.plantBuilder.lines.values())[0]);
  expect(restored.kind).toBe("measurement");
  expect(restored.label).toBe("15 m");
});
