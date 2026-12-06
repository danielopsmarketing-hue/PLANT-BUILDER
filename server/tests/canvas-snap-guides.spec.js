// Drag-and-drop snapping audit (Phase 8b item 6): read computeAlignSnap()/
// startBoxDrag() against draw.io's documented grid + alignment-guide +
// Alt-bypass behavior. That core already matched draw.io; this covers the
// two scoped gaps found by comparison and fixed here: guide lines clipped
// to the aligned shapes' own span instead of the whole canvas, and a new
// equal-spacing guide (Figma/Sketch-class, not something draw.io itself
// claims). See PHASE-8B-SPEC.md item 6.
const { test, expect } = require("@playwright/test");
const { loginAsAdmin } = require("./support/auth.js");

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/index.html");
  await page.waitForSelector(".catalog-item", { timeout: 10000 });
});

test("a plain alignment match still snaps (regression check on the existing behavior)", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const other = { id: "o", x: 50, y: 0, width: 100, height: 50 };
    const moving = { id: "m", x: 52, y: 300, width: 80, height: 40 }; // left edge 2px off other's left edge
    return app.computeAlignSnap(moving, [other]);
  });
  expect(result.x).toBe(50); // snapped to other's left edge
});

test("an alignment guide is clipped to the two boxes' own span, not the whole canvas", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const other = { id: "o", x: 50, y: 0, width: 100, height: 50 };
    const moving = { id: "m", x: 50, y: 300, width: 80, height: 40 }; // exact left-edge match
    const snap = app.computeAlignSnap(moving, [other]);

    app.renderAlignGuides(snap.guides);
    const line = document.querySelector(".align-guide");
    return { guides: snap.guides, lineY1: line?.getAttribute("y1"), lineY2: line?.getAttribute("y2") };
  });

  const vGuide = result.guides.find((g) => g.type === "v");
  expect(vGuide.x).toBe(50);
  expect(vGuide.y1).toBe(0); // other's own top, not -5000
  expect(vGuide.y2).toBe(340); // moving box's bottom (300+40), not 5000
  expect(Number(result.lineY1)).toBeCloseTo(0 - 14, 0);
  expect(Number(result.lineY2)).toBeCloseTo(340 + 14, 0);
});

test("an equal-spacing guide is suggested when the moving box would sit evenly between two others", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const a = { id: "a", x: 0, y: 0, width: 100, height: 50 };
    const b = { id: "b", x: 400, y: 0, width: 100, height: 50 };
    // Gap total is 300; centered for a 100-wide box means x=200, leaving
    // two 100px gaps either side -- exactly equal spacing.
    const moving = { id: "m", x: 200, y: 0, width: 100, height: 50 };
    const snap = app.computeAlignSnap(moving, [a, b]);

    app.renderAlignGuides(snap.guides);
    return {
      x: snap.x,
      spacingGuides: snap.guides.filter((g) => g.type === "spacing-h"),
      domSpacingLines: document.querySelectorAll(".spacing-guide").length,
      domSpacingTicks: document.querySelectorAll(".spacing-guide-tick").length,
    };
  });

  expect(result.x).toBe(200);
  expect(result.spacingGuides.length).toBe(2);
  const gaps = result.spacingGuides.map((g) => g.x2 - g.x1);
  expect(gaps[0]).toBe(100);
  expect(gaps[1]).toBe(100); // both gaps equal -- the whole point of the feature
  expect(result.domSpacingLines).toBe(2);
  expect(result.domSpacingTicks).toBe(4);
});

test("equal spacing is not suggested when the two neighbors aren't roughly in the same row", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const a = { id: "a", x: 0, y: 0, width: 100, height: 50 };
    const b = { id: "b", x: 400, y: 900, width: 100, height: 50 }; // far below, no row overlap
    const moving = { id: "m", x: 200, y: 0, width: 100, height: 50 };
    return app.computeAlignSnap(moving, [a, b]);
  });
  expect(result.x).toBeNull();
  expect(result.guides.filter((g) => g.type === "spacing-h").length).toBe(0);
});

test("alignment keeps priority over equal spacing when a position would satisfy both", async ({ page }) => {
  const result = await page.evaluate(() => {
    const app = window.plantBuilder;
    const a = { id: "a", x: 0, y: 0, width: 100, height: 50 };
    const b = { id: "b", x: 200, y: 0, width: 100, height: 50 }; // gapTotal=100
    // For a 100-wide box, x=100 is both an exact left-edge match against
    // a's right edge AND the equal-spacing midpoint (a 0px/0px split) --
    // alignment must win so the guide reads as an edge match, not spacing.
    const moving = { id: "m", x: 100, y: 0, width: 100, height: 50 };
    return app.computeAlignSnap(moving, [a, b]);
  });
  expect(result.x).toBe(100);
  expect(result.guides.some((g) => g.type === "v")).toBe(true);
  expect(result.guides.some((g) => g.type === "spacing-h")).toBe(false);
});
